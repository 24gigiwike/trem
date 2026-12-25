import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import express from 'express';
import type { Request, Response, NextFunction, RequestHandler } from 'express';
import { z } from 'zod';
import { db } from './db.ts';
import { getNeonPool, sealNeonHealthQuery } from './neon.ts';
import { logSafeError } from './logging.ts';
import {
  clearSessionCookie,
  generateToken,
  getAdminPasscodeFromEnv,
  hashPassword,
  hashToken,
  hasValidCsrfOrigin,
  parseCookies,
  safeUploadPath,
  sanitizeSlug,
  SESSION_COOKIE_NAME,
  setSessionCookie,
  signWebhookPayload,
  verifyPassword,
  verifyWebhookSignature,
} from './security.ts';
import {
  calculateBoostQuote,
  calculateSubscriptionQuote,
  getBoostPackageForPlan,
  SUBSCRIPTION_PLANS,
} from '../shared/commercial.ts';
import { isVerifiedStatus, normalizeVerificationStatus } from '../shared/verification.ts';
import { EXCHANGE_RATE_CONFIG, getConfiguredNgnPerUsd } from '../shared/currency.ts';
import { normalizeFeaturesList } from '../shared/features.ts';
import type { PlanCode } from '../shared/types.ts';

import {
  ALLOWED_LEGAL_DOC_MIME_TYPES,
  LEGAL_TITLE_DOC_CATEGORIES,
  MAX_LEGAL_DOC_SIZE_BYTES,
  getLegalTitleCategoryLabel,
} from '../shared/legalDocs.ts';

const UPLOADS_DIR = path.resolve(process.cwd(), 'uploads');
const PRIVATE_KYC_DIR = path.resolve(process.cwd(), 'private_uploads', 'kyc');
const PRIVATE_LEGAL_DOCS_DIR = path.resolve(process.cwd(), 'private_uploads', 'legal_docs');
if (process.env.NODE_ENV !== 'production') {
  for (const directory of [UPLOADS_DIR, PRIVATE_KYC_DIR, PRIVATE_LEGAL_DOCS_DIR]) {
    if (!fs.existsSync(directory)) fs.mkdirSync(directory, { recursive: true });
  }
}

type DbUserRole = 'seeker' | 'owner' | 'estate_agent' | 'developer' | 'vendor' | 'agency' | 'admin';

const VENDOR_ROLES: DbUserRole[] = ['owner', 'estate_agent', 'developer', 'vendor', 'agency'];
const COMPANY_VERIFY_ROLES: DbUserRole[] = ['estate_agent', 'developer', 'agency'];

interface AuthedUser {
  id: string;
  email: string;
  firstName: string;
  lastName: string;
  phone: string;
  role: DbUserRole;
  status: string;
  emailVerified: boolean;
  avatarUrl?: string;
  onboardingStep?: number;
  onboardingCompleted?: boolean;
}

interface AuthedRequest extends Request {
  user?: AuthedUser;
  authSource?: 'bearer' | 'cookie';
  sessionToken?: string;
  rawBody?: string;
}

const requireLocalFileStorage: RequestHandler = (_req, res, next) => {
  if (process.env.NODE_ENV === 'production') {
    res.status(503).json({ error: 'File storage is not configured for production yet.' });
    return;
  }
  next();
};

function handleAsync(handler: RequestHandler): RequestHandler {
  return (req, res, next) => {
    try {
      void Promise.resolve(handler(req, res, next)).catch(next);
    } catch (error) {
      next(error);
    }
  };
}

function createRouteRegistrar(router: express.Router) {
  const wrap = (handlers: RequestHandler[]) => handlers.map(handleAsync);
  return {
    get: (route: string, ...handlers: RequestHandler[]) => router.get(route, ...wrap(handlers)),
    post: (route: string, ...handlers: RequestHandler[]) => router.post(route, ...wrap(handlers)),
    patch: (route: string, ...handlers: RequestHandler[]) => router.patch(route, ...wrap(handlers)),
    delete: (route: string, ...handlers: RequestHandler[]) => router.delete(route, ...wrap(handlers)),
  };
}

function getBearerToken(req: Request): string | null {
  const auth = req.headers.authorization;
  if (!auth || !auth.startsWith('Bearer ')) return null;
  return auth.slice(7).trim() || null;
}

function getSessionToken(req: Request): { token: string; source: 'bearer' | 'cookie' } | null {
  const bearer = getBearerToken(req);
  if (bearer) return { token: bearer, source: 'bearer' };
  const cookies = parseCookies(req);
  const cookieToken = cookies[SESSION_COOKIE_NAME];
  if (cookieToken) return { token: cookieToken, source: 'cookie' };
  return null;
}

async function resolveUser(req: AuthedRequest): Promise<AuthedUser | null> {
  const extracted = getSessionToken(req);
  if (!extracted) return null;
  const tokenHash = hashToken(extracted.token);
  const row = await db
    .prepare(
      `SELECT u.id, u.email, u.first_name, u.last_name, u.phone, u.role, u.status, u.email_verified, u.avatar_url, u.onboarding_step, u.onboarding_completed, s.expires_at
       FROM sessions s
       JOIN users u ON u.id = s.user_id
       WHERE s.token_hash = ?`
    )
    .get(tokenHash) as Record<string, unknown> | undefined;

  if (!row) return null;
  if (new Date(String(row.expires_at)).getTime() < Date.now()) {
    await db.prepare('DELETE FROM sessions WHERE token_hash = ?').run(tokenHash);
    return null;
  }
  if (row.status === 'suspended') return null;

  if (extracted) {
    req.authSource = extracted.source;
    req.sessionToken = extracted.token;
  }

  return {
    id: String(row.id),
    email: String(row.email),
    firstName: String(row.first_name),
    lastName: String(row.last_name),
    phone: String(row.phone),
    role: row.role as AuthedUser['role'],
    status: String(row.status),
    emailVerified: Boolean(row.email_verified),
    avatarUrl: String(row.avatar_url || ''),
    onboardingStep: Number(row.onboarding_step || 1),
    onboardingCompleted: Boolean(row.onboarding_completed),
  };
}

async function requireAuth(req: AuthedRequest, res: Response, next: NextFunction): Promise<void> {
  const user = await resolveUser(req);
  if (!user) {
    res.status(401).json({ error: 'Authentication required. Please sign in.' });
    return;
  }
  if (req.authSource === 'cookie' && !hasValidCsrfOrigin(req)) {
    res.status(403).json({ error: 'Cross-site request rejected.' });
    return;
  }
  req.user = user;
  next();
}

function requireRoles(...roles: AuthedUser['role'][]) {
  return (req: AuthedRequest, res: Response, next: NextFunction): void => {
    if (!req.user) {
      res.status(401).json({ error: 'Authentication required.' });
      return;
    }
    if (!roles.includes(req.user.role)) {
      res.status(403).json({ error: 'You do not have permission to perform this action.' });
      return;
    }
    next();
  };
}

async function writeAuditLog(
  actorUserId: string,
  actorRole: string,
  action: string,
  targetType: string,
  targetId: string,
  details: string
): Promise<void> {
  await db.prepare(
    `INSERT INTO audit_logs (id, actor_user_id, actor_role, action, target_type, target_id, details, created_at)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?)`
  ).run(`aud_${crypto.randomUUID().slice(0, 10)}`, actorUserId, actorRole, action, targetType, targetId, details, new Date().toISOString());
}

async function createNotification(userId: string, title: string, body: string, link = '/'): Promise<void> {
  await db.prepare(
    `INSERT INTO notifications (id, user_id, title, body, link, is_read, created_at)
     VALUES (?, ?, ?, ?, ?, 0, ?)`
  ).run(`ntf_${crypto.randomUUID().slice(0, 10)}`, userId, title, body, link, new Date().toISOString());
}

function mapPropertyRow(row: Record<string, unknown>) {
  const amenities = JSON.parse(String(row.amenities_json || '[]')) as string[];
  const rawFeatures = JSON.parse(String(row.features_json || '[]')) as Array<{
    id: string;
    name: string;
    category: 'infrastructure' | 'amenity';
    description?: string;
    isCustom?: boolean;
  }>;
  const features = normalizeFeaturesList(rawFeatures, amenities);
  const syncedAmenities = features.length > 0 ? features.map((f) => f.name) : amenities;

  return {
    id: String(row.id),
    refCode: String(row.ref_code),
    vendorId: String(row.vendor_id),
    vendorName: row.vendor_name ? String(row.vendor_name) : undefined,
    vendorSlug: row.vendor_slug ? String(row.vendor_slug) : undefined,
    vendorEntityType: row.vendor_entity_type ? String(row.vendor_entity_type) : undefined,
    vendorVerified: isVerifiedStatus(row.vendor_verification_status),
    vendorVerificationStatus: row.vendor_verification_status
      ? normalizeVerificationStatus(row.vendor_verification_status)
      : undefined,
    vendorRating: row.vendor_rating !== undefined ? Number(row.vendor_rating) : undefined,
    vendorPhone: row.vendor_phone ? String(row.vendor_phone) : undefined,
    title: String(row.title),
    slug: String(row.slug),
    purpose: String(row.purpose),
    category: String(row.category),
    subcategory: String(row.subcategory || ''),
    description: String(row.description || ''),
    priceNgn: Number(row.price_ngn),
    priceUnit: String(row.price_unit || ''),
    shortletDetails: row.shortlet_details_json
      ? (JSON.parse(String(row.shortlet_details_json)) as Record<string, unknown>)
      : null,
    address: String(row.address || ''),
    buildingNumber: String(row.building_number || ''),
    corridor: String(row.corridor || ''),
    lga: String(row.lga || ''),
    city: String(row.city || ''),
    state: String(row.state || ''),
    country: String(row.country || 'Nigeria'),
    latitude: row.latitude !== null && row.latitude !== undefined ? Number(row.latitude) : null,
    longitude: row.longitude !== null && row.longitude !== undefined ? Number(row.longitude) : null,
    beaconRef: String(row.beacon_ref || ''),
    bedrooms: Number(row.bedrooms),
    bathrooms: Number(row.bathrooms),
    areaSqm: Number(row.area_sqm),
    garageBays: Number(row.garage_bays),
    yearBuilt: Number(row.year_built),
    smartIot: Boolean(row.smart_iot),
    titleDocType: String(row.title_doc_type || ''),
    surveyPlanNo: String(row.survey_plan_no || ''),
    bureauFileNo: String(row.bureau_file_no || ''),
    legalDocStatus: String(row.legal_doc_status || 'not_submitted'),
    legalDocNote: String(row.legal_doc_note || ''),
    scumlCleared: Boolean(row.scuml_cleared),
    walkScore: Number(row.walk_score),
    amenities: syncedAmenities,
    features,
    images: JSON.parse(String(row.images_json || '[]')) as string[],
    videoUrl: String(row.video_url || ''),
    healthScore: Number(row.health_score),
    status: String(row.status),
    moderationNote: String(row.moderation_note || ''),
    isFeatured: Boolean(row.is_featured),
    isPromoted: Boolean(row.is_promoted),
    promotionTier: row.promotion_tier ? String(row.promotion_tier) : null,
    viewsCount: Number(row.views_count),
    inquiriesCount: row.inquiries_count !== undefined ? Number(row.inquiries_count) : undefined,
    createdAt: String(row.created_at),
    updatedAt: String(row.updated_at),
  };
}

function mapVendorRow(row: Record<string, unknown>) {
  return {
    id: String(row.id),
    userId: String(row.user_id),
    entityType: String(row.entity_type),
    businessName: String(row.business_name),
    slug: String(row.slug),
    representativeName: String(row.representative_name),
    representativeRole: String(row.representative_role || ''),
    businessEmail: String(row.business_email || ''),
    businessPhone: String(row.business_phone || ''),
    rcNumber: String(row.rc_number || ''),
    tinNumber: String(row.tin_number || ''),
    scumlNumber: String(row.scuml_number || ''),
    redanNumber: String(row.redan_number || ''),
    lasreraLicense: String(row.lasrera_license || ''),
    address: String(row.address || ''),
    abujaAddress: String(row.abuja_address || ''),
    city: String(row.city || ''),
    state: String(row.state || ''),
    country: String(row.country || 'Nigeria'),
    bio: String(row.bio || ''),
    logoUrl: String(row.logo_url || ''),
    verificationStatus: normalizeVerificationStatus(row.verification_status),
    verificationNotes: String(row.verification_notes || ''),
    verificationProvider: String(row.verification_provider || 'manual_review'),
    verificationReference: String(row.verification_reference || ''),
    verificationUpdatedAt: String(row.verification_updated_at || ''),
    identityStatus: String(row.identity_status || 'not_started'),
    identityNotes: String(row.identity_notes || ''),
    companyLocked: Boolean(row.company_locked) || isVerifiedStatus(row.verification_status),
    websiteStatus: String(row.website_status || 'not_requested'),
    websiteUrl: String(row.website_url || ''),
    onboardingStep: Number(row.onboarding_step || 1),
    onboardingCompleted: Boolean(row.onboarding_completed),
    addressDocType: String(row.address_doc_type || ''),
    avgResponseTime: String(row.avg_response_time || '< 1 hr'),
    memberSince: String(row.member_since || String(new Date().getFullYear())),
    rating: Number(row.rating || 4.8),
    reviewCount: Number(row.review_count || 0),
    createdAt: String(row.created_at),
  };
}

async function getVendorByUserId(userId: string): Promise<Record<string, unknown> | undefined> {
  return (await db.prepare('SELECT * FROM vendor_profiles WHERE user_id = ?').get(userId)) as
    | Record<string, unknown>
    | undefined;
}

async function getActiveSubscription(vendorId: string) {
  const row = await db
    .prepare(
      `SELECT * FROM subscriptions
       WHERE vendor_id = ? AND status = 'active' AND (expires_at IS NULL OR expires_at = '' OR expires_at > ?)
       ORDER BY CASE plan_code WHEN 'premium' THEN 3 WHEN 'standard' THEN 2 ELSE 1 END DESC, created_at DESC LIMIT 1`
    )
    .get(vendorId, new Date().toISOString()) as Record<string, unknown> | undefined;
  if (!row) return null;
  const planCode = (['basic', 'standard', 'premium'].includes(String(row.plan_code))
    ? String(row.plan_code)
    : 'basic') as PlanCode;
  return {
    id: String(row.id),
    vendorId: String(row.vendor_id),
    planCode,
    billingMonths: Number(row.billing_months) as 0 | 1 | 3 | 6 | 12,
    status: String(row.status),
    startsAt: String(row.starts_at),
    expiresAt: row.expires_at ? String(row.expires_at) : null,
    autoRenew: Boolean(row.auto_renew),
    createdAt: String(row.created_at),
  };
}

export function createApiRouter() {
  const router = express.Router();
  const routes = createRouteRegistrar(router);

  routes.get('/health', async (_req, res) => {
    res.json({ ok: true, service: 'tremp-marketplace-api', timestamp: new Date().toISOString() });
  });

  routes.get('/neon/health', async (_req, res) => {
    try {
      const { rows } = await getNeonPool().query<{ connected: boolean }>('SELECT true AS connected');
      if (rows[0]?.connected !== true) {
        throw new Error('Neon Postgres health query returned an unexpected result.');
      }
      res.json({ ok: true, service: 'neon-postgres' });
    } catch (error) {
      logSafeError('Neon readiness check failed.', error);
      res.status(503).json({ ok: false, service: 'neon-postgres' });
    }
  });

  routes.get('/neon/realtime/health-query', async (_req, res, next) => {
    try {
      res.json({ query: await sealNeonHealthQuery() });
    } catch (error) {
      next(error);
    }
  });

  routes.get('/public/exchange-rate', async (_req, res) => {
    res.json({
      ngnPerUsd: getConfiguredNgnPerUsd(),
      source: EXCHANGE_RATE_CONFIG.source,
    });
  });

  // ==========================================
  // AUTHENTICATION & ROLE ONBOARDING
  // ==========================================

  const registerSchema = z.object({
    firstName: z.string().trim().min(2).max(60).optional(),
    lastName: z.string().trim().min(1).max(60).optional(),
    fullName: z.string().trim().min(2).max(120).optional(),
    email: z.string().trim().email().max(120),
    phone: z.string().trim().min(7).max(24),
    password: z.string().min(8).max(128),
    role: z.enum(['seeker', 'owner', 'estate_agent', 'developer', 'vendor', 'agency']), // Public registration NEVER permits 'admin'
    businessName: z.string().trim().max(120).optional(),
    representativeRole: z.string().trim().max(80).optional(),
    address: z.string().trim().max(200).optional(),
    city: z.string().trim().max(80).optional(),
    state: z.string().trim().max(80).optional(),
    country: z.string().trim().max(80).optional(),
  });

  routes.post('/auth/register', async (req, res) => {
    const parsed = registerSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: parsed.error.issues[0]?.message || 'Invalid registration data.' });
      return;
    }

    const data = parsed.data;
    const parts = (data.fullName || '').trim().split(/\s+/).filter(Boolean);
    const firstName = data.firstName?.trim() || parts[0] || '';
    const lastName = data.lastName?.trim() || (parts.length > 1 ? parts.slice(1).join(' ') : firstName);
    if (!firstName || firstName.length < 2) {
      res.status(400).json({ error: 'Please provide your full name.' });
      return;
    }

    const normalizedEmail = data.email.toLowerCase();
    const existing = await db.prepare('SELECT id FROM users WHERE email = ?').get(normalizedEmail);
    if (existing) {
      res.status(409).json({ error: 'An account with this email already exists.' });
      return;
    }

    const userId = `usr_${crypto.randomUUID().slice(0, 12)}`;
    const now = new Date().toISOString();
    const otp = String(crypto.randomInt(100000, 999999));
    const otpExpires = new Date(Date.now() + 15 * 60 * 1000).toISOString();
    const isVendorAccount = VENDOR_ROLES.includes(data.role);
    const rawToken = generateToken();
    const sessionExpires = new Date(Date.now() + 7 * 24 * 60 * 60 * 1000).toISOString();
    const registered = await db.transaction(async () => {
      const insertedUser = await db.prepare(
        `INSERT INTO users (id, email, password_hash, first_name, last_name, phone, role, status, email_verified, otp_code_hash, otp_expires_at, created_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, 'active', 0, ?, ?, ?)
         ON CONFLICT (email) DO NOTHING`
      ).run(userId, normalizedEmail, hashPassword(data.password), firstName, lastName, data.phone, data.role, hashToken(otp), otpExpires, now);
      if (!insertedUser.changes) return false;

      if (isVendorAccount) {
        const defaultSuffix =
          data.role === 'estate_agent' || data.role === 'agency'
            ? ' Realty'
            : data.role === 'developer'
              ? ' Developments'
              : ' Properties';
        const bizName = data.businessName?.trim() || `${firstName} ${lastName}${defaultSuffix}`;
        const baseSlug = sanitizeSlug(bizName) || userId;
        const slug = `${baseSlug}-${crypto.randomBytes(2).toString('hex')}`;
        const vendorId = `vnd_${crypto.randomUUID().slice(0, 10)}`;
        const repRole =
          data.representativeRole ||
          (data.role === 'estate_agent' || data.role === 'agency'
            ? 'Estate Agent / Principal Broker'
            : data.role === 'developer'
              ? 'Property Developer'
              : 'Property Owner');

        await db.prepare(
          `INSERT INTO vendor_profiles (
            id, user_id, entity_type, business_name, slug, representative_name, representative_role,
            business_email, business_phone,
            address, city, state, country, bio,
            verification_status, verification_provider, identity_status, company_locked,
            website_status, website_url, onboarding_step, onboarding_completed, member_since, created_at
          ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'not_started', 'manual_review', 'not_started', 0, 'not_requested', '', 1, 0, ?, ?)`
        ).run(
          vendorId,
          userId,
          data.role,
          bizName,
          slug,
          `${firstName} ${lastName}`,
          repRole,
          normalizedEmail,
          data.phone,
          data.address || '',
          data.city || 'Lagos',
          data.state || 'Lagos',
          data.country || 'Nigeria',
          `${bizName} — Registered on TREMP.`,
          String(new Date().getFullYear()),
          now
        );
      }

      await db.prepare('INSERT INTO sessions (token_hash, user_id, expires_at, created_at) VALUES (?, ?, ?, ?)').run(
        hashToken(rawToken),
        userId,
        sessionExpires,
        now
      );
      await createNotification(
        userId,
        'Welcome to TREMP',
        data.role === 'seeker'
          ? 'Your Property Seeker account is ready. Save listings and send enquiries.'
          : 'Complete your vendor onboarding, select a package (Basic is free), and start listing properties.',
        data.role === 'seeker' ? '/seeker' : '/vendor/onboarding'
      );
      return true;
    });

    if (!registered) {
      res.status(409).json({ error: 'An account with this email already exists.' });
      return;
    }

    setSessionCookie(req, res, rawToken);
    const createdVendor = isVendorAccount ? await getVendorByUserId(userId) : undefined;

    res.status(201).json({
      token: rawToken,
      user: {
        id: userId,
        email: normalizedEmail,
        firstName,
        lastName,
        phone: data.phone,
        role: data.role,
        status: 'active',
        emailVerified: false,
        createdAt: now,
      },
      vendorProfile: createdVendor ? mapVendorRow(createdVendor) : null,
      savedIds: [],
    });
  });

  routes.post('/auth/verify-otp', requireAuth, async (req: AuthedRequest, res) => {
    const otpSchema = z.object({ otp: z.string().trim().length(6) });
    const parsed = otpSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: 'Enter the 6-digit verification code.' });
      return;
    }
    const row = await db.prepare('SELECT otp_code_hash, otp_expires_at FROM users WHERE id = ?').get(req.user!.id) as
      | { otp_code_hash: string; otp_expires_at: string }
      | undefined;

    if (!row || !row.otp_code_hash) {
      res.status(400).json({ error: 'No pending OTP verification found.' });
      return;
    }
    if (new Date(row.otp_expires_at).getTime() < Date.now()) {
      res.status(400).json({ error: 'OTP expired. Request a new code.' });
      return;
    }
    if (hashToken(parsed.data.otp) !== row.otp_code_hash) {
      res.status(400).json({ error: 'Invalid OTP verification code.' });
      return;
    }

    await db.prepare('UPDATE users SET email_verified = 1, otp_code_hash = ?, otp_expires_at = ? WHERE id = ?').run('', '', req.user!.id);
    res.json({ verified: true });
  });

  routes.post('/auth/resend-otp', requireAuth, async (req: AuthedRequest, res) => {
    const otp = String(crypto.randomInt(100000, 999999));
    const otpExpires = new Date(Date.now() + 15 * 60 * 1000).toISOString();
    await db.prepare('UPDATE users SET otp_code_hash = ?, otp_expires_at = ? WHERE id = ?').run(hashToken(otp), otpExpires, req.user!.id);
    res.json({ sent: true, sandboxOtpPreview: otp });
  });

  routes.post('/auth/login', async (req, res) => {
    const schema = z.object({
      email: z.string().trim().email(),
      password: z.string().min(1),
      rememberMe: z.boolean().optional(),
    });
    const parsed = schema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: 'Valid email and password are required.' });
      return;
    }

    const row = await db.prepare('SELECT * FROM users WHERE email = ?').get(parsed.data.email.toLowerCase()) as
      | Record<string, unknown>
      | undefined;
    if (!row || !verifyPassword(parsed.data.password, String(row.password_hash))) {
      res.status(401).json({ error: 'Invalid email or password.' });
      return;
    }
    if (row.status === 'suspended') {
      res.status(403).json({ error: 'Account suspended. Contact TREMP support using the Help & Support form.' });
      return;
    }

    const rawToken = generateToken();
    const now = new Date().toISOString();
    const ttlDays = parsed.data.rememberMe ? 30 : 1;
    const expires = new Date(Date.now() + ttlDays * 24 * 60 * 60 * 1000).toISOString();
    await db.prepare('INSERT INTO sessions (token_hash, user_id, expires_at, created_at) VALUES (?, ?, ?, ?)').run(
      hashToken(rawToken),
      String(row.id),
      expires,
      now
    );

    setSessionCookie(req, res, rawToken);

    res.json({
      token: rawToken,
      user: {
        id: String(row.id),
        email: String(row.email),
        firstName: String(row.first_name),
        lastName: String(row.last_name),
        phone: String(row.phone),
        role: String(row.role),
        status: String(row.status),
        emailVerified: Boolean(row.email_verified),
        avatarUrl: String(row.avatar_url || ''),
        onboardingStep: Number(row.onboarding_step || 1),
        onboardingCompleted: Boolean(row.onboarding_completed),
        createdAt: String(row.created_at),
      },
    });
  });

  routes.post('/auth/logout', async (req: AuthedRequest, res) => {
    const extracted = getSessionToken(req);
    if (extracted) {
      await db.prepare('DELETE FROM sessions WHERE token_hash = ?').run(hashToken(extracted.token));
    }
    clearSessionCookie(req, res);
    res.json({ ok: true });
  });

  routes.post('/auth/forgot-password', async (req, res) => {
    const schema = z.object({ email: z.string().trim().email() });
    const parsed = schema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: 'Enter a valid email address.' });
      return;
    }
    const neutralMessage = 'If an account matches that email, a password reset instruction has been prepared.';
    const row = await db.prepare('SELECT id FROM users WHERE email = ?').get(parsed.data.email.toLowerCase()) as
      | { id: string }
      | undefined;
    if (!row) {
      res.json({ sent: true, message: neutralMessage });
      return;
    }
    const rawResetToken = crypto.randomBytes(24).toString('hex');
    const now = new Date().toISOString();
    const expires = new Date(Date.now() + 30 * 60 * 1000).toISOString();
    await db.transaction(async () => {
      await db.prepare('DELETE FROM password_reset_tokens WHERE user_id = ?').run(row.id);
      await db.prepare(
        'INSERT INTO password_reset_tokens (token_hash, user_id, expires_at, used_at, created_at) VALUES (?, ?, ?, NULL, ?)'
      ).run(hashToken(rawResetToken), row.id, expires, now);
    });

    // Outbound email is not connected in this environment; expose reset token only under explicit dev flag
    const allowDevReset = process.env.NODE_ENV !== 'production' || process.env.ALLOW_DEV_PASSWORD_RESET === 'true';
    res.json({
      sent: true,
      message: neutralMessage,
      ...(allowDevReset
        ? {
            devMode: true,
            devResetToken: rawResetToken,
            expiresAt: expires,
          }
        : {}),
    });
  });

  routes.post('/auth/reset-password', async (req, res) => {
    const tokenSchema = z.object({
      token: z.string().trim().min(16).max(160),
      newPassword: z.string().min(8).max(128),
    });
    const parsedToken = tokenSchema.safeParse(req.body);
    if (parsedToken.success) {
      const tokenHash = hashToken(parsedToken.data.token);
      const row = await db
        .prepare('SELECT user_id, expires_at, used_at FROM password_reset_tokens WHERE token_hash = ?')
        .get(tokenHash) as { user_id: string; expires_at: string; used_at: string | null } | undefined;

      if (!row || row.used_at || new Date(row.expires_at).getTime() < Date.now()) {
        res.status(400).json({ error: 'Invalid or expired password reset token.' });
        return;
      }

      const now = new Date().toISOString();
      await db.transaction(async () => {
        await db.prepare('UPDATE users SET password_hash = ? WHERE id = ?').run(
          hashPassword(parsedToken.data.newPassword),
          row.user_id
        );
        await db.prepare('UPDATE password_reset_tokens SET used_at = ? WHERE token_hash = ?').run(now, tokenHash);
        await db.prepare('DELETE FROM sessions WHERE user_id = ?').run(row.user_id);
        await createNotification(row.user_id, 'Password Changed', 'Your account password was reset successfully.', '/login');
      });
      res.json({ reset: true });
      return;
    }

    res.status(400).json({ error: 'Valid reset token and new password (minimum 8 characters) are required.' });
  });

  routes.post('/auth/change-password', requireAuth, async (req: AuthedRequest, res) => {
    const schema = z.object({
      currentPassword: z.string().min(1),
      newPassword: z.string().min(8).max(128),
    });
    const parsed = schema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: 'Current password and new password (minimum 8 characters) are required.' });
      return;
    }
    const row = await db.prepare('SELECT password_hash FROM users WHERE id = ?').get(req.user!.id) as
      | { password_hash: string }
      | undefined;
    if (!row || !verifyPassword(parsed.data.currentPassword, row.password_hash)) {
      res.status(400).json({ error: 'Your current password is incorrect.' });
      return;
    }
    await db.transaction(async () => {
      await db.prepare('UPDATE users SET password_hash = ? WHERE id = ?').run(
        hashPassword(parsed.data.newPassword),
        req.user!.id
      );
      await createNotification(
        req.user!.id,
        'Password Updated',
        'Your TREMP account password was updated successfully.',
        '/account/profile'
      );
    });
    res.json({ updated: true });
  });

  routes.patch('/auth/account-type', requireAuth, async (req: AuthedRequest, res) => {
    const schema = z.object({
      role: z.enum(['seeker', 'owner', 'estate_agent', 'developer']),
    });
    const parsed = schema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: 'Select a valid account type.' });
      return;
    }
    const nextRole = parsed.data.role;
    const existingVendor = await getVendorByUserId(req.user!.id);
    if (
      existingVendor &&
      (Boolean(existingVendor.company_locked) || isVerifiedStatus(existingVendor.verification_status)) &&
      (nextRole === 'seeker' || nextRole === 'owner')
    ) {
      res.status(403).json({
        error: 'Verified company accounts cannot switch back to Property Seeker or Owner directly. Contact Support for assistance.',
      });
      return;
    }

    await db.transaction(async () => {
      await db.prepare('UPDATE users SET role = ? WHERE id = ?').run(nextRole, req.user!.id);

      if (nextRole !== 'seeker') {
        if (existingVendor) {
          await db.prepare('UPDATE vendor_profiles SET entity_type = ? WHERE user_id = ?').run(nextRole, req.user!.id);
        } else {
          const now = new Date().toISOString();
          const suffix = nextRole === 'estate_agent' ? ' Realty' : nextRole === 'developer' ? ' Developments' : ' Properties';
          const bizName = `${req.user!.firstName} ${req.user!.lastName}${suffix}`.trim();
          const slug = `${sanitizeSlug(bizName) || req.user!.id}-${crypto.randomBytes(2).toString('hex')}`;
          const vendorId = `vnd_${crypto.randomUUID().slice(0, 10)}`;
          const repRole = nextRole === 'estate_agent' ? 'Estate Agent / Principal Broker' : nextRole === 'developer' ? 'Property Developer' : 'Property Owner';
          await db.prepare(
            `INSERT INTO vendor_profiles (
              id, user_id, entity_type, business_name, slug, representative_name, representative_role,
              business_email, business_phone, address, city, state, country, bio,
              verification_status, verification_provider, identity_status, company_locked,
              website_status, website_url, onboarding_step, onboarding_completed, member_since, created_at
            ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, '', '', '', 'Nigeria', ?, 'not_started', 'manual_review', 'not_started', 0, 'not_requested', '', 2, 0, ?, ?)`
          ).run(
            vendorId,
            req.user!.id,
            nextRole,
            bizName,
            slug,
            `${req.user!.firstName} ${req.user!.lastName}`.trim(),
            repRole,
            req.user!.email,
            req.user!.phone,
            `${bizName} — Registered on TREMP.`,
            String(new Date().getFullYear()),
            now
          );
        }
      }

      const labelMap: Record<string, string> = {
        seeker: 'Property Seeker',
        owner: 'Owner',
        estate_agent: 'Estate Agent',
        developer: 'Developer',
      };
      await createNotification(
        req.user!.id,
        'Account Type Updated',
        `Your account is now set to ${labelMap[nextRole]}. Your saved data and history have been preserved.`,
        nextRole === 'seeker' ? '/seeker' : '/vendor'
      );
    });
    const updatedVendor = await getVendorByUserId(req.user!.id);
    res.json({ updated: true, role: nextRole, vendorProfile: updatedVendor ? mapVendorRow(updatedVendor) : null });
  });

  // Admin status & first-run claim / passcode authentication
  routes.get('/auth/admin-status', async (_req, res) => {
    const envPass = getAdminPasscodeFromEnv();
    const bootstrapRow = await db.prepare('SELECT id FROM admin_bootstrap LIMIT 1').get() as { id: string } | undefined;
    res.json({
      envConfigured: Boolean(envPass),
      claimed: Boolean(bootstrapRow),
    });
  });

  routes.post('/auth/admin-access', async (req, res) => {
    const schema = z.object({
      email: z.string().trim().email().default('admin@trem.ng'),
      passcode: z.string().min(8).max(128),
      firstName: z.string().trim().min(2).max(50).optional(),
      lastName: z.string().trim().min(2).max(50).optional(),
    });
    const parsed = schema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: 'Valid admin email and passcode (min 8 characters) required.' });
      return;
    }

    const envPass = getAdminPasscodeFromEnv();
    const now = new Date().toISOString();
    const result = await db.transaction(async () => {
      await db.query('SELECT pg_advisory_xact_lock($1)', [724523019]);
      const bootstrapRow = await db.prepare('SELECT * FROM admin_bootstrap LIMIT 1').get() as
        | { id: string; passcode_hash: string; claimed_by_user_id: string }
        | undefined;
      let adminUserId = '';

      if (envPass) {
        const envBuf = Buffer.from(envPass, 'utf8');
        const reqBuf = Buffer.from(parsed.data.passcode, 'utf8');
        if (envBuf.length !== reqBuf.length || !crypto.timingSafeEqual(envBuf, reqBuf)) {
          return { error: 'Invalid administrator passcode.' };
        }
        const existingAdmin = await db.prepare("SELECT id FROM users WHERE role = 'admin' LIMIT 1").get() as
          | { id: string }
          | undefined;
        if (existingAdmin) {
          adminUserId = existingAdmin.id;
        } else {
          adminUserId = `usr_admin_${crypto.randomUUID().slice(0, 8)}`;
          await db.prepare(
            `INSERT INTO users (id, email, password_hash, first_name, last_name, phone, role, status, email_verified, created_at)
             VALUES (?, ?, ?, ?, ?, '+2348008736732', 'admin', 'active', 1, ?)`
          ).run(
            adminUserId,
            parsed.data.email.toLowerCase(),
            hashPassword(crypto.randomBytes(24).toString('hex')),
            parsed.data.firstName || 'TREMP',
            parsed.data.lastName || 'Administrator',
            now
          );
        }
      } else if (!bootstrapRow) {
        adminUserId = `usr_admin_${crypto.randomUUID().slice(0, 8)}`;
        const passHash = hashPassword(parsed.data.passcode);
        await db.prepare(
          `INSERT INTO users (id, email, password_hash, first_name, last_name, phone, role, status, email_verified, created_at)
           VALUES (?, ?, ?, ?, ?, '+2348008736732', 'admin', 'active', 1, ?)`
        ).run(
          adminUserId,
          parsed.data.email.toLowerCase(),
          passHash,
          parsed.data.firstName || 'TREMP',
          parsed.data.lastName || 'Administrator',
          now
        );
        await db.prepare('INSERT INTO admin_bootstrap (id, passcode_hash, claimed_by_user_id, created_at) VALUES (?, ?, ?, ?)').run(
          'primary',
          passHash,
          adminUserId,
          now
        );
        await writeAuditLog(adminUserId, 'admin', 'ADMIN_BOOTSTRAP_CLAIMED', 'admin_bootstrap', 'primary', 'Initial administrator console claimed');
      } else {
        if (!verifyPassword(parsed.data.passcode, bootstrapRow.passcode_hash)) {
          return { error: 'Invalid administrator passcode.' };
        }
        adminUserId = bootstrapRow.claimed_by_user_id;
      }

      const adminRow = await db.prepare('SELECT * FROM users WHERE id = ?').get(adminUserId) as Record<string, unknown> | undefined;
      if (!adminRow) throw new Error('Administrator user record is missing.');
      const rawToken = generateToken();
      const expires = new Date(Date.now() + 7 * 24 * 60 * 60 * 1000).toISOString();
      await db.prepare('INSERT INTO sessions (token_hash, user_id, expires_at, created_at) VALUES (?, ?, ?, ?)').run(
        hashToken(rawToken),
        adminUserId,
        expires,
        now
      );
      return { adminRow, rawToken };
    });

    if ('error' in result) {
      res.status(401).json({ error: result.error });
      return;
    }

    setSessionCookie(req, res, result.rawToken);

    res.json({
      token: result.rawToken,
      user: {
        id: String(result.adminRow.id),
        email: String(result.adminRow.email),
        firstName: String(result.adminRow.first_name),
        lastName: String(result.adminRow.last_name),
        phone: String(result.adminRow.phone),
        role: 'admin',
        status: String(result.adminRow.status),
        emailVerified: true,
        createdAt: String(result.adminRow.created_at),
      },
    });
  });

  routes.get('/auth/me', requireAuth, async (req: AuthedRequest, res) => {
    const user = req.user!;
    const vendorRow = await getVendorByUserId(user.id);
    const subscription = vendorRow ? await getActiveSubscription(String(vendorRow.id)) : null;
    const unreadRow = await db
      .prepare('SELECT COUNT(*)::INTEGER as count FROM notifications WHERE user_id = ? AND is_read = 0')
      .get(user.id) as { count: number };

    const savedRows = await db
      .prepare('SELECT property_id FROM saved_properties WHERE user_id = ?')
      .all(user.id) as Array<{ property_id: string }>;

    res.json({
      user,
      vendorProfile: vendorRow ? mapVendorRow(vendorRow) : null,
      subscription,
      unreadNotifications: unreadRow.count,
      savedIds: savedRows.map((s) => String(s.property_id)),
    });
  });

  routes.patch('/auth/profile', requireAuth, async (req: AuthedRequest, res) => {
    const schema = z.object({
      firstName: z.string().trim().min(2).max(60).optional(),
      lastName: z.string().trim().min(1).max(60).optional(),
      phone: z.string().trim().min(7).max(24).optional(),
      avatarUrl: z.string().max(1_500_000).optional(),
      onboardingStep: z.number().int().min(1).max(7).optional(),
      onboardingCompleted: z.boolean().optional(),
    });
    const parsed = schema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: 'Valid profile details required.' });
      return;
    }
    const d = parsed.data;
    await db.prepare(
      `UPDATE users SET
        first_name = COALESCE(?, first_name),
        last_name = COALESCE(?, last_name),
        phone = COALESCE(?, phone),
        avatar_url = COALESCE(?, avatar_url),
        onboarding_step = COALESCE(?, onboarding_step),
        onboarding_completed = COALESCE(?, onboarding_completed)
       WHERE id = ?`
    ).run(
      d.firstName ?? null,
      d.lastName ?? null,
      d.phone ?? null,
      d.avatarUrl ?? null,
      d.onboardingStep ?? null,
      d.onboardingCompleted !== undefined ? (d.onboardingCompleted ? 1 : 0) : null,
      req.user!.id
    );
    const updatedRow = await db.prepare('SELECT * FROM users WHERE id = ?').get(req.user!.id) as Record<string, unknown>;
    res.json({
      updated: true,
      user: {
        id: String(updatedRow.id),
        email: String(updatedRow.email),
        firstName: String(updatedRow.first_name),
        lastName: String(updatedRow.last_name),
        phone: String(updatedRow.phone),
        role: String(updatedRow.role),
        status: String(updatedRow.status),
        emailVerified: Boolean(updatedRow.email_verified),
        avatarUrl: String(updatedRow.avatar_url || ''),
        onboardingStep: Number(updatedRow.onboarding_step || 1),
        onboardingCompleted: Boolean(updatedRow.onboarding_completed),
        createdAt: String(updatedRow.created_at),
      },
    });
  });

  // ==========================================
  // PUBLIC MARKETPLACE & DISCOVERY
  // ==========================================

  routes.get('/public/properties', async (req, res) => {
    const q = String(req.query.q || '').trim().toLowerCase();
    const category = String(req.query.category || 'all').trim();
    const purpose = String(req.query.purpose || 'all').trim();
    const state = String(req.query.state || '').trim();
    const titleDoc = String(req.query.titleDoc || '').trim();
    const beds = Number(req.query.beds || 0);
    const guests = Number(req.query.guests || 0);
    const minPrice = Number(req.query.minPrice || 0);
    const maxPrice = Number(req.query.maxPrice || 0);
    const verifiedOnly = req.query.verifiedOnly === 'true';
    const sort = String(req.query.sort || 'featured');
    const page = Math.max(1, Number(req.query.page || 1));
    const limit = Math.min(24, Math.max(1, Number(req.query.limit || 9)));

    const where: string[] = ["p.status = 'published'"];
    const params: (string | number)[] = [];

    if (q) {
      where.push(
        '(LOWER(p.title) LIKE ? OR LOWER(p.address) LIKE ? OR LOWER(p.corridor) LIKE ? OR LOWER(p.city) LIKE ? OR LOWER(p.state) LIKE ? OR LOWER(p.country) LIKE ? OR LOWER(p.ref_code) LIKE ?)'
      );
      const pattern = `%${q}%`;
      params.push(pattern, pattern, pattern, pattern, pattern, pattern, pattern);
    }
    if (category && category !== 'all') {
      where.push('p.category = ?');
      params.push(category);
    }
    if (purpose && purpose !== 'all') {
      where.push('p.purpose = ?');
      params.push(purpose);
    }
    if (state && state !== 'all') {
      where.push('LOWER(p.state) LIKE ?');
      params.push(`%${state.toLowerCase()}%`);
    }
    if (titleDoc && titleDoc !== 'all') {
      where.push('LOWER(p.title_doc_type) LIKE ?');
      params.push(`%${titleDoc.toLowerCase()}%`);
    }
    if (beds > 0) {
      where.push('p.bedrooms >= ?');
      params.push(beds);
    }
    if (guests > 0) {
      where.push("COALESCE((p.shortlet_details_json::jsonb ->> 'maxGuests')::INTEGER, 0) >= ?");
      params.push(guests);
    }
    if (minPrice > 0) {
      where.push('p.price_ngn >= ?');
      params.push(minPrice);
    }
    if (maxPrice > 0) {
      where.push('p.price_ngn <= ?');
      params.push(maxPrice);
    }
    if (verifiedOnly) {
      where.push("v.verification_status IN ('verified', 'approved')");
    }

    const whereSql = where.join(' AND ');
    let orderSql = 'p.is_promoted DESC, p.is_featured DESC, p.created_at DESC';
    if (sort === 'price_asc') orderSql = 'p.price_ngn ASC';
    if (sort === 'price_desc') orderSql = 'p.price_ngn DESC';
    if (sort === 'newest') orderSql = 'p.created_at DESC';

    const countRow = await db
      .prepare(
        `SELECT COUNT(*)::INTEGER as total
         FROM properties p
         JOIN vendor_profiles v ON v.id = p.vendor_id
         WHERE ${whereSql}`
      )
      .get(...params) as { total: number };

    const offset = (page - 1) * limit;
    const rows = await db
      .prepare(
        `SELECT p.*, v.business_name as vendor_name, v.slug as vendor_slug, v.entity_type as vendor_entity_type,
                v.verification_status as vendor_verification_status, v.rating as vendor_rating,
                u.phone as vendor_phone
         FROM properties p
         JOIN vendor_profiles v ON v.id = p.vendor_id
         JOIN users u ON u.id = v.user_id
         WHERE ${whereSql}
         ORDER BY ${orderSql}
         LIMIT ? OFFSET ?`
      )
      .all(...params, limit, offset) as Record<string, unknown>[];

    const categoryCounts = await db
      .prepare(
        `SELECT category, COUNT(*)::INTEGER as count
         FROM properties WHERE status = 'published'
         GROUP BY category`
      )
      .all() as { category: string; count: number }[];

    const purposeCounts = await db
      .prepare(
        `SELECT purpose, COUNT(*)::INTEGER as count
         FROM properties WHERE status = 'published'
         GROUP BY purpose`
      )
      .all() as { purpose: string; count: number }[];

    const categoryCountMap: Record<string, number> = {
      residential: 0,
      commercial: 0,
      land_banking: 0,
      buy_build: 0,
    };
    for (const c of categoryCounts) {
      categoryCountMap[c.category] = c.count;
    }

    const purposeCountMap: Record<string, number> = {
      buy: 0,
      rent: 0,
      shortlet: 0,
      lease: 0,
      land_banking: 0,
      buy_build: 0,
      jv: 0,
    };
    for (const p of purposeCounts) {
      purposeCountMap[p.purpose] = p.count;
    }

    res.json({
      items: rows.map(mapPropertyRow),
      total: countRow.total,
      page,
      totalPages: Math.max(1, Math.ceil(countRow.total / limit)),
      categoryCounts: categoryCountMap,
      purposeCounts: purposeCountMap,
    });
  });

  routes.get('/public/properties/:idOrRef', async (req: AuthedRequest, res) => {
    const key = req.params.idOrRef;
    const row = await db
      .prepare(
        `SELECT p.*, v.user_id as vendor_user_id, v.business_name as vendor_name, v.slug as vendor_slug,
                v.entity_type as vendor_entity_type,
                v.verification_status as vendor_verification_status, v.rating as vendor_rating,
                v.rc_number as vendor_rc, v.member_since as vendor_member_since,
                v.avg_response_time as vendor_response_time, v.logo_url as vendor_logo,
                v.website_status as vendor_website_status, v.website_url as vendor_website_url,
                u.phone as vendor_phone
         FROM properties p
         JOIN vendor_profiles v ON v.id = p.vendor_id
         JOIN users u ON u.id = v.user_id
         WHERE p.id = ? OR p.ref_code = ? OR p.slug = ?`
      )
      .get(key, key, key) as Record<string, unknown> | undefined;

    if (!row) {
      res.status(404).json({ error: 'Property listing not found.' });
      return;
    }

    if (row.status !== 'published') {
      const authed = await resolveUser(req);
      const isOwner = authed && String(row.vendor_user_id) === authed.id;
      const isAdmin = authed && authed.role === 'admin';
      if (!isOwner && !isAdmin) {
        res.status(404).json({ error: 'Property listing not found.' });
        return;
      }
    }

    if (row.status === 'published') {
      await db.prepare('UPDATE properties SET views_count = views_count + 1 WHERE id = ?').run(String(row.id));
    }

    const similarRows = await db
      .prepare(
        `SELECT p.*, v.business_name as vendor_name, v.slug as vendor_slug, v.entity_type as vendor_entity_type,
                v.verification_status as vendor_verification_status, v.rating as vendor_rating,
                u.phone as vendor_phone
         FROM properties p
         JOIN vendor_profiles v ON v.id = p.vendor_id
         JOIN users u ON u.id = v.user_id
         WHERE p.status = 'published' AND p.id != ? AND (p.category = ? OR p.state = ?)
         ORDER BY p.is_promoted DESC, p.created_at DESC
         LIMIT 3`
      )
      .all(String(row.id), String(row.category), String(row.state)) as Record<string, unknown>[];

    const listingCount = await db
      .prepare("SELECT COUNT(*)::INTEGER as count FROM properties WHERE vendor_id = ? AND status = 'published'")
      .get(String(row.vendor_id)) as { count: number };

    res.json({
      property: mapPropertyRow(row),
      vendor: {
        id: String(row.vendor_id),
        entityType: String(row.vendor_entity_type || ''),
        businessName: String(row.vendor_name),
        slug: String(row.vendor_slug),
        verified: isVerifiedStatus(row.vendor_verification_status),
        verificationStatus: normalizeVerificationStatus(row.vendor_verification_status),
        rcNumber: String(row.vendor_rc || ''),
        memberSince: String(row.vendor_member_since || '2021'),
        avgResponseTime: String(row.vendor_response_time || '< 1 hr'),
        logoUrl: String(row.vendor_logo || ''),
        websiteStatus: String(row.vendor_website_status || 'not_requested'),
        websiteUrl: row.vendor_website_status === 'provisioned' ? String(row.vendor_website_url || '') : '',
        phone: String(row.vendor_phone || ''),
        activeListings: listingCount.count,
      },
      similar: similarRows.map(mapPropertyRow),
    });
  });

  routes.get('/public/agencies', async (_req, res) => {
    const rows = await db
      .prepare(
        `SELECT v.*, u.phone,
                (SELECT COUNT(*)::INTEGER FROM properties p WHERE p.vendor_id = v.id AND p.status = 'published') as active_listings
         FROM vendor_profiles v
         JOIN users u ON u.id = v.user_id
         ORDER BY v.verification_status IN ('verified', 'approved') DESC, v.rating DESC`
      )
      .all() as Record<string, unknown>[];

    res.json({
      agencies: rows.map((r) => ({
        id: String(r.id),
        entityType: String(r.entity_type),
        businessName: String(r.business_name),
        slug: String(r.slug),
        city: String(r.city || ''),
        state: String(r.state || ''),
        country: String(r.country || 'Nigeria'),
        rcNumber: String(r.rc_number || ''),
        verificationStatus: normalizeVerificationStatus(r.verification_status),
        logoUrl: String(r.logo_url || ''),
        websiteStatus: String(r.website_status || 'not_requested'),
        websiteUrl: r.website_status === 'provisioned' ? String(r.website_url || '') : '',
        rating: Number(r.rating),
        reviewCount: Number(r.review_count),
        activeListings: Number(r.active_listings || 0),
      })),
    });
  });

  routes.get('/public/agencies/:slug', async (req, res) => {
    const vendor = await db
      .prepare(
        `SELECT v.*, u.phone, u.email
         FROM vendor_profiles v
         JOIN users u ON u.id = v.user_id
         WHERE v.slug = ? OR v.id = ?`
      )
      .get(req.params.slug, req.params.slug) as Record<string, unknown> | undefined;

    if (!vendor) {
      res.status(404).json({ error: 'Agency or vendor profile not found.' });
      return;
    }

    const properties = await db
      .prepare(
        `SELECT p.*, v.business_name as vendor_name, v.slug as vendor_slug, v.entity_type as vendor_entity_type,
                v.verification_status as vendor_verification_status, v.rating as vendor_rating,
                u.phone as vendor_phone
         FROM properties p
         JOIN vendor_profiles v ON v.id = p.vendor_id
         JOIN users u ON u.id = v.user_id
         WHERE p.vendor_id = ? AND p.status = 'published'
         ORDER BY p.is_promoted DESC, p.created_at DESC`
      )
      .all(String(vendor.id)) as Record<string, unknown>[];

    const team = await db
      .prepare('SELECT * FROM agency_team_members WHERE vendor_id = ?')
      .all(String(vendor.id)) as Record<string, unknown>[];

    res.json({
      agency: {
        id: String(vendor.id),
        entityType: String(vendor.entity_type),
        businessName: String(vendor.business_name),
        slug: String(vendor.slug),
        representativeName: String(vendor.representative_name),
        representativeRole: String(vendor.representative_role),
        rcNumber: String(vendor.rc_number || ''),
        scumlNumber: String(vendor.scuml_number || ''),
        redanNumber: String(vendor.redan_number || ''),
        lasreraLicense: String(vendor.lasrera_license || ''),
        address: String(vendor.address || ''),
        abujaAddress: String(vendor.abuja_address || ''),
        city: String(vendor.city || ''),
        state: String(vendor.state || ''),
        country: String(vendor.country || 'Nigeria'),
        bio: String(vendor.bio || ''),
        logoUrl: String(vendor.logo_url || ''),
        verificationStatus: normalizeVerificationStatus(vendor.verification_status),
        websiteStatus: String(vendor.website_status || 'not_requested'),
        websiteUrl: vendor.website_status === 'provisioned' ? String(vendor.website_url || '') : '',
        avgResponseTime: String(vendor.avg_response_time || '< 1 hr'),
        memberSince: String(vendor.member_since || '2021'),
        rating: Number(vendor.rating || 4.8),
        reviewCount: Number(vendor.review_count || 0),
        phone: String(vendor.business_phone || vendor.phone || ''),
        email: String(vendor.business_email || vendor.email || ''),
      },
      team: team.map((t) => ({
        id: String(t.id),
        vendorId: String(t.vendor_id),
        fullName: String(t.full_name),
        title: String(t.title),
        credentials: String(t.credentials || ''),
        bio: String(t.bio || ''),
        avatarUrl: String(t.avatar_url || ''),
        phone: String(t.phone || ''),
        email: String(t.email || ''),
      })),
      properties: properties.map(mapPropertyRow),
    });
  });

  routes.post('/public/enquiries', async (req: AuthedRequest, res) => {
    const schema = z.object({
      propertyId: z.string().trim().optional().nullable(),
      vendorId: z.string().trim().min(1),
      fullName: z.string().trim().min(2).max(100),
      email: z.string().trim().email().max(120),
      phone: z.string().trim().min(7).max(30),
      enquiryType: z.enum(['formal', 'inspection', 'whatsapp_intent']).default('formal'),
      inspectionDate: z.string().trim().max(40).optional(),
      inspectionSession: z.string().trim().max(60).optional(),
      tourPreference: z.string().trim().max(60).optional(),
      purpose: z.string().trim().max(80).optional(),
      message: z.string().trim().max(2000).optional(),
      budgetNote: z.string().trim().max(100).optional(),
    });
    const parsed = schema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: parsed.error.issues[0]?.message || 'Invalid enquiry submission.' });
      return;
    }

    const data = parsed.data;
    const vendorRow = await db.prepare('SELECT id, user_id, business_name FROM vendor_profiles WHERE id = ?').get(data.vendorId) as
      | { id: string; user_id: string; business_name: string }
      | undefined;
    if (!vendorRow) {
      res.status(404).json({ error: 'Target vendor or agency not found.' });
      return;
    }
    if (data.propertyId) {
      const property = await db
        .prepare("SELECT id FROM properties WHERE id = ? AND vendor_id = ? AND status = 'published'")
        .get(data.propertyId, data.vendorId);
      if (!property) {
        res.status(404).json({ error: 'Published property not found for this vendor.' });
        return;
      }
    }

    const authed = await resolveUser(req);
    const id = `enq_${crypto.randomUUID().slice(0, 10)}`;
    const now = new Date().toISOString();

    await db.transaction(async () => {
      await db.prepare(
        `INSERT INTO enquiries (
          id, property_id, vendor_id, seeker_id, full_name, email, phone,
          enquiry_type, inspection_date, inspection_session, tour_preference, purpose, message, budget_note, status, created_at
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'new', ?)`
      ).run(
        id,
        data.propertyId || null,
        data.vendorId,
        authed?.id || null,
        data.fullName,
        data.email.toLowerCase(),
        data.phone,
        data.enquiryType,
        data.inspectionDate || '',
        data.inspectionSession || '',
        data.tourPreference || '',
        data.purpose || 'Purchase / Acquire',
        data.message || '',
        data.budgetNote || '',
        now
      );

      await createNotification(
        vendorRow.user_id,
        `New ${data.enquiryType === 'inspection' ? 'Inspection Booking' : 'Buyer Inquiry'}`,
        `${data.fullName} submitted an enquiry (${data.phone}).`,
        '/vendor/leads'
      );
    });

    res.status(201).json({ id, status: 'new', createdAt: now });
  });

  routes.post('/public/newsletter', async (req, res) => {
    const schema = z.object({ email: z.string().trim().email().max(120) });
    const parsed = schema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: 'Enter a valid email address.' });
      return;
    }
    await db.prepare('INSERT INTO newsletter_subscribers (email, created_at) VALUES (?, ?) ON CONFLICT DO NOTHING').run(
      parsed.data.email.toLowerCase(),
      new Date().toISOString()
    );
    res.json({ subscribed: true });
  });

  // ==========================================
  // SEEKER EXPERIENCE
  // ==========================================

  routes.get('/seeker/saved', requireAuth, async (req: AuthedRequest, res) => {
    const rows = await db
      .prepare(
        `SELECT p.*, v.business_name as vendor_name, v.slug as vendor_slug,
                v.verification_status as vendor_verification_status, v.rating as vendor_rating,
                u.phone as vendor_phone
         FROM saved_properties sp
         JOIN properties p ON p.id = sp.property_id
         JOIN vendor_profiles v ON v.id = p.vendor_id
         JOIN users u ON u.id = v.user_id
         WHERE sp.user_id = ?
         ORDER BY sp.created_at DESC`
      )
      .all(req.user!.id) as Record<string, unknown>[];

    res.json({ saved: rows.map(mapPropertyRow) });
  });

  routes.post('/seeker/saved/:propertyId', requireAuth, async (req: AuthedRequest, res) => {
    const prop = await db.prepare('SELECT id FROM properties WHERE id = ?').get(req.params.propertyId);
    if (!prop) {
      res.status(404).json({ error: 'Property not found.' });
      return;
    }
    const exists = await db
      .prepare('SELECT 1 FROM saved_properties WHERE user_id = ? AND property_id = ?')
      .get(req.user!.id, req.params.propertyId);

    if (exists) {
      await db.prepare('DELETE FROM saved_properties WHERE user_id = ? AND property_id = ?').run(req.user!.id, req.params.propertyId);
      res.json({ saved: false });
    } else {
      await db.prepare('INSERT INTO saved_properties (user_id, property_id, created_at) VALUES (?, ?, ?)').run(
        req.user!.id,
        req.params.propertyId,
        new Date().toISOString()
      );
      res.json({ saved: true });
    }
  });

  routes.get('/seeker/enquiries', requireAuth, async (req: AuthedRequest, res) => {
    const rows = await db
      .prepare(
        `SELECT e.*, p.title as property_title, p.ref_code as property_ref, v.business_name as vendor_name
         FROM enquiries e
         LEFT JOIN properties p ON p.id = e.property_id
         JOIN vendor_profiles v ON v.id = e.vendor_id
         WHERE e.seeker_id = ? OR LOWER(e.email) = ?
         ORDER BY e.created_at DESC`
      )
      .all(req.user!.id, req.user!.email.toLowerCase()) as Record<string, unknown>[];

    res.json({
      enquiries: rows.map((r) => ({
        id: String(r.id),
        propertyId: r.property_id ? String(r.property_id) : null,
        propertyTitle: r.property_title ? String(r.property_title) : 'General Agency Inquiry',
        propertyRef: r.property_ref ? String(r.property_ref) : '',
        vendorId: String(r.vendor_id),
        vendorName: String(r.vendor_name),
        fullName: String(r.full_name),
        email: String(r.email),
        phone: String(r.phone),
        enquiryType: String(r.enquiry_type),
        inspectionDate: String(r.inspection_date || ''),
        inspectionSession: String(r.inspection_session || ''),
        tourPreference: String(r.tour_preference || ''),
        purpose: String(r.purpose || ''),
        message: String(r.message || ''),
        status: String(r.status),
        createdAt: String(r.created_at),
      })),
    });
  });

  // ==========================================
  // VENDOR & AGENCY WORKSPACE + 9-STEP WIZARD
  // ==========================================

  routes.get('/vendor/overview', requireAuth, requireRoles(...VENDOR_ROLES), async (req: AuthedRequest, res) => {
    const vendor = await getVendorByUserId(req.user!.id);
    if (!vendor) {
      res.status(404).json({ error: 'Vendor profile not found.' });
      return;
    }
    const vendorId = String(vendor.id);
    const subscription = await getActiveSubscription(vendorId);

    const props = await db
      .prepare(
        `SELECT p.*, (SELECT COUNT(*)::INTEGER FROM enquiries e WHERE e.property_id = p.id) as inquiries_count
         FROM properties p WHERE p.vendor_id = ? ORDER BY p.updated_at DESC`
      )
      .all(vendorId) as Record<string, unknown>[];

    const leads = await db
      .prepare(
        `SELECT e.*, p.title as property_title, p.ref_code as property_ref
         FROM enquiries e
         LEFT JOIN properties p ON p.id = e.property_id
         WHERE e.vendor_id = ?
         ORDER BY e.created_at DESC LIMIT 8`
      )
      .all(vendorId) as Record<string, unknown>[];

    const activePromos = await db
      .prepare(
        "SELECT COUNT(DISTINCT property_id)::INTEGER as count FROM property_promotions WHERE vendor_id = ? AND status = 'active' AND (expires_at IS NULL OR expires_at = '' OR expires_at > ?)"
      )
      .get(vendorId, new Date().toISOString()) as { count: number };

    const totalViews = props.reduce((sum, p) => sum + Number(p.views_count || 0), 0);
    const totalValueNgn = props.filter((p) => p.status === 'published').reduce((sum, p) => sum + Number(p.price_ngn || 0), 0);
    const totalLeads = await db.prepare('SELECT COUNT(*)::INTEGER as count FROM enquiries WHERE vendor_id = ?').get(vendorId) as { count: number };

    const activePlan = subscription ? SUBSCRIPTION_PLANS[subscription.planCode] : SUBSCRIPTION_PLANS.basic;

    res.json({
      vendor: mapVendorRow(vendor),
      subscription,
      allowances: {
        planCode: subscription?.planCode || null,
        maxListings: subscription ? activePlan.maxListings : 0,
        usedListings: props.filter((p) => p.status === 'published' || p.status === 'pending_review').length,
        maxBoostedListings: subscription ? activePlan.maxBoostedListings : 0,
        usedBoostedListings: activePromos.count,
      },
      stats: {
        totalInventory: props.length,
        publishedCount: props.filter((p) => p.status === 'published').length,
        pendingCount: props.filter((p) => p.status === 'pending_review').length,
        draftCount: props.filter((p) => p.status === 'draft').length,
        totalPortfolioNgn: totalValueNgn,
        totalViews,
        totalLeads: totalLeads.count,
        promotedCount: activePromos.count,
      },
      attentionProperties: props
        .filter((p) => p.status === 'pending_review' || p.status === 'rejected' || p.status === 'draft')
        .slice(0, 4)
        .map(mapPropertyRow),
      topProperties: [...props].sort((a, b) => Number(b.views_count) - Number(a.views_count)).slice(0, 4).map(mapPropertyRow),
      recentLeads: leads.map((r) => ({
        id: String(r.id),
        propertyId: r.property_id ? String(r.property_id) : null,
        propertyTitle: r.property_title ? String(r.property_title) : 'General Agency Portfolio',
        propertyRef: r.property_ref ? String(r.property_ref) : '',
        fullName: String(r.full_name),
        email: String(r.email),
        phone: String(r.phone),
        enquiryType: String(r.enquiry_type),
        inspectionDate: String(r.inspection_date || ''),
        message: String(r.message || ''),
        budgetNote: String(r.budget_note || ''),
        status: String(r.status),
        createdAt: String(r.created_at),
      })),
    });
  });

  routes.get('/vendor/properties', requireAuth, requireRoles(...VENDOR_ROLES), async (req: AuthedRequest, res) => {
    const vendor = await getVendorByUserId(req.user!.id);
    if (!vendor) {
      res.status(404).json({ error: 'Vendor profile not found.' });
      return;
    }
    const rows = await db
      .prepare(
        `SELECT p.*, v.business_name as vendor_name, v.slug as vendor_slug, v.entity_type as vendor_entity_type,
                v.verification_status as vendor_verification_status,
                (SELECT COUNT(*)::INTEGER FROM enquiries e WHERE e.property_id = p.id) as inquiries_count
         FROM properties p
         JOIN vendor_profiles v ON v.id = p.vendor_id
         WHERE p.vendor_id = ?
         ORDER BY p.updated_at DESC`
      )
      .all(String(vendor.id)) as Record<string, unknown>[];

    res.json({ properties: rows.map(mapPropertyRow) });
  });

  routes.get('/vendor/properties/:id', requireAuth, requireRoles(...VENDOR_ROLES), async (req: AuthedRequest, res) => {
    const vendor = await getVendorByUserId(req.user!.id);
    if (!vendor) {
      res.status(404).json({ error: 'Vendor profile not found.' });
      return;
    }
    const row = await db
      .prepare(
        `SELECT p.*, v.business_name as vendor_name, v.slug as vendor_slug, v.verification_status as vendor_verification_status
         FROM properties p
         JOIN vendor_profiles v ON v.id = p.vendor_id
         WHERE p.id = ?`
      )
      .get(req.params.id) as Record<string, unknown> | undefined;

    if (!row) {
      res.status(404).json({ error: 'Property listing not found.' });
      return;
    }
    if (String(row.vendor_id) !== String(vendor.id)) {
      res.status(403).json({ error: 'You do not have permission to access this property.' });
      return;
    }
    res.json({ property: mapPropertyRow(row) });
  });

  const propertyFeatureSchema = z.object({
    id: z.string().trim().min(1).max(80),
    name: z.string().trim().min(1).max(120),
    category: z.enum(['infrastructure', 'amenity']),
    description: z.string().trim().max(240).optional(),
    isCustom: z.boolean().optional(),
  });

  const shortletDetailsSchema = z.object({
    ratePeriod: z.enum(['night', 'week', 'month']).default('night'),
    weeklyRateNgn: z.number().nonnegative().optional(),
    monthlyRateNgn: z.number().nonnegative().optional(),
    maxGuests: z.number().int().min(1).max(50).default(2),
    minStayNights: z.number().int().min(1).max(365).default(1),
    checkInTime: z.string().trim().max(40).default('2:00 PM'),
    checkOutTime: z.string().trim().max(40).default('12:00 PM'),
    availableFrom: z.string().trim().max(40).optional(),
    availableTo: z.string().trim().max(40).optional(),
    availabilityNote: z.string().trim().max(300).optional(),
  });

  const propertyWriteSchema = z.object({
    title: z.string().trim().min(5).max(160),
    purpose: z.enum(['buy', 'rent', 'shortlet', 'lease', 'land_banking', 'buy_build', 'jv']).default('buy'),
    category: z.enum(['residential', 'commercial', 'land_banking', 'buy_build']),
    subcategory: z.string().trim().max(80).default(''),
    description: z.string().trim().max(4000).default(''),
    priceNgn: z.number().nonnegative(),
    priceUnit: z.string().trim().max(40).default('Outright'),
    shortletDetails: shortletDetailsSchema.nullable().optional(),
    address: z.string().trim().max(240).default(''),
    buildingNumber: z.string().trim().max(80).default(''),
    corridor: z.string().trim().max(120).default(''),
    lga: z.string().trim().max(80).default(''),
    city: z.string().trim().max(80).default('Lagos'),
    state: z.string().trim().max(80).default('Lagos'),
    country: z.string().trim().max(80).default('Nigeria'),
    latitude: z.number().nullable().optional(),
    longitude: z.number().nullable().optional(),
    beaconRef: z.string().trim().max(80).optional(),
    bedrooms: z.number().int().min(0).max(100).default(0),
    bathrooms: z.number().int().min(0).max(100).default(0),
    areaSqm: z.number().int().min(0).max(5000000).default(0),
    garageBays: z.number().int().min(0).max(500).default(0),
    yearBuilt: z.number().int().min(1960).max(2030).default(2024),
    smartIot: z.boolean().default(false),
    titleDocType: z.string().trim().max(100).default('Certificate of Occupancy (C of O)'),
    surveyPlanNo: z.string().trim().max(100).default(''),
    bureauFileNo: z.string().trim().max(100).default(''),
    amenities: z.array(z.string()).default([]),
    features: z.array(propertyFeatureSchema).optional(),
    images: z.array(z.string()).default([]),
    videoUrl: z.string().trim().max(300).default(''),
    submitForReview: z.boolean().default(false),
  });

  function computeListingHealthScore(input: z.infer<typeof propertyWriteSchema>): number {
    let score = 20;
    if (input.title.length >= 15) score += 10;
    if (input.address.length >= 8 && input.state) score += 15;
    if (input.priceNgn > 0) score += 15;
    if (input.description.length >= 40) score += 10;
    if (input.titleDocType && (input.surveyPlanNo || input.bureauFileNo)) score += 15;
    if (input.images.length >= 1) score += 10;
    if (input.images.length >= 3) score += 5;
    return Math.min(100, score);
  }

  routes.post('/vendor/properties', requireAuth, requireRoles(...VENDOR_ROLES), async (req: AuthedRequest, res) => {
    const vendor = await getVendorByUserId(req.user!.id);
    if (!vendor) {
      res.status(404).json({ error: 'Vendor profile not found.' });
      return;
    }

    const parsed = propertyWriteSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: parsed.error.issues[0]?.message || 'Invalid property listing fields.' });
      return;
    }

    const data = parsed.data;
    const vendorId = String(vendor.id);
    const sub = await getActiveSubscription(vendorId);

    if (data.submitForReview) {
      if (!sub) {
        res.status(403).json({
          error: 'Activate the free Founding Vendor (Basic) plan or upgrade to Standard / Premium before submitting listings.',
        });
        return;
      }
      const plan = SUBSCRIPTION_PLANS[sub.planCode];
      if (plan.maxListings !== null) {
        const activeCount = await db
          .prepare("SELECT COUNT(*)::INTEGER as count FROM properties WHERE vendor_id = ? AND status IN ('published', 'pending_review')")
          .get(vendorId) as { count: number };
        if (activeCount.count >= plan.maxListings) {
          res.status(403).json({
            error: `Your ${plan.shortName} plan allows up to ${plan.maxListings} active listings. Save as draft or upgrade your plan to publish more.`,
          });
          return;
        }
      }
    }

    const id = `prop_${crypto.randomUUID().slice(0, 10)}`;
    const refCode = `TRM-${(data.state.slice(0, 3) || 'LOS').toUpperCase()}-${crypto.randomInt(1000, 9999)}`;
    const slug = `${sanitizeSlug(data.title)}-${crypto.randomBytes(2).toString('hex')}`;
    const healthScore = computeListingHealthScore(data);
    const now = new Date().toISOString();
    const status = data.submitForReview ? 'pending_review' : 'draft';
    const safeImages =
      data.images.length > 0 ? data.images : ['/src/assets/images/prop_lekki_villa_1795687716839.jpg'];
    const normalizedFeatures = normalizeFeaturesList(data.features, data.amenities);
    const syncedAmenities =
      normalizedFeatures.length > 0 ? normalizedFeatures.map((f) => f.name) : data.amenities;

    const shortletDetailsJson =
      data.purpose === 'shortlet' && data.shortletDetails
        ? JSON.stringify(data.shortletDetails)
        : null;

    await db.prepare(
      `INSERT INTO properties (
        id, ref_code, vendor_id, title, slug, purpose, category, subcategory, description,
        price_ngn, price_usd, price_unit, shortlet_details_json, address, building_number, corridor, lga, city, state, country,
        latitude, longitude, beacon_ref, bedrooms, bathrooms, area_sqm, garage_bays, year_built,
        smart_iot, title_doc_type, survey_plan_no, bureau_file_no, legal_doc_status, legal_doc_note, scuml_cleared, escrow_locked,
        walk_score, amenities_json, features_json, images_json, video_url, health_score, status,
        created_at, updated_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 0, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'not_submitted', '', 1, 0, 84, ?, ?, ?, ?, ?, ?, ?, ?)`
    ).run(
      id,
      refCode,
      vendorId,
      data.title,
      slug,
      data.purpose,
      data.category,
      data.subcategory,
      data.description,
      Math.round(data.priceNgn),
      data.priceUnit,
      shortletDetailsJson,
      data.address,
      data.buildingNumber || '',
      data.corridor || data.city,
      data.lga,
      data.city,
      data.state,
      data.country || 'Nigeria',
      data.latitude ?? null,
      data.longitude ?? null,
      data.beaconRef || '',
      data.bedrooms,
      data.bathrooms,
      data.areaSqm,
      data.garageBays,
      data.yearBuilt,
      data.smartIot ? 1 : 0,
      data.titleDocType,
      data.surveyPlanNo,
      data.bureauFileNo,
      JSON.stringify(syncedAmenities),
      JSON.stringify(normalizedFeatures),
      JSON.stringify(safeImages),
      data.videoUrl,
      healthScore,
      status,
      now,
      now
    );

    const created = await db.prepare('SELECT * FROM properties WHERE id = ?').get(id) as Record<string, unknown>;
    res.status(201).json({ property: mapPropertyRow(created) });
  });

  routes.patch('/vendor/properties/:id', requireAuth, requireRoles(...VENDOR_ROLES), async (req: AuthedRequest, res) => {
    const vendor = await getVendorByUserId(req.user!.id);
    if (!vendor) {
      res.status(404).json({ error: 'Vendor profile not found.' });
      return;
    }
    const existing = await db.prepare('SELECT * FROM properties WHERE id = ?').get(req.params.id) as Record<string, unknown> | undefined;
    if (!existing || String(existing.vendor_id) !== String(vendor.id)) {
      res.status(403).json({ error: 'You do not have permission to edit this property.' });
      return;
    }

    const parsed = propertyWriteSchema.partial().safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: parsed.error.issues[0]?.message || 'Invalid update fields.' });
      return;
    }
    const d = Object.fromEntries(
      Object.entries(parsed.data).filter(([key]) => Object.prototype.hasOwnProperty.call(req.body, key))
    ) as Partial<z.infer<typeof propertyWriteSchema>>;
    const priceNgn = d.priceNgn !== undefined ? Math.round(d.priceNgn) : Number(existing.price_ngn);
    const now = new Date().toISOString();

    let nextStatus = String(existing.status);
    if (d.submitForReview && existing.status !== 'published' && existing.status !== 'pending_review') {
      const sub = await getActiveSubscription(String(vendor.id));
      if (!sub) {
        res.status(403).json({
          error: 'Activate the free Founding Vendor (Basic) plan or upgrade to Standard / Premium to submit listings.',
        });
        return;
      }
      const plan = SUBSCRIPTION_PLANS[sub.planCode];
      if (plan.maxListings !== null) {
        const activeCount = await db
          .prepare("SELECT COUNT(*)::INTEGER as count FROM properties WHERE vendor_id = ? AND status IN ('published', 'pending_review')")
          .get(String(vendor.id)) as { count: number };
        if (activeCount.count >= plan.maxListings) {
          res.status(403).json({
            error: `Your ${plan.shortName} plan allows up to ${plan.maxListings} active listings. Upgrade to publish more.`,
          });
          return;
        }
      }
      nextStatus = 'pending_review';
    }

    const normalizedFeatures =
      d.features !== undefined
        ? normalizeFeaturesList(d.features, d.amenities || [])
        : d.amenities !== undefined
          ? normalizeFeaturesList(undefined, d.amenities)
          : null;
    const syncedAmenities = normalizedFeatures ? normalizedFeatures.map((f) => f.name) : d.amenities ?? null;

    const nextPurpose = d.purpose ?? String(existing.purpose);
    const shortletDetailsJson =
      nextPurpose !== 'shortlet'
        ? null
        : d.shortletDetails !== undefined
          ? (d.shortletDetails ? JSON.stringify(d.shortletDetails) : null)
          : (existing.shortlet_details_json ? String(existing.shortlet_details_json) : null);

    await db.prepare(
      `UPDATE properties SET
        title = COALESCE(?, title),
        purpose = COALESCE(?, purpose),
        category = COALESCE(?, category),
        subcategory = COALESCE(?, subcategory),
        description = COALESCE(?, description),
        price_ngn = ?,
        price_unit = COALESCE(?, price_unit),
        shortlet_details_json = ?,
        address = COALESCE(?, address),
        building_number = COALESCE(?, building_number),
        corridor = COALESCE(?, corridor),
        lga = COALESCE(?, lga),
        city = COALESCE(?, city),
        state = COALESCE(?, state),
        country = COALESCE(?, country),
        latitude = COALESCE(?, latitude),
        longitude = COALESCE(?, longitude),
        beacon_ref = COALESCE(?, beacon_ref),
        bedrooms = COALESCE(?, bedrooms),
        bathrooms = COALESCE(?, bathrooms),
        area_sqm = COALESCE(?, area_sqm),
        garage_bays = COALESCE(?, garage_bays),
        year_built = COALESCE(?, year_built),
        smart_iot = COALESCE(?, smart_iot),
        title_doc_type = COALESCE(?, title_doc_type),
        survey_plan_no = COALESCE(?, survey_plan_no),
        bureau_file_no = COALESCE(?, bureau_file_no),
        amenities_json = COALESCE(?, amenities_json),
        features_json = COALESCE(?, features_json),
        images_json = COALESCE(?, images_json),
        video_url = COALESCE(?, video_url),
        status = ?,
        updated_at = ?
      WHERE id = ?`
    ).run(
      d.title ?? null,
      d.purpose ?? null,
      d.category ?? null,
      d.subcategory ?? null,
      d.description ?? null,
      priceNgn,
      d.priceUnit ?? null,
      shortletDetailsJson,
      d.address ?? null,
      d.buildingNumber ?? null,
      d.corridor ?? null,
      d.lga ?? null,
      d.city ?? null,
      d.state ?? null,
      d.country ?? null,
      d.latitude ?? null,
      d.longitude ?? null,
      d.beaconRef ?? null,
      d.bedrooms ?? null,
      d.bathrooms ?? null,
      d.areaSqm ?? null,
      d.garageBays ?? null,
      d.yearBuilt ?? null,
      d.smartIot !== undefined ? (d.smartIot ? 1 : 0) : null,
      d.titleDocType ?? null,
      d.surveyPlanNo ?? null,
      d.bureauFileNo ?? null,
      syncedAmenities ? JSON.stringify(syncedAmenities) : null,
      normalizedFeatures ? JSON.stringify(normalizedFeatures) : null,
      d.images ? JSON.stringify(d.images) : null,
      d.videoUrl ?? null,
      nextStatus,
      now,
      req.params.id
    );

    const updated = await db.prepare('SELECT * FROM properties WHERE id = ?').get(req.params.id) as Record<string, unknown>;
    res.json({ property: mapPropertyRow(updated) });
  });

  // Private property legal title documents (separate from public images & Verified Agent KYC)
  routes.get('/vendor/properties/:id/legal-docs', requireAuth, requireRoles(...VENDOR_ROLES), async (req: AuthedRequest, res) => {
    const vendor = await getVendorByUserId(req.user!.id);
    if (!vendor) {
      res.status(404).json({ error: 'Vendor profile not found.' });
      return;
    }
    const prop = await db
      .prepare('SELECT id, vendor_id, legal_doc_status, legal_doc_note FROM properties WHERE id = ?')
      .get(req.params.id) as Record<string, unknown> | undefined;
    if (!prop || String(prop.vendor_id) !== String(vendor.id)) {
      res.status(404).json({ error: 'Property not found in your account.' });
      return;
    }
    const docs = await db
      .prepare('SELECT * FROM property_legal_documents WHERE property_id = ? AND vendor_id = ? ORDER BY created_at DESC')
      .all(String(prop.id), String(vendor.id)) as Record<string, unknown>[];
    res.json({
      legalDocStatus: String(prop.legal_doc_status || 'not_submitted'),
      legalDocNote: String(prop.legal_doc_note || ''),
      documents: docs.map((d) => ({
        id: String(d.id),
        propertyId: String(d.property_id),
        vendorId: String(d.vendor_id),
        docType: String(d.doc_type),
        docLabel: String(d.doc_label),
        fileName: String(d.file_name),
        mimeType: String(d.mime_type),
        fileSize: Number(d.file_size || 0),
        fileUrl: `/api/vendor/properties/${String(d.property_id)}/legal-docs/${String(d.id)}/file`,
        status: String(d.status || 'documents_uploaded'),
        reviewerNote: String(d.reviewer_note || ''),
        createdAt: String(d.created_at),
      })),
    });
  });

  routes.post('/vendor/properties/:id/legal-docs', requireAuth, requireRoles(...VENDOR_ROLES), requireLocalFileStorage, async (req: AuthedRequest, res) => {
    const vendor = await getVendorByUserId(req.user!.id);
    if (!vendor) {
      res.status(404).json({ error: 'Vendor profile not found.' });
      return;
    }
    const prop = await db
      .prepare('SELECT id, vendor_id, legal_doc_status FROM properties WHERE id = ?')
      .get(req.params.id) as Record<string, unknown> | undefined;
    if (!prop || String(prop.vendor_id) !== String(vendor.id)) {
      res.status(404).json({ error: 'Property not found in your account.' });
      return;
    }

    const schema = z.object({
      docType: z.string().trim().min(2),
      fileName: z.string().trim().min(1).max(160),
      mimeType: z.string().trim(),
      fileSize: z.number().nonnegative().optional(),
      dataBase64: z.string().min(10).max(12_000_000),
      replaceId: z.string().trim().optional(),
    });
    const parsed = schema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: 'Please provide a valid PDF, JPG, or PNG document.' });
      return;
    }

    const d = parsed.data;
    const normalizedMime = d.mimeType === 'image/jpg' ? 'image/jpeg' : d.mimeType;
    if (!(ALLOWED_LEGAL_DOC_MIME_TYPES as readonly string[]).includes(normalizedMime)) {
      res.status(400).json({ error: 'Only PDF, JPG, and PNG legal documents are accepted.' });
      return;
    }
    if (!LEGAL_TITLE_DOC_CATEGORIES.some((c) => c.value === d.docType)) {
      res.status(400).json({ error: 'Select a valid legal title document category.' });
      return;
    }

    const cleanBase64 = d.dataBase64.replace(/^data:[^;]+;base64,/, '');
    const buffer = Buffer.from(cleanBase64, 'base64');
    if (buffer.length > MAX_LEGAL_DOC_SIZE_BYTES) {
      res.status(400).json({ error: 'File size exceeds the 8MB limit.' });
      return;
    }

    const extMap: Record<string, string> = {
      'application/pdf': '.pdf',
      'image/png': '.png',
      'image/jpeg': '.jpg',
    };
    const docId = `ldoc_${crypto.randomUUID().slice(0, 10)}`;
    const storedName = `${docId}-${Date.now()}${extMap[normalizedMime] || '.pdf'}`;
    const targetPath = safeUploadPath(PRIVATE_LEGAL_DOCS_DIR, storedName);
    if (!targetPath) {
      res.status(400).json({ error: 'Invalid document storage path.' });
      return;
    }
    fs.writeFileSync(targetPath, buffer);

    const now = new Date().toISOString();
    const docLabel = getLegalTitleCategoryLabel(d.docType);
    const currentStatus = String(prop.legal_doc_status || 'not_submitted');
    const nextStatus = currentStatus === 'under_review' || currentStatus === 'awaiting_review' ? currentStatus : 'documents_uploaded';
    let replacedDocument: { id: string; stored_name: string } | undefined;
    try {
      await db.transaction(async () => {
        if (d.replaceId) {
          replacedDocument = await db
            .prepare('SELECT id, stored_name FROM property_legal_documents WHERE id = ? AND property_id = ? AND vendor_id = ?')
            .get(d.replaceId, String(prop.id), String(vendor.id)) as { id: string; stored_name: string } | undefined;
          if (replacedDocument) {
            await db.prepare('DELETE FROM property_legal_documents WHERE id = ?').run(replacedDocument.id);
          }
        }

        await db.prepare(
          `INSERT INTO property_legal_documents (
            id, property_id, vendor_id, user_id, doc_type, doc_label, file_name, stored_name, mime_type, file_size, status, reviewer_note, created_at
          ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'documents_uploaded', '', ?)`
        ).run(docId, String(prop.id), String(vendor.id), req.user!.id, d.docType, docLabel, path.basename(d.fileName), storedName, normalizedMime, buffer.length, now);

        await db.prepare('UPDATE properties SET legal_doc_status = ?, updated_at = ? WHERE id = ?').run(nextStatus, now, String(prop.id));
      });
    } catch (error) {
      if (fs.existsSync(targetPath)) fs.unlinkSync(targetPath);
      throw error;
    }
    if (replacedDocument) {
      const oldPath = safeUploadPath(PRIVATE_LEGAL_DOCS_DIR, replacedDocument.stored_name);
      if (oldPath && fs.existsSync(oldPath)) fs.unlinkSync(oldPath);
    }

    res.status(201).json({
      uploaded: true,
      legalDocStatus: nextStatus,
      document: {
        id: docId,
        propertyId: String(prop.id),
        vendorId: String(vendor.id),
        docType: d.docType,
        docLabel,
        fileName: path.basename(d.fileName),
        mimeType: normalizedMime,
        fileSize: buffer.length,
        fileUrl: `/api/vendor/properties/${String(prop.id)}/legal-docs/${docId}/file`,
        status: 'documents_uploaded',
        reviewerNote: '',
        createdAt: now,
      },
    });
  });

  routes.post('/vendor/properties/:id/legal-docs/submit', requireAuth, requireRoles(...VENDOR_ROLES), async (req: AuthedRequest, res) => {
    const vendor = await getVendorByUserId(req.user!.id);
    if (!vendor) {
      res.status(404).json({ error: 'Vendor profile not found.' });
      return;
    }
    const prop = await db
      .prepare('SELECT id, vendor_id FROM properties WHERE id = ?')
      .get(req.params.id) as { id: string; vendor_id: string } | undefined;
    if (!prop || String(prop.vendor_id) !== String(vendor.id)) {
      res.status(404).json({ error: 'Property not found in your account.' });
      return;
    }
    const countRow = await db
      .prepare('SELECT COUNT(*)::INTEGER as c FROM property_legal_documents WHERE property_id = ? AND vendor_id = ?')
      .get(prop.id, String(vendor.id)) as { c: number };
    if (countRow.c === 0) {
      res.status(400).json({ error: 'Upload at least one legal title document before submitting for review.' });
      return;
    }
    await db.transaction(async () => {
      await db.prepare("UPDATE property_legal_documents SET status = 'awaiting_review' WHERE property_id = ? AND vendor_id = ?").run(prop.id, String(vendor.id));
      await db.prepare("UPDATE properties SET legal_doc_status = 'awaiting_review', updated_at = ? WHERE id = ?").run(new Date().toISOString(), prop.id);
    });
    res.json({ submitted: true, legalDocStatus: 'awaiting_review' });
  });

  routes.get('/vendor/properties/:id/legal-docs/:docId/file', requireAuth, requireLocalFileStorage, async (req: AuthedRequest, res) => {
    const doc = await db
      .prepare(
        `SELECT d.*, v.user_id as owner_user_id
         FROM property_legal_documents d
         JOIN vendor_profiles v ON v.id = d.vendor_id
         WHERE d.id = ? AND d.property_id = ?`
      )
      .get(req.params.docId, req.params.id) as Record<string, unknown> | undefined;
    if (!doc) {
      res.status(404).json({ error: 'Document not found.' });
      return;
    }
    const isOwner = String(doc.owner_user_id) === req.user!.id;
    const isAdmin = req.user!.role === 'admin';
    if (!isOwner && !isAdmin) {
      res.status(403).json({ error: 'You do not have permission to view this private document.' });
      return;
    }
    const filePath = safeUploadPath(PRIVATE_LEGAL_DOCS_DIR, String(doc.stored_name));
    if (!filePath || !fs.existsSync(filePath)) {
      res.status(404).json({ error: 'Document file unavailable.' });
      return;
    }
    res.setHeader('Content-Type', String(doc.mime_type || 'application/octet-stream'));
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('Content-Disposition', `inline; filename="${path.basename(String(doc.file_name))}"`);
    fs.createReadStream(filePath).pipe(res);
  });

  routes.delete('/vendor/properties/:id/legal-docs/:docId', requireAuth, requireRoles(...VENDOR_ROLES), async (req: AuthedRequest, res) => {
    const vendor = await getVendorByUserId(req.user!.id);
    if (!vendor) {
      res.status(404).json({ error: 'Vendor profile not found.' });
      return;
    }
    const prop = await db
      .prepare('SELECT id, vendor_id FROM properties WHERE id = ?')
      .get(req.params.id) as { id: string; vendor_id: string } | undefined;
    if (!prop || String(prop.vendor_id) !== String(vendor.id)) {
      res.status(404).json({ error: 'Property not found in your account.' });
      return;
    }
    const doc = await db
      .prepare('SELECT id, stored_name FROM property_legal_documents WHERE id = ? AND property_id = ? AND vendor_id = ?')
      .get(req.params.docId, prop.id, String(vendor.id)) as { id: string; stored_name: string } | undefined;
    if (!doc) {
      res.status(404).json({ error: 'Document not found.' });
      return;
    }
    const filePath = safeUploadPath(PRIVATE_LEGAL_DOCS_DIR, doc.stored_name);
    const remaining = await db.transaction(async () => {
      await db.prepare('DELETE FROM property_legal_documents WHERE id = ?').run(doc.id);
      const count = await db
        .prepare('SELECT COUNT(*)::INTEGER as c FROM property_legal_documents WHERE property_id = ? AND vendor_id = ?')
        .get(prop.id, String(vendor.id)) as { c: number };
      if (count.c === 0) {
        await db.prepare("UPDATE properties SET legal_doc_status = 'not_submitted', updated_at = ? WHERE id = ?").run(new Date().toISOString(), prop.id);
      }
      return count;
    });
    if (filePath && fs.existsSync(filePath)) fs.unlinkSync(filePath);
    res.json({ deleted: true, remainingCount: remaining.c });
  });

  routes.post('/vendor/properties/bulk', requireAuth, requireRoles(...VENDOR_ROLES), async (req: AuthedRequest, res) => {
    const vendor = await getVendorByUserId(req.user!.id);
    if (!vendor) {
      res.status(404).json({ error: 'Vendor profile not found.' });
      return;
    }
    const schema = z.object({
      propertyIds: z.array(z.string()).min(1).max(50),
      action: z.enum(['mark_sold', 'move_to_draft']),
    });
    const parsed = schema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: 'Invalid bulk action request.' });
      return;
    }
    const nextStatus = parsed.data.action === 'mark_sold' ? 'sold' : 'draft';
    const propertyIds = [...new Set(parsed.data.propertyIds)];
    const ownedProperties = await db
      .prepare('SELECT id FROM properties WHERE id = ANY(?::text[]) AND vendor_id = ?')
      .all(propertyIds, String(vendor.id)) as Array<{ id: string }>;
    if (ownedProperties.length !== propertyIds.length) {
      res.status(403).json({ error: 'One or more selected listings do not belong to your account.' });
      return;
    }
    const now = new Date().toISOString();
    const update = await db.prepare(
      'UPDATE properties SET status = ?, updated_at = ? WHERE id = ANY(?::text[]) AND vendor_id = ?'
    ).run(nextStatus, now, propertyIds, String(vendor.id));
    res.json({ affected: update.changes, status: nextStatus });
  });

  routes.delete('/vendor/properties/:id', requireAuth, requireRoles(...VENDOR_ROLES), async (req: AuthedRequest, res) => {
    const vendor = await getVendorByUserId(req.user!.id);
    if (!vendor) {
      res.status(404).json({ error: 'Vendor profile not found.' });
      return;
    }
    const info = await db.prepare('DELETE FROM properties WHERE id = ? AND vendor_id = ?').run(req.params.id, String(vendor.id));
    if (!info.changes) {
      res.status(404).json({ error: 'Property not found or unauthorized.' });
      return;
    }
    res.json({ deleted: true });
  });

  routes.get('/vendor/enquiries', requireAuth, requireRoles(...VENDOR_ROLES), async (req: AuthedRequest, res) => {
    const vendor = await getVendorByUserId(req.user!.id);
    if (!vendor) {
      res.status(404).json({ error: 'Vendor profile not found.' });
      return;
    }
    const rows = await db
      .prepare(
        `SELECT e.*, p.title as property_title, p.ref_code as property_ref
         FROM enquiries e
         LEFT JOIN properties p ON p.id = e.property_id
         WHERE e.vendor_id = ?
         ORDER BY e.created_at DESC`
      )
      .all(String(vendor.id)) as Record<string, unknown>[];

    res.json({
      enquiries: rows.map((r) => ({
        id: String(r.id),
        propertyId: r.property_id ? String(r.property_id) : null,
        propertyTitle: r.property_title ? String(r.property_title) : 'General Agency Portfolio',
        propertyRef: r.property_ref ? String(r.property_ref) : '',
        vendorId: String(r.vendor_id),
        fullName: String(r.full_name),
        email: String(r.email),
        phone: String(r.phone),
        enquiryType: String(r.enquiry_type),
        inspectionDate: String(r.inspection_date || ''),
        inspectionSession: String(r.inspection_session || ''),
        tourPreference: String(r.tour_preference || ''),
        purpose: String(r.purpose || ''),
        message: String(r.message || ''),
        budgetNote: String(r.budget_note || ''),
        status: String(r.status),
        createdAt: String(r.created_at),
      })),
    });
  });

  routes.patch('/vendor/enquiries/:id', requireAuth, requireRoles(...VENDOR_ROLES), async (req: AuthedRequest, res) => {
    const vendor = await getVendorByUserId(req.user!.id);
    if (!vendor) {
      res.status(404).json({ error: 'Vendor profile not found.' });
      return;
    }
    const schema = z.object({ status: z.enum(['new', 'responded', 'scheduled', 'closed']) });
    const parsed = schema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: 'Invalid status.' });
      return;
    }
    const info = await db
      .prepare('UPDATE enquiries SET status = ? WHERE id = ? AND vendor_id = ?')
      .run(parsed.data.status, req.params.id, String(vendor.id));
    if (!info.changes) {
      res.status(404).json({ error: 'Enquiry not found or unauthorized.' });
      return;
    }
    res.json({ updated: true, status: parsed.data.status });
  });

  routes.get('/vendor/kyc', requireAuth, requireRoles(...VENDOR_ROLES), async (req: AuthedRequest, res) => {
    const vendor = await getVendorByUserId(req.user!.id);
    if (!vendor) {
      res.status(404).json({ error: 'Vendor profile not found.' });
      return;
    }
    const docs = await db
      .prepare('SELECT * FROM kyc_documents WHERE vendor_id = ? ORDER BY created_at DESC')
      .all(String(vendor.id)) as Record<string, unknown>[];

    res.json({
      vendor: mapVendorRow(vendor),
      eligibleForCompanyVerification: COMPANY_VERIFY_ROLES.includes(req.user!.role),
      verificationStatus: normalizeVerificationStatus(vendor.verification_status),
      verificationNotes: String(vendor.verification_notes || ''),
      verificationProvider: String(vendor.verification_provider || 'manual_review'),
      verificationReference: String(vendor.verification_reference || ''),
      verificationUpdatedAt: String(vendor.verification_updated_at || ''),
      identityStatus: String(vendor.identity_status || 'not_started'),
      identityNotes: String(vendor.identity_notes || ''),
      companyLocked: Boolean(vendor.company_locked) || isVerifiedStatus(vendor.verification_status),
      websiteStatus: String(vendor.website_status || 'not_requested'),
      websiteUrl: vendor.website_status === 'provisioned' ? String(vendor.website_url || '') : '',
      addressDocType: String(vendor.address_doc_type || ''),
      rcNumber: String(vendor.rc_number || ''),
      tinNumber: String(vendor.tin_number || ''),
      scumlNumber: String(vendor.scuml_number || ''),
      documents: docs.map((d) => ({
        id: String(d.id),
        vendorId: String(d.vendor_id),
        docType: String(d.doc_type),
        docLabel: String(d.doc_label),
        fileName: String(d.file_name),
        fileUrl: String(d.file_url),
        status: String(d.status),
        reviewerNote: String(d.reviewer_note || ''),
        createdAt: String(d.created_at),
      })),
    });
  });

  // Identity verification prerequisite submission (manual review only — never auto-approves)
  routes.post('/vendor/verification/identity', requireAuth, requireRoles(...VENDOR_ROLES), async (req: AuthedRequest, res) => {
    const vendor = await getVendorByUserId(req.user!.id);
    if (!vendor) {
      res.status(404).json({ error: 'Vendor profile not found.' });
      return;
    }
    const idDoc = await db
      .prepare("SELECT id FROM kyc_documents WHERE vendor_id = ? AND doc_type = 'representative_id' LIMIT 1")
      .get(String(vendor.id)) as { id: string } | undefined;
    if (!idDoc) {
      res.status(400).json({ error: 'Upload a valid color scan of your identity document first.' });
      return;
    }
    const now = new Date().toISOString();
    await db.transaction(async () => {
      await db.prepare(
        `UPDATE vendor_profiles
         SET identity_status = CASE WHEN identity_status = 'approved' THEN 'approved' ELSE 'submitted' END,
             identity_notes = CASE WHEN identity_status = 'approved' THEN identity_notes ELSE 'Identity document submitted and awaiting manual review.' END,
             verification_updated_at = ?
         WHERE id = ?`
      ).run(now, String(vendor.id));

      await createNotification(
        req.user!.id,
        'Identity Verification Submitted',
        'Your identity document has been submitted for manual review. You may now complete the company verification form.',
        '/vendor/verification'
      );
    });
    res.json({ submitted: true, identityStatus: vendor.identity_status === 'approved' ? 'approved' : 'submitted' });
  });

  // Full Verified Agent Program application (Estate Agent & Developer accounts only)
  routes.post('/vendor/verification/application', requireAuth, requireRoles(...VENDOR_ROLES), async (req: AuthedRequest, res) => {
    const vendor = await getVendorByUserId(req.user!.id);
    if (!vendor) {
      res.status(404).json({ error: 'Vendor profile not found.' });
      return;
    }
    if (!COMPANY_VERIFY_ROLES.includes(req.user!.role)) {
      res.status(403).json({
        error:
          'Verified Agent company verification is only available for Estate Agent and Developer accounts. Switch your account type in My Profile first.',
      });
      return;
    }
    const idStatus = String(vendor.identity_status || 'not_started');
    if (idStatus === 'not_started' || idStatus === 'rejected') {
      res.status(400).json({
        error: 'Identity verification must be submitted first before applying for company verification.',
      });
      return;
    }
    const businessName = String(vendor.business_name || '').trim();
    const businessAddress = String(vendor.address || '').trim();
    if (businessName.length < 3 || businessAddress.length < 8) {
      res.status(400).json({
        error:
          'Complete your business profile first with your registered company name and full business address (including house, suite, or shop number and street name).',
      });
      return;
    }

    const schema = z.object({
      rcNumber: z.string().trim().min(2).max(60).optional(),
      addressDocType: z.enum([
        'utility_bill',
        'bank_statement',
        'tax_document',
        'land_use_charge',
        'tenancy_agreement',
        'bank_reference',
      ]),
    });
    const parsed = schema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: 'Select a valid Proof of Business Address document type.' });
      return;
    }

    const vendorId = String(vendor.id);
    const regDoc = await db
      .prepare("SELECT id FROM kyc_documents WHERE vendor_id = ? AND doc_type IN ('company_reg', 'cac_cert') ORDER BY created_at DESC LIMIT 1")
      .get(vendorId) as { id: string } | undefined;
    const addrDoc = await db
      .prepare("SELECT id FROM kyc_documents WHERE vendor_id = ? AND doc_type = 'proof_of_address' ORDER BY created_at DESC LIMIT 1")
      .get(vendorId) as { id: string } | undefined;

    if (!regDoc || !addrDoc) {
      res.status(400).json({
        error: 'Upload both a color-scanned Company Registration document and a Proof of Business Address document before submitting.',
      });
      return;
    }

    const now = new Date().toISOString();
    const appId = `vapp_${crypto.randomUUID().slice(0, 10)}`;
    await db.transaction(async () => {
      await db.prepare(
        `INSERT INTO verification_applications (
          id, vendor_id, account_type, identity_confirmed, profile_confirmed,
          reg_doc_id, address_doc_type, address_doc_id, status, reviewer_note,
          submitted_at, created_at, updated_at
        ) VALUES (?, ?, ?, 1, 1, ?, ?, ?, 'submitted', '', ?, ?, ?)
        ON CONFLICT(vendor_id) DO UPDATE SET
          account_type = excluded.account_type,
          identity_confirmed = 1,
          profile_confirmed = 1,
          reg_doc_id = excluded.reg_doc_id,
          address_doc_type = excluded.address_doc_type,
          address_doc_id = excluded.address_doc_id,
          status = 'submitted',
          submitted_at = excluded.submitted_at,
          updated_at = excluded.updated_at`
      ).run(appId, vendorId, req.user!.role, regDoc.id, parsed.data.addressDocType, addrDoc.id, now, now, now);

      await db.prepare(
        `UPDATE vendor_profiles
         SET rc_number = COALESCE(NULLIF(?, ''), rc_number),
             address_doc_type = ?,
             verification_status = 'submitted',
             verification_notes = 'Your company verification application has been submitted and is pending manual review by the TREMP verification team.',
             verification_provider = 'manual_review',
             verification_updated_at = ?
         WHERE id = ?`
      ).run(parsed.data.rcNumber || '', parsed.data.addressDocType, now, vendorId);

      await createNotification(
        req.user!.id,
        'Verification Application Submitted',
        'Your Verified Agent application is queued for manual review. Verification never completes automatically.',
        '/vendor/verification'
      );
      await writeAuditLog(req.user!.id, req.user!.role, 'VERIFICATION_SUBMITTED', 'vendor_profile', vendorId, `addressDocType=${parsed.data.addressDocType}`);
    });

    res.json({ submitted: true, verificationStatus: 'submitted' });
  });

  routes.post('/vendor/kyc', requireAuth, requireRoles(...VENDOR_ROLES), async (req: AuthedRequest, res) => {
    const vendor = await getVendorByUserId(req.user!.id);
    if (!vendor) {
      res.status(404).json({ error: 'Vendor profile not found.' });
      return;
    }
    const schema = z.object({
      rcNumber: z.string().trim().max(60).optional(),
      tinNumber: z.string().trim().max(60).optional(),
      scumlNumber: z.string().trim().max(60).optional(),
      documents: z
        .array(
          z.object({
            docType: z.enum(['representative_id', 'company_reg', 'proof_of_address', 'cac_cert', 'cac_form_1_1', 'scuml_cert', 'other']),
            docLabel: z.string().trim().min(2).max(120),
            fileName: z.string().trim().min(2).max(160),
            fileUrl: z.string().trim().min(1).max(300),
          })
        )
        .default([]),
    });

    const parsed = schema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: 'Invalid verification submission.' });
      return;
    }

    const d = parsed.data;
    const vendorId = String(vendor.id);
    const now = new Date().toISOString();

    await db.transaction(async () => {
      await db.prepare(
        `UPDATE vendor_profiles
         SET rc_number = COALESCE(NULLIF(?, ''), rc_number),
             tin_number = COALESCE(NULLIF(?, ''), tin_number),
             scuml_number = COALESCE(NULLIF(?, ''), scuml_number),
             verification_status = 'submitted',
             verification_notes = 'Verification documents submitted and awaiting manual review.',
             verification_provider = 'manual_review',
             verification_updated_at = ?
         WHERE id = ?`
      ).run(d.rcNumber || '', d.tinNumber || '', d.scumlNumber || '', now, vendorId);

      const insertDoc = db.prepare(
        `INSERT INTO kyc_documents (id, vendor_id, doc_type, doc_label, file_name, file_url, status, created_at)
         VALUES (?, ?, ?, ?, ?, ?, 'pending', ?)`
      );
      for (const doc of d.documents) {
        await insertDoc.run(`kyc_${crypto.randomUUID().slice(0, 10)}`, vendorId, doc.docType, doc.docLabel, doc.fileName, doc.fileUrl, now);
      }
    });

    res.json({ submitted: true, verificationStatus: 'submitted' });
  });

  // Private KYC upload (stored outside public /uploads)
  routes.post('/vendor/kyc/upload', requireAuth, requireRoles(...VENDOR_ROLES), requireLocalFileStorage, async (req: AuthedRequest, res) => {
    const vendor = await getVendorByUserId(req.user!.id);
    if (!vendor) {
      res.status(404).json({ error: 'Vendor profile not found.' });
      return;
    }
    const schema = z.object({
      docType: z.enum(['representative_id', 'company_reg', 'proof_of_address', 'cac_cert', 'cac_form_1_1', 'scuml_cert', 'other']),
      docLabel: z.string().trim().min(2).max(120),
      fileName: z.string().trim().min(1).max(140),
      mimeType: z.enum(['image/png', 'image/jpeg', 'application/pdf']),
      dataBase64: z.string().min(10).max(7_000_000),
    });
    const parsed = schema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: 'Allowed formats for verification documents: PDF, PNG, JPG (max 5MB).' });
      return;
    }

    const extMap: Record<string, string> = {
      'image/png': '.png',
      'image/jpeg': '.jpg',
      'application/pdf': '.pdf',
    };
    const docId = `kyc_${crypto.randomUUID().slice(0, 10)}`;
    const storedName = `${docId}-${Date.now()}${extMap[parsed.data.mimeType]}`;
    const targetPath = safeUploadPath(PRIVATE_KYC_DIR, storedName);
    if (!targetPath) {
      res.status(400).json({ error: 'Invalid document path.' });
      return;
    }
    const cleanBase64 = parsed.data.dataBase64.replace(/^data:[^;]+;base64,/, '');
    const buffer = Buffer.from(cleanBase64, 'base64');
    if (buffer.length > 5 * 1024 * 1024) {
      res.status(400).json({ error: 'Verification document exceeds 5MB limit.' });
      return;
    }
    fs.writeFileSync(targetPath, buffer);

    const now = new Date().toISOString();
    const privateUrl = `/api/vendor/kyc/documents/${docId}`;
    try {
      await db.prepare(
        `INSERT INTO kyc_documents (id, vendor_id, doc_type, doc_label, file_name, file_url, status, created_at)
         VALUES (?, ?, ?, ?, ?, ?, 'pending', ?)`
      ).run(docId, String(vendor.id), parsed.data.docType, parsed.data.docLabel, storedName, privateUrl, now);
    } catch (error) {
      if (fs.existsSync(targetPath)) fs.unlinkSync(targetPath);
      throw error;
    }

    res.status(201).json({
      document: {
        id: docId,
        vendorId: String(vendor.id),
        docType: parsed.data.docType,
        docLabel: parsed.data.docLabel,
        fileName: parsed.data.fileName,
        fileUrl: privateUrl,
        status: 'pending',
        reviewerNote: '',
        createdAt: now,
      },
    });
  });

  // Strictly authenticated owner-or-admin document retrieval
  routes.get('/vendor/kyc/documents/:docId', requireAuth, requireLocalFileStorage, async (req: AuthedRequest, res) => {
    const doc = await db
      .prepare(
        `SELECT d.*, v.user_id as owner_user_id
         FROM kyc_documents d
         JOIN vendor_profiles v ON v.id = d.vendor_id
         WHERE d.id = ?`
      )
      .get(req.params.docId) as Record<string, unknown> | undefined;

    if (!doc) {
      res.status(404).json({ error: 'Verification document not found.' });
      return;
    }
    const isOwner = String(doc.owner_user_id) === req.user!.id;
    const isAdmin = req.user!.role === 'admin';
    if (!isOwner && !isAdmin) {
      res.status(403).json({ error: 'You do not have permission to view this document.' });
      return;
    }

    const filePath = safeUploadPath(PRIVATE_KYC_DIR, String(doc.file_name));
    if (!filePath || !fs.existsSync(filePath)) {
      res.status(404).json({ error: 'Document file unavailable.' });
      return;
    }
    const ext = path.extname(filePath).toLowerCase();
    const contentType = ext === '.pdf' ? 'application/pdf' : ext === '.png' ? 'image/png' : 'image/jpeg';
    res.setHeader('Content-Type', contentType);
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('Content-Disposition', `inline; filename="${path.basename(filePath)}"`);
    fs.createReadStream(filePath).pipe(res);
  });

  routes.patch('/vendor/profile', requireAuth, requireRoles(...VENDOR_ROLES), async (req: AuthedRequest, res) => {
    const vendor = await getVendorByUserId(req.user!.id);
    if (!vendor) {
      res.status(404).json({ error: 'Vendor profile not found.' });
      return;
    }
    const schema = z.object({
      businessName: z.string().trim().min(2).max(120).optional(),
      representativeName: z.string().trim().min(2).max(100).optional(),
      representativeRole: z.string().trim().max(80).optional(),
      businessEmail: z.string().trim().max(120).optional(),
      businessPhone: z.string().trim().max(40).optional(),
      address: z.string().trim().max(240).optional(),
      abujaAddress: z.string().trim().max(200).optional(),
      city: z.string().trim().max(80).optional(),
      state: z.string().trim().max(80).optional(),
      country: z.string().trim().max(80).optional(),
      bio: z.string().trim().max(2000).optional(),
      logoUrl: z.string().trim().max(300).optional(),
      onboardingStep: z.number().int().min(1).max(7).optional(),
      onboardingCompleted: z.boolean().optional(),
      websiteStatus: z.enum(['not_requested', 'pending_provisioning']).optional(),
    });
    const parsed = schema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: 'Invalid profile update.' });
      return;
    }
    const d = parsed.data;

    // Post-verification company name & address lock
    const isLocked = Boolean(vendor.company_locked) || isVerifiedStatus(vendor.verification_status);
    if (isLocked) {
      const nameChanged = d.businessName !== undefined && d.businessName !== String(vendor.business_name);
      const addrChanged = d.address !== undefined && d.address !== String(vendor.address);
      if (nameChanged || addrChanged) {
        res.status(403).json({
          error:
            'Your verified company name and business address are locked. Submit an in-app Help & Support request for authorized updates.',
        });
        return;
      }
    }

    await db.prepare(
      `UPDATE vendor_profiles SET
        business_name = COALESCE(?, business_name),
        representative_name = COALESCE(?, representative_name),
        representative_role = COALESCE(?, representative_role),
        business_email = COALESCE(?, business_email),
        business_phone = COALESCE(?, business_phone),
        address = COALESCE(?, address),
        abuja_address = COALESCE(?, abuja_address),
        city = COALESCE(?, city),
        state = COALESCE(?, state),
        country = COALESCE(?, country),
        bio = COALESCE(?, bio),
        logo_url = COALESCE(?, logo_url),
        onboarding_step = COALESCE(?, onboarding_step),
        onboarding_completed = COALESCE(?, onboarding_completed),
        website_status = CASE WHEN website_status = 'provisioned' THEN website_status ELSE COALESCE(?, website_status) END
       WHERE id = ?`
    ).run(
      d.businessName ?? null,
      d.representativeName ?? null,
      d.representativeRole ?? null,
      d.businessEmail ?? null,
      d.businessPhone ?? null,
      d.address ?? null,
      d.abujaAddress ?? null,
      d.city ?? null,
      d.state ?? null,
      d.country ?? null,
      d.bio ?? null,
      d.logoUrl ?? null,
      d.onboardingStep ?? null,
      d.onboardingCompleted !== undefined ? (d.onboardingCompleted ? 1 : 0) : null,
      d.websiteStatus ?? null,
      String(vendor.id)
    );
    const updated = await getVendorByUserId(req.user!.id);
    res.json({ updated: true, vendorProfile: updated ? mapVendorRow(updated) : null });
  });

  routes.get('/vendor/team', requireAuth, requireRoles(...VENDOR_ROLES), async (req: AuthedRequest, res) => {
    const vendor = await getVendorByUserId(req.user!.id);
    if (!vendor) {
      res.status(404).json({ error: 'Vendor profile not found.' });
      return;
    }
    const rows = await db.prepare('SELECT * FROM agency_team_members WHERE vendor_id = ?').all(String(vendor.id)) as Record<string, unknown>[];
    res.json({
      team: rows.map((t) => ({
        id: String(t.id),
        vendorId: String(t.vendor_id),
        fullName: String(t.full_name),
        title: String(t.title),
        credentials: String(t.credentials || ''),
        bio: String(t.bio || ''),
        avatarUrl: String(t.avatar_url || ''),
        phone: String(t.phone || ''),
        email: String(t.email || ''),
      })),
    });
  });

  routes.post('/vendor/team', requireAuth, requireRoles(...VENDOR_ROLES), async (req: AuthedRequest, res) => {
    const vendor = await getVendorByUserId(req.user!.id);
    if (!vendor) {
      res.status(404).json({ error: 'Vendor profile not found.' });
      return;
    }
    const schema = z.object({
      fullName: z.string().trim().min(2).max(100),
      title: z.string().trim().min(2).max(100),
      credentials: z.string().trim().max(120).default(''),
      bio: z.string().trim().max(400).default(''),
      phone: z.string().trim().max(30).default(''),
      email: z.string().trim().email().max(120).optional(),
    });
    const parsed = schema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: 'Valid name and title required for team member.' });
      return;
    }
    const id = `tm_${crypto.randomUUID().slice(0, 8)}`;
    await db.prepare(
      `INSERT INTO agency_team_members (id, vendor_id, full_name, title, credentials, bio, avatar_url, phone, email)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`
    ).run(
      id,
      String(vendor.id),
      parsed.data.fullName,
      parsed.data.title,
      parsed.data.credentials,
      parsed.data.bio,
      '/src/assets/images/avatar_chief_emeka_1795687719662.jpg',
      parsed.data.phone,
      parsed.data.email || ''
    );
    res.status(201).json({ id });
  });

  routes.delete('/vendor/team/:memberId', requireAuth, requireRoles(...VENDOR_ROLES), async (req: AuthedRequest, res) => {
    const vendor = await getVendorByUserId(req.user!.id);
    if (!vendor) {
      res.status(404).json({ error: 'Vendor profile not found.' });
      return;
    }
    await db.prepare('DELETE FROM agency_team_members WHERE id = ? AND vendor_id = ?').run(req.params.memberId, String(vendor.id));
    res.json({ deleted: true });
  });

  // ==========================================
  // SECURE LOCAL FILE UPLOADS (SANDBOX STORAGE)
  // ==========================================

  routes.post('/uploads', requireAuth, requireLocalFileStorage, async (req: AuthedRequest, res) => {
    const schema = z.object({
      fileName: z.string().trim().min(1).max(140),
      mimeType: z.enum(['image/png', 'image/jpeg', 'image/webp', 'application/pdf']),
      dataBase64: z.string().min(10).max(7_000_000),
    });
    const parsed = schema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: 'Allowed formats: PNG, JPG, WEBP, PDF (max 5MB).' });
      return;
    }

    const extMap: Record<string, string> = {
      'image/png': '.png',
      'image/jpeg': '.jpg',
      'image/webp': '.webp',
      'application/pdf': '.pdf',
    };
    const ext = extMap[parsed.data.mimeType];
    const generatedName = `${Date.now()}-${crypto.randomUUID().slice(0, 8)}${ext}`;
    const targetPath = safeUploadPath(UPLOADS_DIR, generatedName);
    if (!targetPath) {
      res.status(400).json({ error: 'Invalid file path.' });
      return;
    }

    const cleanBase64 = parsed.data.dataBase64.replace(/^data:[^;]+;base64,/, '');
    const buffer = Buffer.from(cleanBase64, 'base64');
    if (buffer.length > 5 * 1024 * 1024) {
      res.status(400).json({ error: 'File exceeds 5MB upload limit.' });
      return;
    }
    fs.writeFileSync(targetPath, buffer);

    res.status(201).json({
      fileName: parsed.data.fileName,
      fileUrl: `/uploads/${generatedName}`,
      sizeBytes: buffer.length,
    });
  });

  // ==========================================
  // SUBSCRIPTIONS, PROMOTIONS & SIGNED WEBHOOKS
  // ==========================================

  routes.get('/billing/overview', requireAuth, requireRoles(...VENDOR_ROLES), async (req: AuthedRequest, res) => {
    const vendor = await getVendorByUserId(req.user!.id);
    if (!vendor) {
      res.status(404).json({ error: 'Vendor profile not found.' });
      return;
    }
    const vendorId = String(vendor.id);
    const subscription = await getActiveSubscription(vendorId);
    const effectivePlan = subscription ? SUBSCRIPTION_PLANS[subscription.planCode] : SUBSCRIPTION_PLANS.basic;

    const orders = await db
      .prepare('SELECT * FROM payment_orders WHERE vendor_id = ? ORDER BY created_at DESC LIMIT 30')
      .all(vendorId) as Record<string, unknown>[];
    const promotions = await db
      .prepare(
        `SELECT pp.*, p.title as property_title, p.ref_code as property_ref
         FROM property_promotions pp
         JOIN properties p ON p.id = pp.property_id
         WHERE pp.vendor_id = ?
         ORDER BY pp.created_at DESC LIMIT 50`
      )
      .all(vendorId) as Record<string, unknown>[];

    const usedListings = (
      await db
        .prepare("SELECT COUNT(*)::INTEGER as c FROM properties WHERE vendor_id = ? AND status IN ('published', 'pending_review')")
        .get(vendorId) as { c: number }
    ).c;
    const usedBoostedListings = (
      await db
        .prepare(
          "SELECT COUNT(DISTINCT property_id)::INTEGER as c FROM property_promotions WHERE vendor_id = ? AND status = 'active' AND (expires_at IS NULL OR expires_at = '' OR expires_at > ?)"
        )
        .get(vendorId, new Date().toISOString()) as { c: number }
    ).c;

    res.json({
      subscription,
      usage: {
        planCode: subscription?.planCode || null,
        maxListings: subscription ? effectivePlan.maxListings : 0,
        usedListings,
        maxBoostedListings: subscription ? effectivePlan.maxBoostedListings : 0,
        usedBoostedListings,
      },
      orders: orders.map((o) => ({
        id: String(o.id),
        reference: String(o.reference),
        orderType: String(o.order_type),
        targetId: String(o.target_id),
        paymentMethod: String(o.payment_method),
        subtotalNgn: Number(o.subtotal_ngn),
        discountNgn: Number(o.discount_ngn),
        vatNgn: Number(o.vat_ngn),
        totalNgn: Number(o.total_ngn),
        status: String(o.status),
        createdAt: String(o.created_at),
        verifiedAt: o.verified_at ? String(o.verified_at) : null,
      })),
      promotions: promotions.map((pm) => ({
        id: String(pm.id),
        propertyId: String(pm.property_id),
        propertyTitle: String(pm.property_title),
        propertyRef: String(pm.property_ref),
        packageCode: String(pm.package_code),
        status: String(pm.status),
        startsAt: String(pm.starts_at),
        expiresAt: pm.expires_at ? String(pm.expires_at) : null,
        viewsGenerated: Number(pm.views_generated),
        leadsGenerated: Number(pm.leads_generated),
        createdAt: String(pm.created_at),
      })),
    });
  });

  // Activate free Founding Vendor Program (Basic) — zero payment required
  routes.post('/billing/activate-free-basic', requireAuth, requireRoles(...VENDOR_ROLES), async (req: AuthedRequest, res) => {
    const vendor = await getVendorByUserId(req.user!.id);
    if (!vendor) {
      res.status(404).json({ error: 'Vendor profile not found.' });
      return;
    }
    const vendorId = String(vendor.id);
    const existing = await getActiveSubscription(vendorId);
    if (existing && (existing.planCode === 'standard' || existing.planCode === 'premium')) {
      res.status(400).json({ error: `You already have an active ${SUBSCRIPTION_PLANS[existing.planCode].shortName} subscription.` });
      return;
    }
    if (existing && existing.planCode === 'basic') {
      res.json({ activated: true, subscription: existing, alreadyActive: true });
      return;
    }
    const subId = `sub_${crypto.randomUUID().slice(0, 10)}`;
    const now = new Date().toISOString();
    await db.transaction(async () => {
      await db.prepare(
        `INSERT INTO subscriptions (id, vendor_id, plan_code, billing_months, status, starts_at, expires_at, auto_renew, created_at)
         VALUES (?, ?, 'basic', 0, 'active', ?, NULL, 0, ?)`
      ).run(subId, vendorId, now, now);

      await createNotification(
        req.user!.id,
        'Founding Vendor (Basic) Activated',
        'Your free Basic package is now active (up to 3 property listings and 2 boosted listings).',
        '/vendor/subscription'
      );
      await writeAuditLog(req.user!.id, req.user!.role, 'FREE_BASIC_ACTIVATED', 'subscription', subId, 'Founding Vendor Basic activated');
    });

    res.status(201).json({
      activated: true,
      subscription: {
        id: subId,
        vendorId,
        planCode: 'basic',
        billingMonths: 0,
        status: 'active',
        startsAt: now,
        expiresAt: null,
        autoRenew: false,
        createdAt: now,
      },
    });
  });

  async function activateOrderEntitlement(order: Record<string, unknown>, now: string): Promise<void> {
    const orderType = String(order.order_type);
    const targetId = String(order.target_id);
    const orderId = String(order.id);
    const userId = String(order.user_id);
    const ref = String(order.reference);

    if (orderType === 'subscription') {
      // Mark previous active subscriptions for this vendor as cancelled/superseded cleanly
      const subRow = await db.prepare('SELECT vendor_id, plan_code FROM subscriptions WHERE id = ?').get(targetId) as
        | { vendor_id: string; plan_code: string }
        | undefined;
      if (subRow) {
        await db.prepare("UPDATE subscriptions SET status = 'cancelled' WHERE vendor_id = ? AND status = 'active' AND id != ?").run(
          subRow.vendor_id,
          targetId
        );
      }
      await db.prepare("UPDATE subscriptions SET status = 'active' WHERE id = ?").run(targetId);
      await createNotification(
        userId,
        'Subscription Activated',
        `Order ${ref} confirmed. Your TREMP ${subRow ? SUBSCRIPTION_PLANS[subRow.plan_code as PlanCode]?.shortName || '' : ''} subscription is now active.`,
        '/vendor/subscription'
      );
    } else if (orderType === 'boost') {
      const batchItems = await db
        .prepare('SELECT promotion_id, property_id FROM boost_batch_items WHERE order_id = ?')
        .all(orderId) as Array<{ promotion_id: string; property_id: string }>;
      for (const item of batchItems) {
        await db.prepare("UPDATE property_promotions SET status = 'active', starts_at = ? WHERE id = ?").run(now, item.promotion_id);
        await db.prepare('UPDATE properties SET is_promoted = 1, promotion_tier = ? WHERE id = ?').run(targetId, item.property_id);
      }
      await createNotification(
        userId,
        'Listing Boost Activated',
        `Order ${ref} confirmed. ${batchItems.length} selected listing(s) are now boosted.`,
        '/vendor/promotions'
      );
    } else if (orderType === 'promotion') {
      await db.prepare("UPDATE property_promotions SET status = 'active' WHERE id = ?").run(targetId);
      const promoRow = await db.prepare('SELECT property_id, package_code FROM property_promotions WHERE id = ?').get(targetId) as
        | { property_id: string; package_code: string }
        | undefined;
      if (promoRow) {
        await db.prepare('UPDATE properties SET is_promoted = 1, promotion_tier = ? WHERE id = ?').run(
          promoRow.package_code,
          promoRow.property_id
        );
      }
      await createNotification(
        userId,
        'Listing Boost Activated',
        `Boost package activated for order ${ref}.`,
        '/vendor/promotions'
      );
    }
  }

  routes.post('/billing/orders', requireAuth, requireRoles(...VENDOR_ROLES), async (req: AuthedRequest, res) => {
    const vendor = await getVendorByUserId(req.user!.id);
    if (!vendor) {
      res.status(404).json({ error: 'Vendor profile not found.' });
      return;
    }

    const schema = z.discriminatedUnion('orderType', [
      z.object({
        orderType: z.literal('subscription'),
        planCode: z.enum(['standard', 'premium']),
        billingMonths: z.union([z.literal(1), z.literal(3), z.literal(6), z.literal(12)]).default(1),
        paymentMethod: z.enum(['card', 'bank_transfer', 'test_sandbox']).default('test_sandbox'),
        idempotencyKey: z.string().trim().min(6).max(120),
      }),
      z.object({
        orderType: z.literal('boost'),
        packageCode: z.enum(['boost_2', 'boost_3', 'boost_5', 'boost_10', 'boost_20']),
        propertyIds: z.array(z.string().trim().min(1)).min(1).max(20),
        paymentMethod: z.enum(['card', 'bank_transfer', 'test_sandbox']).default('test_sandbox'),
        idempotencyKey: z.string().trim().min(6).max(120),
      }),
    ]);

    const parsed = schema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: parsed.error.issues[0]?.message || 'Invalid checkout order.' });
      return;
    }

    const data = parsed.data;
    const vendorId = String(vendor.id);

    const existingOrder = await db
      .prepare('SELECT * FROM payment_orders WHERE idempotency_key = ?')
      .get(data.idempotencyKey) as Record<string, unknown> | undefined;
    if (existingOrder) {
      res.json({
        order: {
          id: String(existingOrder.id),
          reference: String(existingOrder.reference),
          status: String(existingOrder.status),
          totalNgn: Number(existingOrder.total_ngn),
        },
        deduplicated: true,
      });
      return;
    }

    const now = new Date().toISOString();
    const orderId = `ord_${crypto.randomUUID().slice(0, 10)}`;
    const reference = `TRMP-${crypto.randomInt(100000, 999999)}`;

    if (data.orderType === 'subscription') {
      const quote = calculateSubscriptionQuote(data.planCode, data.billingMonths);
      const subId = `sub_${crypto.randomUUID().slice(0, 10)}`;
      const exp = new Date(Date.now() + quote.months * 30 * 24 * 60 * 60 * 1000).toISOString();

      await db.transaction(async () => {
        await db.prepare(
          `INSERT INTO subscriptions (id, vendor_id, plan_code, billing_months, status, starts_at, expires_at, auto_renew, created_at)
           VALUES (?, ?, ?, ?, 'pending_payment', ?, ?, 0, ?)`
        ).run(subId, vendorId, data.planCode, quote.months, now, exp, now);

        await db.prepare(
          `INSERT INTO payment_orders (
            id, reference, user_id, vendor_id, order_type, target_id, payment_method,
            subtotal_ngn, discount_ngn, vat_ngn, total_ngn, total_usd, status, idempotency_key, created_at
          ) VALUES (?, ?, ?, ?, 'subscription', ?, ?, ?, 0, 0, ?, 0, 'pending', ?, ?)`
        ).run(orderId, reference, req.user!.id, vendorId, subId, data.paymentMethod, quote.grossNgn, quote.totalNgn, data.idempotencyKey, now);
      });

      res.status(201).json({
        order: {
          id: orderId,
          reference,
          orderType: 'subscription',
          targetId: subId,
          status: 'pending',
          subtotalNgn: quote.grossNgn,
          discountNgn: 0,
          vatNgn: 0,
          totalNgn: quote.totalNgn,
          testMode: true,
        },
      });
      return;
    }

    // Boost batch order — strict server-side package eligibility & limit enforcement
    const activeSub = await getActiveSubscription(vendorId);
    if (!activeSub) {
      res.status(403).json({
        error: 'Activate a subscription package (Basic Free, Standard, or Premium) before boosting listings.',
      });
      return;
    }
    const plan = SUBSCRIPTION_PLANS[activeSub.planCode];
    const pkg = getBoostPackageForPlan(activeSub.planCode, data.packageCode);
    if (!pkg) {
      res.status(403).json({
        error: `Boost package ${data.packageCode} is not available on your ${plan.shortName} plan.`,
      });
      return;
    }

    const uniqueIds = Array.from(new Set(data.propertyIds));
    if (uniqueIds.length !== pkg.listingCount) {
      res.status(400).json({
        error: `Select exactly ${pkg.listingCount} eligible listing(s) for the ${pkg.name} package.`,
      });
      return;
    }

    // Verify ownership of every selected property
    const verifyProp = db.prepare('SELECT id, vendor_id, status FROM properties WHERE id = ?');
    for (const pid of uniqueIds) {
      const pRow = await verifyProp.get(pid) as { id: string; vendor_id: string; status: string } | undefined;
      if (!pRow || pRow.vendor_id !== vendorId) {
        res.status(403).json({ error: 'One or more selected listings do not belong to your account.' });
        return;
      }
      if (pRow.status === 'rejected' || pRow.status === 'suspended' || pRow.status === 'sold') {
        res.status(400).json({ error: 'Rejected, suspended, or sold listings are not eligible for boosting.' });
        return;
      }
    }

    // Enforce plan max boosted listings limit
    const activeBoostRows = await db
      .prepare(
        "SELECT DISTINCT property_id FROM property_promotions WHERE vendor_id = ? AND status = 'active' AND (expires_at IS NULL OR expires_at = '' OR expires_at > ?)"
      )
      .all(vendorId, now) as Array<{ property_id: string }>;
    const alreadyBoostedSet = new Set(activeBoostRows.map((r) => r.property_id));
    const newlyBoostedCount = uniqueIds.filter((id) => !alreadyBoostedSet.has(id)).length;
    if (alreadyBoostedSet.size + newlyBoostedCount > plan.maxBoostedListings) {
      res.status(403).json({
        error: `Your ${plan.shortName} plan allows up to ${plan.maxBoostedListings} boosted listings simultaneously (currently ${alreadyBoostedSet.size}).`,
      });
      return;
    }

    const quote = calculateBoostQuote(activeSub.planCode, data.packageCode)!;

    await db.transaction(async () => {
      await db.prepare(
        `INSERT INTO payment_orders (
          id, reference, user_id, vendor_id, order_type, target_id, payment_method,
          subtotal_ngn, discount_ngn, vat_ngn, total_ngn, total_usd, status, idempotency_key, created_at
        ) VALUES (?, ?, ?, ?, 'boost', ?, ?, ?, 0, 0, ?, 0, 'pending', ?, ?)`
      ).run(
        orderId,
        reference,
        req.user!.id,
        vendorId,
        pkg.code,
        data.paymentMethod,
        quote.netNgn,
        quote.totalNgn,
        data.idempotencyKey,
        now
      );

      const insertPromo = db.prepare(
        `INSERT INTO property_promotions (id, property_id, vendor_id, package_code, status, starts_at, expires_at, created_at)
         VALUES (?, ?, ?, ?, 'awaiting_payment', ?, NULL, ?)`
      );
      const insertBatchItem = db.prepare(
        `INSERT INTO boost_batch_items (id, order_id, promotion_id, property_id, vendor_id, created_at)
         VALUES (?, ?, ?, ?, ?, ?)`
      );
      for (const pid of uniqueIds) {
        const promoId = `pmo_${crypto.randomUUID().slice(0, 10)}`;
        await insertPromo.run(promoId, pid, vendorId, pkg.code, now, now);
        await insertBatchItem.run(`bbi_${crypto.randomUUID().slice(0, 10)}`, orderId, promoId, pid, vendorId, now);
      }
    });

    res.status(201).json({
      order: {
        id: orderId,
        reference,
        orderType: 'boost',
        targetId: pkg.code,
        propertyIds: uniqueIds,
        status: 'pending',
        subtotalNgn: quote.netNgn,
        discountNgn: 0,
        vatNgn: 0,
        totalNgn: quote.totalNgn,
        testMode: true,
      },
    });
  });

  // Clearly labeled Test / Sandbox Checkout Confirmation (server-verified signed webhook execution)
  routes.post('/billing/sandbox-confirm/:reference', requireAuth, requireRoles(...VENDOR_ROLES), async (req: AuthedRequest, res) => {
    const vendor = await getVendorByUserId(req.user!.id);
    if (!vendor) {
      res.status(404).json({ error: 'Vendor profile not found.' });
      return;
    }
    const order = await db.prepare('SELECT * FROM payment_orders WHERE reference = ?').get(req.params.reference) as
      | Record<string, unknown>
      | undefined;
    if (!order || String(order.vendor_id) !== String(vendor.id)) {
      res.status(404).json({ error: 'Payment order not found.' });
      return;
    }

    const webhookPayloadObj = {
      eventId: `evt_sandbox_${order.reference}`,
      eventType: 'charge.verified',
      reference: String(order.reference),
      amountNgn: Number(order.total_ngn),
      sandbox: true,
    };
    const rawPayload = JSON.stringify(webhookPayloadObj);
    const signature = signWebhookPayload(rawPayload);
    const result = await processVerifiedWebhook(rawPayload, signature);
    res.json({ ...result, testMode: true });
  });

  // Public Signed Webhook Receiver (for external payment gateway signed callbacks)
  routes.post('/billing/webhook', async (req: AuthedRequest, res) => {
    const rawPayload = req.rawBody || JSON.stringify(req.body);
    const sigHeader = req.headers['x-trem-signature'] as string | undefined;
    if (!verifyWebhookSignature(rawPayload, sigHeader)) {
      res.status(401).json({ error: 'Invalid webhook signature.' });
      return;
    }
    const result = await processVerifiedWebhook(rawPayload, sigHeader || '');
    res.json(result);
  });

  async function processVerifiedWebhook(rawPayload: string, signature: string) {
    const payload = JSON.parse(rawPayload) as {
      eventId: string;
      eventType: string;
      reference: string;
      amountNgn: number;
    };
    const sigValid = verifyWebhookSignature(rawPayload, signature);
    if (!sigValid) {
      return { verified: false, error: 'Signature verification failed' };
    }

    return db.transaction(async () => {
      const existingEvent = await db.prepare('SELECT id FROM payment_events WHERE event_id = ?').get(payload.eventId);
      if (existingEvent) {
        return { verified: true, duplicateIgnored: true, reference: payload.reference };
      }

      const order = await db
        .prepare('SELECT * FROM payment_orders WHERE reference = ? FOR UPDATE')
        .get(payload.reference) as Record<string, unknown> | undefined;
      if (!order) {
        return { verified: false, error: 'Order not found' };
      }

      const now = new Date().toISOString();
      const event = await db.prepare(
        `INSERT INTO payment_events (id, order_reference, event_id, event_type, signature_valid, payload_json, processed_at)
         VALUES (?, ?, ?, ?, 1, ?, ?)
         ON CONFLICT (event_id) DO NOTHING`
      ).run(`pevt_${crypto.randomUUID().slice(0, 10)}`, payload.reference, payload.eventId, payload.eventType, rawPayload, now);
      if (!event.changes) {
        return { verified: true, duplicateIgnored: true, reference: payload.reference };
      }

      if (payload.eventType === 'charge.verified' && Number(payload.amountNgn) === Number(order.total_ngn)) {
        await db.prepare("UPDATE payment_orders SET status = 'successful', verified_at = ? WHERE id = ?").run(now, String(order.id));
        await activateOrderEntitlement(order, now);
        return { verified: true, activated: true, reference: payload.reference };
      }

      return { verified: true, activated: false, reference: payload.reference };
    });
  }

  // ==========================================
  // IN-APP HELP & SUPPORT ENQUIRIES
  // ==========================================

  routes.post('/support/enquiries', async (req: AuthedRequest, res) => {
    const authed = await resolveUser(req);
    const schema = z.object({
      fullName: z.string().trim().min(2).max(120),
      email: z.string().trim().email().max(120),
      phone: z.string().trim().max(30).optional(),
      category: z
        .enum(['general', 'verification', 'bank_reference', 'billing', 'company_update', 'technical'])
        .default('general'),
      subject: z.string().trim().min(3).max(160),
      message: z.string().trim().min(10).max(3000),
    });
    const parsed = schema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: parsed.error.issues[0]?.message || 'Complete all required support enquiry fields.' });
      return;
    }
    const id = `sup_${crypto.randomUUID().slice(0, 10)}`;
    const now = new Date().toISOString();
    await db.prepare(
      `INSERT INTO support_enquiries (
        id, user_id, full_name, email, phone, category, subject, message, status, admin_note, created_at, updated_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, 'open', '', ?, ?)`
    ).run(
      id,
      authed?.id || null,
      parsed.data.fullName,
      parsed.data.email.toLowerCase(),
      parsed.data.phone || '',
      parsed.data.category,
      parsed.data.subject,
      parsed.data.message,
      now,
      now
    );

    if (authed) {
      await createNotification(
        authed.id,
        'Support Request Received',
        `Your request "${parsed.data.subject}" has been logged with TREMP Support.`,
        '/vendor/support'
      );
    }
    res.status(201).json({ id, status: 'open', createdAt: now });
  });

  routes.get('/support/my-enquiries', requireAuth, async (req: AuthedRequest, res) => {
    const rows = await db
      .prepare('SELECT * FROM support_enquiries WHERE user_id = ? OR LOWER(email) = ? ORDER BY created_at DESC LIMIT 30')
      .all(req.user!.id, req.user!.email.toLowerCase()) as Record<string, unknown>[];
    res.json({
      enquiries: rows.map((r) => ({
        id: String(r.id),
        userId: r.user_id ? String(r.user_id) : null,
        fullName: String(r.full_name),
        email: String(r.email),
        phone: String(r.phone || ''),
        category: String(r.category),
        subject: String(r.subject),
        message: String(r.message),
        status: String(r.status),
        adminNote: String(r.admin_note || ''),
        createdAt: String(r.created_at),
        updatedAt: String(r.updated_at),
      })),
    });
  });

  // ==========================================
  // NOTIFICATIONS
  // ==========================================

  routes.get('/notifications', requireAuth, async (req: AuthedRequest, res) => {
    const rows = await db
      .prepare('SELECT * FROM notifications WHERE user_id = ? ORDER BY created_at DESC LIMIT 20')
      .all(req.user!.id) as Record<string, unknown>[];
    res.json({
      notifications: rows.map((n) => ({
        id: String(n.id),
        userId: String(n.user_id),
        title: String(n.title),
        body: String(n.body),
        link: String(n.link || '/'),
        isRead: Boolean(n.is_read),
        createdAt: String(n.created_at),
      })),
    });
  });

  routes.post('/notifications/read-all', requireAuth, async (req: AuthedRequest, res) => {
    await db.prepare('UPDATE notifications SET is_read = 1 WHERE user_id = ?').run(req.user!.id);
    res.json({ ok: true });
  });

  routes.post('/notifications/:id/read', requireAuth, async (req: AuthedRequest, res) => {
    await db.prepare('UPDATE notifications SET is_read = 1 WHERE id = ? AND user_id = ?').run(req.params.id, req.user!.id);
    res.json({ ok: true });
  });

  // ==========================================
  // PLATFORM ADMINISTRATION (ROLE: ADMIN ONLY)
  // ==========================================

  routes.get('/admin/overview', requireAuth, requireRoles('admin'), async (_req, res) => {
    const usersCount = (await db.prepare('SELECT COUNT(*)::INTEGER as c FROM users').get() as { c: number }).c;
    const vendorsPending = (
      await db
        .prepare("SELECT COUNT(*)::INTEGER as c FROM vendor_profiles WHERE verification_status IN ('pending', 'submitted', 'under_review', 'additional_info_required')")
        .get() as { c: number }
    ).c;
    const listingsPending = (await db.prepare("SELECT COUNT(*)::INTEGER as c FROM properties WHERE status = 'pending_review'").get() as { c: number }).c;
    const listingsPublished = (await db.prepare("SELECT COUNT(*)::INTEGER as c FROM properties WHERE status = 'published'").get() as { c: number }).c;
    const revenueNgn = (await db.prepare("SELECT COALESCE(SUM(total_ngn), 0)::DOUBLE PRECISION as s FROM payment_orders WHERE status IN ('verified', 'successful')").get() as { s: number }).s;
    const enquiriesCount = (await db.prepare('SELECT COUNT(*)::INTEGER as c FROM enquiries').get() as { c: number }).c;
    const openSupportCount = (await db.prepare("SELECT COUNT(*)::INTEGER as c FROM support_enquiries WHERE status != 'resolved'").get() as { c: number }).c;

    res.json({
      metrics: {
        usersCount,
        vendorsPending,
        listingsPending,
        listingsPublished,
        revenueNgn,
        enquiriesCount,
        openSupportCount,
      },
    });
  });

  routes.get('/admin/users', requireAuth, requireRoles('admin'), async (_req, res) => {
    const rows = await db
      .prepare('SELECT id, email, first_name, last_name, phone, role, status, email_verified, created_at FROM users ORDER BY created_at DESC')
      .all() as Record<string, unknown>[];
    res.json({
      users: rows.map((u) => ({
        id: String(u.id),
        email: String(u.email),
        firstName: String(u.first_name),
        lastName: String(u.last_name),
        phone: String(u.phone),
        role: String(u.role),
        status: String(u.status),
        emailVerified: Boolean(u.email_verified),
        createdAt: String(u.created_at),
      })),
    });
  });

  routes.post('/admin/users/:userId/status', requireAuth, requireRoles('admin'), async (req: AuthedRequest, res) => {
    const schema = z.object({ status: z.enum(['active', 'suspended']) });
    const parsed = schema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: 'Invalid status.' });
      return;
    }
    if (req.params.userId === req.user!.id) {
      res.status(400).json({ error: 'Cannot suspend your own administrator account.' });
      return;
    }
    await db.prepare('UPDATE users SET status = ? WHERE id = ?').run(parsed.data.status, req.params.userId);
    await writeAuditLog(req.user!.id, 'admin', `USER_${parsed.data.status.toUpperCase()}`, 'user', String(req.params.userId), '');
    res.json({ updated: true });
  });

  routes.get('/admin/vendors', requireAuth, requireRoles('admin'), async (_req, res) => {
    const vendors = await db
      .prepare(
        `SELECT v.*, u.email, u.phone
         FROM vendor_profiles v
         JOIN users u ON u.id = v.user_id
         ORDER BY CASE v.verification_status
                    WHEN 'submitted' THEN 0
                    WHEN 'pending' THEN 1
                    WHEN 'under_review' THEN 2
                    WHEN 'additional_info_required' THEN 3
                    WHEN 'not_started' THEN 4
                    WHEN 'unverified' THEN 5
                    WHEN 'rejected' THEN 6
                    ELSE 7
                  END ASC,
                  v.created_at DESC`
      )
      .all() as Record<string, unknown>[];

    const docs = await db.prepare('SELECT * FROM kyc_documents ORDER BY created_at DESC').all() as Record<string, unknown>[];

    res.json({
      vendors: vendors.map((v) => ({
        ...mapVendorRow(v),
        email: String(v.email),
        phone: String(v.phone),
        documents: docs
          .filter((d) => String(d.vendor_id) === String(v.id))
          .map((d) => ({
            id: String(d.id),
            docType: String(d.doc_type),
            docLabel: String(d.doc_label),
            fileName: String(d.file_name),
            fileUrl: String(d.file_url),
            status: String(d.status),
            reviewerNote: String(d.reviewer_note || ''),
          })),
      })),
    });
  });

  routes.post('/admin/vendors/:vendorId/identity', requireAuth, requireRoles('admin'), async (req: AuthedRequest, res) => {
    const schema = z.object({
      decision: z.enum(['under_review', 'approved', 'rejected']),
      notes: z.string().trim().max(400).default(''),
    });
    const parsed = schema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: 'Invalid identity decision.' });
      return;
    }
    const vendor = await db.prepare('SELECT id, user_id, business_name FROM vendor_profiles WHERE id = ?').get(req.params.vendorId) as
      | { id: string; user_id: string; business_name: string }
      | undefined;
    if (!vendor) {
      res.status(404).json({ error: 'Vendor not found.' });
      return;
    }
    const now = new Date().toISOString();
    await db.transaction(async () => {
      await db.prepare('UPDATE vendor_profiles SET identity_status = ?, identity_notes = ?, verification_updated_at = ? WHERE id = ?').run(
        parsed.data.decision,
        parsed.data.notes,
        now,
        vendor.id
      );
      await createNotification(
        vendor.user_id,
        `Identity Verification ${parsed.data.decision === 'approved' ? 'Approved' : 'Update'}`,
        parsed.data.notes || `Your identity verification status is now ${parsed.data.decision.replace('_', ' ')}.`,
        '/vendor/verification'
      );
      await writeAuditLog(req.user!.id, 'admin', `IDENTITY_${parsed.data.decision.toUpperCase()}`, 'vendor_profile', vendor.id, parsed.data.notes);
    });
    res.json({ updated: true, identityStatus: parsed.data.decision });
  });

  routes.post('/admin/vendors/:vendorId/verify', requireAuth, requireRoles('admin'), async (req: AuthedRequest, res) => {
    const schema = z.object({
      decision: z.enum(['under_review', 'additional_info_required', 'approved', 'verified', 'rejected']),
      notes: z.string().trim().max(500).default(''),
      provider: z.string().trim().max(80).optional(),
      reference: z.string().trim().max(120).optional(),
      websiteStatus: z.enum(['not_requested', 'pending_provisioning', 'provisioned']).optional(),
      websiteUrl: z.string().trim().max(260).optional(),
      overrideBusinessName: z.string().trim().min(2).max(120).optional(),
      overrideAddress: z.string().trim().min(4).max(240).optional(),
    });
    const parsed = schema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: 'Invalid verification decision.' });
      return;
    }
    const vendor = await db.prepare('SELECT id, user_id, business_name, website_status FROM vendor_profiles WHERE id = ?').get(req.params.vendorId) as
      | { id: string; user_id: string; business_name: string; website_status: string }
      | undefined;
    if (!vendor) {
      res.status(404).json({ error: 'Vendor not found.' });
      return;
    }

    const normalizedDecision = parsed.data.decision === 'verified' ? 'approved' : parsed.data.decision;
    const now = new Date().toISOString();
    const docStatus =
      normalizedDecision === 'approved' ? 'approved' : normalizedDecision === 'rejected' ? 'rejected' : 'pending';
    const nextWebsiteStatus =
      parsed.data.websiteStatus ??
      (normalizedDecision === 'approved' && vendor.website_status === 'not_requested'
        ? 'pending_provisioning'
        : vendor.website_status);
    const shouldLock = normalizedDecision === 'approved' ? 1 : null;

    await db.transaction(async () => {
      await db.prepare(
      `UPDATE vendor_profiles
       SET verification_status = ?,
           verification_notes = ?,
           verification_provider = COALESCE(?, verification_provider),
           verification_reference = COALESCE(?, verification_reference),
           verification_updated_at = ?,
           company_locked = COALESCE(?, company_locked),
           website_status = ?,
           website_url = COALESCE(?, website_url),
           business_name = COALESCE(?, business_name),
           address = COALESCE(?, address)
       WHERE id = ?`
      ).run(
        normalizedDecision,
        parsed.data.notes,
        parsed.data.provider ?? null,
        parsed.data.reference ?? null,
        now,
        shouldLock,
        nextWebsiteStatus,
        parsed.data.websiteUrl ?? null,
        parsed.data.overrideBusinessName ?? null,
        parsed.data.overrideAddress ?? null,
        vendor.id
      );

      await db.prepare('UPDATE kyc_documents SET status = ?, reviewer_note = ? WHERE vendor_id = ?').run(
        docStatus,
        parsed.data.notes,
        vendor.id
      );
      await db.prepare('UPDATE verification_applications SET status = ?, reviewer_note = ?, reviewed_at = ?, updated_at = ? WHERE vendor_id = ?').run(
        normalizedDecision,
        parsed.data.notes,
        now,
        now,
        vendor.id
      );

    const notifTitle =
      normalizedDecision === 'approved'
        ? 'Verified Agent Badge Approved'
        : normalizedDecision === 'additional_info_required'
          ? 'Additional Verification Information Required'
          : normalizedDecision === 'under_review'
            ? 'Verification Under Manual Review'
            : 'Verification Update Required';

      await createNotification(
        vendor.user_id,
        notifTitle,
        parsed.data.notes || `Your verification status for ${vendor.business_name} is now ${normalizedDecision.replace(/_/g, ' ')}.`,
        '/vendor/verification'
      );
      await writeAuditLog(
        req.user!.id,
        'admin',
        `VENDOR_${normalizedDecision.toUpperCase()}`,
        'vendor_profile',
        vendor.id,
        parsed.data.notes
      );
    });
    res.json({
      updated: true,
      verificationStatus: normalizedDecision,
      websiteStatus: nextWebsiteStatus,
      verificationUpdatedAt: now,
    });
  });

  routes.post('/admin/vendors/:vendorId/subscription', requireAuth, requireRoles('admin'), async (req: AuthedRequest, res) => {
    const schema = z.object({
      planCode: z.enum(['basic', 'standard', 'premium']),
      status: z.enum(['active', 'cancelled', 'expired']).default('active'),
      months: z.number().int().min(0).max(24).default(1),
    });
    const parsed = schema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: 'Invalid subscription update.' });
      return;
    }
    const vendor = await db.prepare('SELECT id, user_id FROM vendor_profiles WHERE id = ?').get(req.params.vendorId) as
      | { id: string; user_id: string }
      | undefined;
    if (!vendor) {
      res.status(404).json({ error: 'Vendor not found.' });
      return;
    }
    const now = new Date().toISOString();
    const exp =
      parsed.data.planCode === 'basic'
        ? null
        : new Date(Date.now() + Math.max(1, parsed.data.months) * 30 * 24 * 60 * 60 * 1000).toISOString();
    const billingMonths = parsed.data.planCode === 'basic' ? 0 : ([1, 3, 6, 12].includes(parsed.data.months) ? parsed.data.months : 1);
    const subId = `sub_${crypto.randomUUID().slice(0, 10)}`;
    await db.transaction(async () => {
      await db.prepare("UPDATE subscriptions SET status = 'cancelled' WHERE vendor_id = ? AND status = 'active'").run(vendor.id);
      await db.prepare(
        `INSERT INTO subscriptions (id, vendor_id, plan_code, billing_months, status, starts_at, expires_at, auto_renew, created_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, 0, ?)`
      ).run(subId, vendor.id, parsed.data.planCode, billingMonths, parsed.data.status, now, exp, now);

      await writeAuditLog(req.user!.id, 'admin', 'ADMIN_SET_SUBSCRIPTION', 'vendor_profile', vendor.id, `${parsed.data.planCode}:${parsed.data.status}`);
    });
    res.json({ updated: true, subscriptionId: subId });
  });

  routes.post('/admin/payments/:orderId/status', requireAuth, requireRoles('admin'), async (req: AuthedRequest, res) => {
    const schema = z.object({ status: z.enum(['successful', 'failed', 'cancelled', 'refunded']) });
    const parsed = schema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: 'Invalid payment status.' });
      return;
    }
    const order = await db.prepare('SELECT * FROM payment_orders WHERE id = ?').get(req.params.orderId) as
      | Record<string, unknown>
      | undefined;
    if (!order) {
      res.status(404).json({ error: 'Payment order not found.' });
      return;
    }
    const now = new Date().toISOString();
    await db.transaction(async () => {
      await db.prepare('UPDATE payment_orders SET status = ?, verified_at = ? WHERE id = ?').run(
        parsed.data.status,
        parsed.data.status === 'successful' ? now : order.verified_at ? String(order.verified_at) : null,
        String(order.id)
      );
      if (parsed.data.status === 'successful') {
        await activateOrderEntitlement(order, now);
      }
      await writeAuditLog(req.user!.id, 'admin', `PAYMENT_${parsed.data.status.toUpperCase()}`, 'payment_order', String(order.id), String(order.reference));
    });
    res.json({ updated: true, status: parsed.data.status });
  });

  routes.post('/admin/properties/:propertyId/boost', requireAuth, requireRoles('admin'), async (req: AuthedRequest, res) => {
    const schema = z.object({ active: z.boolean() });
    const parsed = schema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: 'Invalid boost toggle.' });
      return;
    }
    const prop = await db.prepare('SELECT id, vendor_id FROM properties WHERE id = ?').get(req.params.propertyId) as
      | { id: string; vendor_id: string }
      | undefined;
    if (!prop) {
      res.status(404).json({ error: 'Property not found.' });
      return;
    }
    await db.transaction(async () => {
      await db.prepare('UPDATE properties SET is_promoted = ?, promotion_tier = ? WHERE id = ?').run(
        parsed.data.active ? 1 : 0,
        parsed.data.active ? 'admin_boost' : null,
        prop.id
      );
      if (!parsed.data.active) {
        await db.prepare("UPDATE property_promotions SET status = 'expired' WHERE property_id = ? AND status = 'active'").run(prop.id);
      }
      await writeAuditLog(req.user!.id, 'admin', parsed.data.active ? 'BOOST_ACTIVATED' : 'BOOST_DEACTIVATED', 'property', prop.id, '');
    });
    res.json({ updated: true, active: parsed.data.active });
  });

  routes.get('/admin/support', requireAuth, requireRoles('admin'), async (_req, res) => {
    const rows = await db.prepare('SELECT * FROM support_enquiries ORDER BY status = \'resolved\' ASC, created_at DESC LIMIT 60').all() as Record<string, unknown>[];
    res.json({
      enquiries: rows.map((r) => ({
        id: String(r.id),
        userId: r.user_id ? String(r.user_id) : null,
        fullName: String(r.full_name),
        email: String(r.email),
        phone: String(r.phone || ''),
        category: String(r.category),
        subject: String(r.subject),
        message: String(r.message),
        status: String(r.status),
        adminNote: String(r.admin_note || ''),
        createdAt: String(r.created_at),
        updatedAt: String(r.updated_at),
      })),
    });
  });

  routes.patch('/admin/support/:id', requireAuth, requireRoles('admin'), async (req: AuthedRequest, res) => {
    const schema = z.object({
      status: z.enum(['open', 'in_progress', 'resolved']),
      adminNote: z.string().trim().max(1000).optional(),
    });
    const parsed = schema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: 'Invalid support ticket update.' });
      return;
    }
    const existing = await db.prepare('SELECT * FROM support_enquiries WHERE id = ?').get(req.params.id) as Record<string, unknown> | undefined;
    if (!existing) {
      res.status(404).json({ error: 'Support enquiry not found.' });
      return;
    }
    await db.transaction(async () => {
      await db.prepare('UPDATE support_enquiries SET status = ?, admin_note = COALESCE(?, admin_note), updated_at = ? WHERE id = ?').run(
        parsed.data.status,
        parsed.data.adminNote ?? null,
        new Date().toISOString(),
        req.params.id
      );
      if (existing.user_id) {
        await createNotification(
          String(existing.user_id),
          `Support Ticket ${parsed.data.status.replace('_', ' ')}`,
          `Your request "${String(existing.subject)}" has been updated by TREMP Support.`,
          '/vendor/support'
        );
      }
      await writeAuditLog(req.user!.id, 'admin', `SUPPORT_${parsed.data.status.toUpperCase()}`, 'support_enquiry', String(req.params.id), '');
    });
    res.json({ updated: true });
  });

  routes.get('/admin/listings', requireAuth, requireRoles('admin'), async (_req, res) => {
    const rows = await db
      .prepare(
        `SELECT p.*, v.business_name as vendor_name, v.slug as vendor_slug, v.entity_type as vendor_entity_type,
                v.verification_status as vendor_verification_status
         FROM properties p
         JOIN vendor_profiles v ON v.id = p.vendor_id
         ORDER BY p.status = 'pending_review' DESC, p.updated_at DESC`
      )
      .all() as Record<string, unknown>[];
    const allLegalDocs = await db
      .prepare('SELECT * FROM property_legal_documents ORDER BY created_at DESC')
      .all() as Record<string, unknown>[];

    res.json({
      listings: rows.map((row) => ({
        ...mapPropertyRow(row),
        legalDocuments: allLegalDocs
          .filter((d) => String(d.property_id) === String(row.id))
          .map((d) => ({
            id: String(d.id),
            propertyId: String(d.property_id),
            vendorId: String(d.vendor_id),
            docType: String(d.doc_type),
            docLabel: String(d.doc_label),
            fileName: String(d.file_name),
            mimeType: String(d.mime_type),
            fileSize: Number(d.file_size || 0),
            fileUrl: `/api/vendor/properties/${String(d.property_id)}/legal-docs/${String(d.id)}/file`,
            status: String(d.status || 'documents_uploaded'),
            reviewerNote: String(d.reviewer_note || ''),
            createdAt: String(d.created_at),
          })),
      })),
    });
  });

  routes.post('/admin/listings/:propertyId/legal-docs/review', requireAuth, requireRoles('admin'), async (req: AuthedRequest, res) => {
    const schema = z.object({
      status: z.enum([
        'not_submitted',
        'documents_uploaded',
        'awaiting_review',
        'under_review',
        'additional_documents_required',
        'approved',
        'rejected',
      ]),
      note: z.string().trim().max(500).default(''),
    });
    const parsed = schema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: 'Invalid legal documentation status.' });
      return;
    }
    const prop = await db
      .prepare(
        `SELECT p.id, p.title, p.vendor_id, v.user_id
         FROM properties p JOIN vendor_profiles v ON v.id = p.vendor_id
         WHERE p.id = ?`
      )
      .get(req.params.propertyId) as { id: string; title: string; vendor_id: string; user_id: string } | undefined;
    if (!prop) {
      res.status(404).json({ error: 'Property not found.' });
      return;
    }
    const now = new Date().toISOString();
    await db.transaction(async () => {
      await db.prepare('UPDATE property_legal_documents SET status = ?, reviewer_note = ? WHERE property_id = ?').run(
        parsed.data.status,
        parsed.data.note,
        prop.id
      );
      await db.prepare('UPDATE properties SET legal_doc_status = ?, legal_doc_note = ?, updated_at = ? WHERE id = ?').run(
        parsed.data.status,
        parsed.data.note,
        now,
        prop.id
      );
      await createNotification(
        prop.user_id,
        'Property Legal Docs Updated',
        `Legal documentation for "${prop.title}" is now marked "${parsed.data.status.replace(/_/g, ' ')}".${parsed.data.note ? ` Note: ${parsed.data.note}` : ''}`,
        `/vendor/properties/${prop.id}/edit`
      );
      await writeAuditLog(req.user!.id, 'admin', 'LEGAL_DOC_REVIEW', 'property', prop.id, `${parsed.data.status}${parsed.data.note ? `: ${parsed.data.note}` : ''}`);
    });
    res.json({ updated: true, legalDocStatus: parsed.data.status });
  });

  routes.post('/admin/listings/:propertyId/moderate', requireAuth, requireRoles('admin'), async (req: AuthedRequest, res) => {
    const schema = z.object({
      status: z.enum(['published', 'rejected', 'suspended']),
      note: z.string().trim().max(400).default(''),
      isFeatured: z.boolean().optional(),
    });
    const parsed = schema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: 'Invalid moderation action.' });
      return;
    }
    const prop = await db
      .prepare(
        `SELECT p.id, p.title, p.vendor_id, v.user_id
         FROM properties p JOIN vendor_profiles v ON v.id = p.vendor_id
         WHERE p.id = ?`
      )
      .get(req.params.propertyId) as { id: string; title: string; vendor_id: string; user_id: string } | undefined;

    if (!prop) {
      res.status(404).json({ error: 'Listing not found.' });
      return;
    }

    await db.transaction(async () => {
      await db.prepare(
        `UPDATE properties SET status = ?, moderation_note = ?, is_featured = COALESCE(?, is_featured), updated_at = ? WHERE id = ?`
      ).run(
        parsed.data.status,
        parsed.data.note,
        parsed.data.isFeatured !== undefined ? (parsed.data.isFeatured ? 1 : 0) : null,
        new Date().toISOString(),
        prop.id
      );

      await createNotification(
        prop.user_id,
        `Listing ${parsed.data.status === 'published' ? 'Published' : parsed.data.status}`,
        `${prop.title} was reviewed by TREMP Moderation.${parsed.data.note ? ` Note: ${parsed.data.note}` : ''}`,
        '/vendor/properties'
      );
      await writeAuditLog(
        req.user!.id,
        'admin',
        `LISTING_${parsed.data.status.toUpperCase()}`,
        'property',
        prop.id,
        parsed.data.note
      );
    });
    res.json({ updated: true, status: parsed.data.status });
  });

  routes.get('/admin/commercial', requireAuth, requireRoles('admin'), async (_req, res) => {
    const subscriptions = await db
      .prepare(
        `SELECT s.*, v.business_name
         FROM subscriptions s JOIN vendor_profiles v ON v.id = s.vendor_id
         ORDER BY s.created_at DESC LIMIT 40`
      )
      .all() as Record<string, unknown>[];
    const orders = await db
      .prepare(
        `SELECT po.*, v.business_name
         FROM payment_orders po JOIN vendor_profiles v ON v.id = po.vendor_id
         ORDER BY po.created_at DESC LIMIT 40`
      )
      .all() as Record<string, unknown>[];
    const promotions = await db
      .prepare(
        `SELECT pp.*, p.title as property_title, v.business_name
         FROM property_promotions pp
         JOIN properties p ON p.id = pp.property_id
         JOIN vendor_profiles v ON v.id = pp.vendor_id
         ORDER BY pp.created_at DESC LIMIT 40`
      )
      .all() as Record<string, unknown>[];

    res.json({ subscriptions, orders, promotions });
  });

  routes.get('/admin/audit-logs', requireAuth, requireRoles('admin'), async (_req, res) => {
    const logs = await db.prepare('SELECT * FROM audit_logs ORDER BY created_at DESC LIMIT 60').all() as Record<string, unknown>[];
    res.json({
      logs: logs.map((l) => ({
        id: String(l.id),
        actorUserId: String(l.actor_user_id),
        actorRole: String(l.actor_role),
        action: String(l.action),
        targetType: String(l.target_type),
        targetId: String(l.target_id),
        details: String(l.details || ''),
        createdAt: String(l.created_at),
      })),
    });
  });

  return router;
}
