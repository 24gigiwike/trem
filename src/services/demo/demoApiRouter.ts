import {
  DEMO_REMEMBER_ME_TTL_MS,
  DEMO_SESSION_TTL_MS,
} from '../auth/config';
import {
  generateId,
  generateResetToken,
  generateSessionToken,
  hashPassword,
  sha256Hex,
  verifyPassword,
} from '../auth/crypto';
import {
  DEMO_STORES,
  getStoredSessionToken,
  idbDelete,
  idbGet,
  idbGetAll,
  idbGetAllByIndex,
  idbGetByIndex,
  idbPut,
  resetDemoDatabase,
  setStoredSessionToken,
  type DemoKycDocRecord,
  type DemoMetaRecord,
  type DemoOrderRecord,
  type DemoPropertyLegalDocRecord,
  type DemoPropertyRecord,
  type DemoResetTokenRecord,
  type DemoSavedRecord,
  type DemoSessionRecord,
  type DemoSubscriptionRecord,
  type DemoUserRecord,
  type DemoVerificationAppRecord,
} from './demoDb';
import { SHOWCASE_AGENCIES, SHOWCASE_PROPERTIES } from './publicCatalog';
import {
  calculateBoostQuote,
  calculateSubscriptionQuote,
  getBoostPackageForPlan,
  SUBSCRIPTION_PLANS,
} from '../../shared/commercial';
import {
  ALLOWED_LEGAL_DOC_MIME_TYPES,
  getLegalTitleCategoryLabel,
  LEGAL_TITLE_DOC_CATEGORIES,
  MAX_LEGAL_DOC_SIZE_BYTES,
} from '../../shared/legalDocs';
import {
  isCompanyVerificationEligible,
  isVendorRole,
  type AuditLogEntry,
  type LegalDocStatus,
  type LegalTitleDocType,
  type BoostPackageCode,
  type EnquiryRecord,
  type NotificationItem,
  type PaymentOrderStatus,
  type PlanCode,
  type PromotionRecord,
  type PropertyListing,
  type PublicAccountRole,
  type SupportEnquiry,
  type UserAccount,
  type VendorProfile,
  type WebsiteProvisionStatus,
} from '../../shared/types';
import { isVerifiedStatus } from '../../shared/verification';

export class DemoApiError extends Error {
  status: number;
  constructor(status: number, message: string) {
    super(message);
    this.status = status;
  }
}

function sanitizeSlug(value: string): string {
  return value
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 64);
}

function toPublicUser(u: DemoUserRecord): UserAccount {
  return {
    id: u.id,
    email: u.email,
    firstName: u.firstName,
    lastName: u.lastName,
    phone: u.phone,
    role: u.role,
    status: u.status,
    emailVerified: u.emailVerified,
    avatarUrl: u.avatarUrl || '',
    onboardingStep: u.onboardingStep ?? 1,
    onboardingCompleted: Boolean(u.onboardingCompleted),
    createdAt: u.createdAt,
  };
}

function parseJsonBody(body?: BodyInit | null): Record<string, unknown> {
  if (!body) return {};
  if (typeof body === 'string') {
    try {
      const parsed = JSON.parse(body);
      return parsed && typeof parsed === 'object' ? (parsed as Record<string, unknown>) : {};
    } catch {
      return {};
    }
  }
  return {};
}

async function fileToDataUrl(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result || ''));
    reader.onerror = () => reject(new Error('Unable to read uploaded file.'));
    reader.readAsDataURL(file);
  });
}

async function writeNotification(userId: string, title: string, body: string, link: string): Promise<void> {
  const notif: NotificationItem = {
    id: generateId('ntf'),
    userId,
    title,
    body,
    link,
    isRead: false,
    createdAt: new Date().toISOString(),
  };
  await idbPut(DEMO_STORES.notifications, notif);
}

async function writeAuditLog(
  actorUserId: string,
  actorRole: string,
  action: string,
  targetType: string,
  targetId: string,
  details: string
): Promise<void> {
  const entry: AuditLogEntry = {
    id: generateId('aud'),
    actorUserId,
    actorRole,
    action,
    targetType,
    targetId,
    details,
    createdAt: new Date().toISOString(),
  };
  await idbPut(DEMO_STORES.auditLogs, entry);
}

async function getActiveSubscriptionForVendor(vendorId: string): Promise<DemoSubscriptionRecord | null> {
  const subs = await idbGetAllByIndex<DemoSubscriptionRecord>(DEMO_STORES.subscriptions, 'vendorId', vendorId);
  const now = new Date().toISOString();
  const active = subs
    .filter((s) => s.status === 'active' && (!s.expiresAt || s.expiresAt > now))
    .sort((a, b) => b.createdAt.localeCompare(a.createdAt));
  return active[0] || null;
}

async function createDemoSession(userId: string, rememberMe = false): Promise<string> {
  const rawToken = generateSessionToken();
  const tokenHash = await sha256Hex(rawToken);
  const now = Date.now();
  const ttl = rememberMe ? DEMO_REMEMBER_ME_TTL_MS : DEMO_SESSION_TTL_MS;
  const session: DemoSessionRecord = {
    tokenHash,
    userId,
    rememberMe,
    createdAt: new Date(now).toISOString(),
    expiresAt: new Date(now + ttl).toISOString(),
  };
  await idbPut(DEMO_STORES.sessions, session);
  setStoredSessionToken(rawToken);
  return rawToken;
}

async function resolveDemoUser(explicitToken?: string | null): Promise<DemoUserRecord | null> {
  const rawToken = explicitToken || getStoredSessionToken();
  if (!rawToken) return null;
  const tokenHash = await sha256Hex(rawToken);
  const session = await idbGet<DemoSessionRecord>(DEMO_STORES.sessions, tokenHash);
  if (!session) {
    if (!explicitToken) setStoredSessionToken(null);
    return null;
  }
  if (session.expiresAt <= new Date().toISOString()) {
    await idbDelete(DEMO_STORES.sessions, tokenHash);
    if (!explicitToken) setStoredSessionToken(null);
    return null;
  }
  const user = await idbGet<DemoUserRecord>(DEMO_STORES.users, session.userId);
  if (!user || user.status !== 'active') {
    await idbDelete(DEMO_STORES.sessions, tokenHash);
    if (!explicitToken) setStoredSessionToken(null);
    return null;
  }
  return user;
}

function extractBearerToken(headers?: HeadersInit): string | null {
  if (!headers) return null;
  const h = new Headers(headers);
  const auth = h.get('Authorization') || '';
  if (auth.startsWith('Bearer ')) return auth.slice(7).trim() || null;
  return null;
}

async function buildMeResponse(user: DemoUserRecord) {
  const vendor = isVendorRole(user.role)
    ? (await idbGetByIndex<VendorProfile>(DEMO_STORES.profiles, 'userId', user.id)) || null
    : null;
  const subscription = vendor ? await getActiveSubscriptionForVendor(vendor.id) : null;
  const notifs = await idbGetAllByIndex<NotificationItem>(DEMO_STORES.notifications, 'userId', user.id);
  const saved = await idbGetAllByIndex<DemoSavedRecord>(DEMO_STORES.savedProperties, 'userId', user.id);
  return {
    user: toPublicUser(user),
    vendorProfile: vendor,
    subscription,
    unreadNotifications: notifs.filter((n) => !n.isRead).length,
    savedIds: saved.map((s) => s.propertyId),
  };
}

async function requireAuth(headers?: HeadersInit): Promise<DemoUserRecord> {
  const user = await resolveDemoUser(extractBearerToken(headers));
  if (!user) throw new DemoApiError(401, 'Please sign in to continue.');
  return user;
}

async function requireVendor(headers?: HeadersInit): Promise<{ user: DemoUserRecord; vendor: VendorProfile }> {
  const user = await requireAuth(headers);
  if (!isVendorRole(user.role)) {
    throw new DemoApiError(403, 'A vendor account is required to access this workspace.');
  }
  const vendor = await idbGetByIndex<VendorProfile>(DEMO_STORES.profiles, 'userId', user.id);
  if (!vendor) {
    throw new DemoApiError(404, 'Vendor profile not found.');
  }
  return { user, vendor };
}

async function requireAdmin(headers?: HeadersInit): Promise<DemoUserRecord> {
  const user = await requireAuth(headers);
  if (user.role !== 'admin') {
    throw new DemoApiError(403, 'Administrator access is required.');
  }
  return user;
}

async function getAllPublicProperties(): Promise<PropertyListing[]> {
  const userProps = await idbGetAll<DemoPropertyRecord>(DEMO_STORES.properties);
  const profiles = await idbGetAll<VendorProfile>(DEMO_STORES.profiles);
  const profileMap = new Map(profiles.map((p) => [p.id, p]));

  const publishedUserProps: PropertyListing[] = userProps
    .filter((p) => p.status === 'published')
    .map((p) => {
      const vp = profileMap.get(p.vendorId);
      const { ownerId: _ownerId, ...rest } = p;
      return {
        ...rest,
        vendorName: vp?.businessName || p.vendorName,
        vendorSlug: vp?.slug || p.vendorSlug,
        vendorEntityType: vp?.entityType || p.vendorEntityType,
        vendorVerified: vp ? isVerifiedStatus(vp.verificationStatus) : false,
        vendorVerificationStatus: vp?.verificationStatus || 'not_started',
      };
    });

  return [...publishedUserProps, ...SHOWCASE_PROPERTIES].sort((a, b) => {
    if (a.isPromoted !== b.isPromoted) return a.isPromoted ? -1 : 1;
    return b.createdAt.localeCompare(a.createdAt);
  });
}

async function activateOrderEntitlement(order: DemoOrderRecord, now: string): Promise<void> {
  if (order.orderType === 'subscription') {
    const planCode = (order.targetId || 'standard') as PlanCode;
    const months = Number(order.billingMonths || 1);
    const prevSubs = await idbGetAllByIndex<DemoSubscriptionRecord>(DEMO_STORES.subscriptions, 'vendorId', order.vendorId);
    for (const s of prevSubs) {
      if (s.status === 'active') {
        await idbPut(DEMO_STORES.subscriptions, { ...s, status: 'cancelled' });
      }
    }
    const expiresAt =
      planCode === 'basic'
        ? null
        : new Date(Date.now() + months * 30 * 24 * 60 * 60 * 1000).toISOString();
    const sub: DemoSubscriptionRecord = {
      id: generateId('sub'),
      vendorId: order.vendorId,
      userId: order.userId,
      planCode,
      billingMonths: planCode === 'basic' ? 0 : (months as 1 | 3 | 6 | 12),
      status: 'active',
      startsAt: now,
      expiresAt,
      autoRenew: false,
      createdAt: now,
      demoMode: true,
    };
    await idbPut(DEMO_STORES.subscriptions, sub);
    await writeNotification(
      order.userId,
      'Demo Subscription Activated',
      `${SUBSCRIPTION_PLANS[planCode].name} is now active (demo/test mode — no real payment collected).`,
      '/vendor/subscription'
    );
    return;
  }

  // Boost order
  const promos = await idbGetAllByIndex<PromotionRecord & { orderId?: string }>(
    DEMO_STORES.promotions,
    'vendorId',
    order.vendorId
  );
  const propIds = order.propertyIds || [];
  for (const promo of promos) {
    if (promo.orderId === order.id || (propIds.includes(promo.propertyId) && promo.status === 'awaiting_payment')) {
      await idbPut(DEMO_STORES.promotions, { ...promo, status: 'active', startsAt: now });
      const prop = await idbGet<DemoPropertyRecord>(DEMO_STORES.properties, promo.propertyId);
      if (prop) {
        await idbPut(DEMO_STORES.properties, {
          ...prop,
          isPromoted: true,
          promotionTier: promo.packageCode,
          promotionStatus: 'active',
          updatedAt: now,
        });
      }
    }
  }
  await writeNotification(
    order.userId,
    'Demo Listing Boost Activated',
    `Boost activated for ${propIds.length} listing(s) in demo/test mode (no real payment collected).`,
    '/vendor/promotions'
  );
}

/**
 * Dispatches any `/api/*` request locally against persistent IndexedDB storage.
 * Mirrors the production Express REST API contract so zero UI code needs to change.
 */
export async function handleDemoRequest<T = unknown>(
  rawUrl: string,
  options: RequestInit = {}
): Promise<T> {
  const method = (options.method || 'GET').toUpperCase();
  const parsedUrl = new URL(rawUrl, 'http://local.demo');
  const pathname = parsedUrl.pathname.replace(/^\/api/, '') || '/';
  const params = parsedUrl.searchParams;
  const headers = options.headers;

  // ========== HEALTH & EXCHANGE RATE ==========
  if (method === 'GET' && pathname === '/health') {
    return { ok: true, mode: 'local_demo', timestamp: new Date().toISOString() } as T;
  }
  if (method === 'GET' && pathname === '/public/exchange-rate') {
    return { ngnPerUsd: 1550, source: 'demo_reference' } as T;
  }

  // ========== AUTH ==========
  if (method === 'POST' && pathname === '/auth/register') {
    const body = parseJsonBody(options.body);
    const email = String(body.email || '').trim().toLowerCase();
    const password = String(body.password || '');
    const phone = String(body.phone || '').trim();
    const roleRaw = String(body.role || '').trim() as PublicAccountRole;
    const validRoles: string[] = ['seeker', 'owner', 'estate_agent', 'developer', 'vendor', 'agency'];
    if (!roleRaw || !validRoles.includes(roleRaw)) {
      throw new DemoApiError(400, 'Please explicitly select your account type (Property Seeker, Owner, Estate Agent, or Developer).');
    }
    const role: PublicAccountRole =
      roleRaw === ('vendor' as string) ? 'owner' : roleRaw === ('agency' as string) ? 'estate_agent' : roleRaw;

    const fullName = String(body.fullName || '').trim();
    const nameParts = fullName.split(/\s+/).filter(Boolean);
    const firstName = String(body.firstName || nameParts[0] || '').trim();
    const lastName = String(
      body.lastName || (nameParts.length > 1 ? nameParts.slice(1).join(' ') : firstName)
    ).trim();

    if (!firstName || firstName.length < 2) {
      throw new DemoApiError(400, 'Please provide your first and last name.');
    }
    if (!email || !email.includes('@')) {
      throw new DemoApiError(400, 'Please enter a valid email address.');
    }
    if (!phone || phone.length < 7) {
      throw new DemoApiError(400, 'Please provide a valid phone number.');
    }
    if (password.length < 8) {
      throw new DemoApiError(400, 'Password must be at least 8 characters.');
    }

    const existing = await idbGetByIndex<DemoUserRecord>(DEMO_STORES.users, 'email', email);
    if (existing) {
      throw new DemoApiError(409, 'An account with this email already exists.');
    }

    const userId = generateId('usr');
    const now = new Date().toISOString();
    const passwordHash = await hashPassword(password);

    const newUser: DemoUserRecord = {
      id: userId,
      email,
      passwordHash,
      firstName,
      lastName,
      phone,
      role,
      status: 'active',
      emailVerified: false,
      createdAt: now,
    };
    await idbPut(DEMO_STORES.users, newUser);

    let vendorProfile: VendorProfile | null = null;
    if (isVendorRole(role)) {
      const defaultSuffix =
        role === 'estate_agent' ? ' Realty' : role === 'developer' ? ' Developments' : ' Properties';
      const businessName =
        String(body.businessName || '').trim() || `${firstName} ${lastName}${defaultSuffix}`;
      const baseSlug = sanitizeSlug(businessName) || userId;
      const slug = `${baseSlug}-${generateId('s').slice(-4)}`;
      const vendorId = generateId('vnd');
      const repRole =
        String(body.representativeRole || '').trim() ||
        (role === 'estate_agent'
          ? 'Estate Agent / Principal Broker'
          : role === 'developer'
            ? 'Property Developer'
            : 'Property Owner');

      vendorProfile = {
        id: vendorId,
        userId,
        entityType: role as VendorProfile['entityType'],
        businessName,
        slug,
        representativeName: `${firstName} ${lastName}`,
        representativeRole: repRole,
        businessEmail: email,
        businessPhone: phone,
        rcNumber: '',
        tinNumber: '',
        scumlNumber: '',
        redanNumber: '',
        lasreraLicense: '',
        address: String(body.address || '').trim(),
        abujaAddress: '',
        city: String(body.city || 'Lagos').trim(),
        state: String(body.state || 'Lagos').trim(),
        country: String(body.country || 'Nigeria').trim(),
        bio: `${businessName} — Registered on TREMP.`,
        logoUrl: '',
        verificationStatus: 'not_started',
        verificationNotes: '',
        verificationProvider: 'manual_review',
        verificationReference: '',
        identityStatus: 'not_started',
        identityNotes: '',
        companyLocked: false,
        websiteStatus: 'not_requested',
        websiteUrl: '',
        onboardingStep: 1,
        onboardingCompleted: false,
        avgResponseTime: 'New account',
        memberSince: String(new Date().getFullYear()),
        rating: 5.0,
        reviewCount: 0,
        createdAt: now,
      };
      await idbPut(DEMO_STORES.profiles, vendorProfile);
    }

    const token = await createDemoSession(userId, false);
    await writeNotification(
      userId,
      'Welcome to TREMP',
      role === 'seeker'
        ? 'Your Property Seeker account is ready. Save listings and send enquiries.'
        : 'Complete your vendor onboarding, select a package (Basic is free), and start listing properties.',
      role === 'seeker' ? '/account' : '/vendor/onboarding'
    );

    return {
      token,
      user: toPublicUser(newUser),
      vendorProfile,
      savedIds: [],
    } as T;
  }

  if (method === 'POST' && pathname === '/auth/login') {
    const body = parseJsonBody(options.body);
    const email = String(body.email || '').trim().toLowerCase();
    const password = String(body.password || '');
    const rememberMe = Boolean(body.rememberMe);

    if (!email || !password) {
      throw new DemoApiError(400, 'Please enter your email and password.');
    }
    const user = await idbGetByIndex<DemoUserRecord>(DEMO_STORES.users, 'email', email);
    if (!user) {
      throw new DemoApiError(401, 'Invalid email or password.');
    }
    if (user.status !== 'active') {
      throw new DemoApiError(403, 'This account is suspended. Please contact support.');
    }
    const valid = await verifyPassword(password, user.passwordHash);
    if (!valid) {
      throw new DemoApiError(401, 'Invalid email or password.');
    }

    const token = await createDemoSession(user.id, rememberMe);
    return { token, user: toPublicUser(user) } as T;
  }

  if (method === 'GET' && pathname === '/auth/me') {
    const user = await requireAuth(headers);
    return (await buildMeResponse(user)) as T;
  }

  if (method === 'POST' && pathname === '/auth/logout') {
    const rawToken = extractBearerToken(headers) || getStoredSessionToken();
    if (rawToken) {
      const tokenHash = await sha256Hex(rawToken);
      await idbDelete(DEMO_STORES.sessions, tokenHash);
    }
    setStoredSessionToken(null);
    return { loggedOut: true } as T;
  }

  if (method === 'PATCH' && pathname === '/auth/profile') {
    const user = await requireAuth(headers);
    const body = parseJsonBody(options.body);
    const firstName = String(body.firstName ?? user.firstName).trim();
    const lastName = String(body.lastName ?? user.lastName).trim();
    const phone = String(body.phone ?? user.phone).trim();
    if (!firstName || firstName.length < 2) {
      throw new DemoApiError(400, 'First name must be at least 2 characters.');
    }
    if (!lastName) {
      throw new DemoApiError(400, 'Last name is required.');
    }
    const updated: DemoUserRecord = {
      ...user,
      firstName,
      lastName,
      phone,
      avatarUrl: typeof body.avatarUrl === 'string' ? body.avatarUrl : user.avatarUrl,
      onboardingStep: typeof body.onboardingStep === 'number' ? Math.min(Math.max(Math.round(body.onboardingStep), 1), 7) : user.onboardingStep,
      onboardingCompleted: typeof body.onboardingCompleted === 'boolean' ? body.onboardingCompleted : user.onboardingCompleted,
    };
    await idbPut(DEMO_STORES.users, updated);

    if (isVendorRole(user.role)) {
      const vp = await idbGetByIndex<VendorProfile>(DEMO_STORES.profiles, 'userId', user.id);
      if (vp) {
        await idbPut(DEMO_STORES.profiles, { ...vp, representativeName: `${firstName} ${lastName}` });
      }
    }
    return { updated: true, user: toPublicUser(updated) } as T;
  }

  if (method === 'POST' && pathname === '/auth/change-password') {
    const user = await requireAuth(headers);
    const body = parseJsonBody(options.body);
    const currentPassword = String(body.currentPassword || '');
    const newPassword = String(body.newPassword || '');
    if (newPassword.length < 8) {
      throw new DemoApiError(400, 'New password must be at least 8 characters.');
    }
    const valid = await verifyPassword(currentPassword, user.passwordHash);
    if (!valid) {
      throw new DemoApiError(400, 'Current password is incorrect.');
    }
    const passwordHash = await hashPassword(newPassword);
    await idbPut(DEMO_STORES.users, { ...user, passwordHash });
    return { changed: true } as T;
  }

  if (method === 'PATCH' && pathname === '/auth/account-type') {
    const user = await requireAuth(headers);
    const body = parseJsonBody(options.body);
    const nextRole = String(body.role || '') as PublicAccountRole;
    if (!['seeker', 'owner', 'estate_agent', 'developer'].includes(nextRole)) {
      throw new DemoApiError(400, 'Choose Property Seeker, Owner, Estate Agent, or Developer.');
    }
    const vpExisting = await idbGetByIndex<VendorProfile>(DEMO_STORES.profiles, 'userId', user.id);
    if (vpExisting?.companyLocked && (nextRole === 'seeker' || nextRole === 'owner')) {
      throw new DemoApiError(
        403,
        'Your verified company profile is locked. Contact Help & Support to request changes that affect verification.'
      );
    }
    const updated: DemoUserRecord = { ...user, role: nextRole };
    await idbPut(DEMO_STORES.users, updated);

    if (isVendorRole(nextRole)) {
      if (vpExisting) {
        await idbPut(DEMO_STORES.profiles, { ...vpExisting, entityType: nextRole as VendorProfile['entityType'] });
      } else {
        const defaultSuffix =
          nextRole === 'estate_agent' ? ' Realty' : nextRole === 'developer' ? ' Developments' : ' Properties';
        const businessName = `${user.firstName} ${user.lastName}${defaultSuffix}`;
        const slug = `${sanitizeSlug(businessName) || user.id}-${generateId('s').slice(-4)}`;
        const now = new Date().toISOString();
        const newVp: VendorProfile = {
          id: generateId('vnd'),
          userId: user.id,
          entityType: nextRole as VendorProfile['entityType'],
          businessName,
          slug,
          representativeName: `${user.firstName} ${user.lastName}`,
          representativeRole:
            nextRole === 'estate_agent'
              ? 'Estate Agent / Principal Broker'
              : nextRole === 'developer'
                ? 'Property Developer'
                : 'Property Owner',
          businessEmail: user.email,
          businessPhone: user.phone,
          rcNumber: '',
          tinNumber: '',
          scumlNumber: '',
          redanNumber: '',
          lasreraLicense: '',
          address: '',
          abujaAddress: '',
          city: 'Lagos',
          state: 'Lagos',
          country: 'Nigeria',
          bio: `${businessName} — Registered on TREMP.`,
          logoUrl: '',
          verificationStatus: 'not_started',
          verificationNotes: '',
          verificationProvider: 'manual_review',
          verificationReference: '',
          identityStatus: 'not_started',
          identityNotes: '',
          companyLocked: false,
          websiteStatus: 'not_requested',
          websiteUrl: '',
          onboardingStep: 4,
          onboardingCompleted: false,
          avgResponseTime: 'New account',
          memberSince: String(new Date().getFullYear()),
          rating: 5.0,
          reviewCount: 0,
          createdAt: now,
        };
        await idbPut(DEMO_STORES.profiles, newVp);
      }
    }

    await writeNotification(
      user.id,
      'Account Type Updated',
      `Your account is now set to ${
        nextRole === 'seeker'
          ? 'Property Seeker'
          : nextRole === 'owner'
            ? 'Owner'
            : nextRole === 'estate_agent'
              ? 'Estate Agent'
              : 'Developer'
      }.`,
      nextRole === 'seeker' ? '/account/profile' : '/vendor/dashboard'
    );
    return { updated: true, role: nextRole } as T;
  }

  if (method === 'POST' && pathname === '/auth/forgot-password') {
    const body = parseJsonBody(options.body);
    const email = String(body.email || '').trim().toLowerCase();
    const user = await idbGetByIndex<DemoUserRecord>(DEMO_STORES.users, 'email', email);
    if (!user) {
      return {
        sent: true,
        devMode: true,
        message: 'If an account matches this email, a reset link has been generated (demo mode).',
      } as T;
    }
    const rawToken = generateResetToken();
    const record: DemoResetTokenRecord = {
      id: generateId('rst'),
      userId: user.id,
      tokenHash: await sha256Hex(rawToken),
      expiresAt: new Date(Date.now() + 30 * 60 * 1000).toISOString(),
      usedAt: null,
      createdAt: new Date().toISOString(),
    };
    await idbPut(DEMO_STORES.resetTokens, record);
    return {
      sent: true,
      devMode: true,
      devResetToken: rawToken,
      message: 'Demo recovery token generated (outbound email is not configured in local demo mode).',
    } as T;
  }

  if (method === 'POST' && pathname === '/auth/reset-password') {
    const body = parseJsonBody(options.body);
    const token = String(body.token || '').trim();
    const newPassword = String(body.newPassword || '');
    if (newPassword.length < 8) {
      throw new DemoApiError(400, 'New password must be at least 8 characters.');
    }
    const tokenHash = await sha256Hex(token);
    const rec = await idbGetByIndex<DemoResetTokenRecord>(DEMO_STORES.resetTokens, 'tokenHash', tokenHash);
    if (!rec || rec.usedAt || rec.expiresAt <= new Date().toISOString()) {
      throw new DemoApiError(400, 'Invalid or expired reset token.');
    }
    const user = await idbGet<DemoUserRecord>(DEMO_STORES.users, rec.userId);
    if (!user) throw new DemoApiError(404, 'Account not found.');
    const passwordHash = await hashPassword(newPassword);
    await idbPut(DEMO_STORES.users, { ...user, passwordHash });
    await idbPut(DEMO_STORES.resetTokens, { ...rec, usedAt: new Date().toISOString() });
    return { reset: true } as T;
  }

  // ========== ADMIN CLAIM & SIGN-IN (Zero hardcoded admin passwords) ==========
  if (method === 'GET' && pathname === '/auth/admin-status') {
    const meta = await idbGet<DemoMetaRecord>(DEMO_STORES.meta, 'admin_passcode_hash');
    return { envConfigured: false, claimed: Boolean(meta?.value) } as T;
  }

  if (method === 'POST' && pathname === '/auth/admin-access') {
    const body = parseJsonBody(options.body);
    const email = String(body.email || '').trim().toLowerCase();
    const passcode = String(body.passcode || '');
    if (!email || !email.includes('@') || passcode.length < 8) {
      throw new DemoApiError(400, 'Enter a valid email and passcode (minimum 8 characters).');
    }
    const existingMeta = await idbGet<DemoMetaRecord>(DEMO_STORES.meta, 'admin_passcode_hash');
    let adminUser = await idbGetByIndex<DemoUserRecord>(DEMO_STORES.users, 'email', email);

    if (!existingMeta?.value) {
      // First-run demo admin claim
      const passHash = await hashPassword(passcode);
      await idbPut(DEMO_STORES.meta, { key: 'admin_passcode_hash', value: passHash });
      if (!adminUser) {
        adminUser = {
          id: generateId('adm'),
          email,
          passwordHash: passHash,
          firstName: 'Platform',
          lastName: 'Administrator',
          phone: '',
          role: 'admin',
          status: 'active',
          emailVerified: true,
          createdAt: new Date().toISOString(),
        };
        await idbPut(DEMO_STORES.users, adminUser);
      } else {
        adminUser = { ...adminUser, role: 'admin', passwordHash: passHash };
        await idbPut(DEMO_STORES.users, adminUser);
      }
    } else {
      const valid = await verifyPassword(passcode, String(existingMeta.value));
      if (!valid || !adminUser || adminUser.role !== 'admin') {
        throw new DemoApiError(401, 'Invalid administrator credentials.');
      }
    }
    const token = await createDemoSession(adminUser.id, false);
    return { token, user: toPublicUser(adminUser) } as T;
  }

  // ========== PUBLIC MARKETPLACE ==========
  if (method === 'GET' && pathname === '/public/properties') {
    const all = await getAllPublicProperties();
    const q = (params.get('q') || '').trim().toLowerCase();
    const purpose = params.get('purpose') || '';
    const category = params.get('category') || '';
    const stateFilter = (params.get('state') || '').trim().toLowerCase();
    const minPrice = Number(params.get('minPrice') || 0);
    const maxPrice = Number(params.get('maxPrice') || 0);
    const bedrooms = Number(params.get('bedrooms') || 0);
    const featured = params.get('featured') === 'true';

    const categoryCounts = { residential: 0, commercial: 0, land_banking: 0, buy_build: 0 };
    const purposeCounts = { buy: 0, rent: 0, shortlet: 0, lease: 0, land_banking: 0, buy_build: 0, jv: 0 };
    for (const p of all) {
      if (p.category in categoryCounts) categoryCounts[p.category as keyof typeof categoryCounts]++;
      if (p.purpose in purposeCounts) purposeCounts[p.purpose as keyof typeof purposeCounts]++;
    }

    const filtered = all.filter((p) => {
      if (purpose && purpose !== 'all' && p.purpose !== purpose) return false;
      if (category && category !== 'all' && p.category !== category) return false;
      if (stateFilter && stateFilter !== 'all' && !p.state.toLowerCase().includes(stateFilter) && !p.city.toLowerCase().includes(stateFilter)) return false;
      if (minPrice > 0 && p.priceNgn < minPrice) return false;
      if (maxPrice > 0 && p.priceNgn > maxPrice) return false;
      if (bedrooms > 0 && p.bedrooms < bedrooms) return false;
      if (featured && !p.isFeatured && !p.isPromoted) return false;
      if (q) {
        const hay = `${p.title} ${p.address} ${p.city} ${p.state} ${p.corridor} ${p.refCode} ${p.vendorName}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });

    const page = Math.max(1, Number(params.get('page') || 1));
    const limit = Math.max(1, Math.min(50, Number(params.get('limit') || 24)));
    const start = (page - 1) * limit;
    return {
      items: filtered.slice(start, start + limit),
      total: filtered.length,
      page,
      totalPages: Math.max(1, Math.ceil(filtered.length / limit)),
      categoryCounts,
      purposeCounts,
    } as T;
  }

  const propDetailMatch = pathname.match(/^\/public\/properties\/([^/]+)$/);
  if (method === 'GET' && propDetailMatch) {
    const idOrRef = decodeURIComponent(propDetailMatch[1]);
    const all = await getAllPublicProperties();
    const found = all.find((p) => p.id === idOrRef || p.refCode === idOrRef || p.slug === idOrRef);
    if (!found) throw new DemoApiError(404, 'Property listing not found.');

    const profile =
      (await idbGet<VendorProfile>(DEMO_STORES.profiles, found.vendorId)) ||
      SHOWCASE_AGENCIES.find((a) => a.id === found.vendorId);
    const activeListings = all.filter((p) => p.vendorId === found.vendorId).length;
    const similar = all.filter((p) => p.id !== found.id && (p.category === found.category || p.purpose === found.purpose)).slice(0, 3);

    return {
      property: found,
      vendor: profile
        ? {
            id: profile.id,
            businessName: profile.businessName,
            slug: profile.slug,
            verified: isVerifiedStatus(profile.verificationStatus),
            verificationStatus: profile.verificationStatus,
            rcNumber: profile.rcNumber,
            memberSince: profile.memberSince,
            avgResponseTime: profile.avgResponseTime,
            logoUrl: profile.logoUrl,
            phone: ('businessPhone' in profile ? profile.businessPhone : (profile as { phone?: string }).phone) || '+2348000000000',
            activeListings,
            websiteStatus: profile.websiteStatus || 'not_requested',
            websiteUrl: profile.websiteUrl || '',
          }
        : null,
      similar,
    } as T;
  }

  if (method === 'GET' && pathname === '/public/agencies') {
    const profiles = await idbGetAll<VendorProfile>(DEMO_STORES.profiles);
    const allProps = await getAllPublicProperties();
    const mapped = [
      ...profiles.map((p) => ({
        id: p.id,
        entityType: p.entityType === 'developer' || p.entityType === 'estate_agent' || p.entityType === 'agency' ? 'agency' : 'vendor',
        businessName: p.businessName,
        slug: p.slug,
        city: p.city,
        state: p.state,
        country: p.country,
        rcNumber: p.rcNumber,
        verificationStatus: p.verificationStatus,
        logoUrl: p.logoUrl,
        rating: p.rating,
        reviewCount: p.reviewCount,
        activeListings: allProps.filter((x) => x.vendorId === p.id).length,
      })),
      ...SHOWCASE_AGENCIES.map((a) => ({
        id: a.id,
        entityType: a.entityType,
        businessName: a.businessName,
        slug: a.slug,
        city: a.city,
        state: a.state,
        country: a.country,
        rcNumber: a.rcNumber,
        verificationStatus: a.verificationStatus,
        logoUrl: a.logoUrl,
        rating: a.rating,
        reviewCount: a.reviewCount,
        activeListings: allProps.filter((x) => x.vendorId === a.id).length,
      })),
    ];
    return { agencies: mapped } as T;
  }

  const agencyMatch = pathname.match(/^\/public\/agencies\/([^/]+)$/);
  if (method === 'GET' && agencyMatch) {
    const slug = decodeURIComponent(agencyMatch[1]);
    const profiles = await idbGetAll<VendorProfile>(DEMO_STORES.profiles);
    const vp = profiles.find((p) => p.slug === slug);
    const showcase = SHOWCASE_AGENCIES.find((a) => a.slug === slug);
    if (!vp && !showcase) throw new DemoApiError(404, 'Vendor profile not found.');

    const allProps = await getAllPublicProperties();
    const id = vp ? vp.id : showcase!.id;
    const agency = vp
      ? {
          id: vp.id,
          entityType: vp.entityType,
          businessName: vp.businessName,
          slug: vp.slug,
          representativeName: vp.representativeName,
          representativeRole: vp.representativeRole,
          rcNumber: vp.rcNumber,
          scumlNumber: vp.scumlNumber,
          redanNumber: vp.redanNumber,
          lasreraLicense: vp.lasreraLicense,
          address: vp.address,
          abujaAddress: vp.abujaAddress,
          city: vp.city,
          state: vp.state,
          country: vp.country,
          bio: vp.bio,
          logoUrl: vp.logoUrl,
          verificationStatus: vp.verificationStatus,
          avgResponseTime: vp.avgResponseTime,
          memberSince: vp.memberSince,
          rating: vp.rating,
          reviewCount: vp.reviewCount,
          phone: vp.businessPhone || '',
          email: vp.businessEmail || '',
          websiteStatus: vp.websiteStatus || 'not_requested',
          websiteUrl: vp.websiteUrl || '',
        }
      : showcase!;

    return {
      agency,
      team: [],
      properties: allProps.filter((p) => p.vendorId === id),
    } as T;
  }

  if (method === 'POST' && pathname === '/public/enquiries') {
    const authed = await resolveDemoUser(extractBearerToken(headers));
    const body = parseJsonBody(options.body);
    const vendorId = String(body.vendorId || '');
    const propertyId = body.propertyId ? String(body.propertyId) : null;
    const allProps = await getAllPublicProperties();
    const prop = propertyId ? allProps.find((p) => p.id === propertyId) : null;
    const now = new Date().toISOString();
    const enq: EnquiryRecord = {
      id: generateId('enq'),
      propertyId,
      propertyTitle: prop?.title,
      propertyRef: prop?.refCode,
      vendorId,
      vendorName: prop?.vendorName,
      seekerId: authed?.id || null,
      fullName: String(body.fullName || (authed ? `${authed.firstName} ${authed.lastName}` : '')).trim(),
      email: String(body.email || authed?.email || '').trim(),
      phone: String(body.phone || authed?.phone || '').trim(),
      enquiryType: (body.enquiryType as EnquiryRecord['enquiryType']) || 'formal',
      inspectionDate: String(body.inspectionDate || ''),
      inspectionSession: String(body.inspectionSession || ''),
      tourPreference: String(body.tourPreference || ''),
      purpose: String(body.purpose || ''),
      message: String(body.message || '').trim(),
      budgetNote: String(body.budgetNote || ''),
      status: 'new',
      createdAt: now,
    };
    await idbPut(DEMO_STORES.enquiries, enq);
    const vp = await idbGet<VendorProfile>(DEMO_STORES.profiles, vendorId);
    if (vp) {
      await writeNotification(vp.userId, 'New Property Enquiry', `${enq.fullName} enquired about ${prop?.title || 'your portfolio'}.`, '/vendor/enquiries');
    }
    return { created: true, enquiry: enq } as T;
  }

  if (method === 'POST' && pathname === '/public/newsletter') {
    const body = parseJsonBody(options.body);
    const email = String(body.email || '').trim().toLowerCase();
    if (!email || !email.includes('@')) {
      throw new DemoApiError(400, 'Please enter a valid email address.');
    }
    const existingMeta = await idbGet<DemoMetaRecord>(DEMO_STORES.meta, 'newsletter_subscribers');
    const emails = Array.isArray(existingMeta?.value)
      ? existingMeta.value.filter((item): item is string => typeof item === 'string')
      : [];
    if (!emails.includes(email)) {
      emails.push(email);
      await idbPut<DemoMetaRecord>(DEMO_STORES.meta, {
        key: 'newsletter_subscribers',
        value: emails,
      });
    }
    return { subscribed: true, message: 'Subscribed to verified property drops.' } as T;
  }

  // ========== UPLOADS (Browser Data URL — accepts FormData or JSON base64) ==========
  if (method === 'POST' && pathname === '/uploads') {
    await requireAuth(headers);
    if (options.body instanceof FormData) {
      const file = options.body.get('file');
      if (file instanceof File) {
        const dataUrl = await fileToDataUrl(file);
        return { url: dataUrl, fileUrl: dataUrl } as T;
      }
    }
    const body = parseJsonBody(options.body);
    if (typeof body.dataBase64 === 'string' && body.dataBase64.startsWith('data:')) {
      return { url: body.dataBase64, fileUrl: body.dataBase64 } as T;
    }
    throw new DemoApiError(400, 'Please select a valid image file.');
  }

  // ========== SEEKER / UNIFIED ACCOUNT ==========
  if (method === 'GET' && pathname === '/seeker/saved') {
    const user = await requireAuth(headers);
    const savedRows = await idbGetAllByIndex<DemoSavedRecord>(DEMO_STORES.savedProperties, 'userId', user.id);
    const ids = new Set(savedRows.map((s) => s.propertyId));
    const allProps = await getAllPublicProperties();
    return { saved: allProps.filter((p) => ids.has(p.id)) } as T;
  }

  const savedToggleMatch = pathname.match(/^\/seeker\/saved\/([^/]+)$/);
  if (method === 'POST' && savedToggleMatch) {
    const user = await requireAuth(headers);
    const propertyId = decodeURIComponent(savedToggleMatch[1]);
    const key = `${user.id}::${propertyId}`;
    const existing = await idbGet<DemoSavedRecord>(DEMO_STORES.savedProperties, key);
    if (existing) {
      await idbDelete(DEMO_STORES.savedProperties, key);
      return { saved: false } as T;
    }
    await idbPut(DEMO_STORES.savedProperties, {
      id: key,
      userId: user.id,
      propertyId,
      createdAt: new Date().toISOString(),
    });
    return { saved: true } as T;
  }

  if (method === 'GET' && pathname === '/seeker/enquiries') {
    const user = await requireAuth(headers);
    const rows = await idbGetAllByIndex<EnquiryRecord>(DEMO_STORES.enquiries, 'seekerId', user.id);
    rows.sort((a, b) => b.createdAt.localeCompare(a.createdAt));
    return { enquiries: rows } as T;
  }

  // ========== NOTIFICATIONS ==========
  if (method === 'GET' && pathname === '/notifications') {
    const user = await requireAuth(headers);
    const rows = await idbGetAllByIndex<NotificationItem>(DEMO_STORES.notifications, 'userId', user.id);
    rows.sort((a, b) => b.createdAt.localeCompare(a.createdAt));
    return { notifications: rows } as T;
  }

  if (method === 'POST' && pathname === '/notifications/read-all') {
    const user = await requireAuth(headers);
    const rows = await idbGetAllByIndex<NotificationItem>(DEMO_STORES.notifications, 'userId', user.id);
    for (const r of rows) {
      if (!r.isRead) await idbPut(DEMO_STORES.notifications, { ...r, isRead: true });
    }
    return { updated: true } as T;
  }

  // ========== VENDOR WORKSPACE ==========
  if (method === 'GET' && pathname === '/vendor/overview') {
    const { vendor } = await requireVendor(headers);
    const props = await idbGetAllByIndex<DemoPropertyRecord>(DEMO_STORES.properties, 'vendorId', vendor.id);
    const leads = await idbGetAllByIndex<EnquiryRecord>(DEMO_STORES.enquiries, 'vendorId', vendor.id);
    const sub = await getActiveSubscriptionForVendor(vendor.id);
    const plan = sub ? SUBSCRIPTION_PLANS[sub.planCode] : null;

    const published = props.filter((p) => p.status === 'published');
    const pending = props.filter((p) => p.status === 'pending_review');
    const draft = props.filter((p) => p.status === 'draft');
    const promoted = props.filter((p) => p.isPromoted);
    leads.sort((a, b) => b.createdAt.localeCompare(a.createdAt));

    return {
      vendor,
      subscription: sub,
      allowances: {
        planCode: sub?.planCode || null,
        maxListings: plan ? plan.maxListings : 0,
        usedListings: props.filter((p) => p.status === 'published' || p.status === 'pending_review').length,
        maxBoostedListings: plan ? plan.maxBoostedListings : 0,
        usedBoostedListings: promoted.length,
      },
      stats: {
        totalInventory: props.length,
        publishedCount: published.length,
        pendingCount: pending.length,
        draftCount: draft.length,
        totalPortfolioNgn: published.reduce((acc, p) => acc + p.priceNgn, 0),
        totalViews: props.reduce((acc, p) => acc + p.viewsCount, 0),
        totalLeads: leads.length,
        promotedCount: promoted.length,
      },
      attentionProperties: props.filter((p) => p.status === 'draft' || p.status === 'pending_review' || p.status === 'rejected').slice(0, 4),
      topProperties: [...published].sort((a, b) => b.viewsCount - a.viewsCount).slice(0, 4),
      recentLeads: leads.slice(0, 5),
    } as T;
  }

  if (method === 'GET' && pathname === '/vendor/properties') {
    const { vendor } = await requireVendor(headers);
    const props = await idbGetAllByIndex<DemoPropertyRecord>(DEMO_STORES.properties, 'vendorId', vendor.id);
    props.sort((a, b) => b.updatedAt.localeCompare(a.updatedAt));
    return { properties: props } as T;
  }

  if (method === 'POST' && pathname === '/vendor/properties') {
    const { user, vendor } = await requireVendor(headers);
    const body = parseJsonBody(options.body);
    const requestedStatus = (String(body.status || 'published') as PropertyListing['status']);
    const existingProps = await idbGetAllByIndex<DemoPropertyRecord>(DEMO_STORES.properties, 'vendorId', vendor.id);

    if (requestedStatus === 'published' || requestedStatus === 'pending_review') {
      const sub = await getActiveSubscriptionForVendor(vendor.id);
      const maxListings = sub ? SUBSCRIPTION_PLANS[sub.planCode].maxListings : 3;
      const activeCount = existingProps.filter((p) => p.status === 'published' || p.status === 'pending_review').length;
      if (maxListings !== null && activeCount >= maxListings) {
        throw new DemoApiError(
          403,
          `You have reached your plan limit of ${maxListings} active listings. Upgrade your package to publish more.`
        );
      }
    }

    const now = new Date().toISOString();
    const id = generateId('prop');
    const title = String(body.title || 'Untitled Property').trim();
    const refCode = `TRM-${generateId('R').slice(-6).toUpperCase()}`;
    const newProp: DemoPropertyRecord = {
      id,
      ownerId: user.id,
      refCode,
      vendorId: vendor.id,
      vendorName: vendor.businessName,
      vendorSlug: vendor.slug,
      vendorEntityType: vendor.entityType,
      vendorVerified: isVerifiedStatus(vendor.verificationStatus),
      vendorVerificationStatus: vendor.verificationStatus,
      vendorRating: vendor.rating,
      vendorPhone: vendor.businessPhone || user.phone,
      title,
      slug: `${sanitizeSlug(title) || id}-${id.slice(-4)}`,
      purpose: (body.purpose as PropertyListing['purpose']) || 'buy',
      category: (body.category as PropertyListing['category']) || 'residential',
      subcategory: String(body.subcategory || ''),
      description: String(body.description || ''),
      priceNgn: Number(body.priceNgn || 0),
      priceUnit: String(body.priceUnit || 'Outright'),
      shortletDetails: (body.shortletDetails as PropertyListing['shortletDetails']) || null,
      address: String(body.address || ''),
      buildingNumber: String(body.buildingNumber || ''),
      corridor: String(body.corridor || ''),
      lga: String(body.lga || ''),
      city: String(body.city || 'Lagos'),
      state: String(body.state || 'Lagos'),
      country: String(body.country || 'Nigeria'),
      latitude: typeof body.latitude === 'number' && !Number.isNaN(body.latitude) ? body.latitude : null,
      longitude: typeof body.longitude === 'number' && !Number.isNaN(body.longitude) ? body.longitude : null,
      beaconRef: String(body.beaconRef || ''),
      bedrooms: Number(body.bedrooms || 0),
      bathrooms: Number(body.bathrooms || 0),
      areaSqm: Number(body.areaSqm || 0),
      garageBays: Number(body.garageBays || 0),
      yearBuilt: Number(body.yearBuilt || new Date().getFullYear()),
      smartIot: Boolean(body.smartIot),
      titleDocType: String(body.titleDocType || ''),
      surveyPlanNo: String(body.surveyPlanNo || ''),
      bureauFileNo: String(body.bureauFileNo || ''),
      legalDocStatus: 'not_submitted',
      legalDocNote: '',
      scumlCleared: false,
      walkScore: 80,
      amenities: Array.isArray(body.amenities) ? (body.amenities as string[]) : [],
      features: Array.isArray(body.features) ? (body.features as PropertyListing['features']) : [],
      images: Array.isArray(body.images) && body.images.length > 0 ? (body.images as string[]) : ['/src/assets/images/prop_lekki_villa_1795687716839.jpg'],
      videoUrl: String(body.videoUrl || ''),
      healthScore: 85,
      status: requestedStatus === 'pending_review' ? 'published' : requestedStatus,
      moderationNote: '',
      isFeatured: false,
      isPromoted: false,
      promotionTier: null,
      viewsCount: 0,
      createdAt: now,
      updatedAt: now,
    };
    await idbPut(DEMO_STORES.properties, newProp);
    return { property: newProp } as T;
  }

  // Private property legal title documents (separate from company KYC & public images)
  const propLegalMatch = pathname.match(/^\/vendor\/properties\/([^/]+)\/legal-docs$/);
  if (propLegalMatch) {
    const { user, vendor } = await requireVendor(headers);
    const propId = decodeURIComponent(propLegalMatch[1]);
    const prop = await idbGet<DemoPropertyRecord>(DEMO_STORES.properties, propId);
    if (!prop || prop.vendorId !== vendor.id) {
      throw new DemoApiError(404, 'Property not found in your account.');
    }

    if (method === 'GET') {
      const docs = await idbGetAllByIndex<DemoPropertyLegalDocRecord>(DEMO_STORES.propertyLegalDocs, 'propertyId', propId);
      docs.sort((a, b) => b.createdAt.localeCompare(a.createdAt));
      return {
        legalDocStatus: prop.legalDocStatus || 'not_submitted',
        legalDocNote: prop.legalDocNote || '',
        documents: docs.map((d) => ({
          id: d.id,
          propertyId: d.propertyId,
          vendorId: d.vendorId,
          docType: d.docType as LegalTitleDocType,
          docLabel: d.docLabel,
          fileName: d.fileName,
          mimeType: d.mimeType,
          fileSize: d.fileSize,
          fileUrl: d.dataUrl,
          status: d.status as LegalDocStatus,
          reviewerNote: d.reviewerNote,
          createdAt: d.createdAt,
        })),
      } as T;
    }

    if (method === 'POST') {
      let docType = '';
      let fileName = '';
      let mimeType = '';
      let fileSize = 0;
      let dataUrl = '';
      let replaceId = '';

      if (options.body instanceof FormData) {
        const file = options.body.get('file');
        docType = String(options.body.get('docType') || '');
        replaceId = String(options.body.get('replaceId') || '');
        if (!(file instanceof File)) {
          throw new DemoApiError(400, 'Please choose a PDF, JPG, or PNG file to upload.');
        }
        fileName = file.name;
        mimeType = file.type;
        fileSize = file.size;
        if (!(ALLOWED_LEGAL_DOC_MIME_TYPES as readonly string[]).includes(mimeType)) {
          throw new DemoApiError(400, 'Only PDF, JPG, and PNG legal documents are accepted.');
        }
        if (fileSize > MAX_LEGAL_DOC_SIZE_BYTES) {
          throw new DemoApiError(400, 'File size exceeds the 8MB limit.');
        }
        dataUrl = await fileToDataUrl(file);
      } else {
        const body = parseJsonBody(options.body);
        docType = String(body.docType || '');
        fileName = String(body.fileName || '');
        mimeType = String(body.mimeType || '');
        fileSize = Number(body.fileSize || 0);
        dataUrl = String(body.dataBase64 || '');
        replaceId = String(body.replaceId || '');
        if (!dataUrl.startsWith('data:')) {
          throw new DemoApiError(400, 'Please provide a valid document file.');
        }
        if (!(ALLOWED_LEGAL_DOC_MIME_TYPES as readonly string[]).includes(mimeType)) {
          throw new DemoApiError(400, 'Only PDF, JPG, and PNG legal documents are accepted.');
        }
        if (fileSize > MAX_LEGAL_DOC_SIZE_BYTES) {
          throw new DemoApiError(400, 'File size exceeds the 8MB limit.');
        }
      }

      if (!LEGAL_TITLE_DOC_CATEGORIES.some((c) => c.value === docType)) {
        throw new DemoApiError(400, 'Select a valid legal title document category.');
      }

      if (replaceId) {
        const prev = await idbGet<DemoPropertyLegalDocRecord>(DEMO_STORES.propertyLegalDocs, replaceId);
        if (prev && prev.propertyId === propId && prev.vendorId === vendor.id) {
          await idbDelete(DEMO_STORES.propertyLegalDocs, replaceId);
        }
      }

      const now = new Date().toISOString();
      const doc: DemoPropertyLegalDocRecord = {
        id: generateId('ldoc'),
        propertyId: propId,
        vendorId: vendor.id,
        userId: user.id,
        docType,
        docLabel: getLegalTitleCategoryLabel(docType),
        fileName,
        mimeType,
        fileSize,
        dataUrl,
        status: 'documents_uploaded', // NEVER auto-approved
        reviewerNote: '',
        createdAt: now,
      };
      await idbPut(DEMO_STORES.propertyLegalDocs, doc);

      const nextStatus: LegalDocStatus =
        prop.legalDocStatus === 'under_review' || prop.legalDocStatus === 'awaiting_review'
          ? prop.legalDocStatus
          : 'documents_uploaded';
      await idbPut(DEMO_STORES.properties, { ...prop, legalDocStatus: nextStatus, updatedAt: now });

      return {
        uploaded: true,
        legalDocStatus: nextStatus,
        document: {
          id: doc.id,
          propertyId: doc.propertyId,
          vendorId: doc.vendorId,
          docType: doc.docType,
          docLabel: doc.docLabel,
          fileName: doc.fileName,
          mimeType: doc.mimeType,
          fileSize: doc.fileSize,
          fileUrl: doc.dataUrl,
          status: doc.status,
          reviewerNote: doc.reviewerNote,
          createdAt: doc.createdAt,
        },
      } as T;
    }
  }

  const propLegalSubmitMatch = pathname.match(/^\/vendor\/properties\/([^/]+)\/legal-docs\/submit$/);
  if (method === 'POST' && propLegalSubmitMatch) {
    const { vendor } = await requireVendor(headers);
    const propId = decodeURIComponent(propLegalSubmitMatch[1]);
    const prop = await idbGet<DemoPropertyRecord>(DEMO_STORES.properties, propId);
    if (!prop || prop.vendorId !== vendor.id) {
      throw new DemoApiError(404, 'Property not found in your account.');
    }
    const docs = await idbGetAllByIndex<DemoPropertyLegalDocRecord>(DEMO_STORES.propertyLegalDocs, 'propertyId', propId);
    if (docs.length === 0) {
      throw new DemoApiError(400, 'Upload at least one legal title document before submitting for review.');
    }
    for (const d of docs) {
      await idbPut(DEMO_STORES.propertyLegalDocs, { ...d, status: 'awaiting_review' });
    }
    await idbPut(DEMO_STORES.properties, {
      ...prop,
      legalDocStatus: 'awaiting_review',
      updatedAt: new Date().toISOString(),
    });
    return { submitted: true, legalDocStatus: 'awaiting_review' } as T;
  }

  const propLegalDeleteMatch = pathname.match(/^\/vendor\/properties\/([^/]+)\/legal-docs\/([^/]+)$/);
  if (method === 'DELETE' && propLegalDeleteMatch) {
    const { vendor } = await requireVendor(headers);
    const propId = decodeURIComponent(propLegalDeleteMatch[1]);
    const docId = decodeURIComponent(propLegalDeleteMatch[2]);
    const prop = await idbGet<DemoPropertyRecord>(DEMO_STORES.properties, propId);
    if (!prop || prop.vendorId !== vendor.id) {
      throw new DemoApiError(404, 'Property not found in your account.');
    }
    const doc = await idbGet<DemoPropertyLegalDocRecord>(DEMO_STORES.propertyLegalDocs, docId);
    if (!doc || doc.propertyId !== propId || doc.vendorId !== vendor.id) {
      throw new DemoApiError(404, 'Document not found.');
    }
    await idbDelete(DEMO_STORES.propertyLegalDocs, docId);
    const remaining = await idbGetAllByIndex<DemoPropertyLegalDocRecord>(DEMO_STORES.propertyLegalDocs, 'propertyId', propId);
    if (remaining.length === 0) {
      await idbPut(DEMO_STORES.properties, { ...prop, legalDocStatus: 'not_submitted', updatedAt: new Date().toISOString() });
    }
    return { deleted: true, remainingCount: remaining.length } as T;
  }

  const vendorPropMatch = pathname.match(/^\/vendor\/properties\/([^/]+)$/);
  if (vendorPropMatch && vendorPropMatch[1] !== 'bulk') {
    const { vendor } = await requireVendor(headers);
    const propId = decodeURIComponent(vendorPropMatch[1]);
    const existing = await idbGet<DemoPropertyRecord>(DEMO_STORES.properties, propId);
    if (!existing || existing.vendorId !== vendor.id) {
      throw new DemoApiError(404, 'Property not found in your account.');
    }

    if (method === 'GET') {
      return { property: existing } as T;
    }
    if (method === 'PATCH') {
      const body = parseJsonBody(options.body);
      const updated: DemoPropertyRecord = {
        ...existing,
        ...(body as Partial<DemoPropertyRecord>),
        id: existing.id,
        ownerId: existing.ownerId,
        vendorId: existing.vendorId,
        refCode: existing.refCode,
        // Never allow client PATCH to self-approve legal documents
        legalDocStatus: existing.legalDocStatus,
        legalDocNote: existing.legalDocNote,
        // Preserve existing coordinates if omitted
        latitude: typeof body.latitude === 'number' && !Number.isNaN(body.latitude) ? body.latitude : existing.latitude,
        longitude: typeof body.longitude === 'number' && !Number.isNaN(body.longitude) ? body.longitude : existing.longitude,
        updatedAt: new Date().toISOString(),
      };
      await idbPut(DEMO_STORES.properties, updated);
      return { property: updated } as T;
    }
    if (method === 'DELETE') {
      await idbDelete(DEMO_STORES.properties, propId);
      return { deleted: true } as T;
    }
  }

  if (method === 'POST' && pathname === '/vendor/properties/bulk') {
    const { vendor } = await requireVendor(headers);
    const body = parseJsonBody(options.body);
    const ids = Array.isArray(body.propertyIds) ? (body.propertyIds as string[]) : [];
    const action = String(body.action || '');
    for (const id of ids) {
      const existing = await idbGet<DemoPropertyRecord>(DEMO_STORES.properties, id);
      if (!existing || existing.vendorId !== vendor.id) continue;
      const nextStatus = action === 'mark_sold' ? 'sold' : action === 'move_to_draft' ? 'draft' : existing.status;
      await idbPut(DEMO_STORES.properties, { ...existing, status: nextStatus, updatedAt: new Date().toISOString() });
    }
    return { updated: true } as T;
  }

  if (method === 'GET' && pathname === '/vendor/enquiries') {
    const { vendor } = await requireVendor(headers);
    const rows = await idbGetAllByIndex<EnquiryRecord>(DEMO_STORES.enquiries, 'vendorId', vendor.id);
    rows.sort((a, b) => b.createdAt.localeCompare(a.createdAt));
    return { enquiries: rows } as T;
  }

  const vendorEnqMatch = pathname.match(/^\/vendor\/enquiries\/([^/]+)$/);
  if (method === 'PATCH' && vendorEnqMatch) {
    const { vendor } = await requireVendor(headers);
    const id = decodeURIComponent(vendorEnqMatch[1]);
    const existing = await idbGet<EnquiryRecord>(DEMO_STORES.enquiries, id);
    if (!existing || existing.vendorId !== vendor.id) {
      throw new DemoApiError(404, 'Enquiry not found.');
    }
    const body = parseJsonBody(options.body);
    const updated: EnquiryRecord = { ...existing, status: (body.status as EnquiryRecord['status']) || existing.status };
    await idbPut(DEMO_STORES.enquiries, updated);
    return { enquiry: updated } as T;
  }

  if (method === 'PATCH' && pathname === '/vendor/profile') {
    const { vendor } = await requireVendor(headers);
    const body = parseJsonBody(options.body);
    if (vendor.companyLocked) {
      const changingName = typeof body.businessName === 'string' && body.businessName.trim() !== vendor.businessName;
      const changingAddr = typeof body.address === 'string' && body.address.trim() !== vendor.address;
      if (changingName || changingAddr) {
        throw new DemoApiError(
          403,
          'Your verified company name and business address are locked. Submit an in-app Help & Support request for authorized updates.'
        );
      }
    }
    const updated: VendorProfile = {
      ...vendor,
      businessName: typeof body.businessName === 'string' && body.businessName.trim() ? body.businessName.trim() : vendor.businessName,
      address: typeof body.address === 'string' ? body.address.trim() : vendor.address,
      businessEmail: typeof body.businessEmail === 'string' ? body.businessEmail.trim() : vendor.businessEmail,
      businessPhone: typeof body.businessPhone === 'string' ? body.businessPhone.trim() : vendor.businessPhone,
      city: typeof body.city === 'string' ? body.city.trim() : vendor.city,
      state: typeof body.state === 'string' ? body.state.trim() : vendor.state,
      country: typeof body.country === 'string' ? body.country.trim() : vendor.country,
      rcNumber: typeof body.rcNumber === 'string' ? body.rcNumber.trim() : vendor.rcNumber,
      bio: typeof body.bio === 'string' ? body.bio.trim() : vendor.bio,
      logoUrl: typeof body.logoUrl === 'string' ? body.logoUrl.trim() : vendor.logoUrl,
      onboardingStep: typeof body.onboardingStep === 'number' ? body.onboardingStep : vendor.onboardingStep,
      onboardingCompleted: typeof body.onboardingCompleted === 'boolean' ? body.onboardingCompleted : vendor.onboardingCompleted,
    };
    await idbPut(DEMO_STORES.profiles, updated);
    return { updated: true, vendor: updated } as T;
  }

  // ========== VERIFICATION / KYC (Manual Demo Review — NEVER auto-verifies!) ==========
  if (method === 'GET' && pathname === '/vendor/kyc') {
    const { vendor } = await requireVendor(headers);
    const docs = await idbGetAllByIndex<DemoKycDocRecord>(DEMO_STORES.kycDocuments, 'vendorId', vendor.id);
    return {
      vendor,
      documents: docs.map((d) => ({
        id: d.id,
        docType: d.docType,
        docLabel: d.docLabel,
        fileName: d.fileName,
        fileUrl: d.dataUrl,
        status: d.status,
        uploadedAt: d.uploadedAt,
      })),
    } as T;
  }

  if (method === 'POST' && pathname === '/vendor/kyc/upload') {
    const { user, vendor } = await requireVendor(headers);
    if (!(options.body instanceof FormData)) {
      throw new DemoApiError(400, 'Upload a valid document file.');
    }
    const file = options.body.get('file');
    const docType = String(options.body.get('docType') || 'representative_id');
    const docLabel = String(options.body.get('docLabel') || 'Verification Document');
    if (!(file instanceof File)) {
      throw new DemoApiError(400, 'Please select a document file to upload.');
    }
    const dataUrl = await fileToDataUrl(file);
    const doc: DemoKycDocRecord = {
      id: generateId('doc'),
      vendorId: vendor.id,
      userId: user.id,
      docType,
      docLabel,
      fileName: file.name,
      mimeType: file.type,
      dataUrl,
      status: 'uploaded',
      uploadedAt: new Date().toISOString(),
    };
    await idbPut(DEMO_STORES.kycDocuments, doc);
    return {
      uploaded: true,
      document: { id: doc.id, docType: doc.docType, docLabel: doc.docLabel, fileName: doc.fileName, fileUrl: doc.dataUrl, status: doc.status, uploadedAt: doc.uploadedAt },
    } as T;
  }

  if (method === 'POST' && pathname === '/vendor/verification/identity') {
    const { user, vendor } = await requireVendor(headers);
    const docs = await idbGetAllByIndex<DemoKycDocRecord>(DEMO_STORES.kycDocuments, 'vendorId', vendor.id);
    if (!docs.some((d) => d.docType === 'representative_id')) {
      throw new DemoApiError(400, 'Upload a clear color scan of your identity document first.');
    }
    const updated: VendorProfile = {
      ...vendor,
      identityStatus: 'submitted',
      identityNotes: 'Demo mode: Identity document submitted for manual review. No automated verification performed.',
    };
    await idbPut(DEMO_STORES.profiles, updated);
    await writeNotification(user.id, 'Identity Submitted (Demo)', 'Your identity verification is queued for manual review.', '/vendor/verification');
    return { submitted: true, vendor: updated } as T;
  }

  if (method === 'POST' && pathname === '/vendor/verification/application') {
    const { user, vendor } = await requireVendor(headers);
    if (!isCompanyVerificationEligible(user.role)) {
      throw new DemoApiError(403, 'Company verification is only available for Estate Agent and Developer accounts.');
    }
    if (!vendor.identityStatus || vendor.identityStatus === 'not_started' || vendor.identityStatus === 'rejected') {
      throw new DemoApiError(400, 'Submit your identity verification first before applying for company verification.');
    }
    if (!vendor.businessName.trim() || !vendor.address.trim()) {
      throw new DemoApiError(400, 'Complete your company name and full street address before submitting.');
    }
    const body = parseJsonBody(options.body);
    const docs = await idbGetAllByIndex<DemoKycDocRecord>(DEMO_STORES.kycDocuments, 'vendorId', vendor.id);
    if (!docs.some((d) => d.docType === 'company_reg') || !docs.some((d) => d.docType === 'proof_of_address')) {
      throw new DemoApiError(400, 'Upload both Certificate of Incorporation and Proof of Business Address color scans.');
    }
    const now = new Date().toISOString();
    const appRec: DemoVerificationAppRecord = {
      id: generateId('vap'),
      vendorId: vendor.id,
      userId: user.id,
      status: 'submitted',
      rcNumber: String(body.rcNumber || vendor.rcNumber || '').trim(),
      addressDocType: String(body.addressDocType || 'utility_bill'),
      notes: 'Submitted in demo mode — manual admin review required. Verified badge is never auto-issued.',
      submittedAt: now,
      updatedAt: now,
    };
    await idbPut(DEMO_STORES.verificationApplications, appRec);

    const updated: VendorProfile = {
      ...vendor,
      rcNumber: appRec.rcNumber,
      addressDocType: appRec.addressDocType,
      verificationStatus: 'submitted',
      verificationNotes: appRec.notes,
    };
    await idbPut(DEMO_STORES.profiles, updated);
    await writeNotification(user.id, 'Verification Application Submitted', 'Pending manual review (demo mode).', '/vendor/verification');
    return { submitted: true, application: appRec, vendor: updated } as T;
  }

  // ========== BILLING & BOOSTS (Clearly labeled Demo/Test Checkout) ==========
  if (method === 'GET' && pathname === '/billing/overview') {
    const { vendor } = await requireVendor(headers);
    const sub = await getActiveSubscriptionForVendor(vendor.id);
    const orders = await idbGetAllByIndex<DemoOrderRecord>(DEMO_STORES.paymentOrders, 'vendorId', vendor.id);
    orders.sort((a, b) => b.createdAt.localeCompare(a.createdAt));
    const promos = await idbGetAllByIndex<PromotionRecord>(DEMO_STORES.promotions, 'vendorId', vendor.id);
    const props = await idbGetAllByIndex<DemoPropertyRecord>(DEMO_STORES.properties, 'vendorId', vendor.id);
    const propMap = new Map(props.map((p) => [p.id, p]));
    const plan = sub ? SUBSCRIPTION_PLANS[sub.planCode] : null;

    return {
      subscription: sub,
      orders,
      usage: {
        usedListings: props.filter((p) => p.status === 'published' || p.status === 'pending_review').length,
        maxListings: plan ? plan.maxListings : 0,
        usedBoostedListings: props.filter((p) => p.isPromoted).length,
        maxBoostedListings: plan ? plan.maxBoostedListings : 0,
      },
      promotions: promos.map((pr) => ({
        id: pr.id,
        propertyId: pr.propertyId,
        packageCode: pr.packageCode,
        propertyTitle: propMap.get(pr.propertyId)?.title || 'Property',
        refCode: propMap.get(pr.propertyId)?.refCode || '',
        startsAt: pr.startsAt,
        expiresAt: pr.expiresAt,
        status: pr.status,
        impressionsBoosted: pr.viewsGenerated || 0,
      })),
    } as T;
  }

  if (method === 'POST' && pathname === '/billing/activate-free-basic') {
    const { user, vendor } = await requireVendor(headers);
    const now = new Date().toISOString();
    const prevSubs = await idbGetAllByIndex<DemoSubscriptionRecord>(DEMO_STORES.subscriptions, 'vendorId', vendor.id);
    for (const s of prevSubs) {
      if (s.status === 'active') await idbPut(DEMO_STORES.subscriptions, { ...s, status: 'cancelled' });
    }
    const sub: DemoSubscriptionRecord = {
      id: generateId('sub'),
      vendorId: vendor.id,
      userId: user.id,
      planCode: 'basic',
      billingMonths: 0,
      status: 'active',
      startsAt: now,
      expiresAt: null,
      autoRenew: false,
      createdAt: now,
      demoMode: true,
    };
    await idbPut(DEMO_STORES.subscriptions, sub);
    return { activated: true, subscription: sub } as T;
  }

  if (method === 'POST' && pathname === '/billing/orders') {
    const { user, vendor } = await requireVendor(headers);
    const body = parseJsonBody(options.body);
    const orderType = String(body.orderType || '');
    const idempotencyKey = String(body.idempotencyKey || generateId('idem'));
    const now = new Date().toISOString();
    const orderId = generateId('ord');
    const reference = `DEMO-${generateId('REF').slice(-8).toUpperCase()}`;

    if (orderType === 'subscription') {
      const planCode = String(body.planCode || '') as PlanCode;
      if (planCode !== 'standard' && planCode !== 'premium') {
        throw new DemoApiError(400, 'Select Standard or Premium package.');
      }
      const quote = calculateSubscriptionQuote(planCode);
      const order: DemoOrderRecord = {
        id: orderId,
        reference,
        userId: user.id,
        vendorId: vendor.id,
        orderType: 'subscription',
        targetId: planCode,
        paymentMethod: 'test_sandbox',
        subtotalNgn: quote.totalNgn,
        discountNgn: 0,
        vatNgn: 0,
        totalNgn: quote.totalNgn,
        status: 'pending',
        createdAt: now,
        verifiedAt: null,
        billingMonths: Number(body.billingMonths || 1),
        idempotencyKey,
        demoMode: true,
      };
      await idbPut(DEMO_STORES.paymentOrders, order);
      return { order } as T;
    }

    if (orderType === 'boost') {
      const activeSub = await getActiveSubscriptionForVendor(vendor.id);
      if (!activeSub) {
        throw new DemoApiError(403, 'Activate a subscription package before boosting listings.');
      }
      const pkgCode = String(body.packageCode || '') as BoostPackageCode;
      const pkg = getBoostPackageForPlan(activeSub.planCode, pkgCode);
      if (!pkg) {
        throw new DemoApiError(403, `Boost package ${pkgCode} is not available on your ${SUBSCRIPTION_PLANS[activeSub.planCode].shortName} plan.`);
      }
      const propertyIds = Array.isArray(body.propertyIds) ? Array.from(new Set(body.propertyIds as string[])) : [];
      if (propertyIds.length !== pkg.listingCount) {
        throw new DemoApiError(400, `Select exactly ${pkg.listingCount} eligible listing(s) for ${pkg.name}.`);
      }
      for (const pid of propertyIds) {
        const p = await idbGet<DemoPropertyRecord>(DEMO_STORES.properties, pid);
        if (!p || p.vendorId !== vendor.id) {
          throw new DemoApiError(403, 'One or more selected listings do not belong to your account.');
        }
      }
      const quote = calculateBoostQuote(activeSub.planCode, pkgCode)!;
      const order: DemoOrderRecord = {
        id: orderId,
        reference,
        userId: user.id,
        vendorId: vendor.id,
        orderType: 'boost',
        targetId: pkg.code,
        paymentMethod: 'test_sandbox',
        subtotalNgn: quote.totalNgn,
        discountNgn: 0,
        vatNgn: 0,
        totalNgn: quote.totalNgn,
        status: 'pending',
        createdAt: now,
        verifiedAt: null,
        propertyIds,
        idempotencyKey,
        demoMode: true,
      };
      await idbPut(DEMO_STORES.paymentOrders, order);
      for (const pid of propertyIds) {
        await idbPut(DEMO_STORES.promotions, {
          id: generateId('pmo'),
          propertyId: pid,
          vendorId: vendor.id,
          packageCode: pkg.code,
          status: 'awaiting_payment',
          startsAt: now,
          expiresAt: null,
          viewsGenerated: 0,
          leadsGenerated: 0,
          createdAt: now,
          orderId,
        });
      }
      return { order } as T;
    }

    throw new DemoApiError(400, 'Invalid order type.');
  }

  const confirmMatch = pathname.match(/^\/billing\/sandbox-confirm\/([^/]+)$/);
  if (method === 'POST' && confirmMatch) {
    const { vendor } = await requireVendor(headers);
    const ref = decodeURIComponent(confirmMatch[1]);
    const order = await idbGetByIndex<DemoOrderRecord>(DEMO_STORES.paymentOrders, 'reference', ref);
    if (!order || order.vendorId !== vendor.id) {
      throw new DemoApiError(404, 'Demo order not found.');
    }
    const now = new Date().toISOString();
    const updatedOrder: DemoOrderRecord = { ...order, status: 'successful', verifiedAt: now };
    await idbPut(DEMO_STORES.paymentOrders, updatedOrder);
    await activateOrderEntitlement(updatedOrder, now);
    return { confirmed: true, demoMode: true, order: updatedOrder } as T;
  }

  // ========== IN-APP SUPPORT ==========
  if (method === 'POST' && pathname === '/support/enquiries') {
    const authed = await resolveDemoUser(extractBearerToken(headers));
    const body = parseJsonBody(options.body);
    const now = new Date().toISOString();
    const enquiry: SupportEnquiry = {
      id: generateId('sup'),
      userId: authed?.id || null,
      fullName: String(body.fullName || (authed ? `${authed.firstName} ${authed.lastName}` : '')).trim(),
      email: String(body.email || authed?.email || '').trim(),
      phone: String(body.phone || authed?.phone || '').trim(),
      category: (body.category as SupportEnquiry['category']) || 'general',
      subject: String(body.subject || '').trim(),
      message: String(body.message || '').trim(),
      status: 'open',
      adminNote: '',
      createdAt: now,
      updatedAt: now,
    };
    await idbPut(DEMO_STORES.supportEnquiries, enquiry);
    return { created: true, enquiry } as T;
  }

  if (method === 'GET' && pathname === '/support/my-enquiries') {
    const user = await requireAuth(headers);
    const rows = await idbGetAllByIndex<SupportEnquiry>(DEMO_STORES.supportEnquiries, 'userId', user.id);
    rows.sort((a, b) => b.createdAt.localeCompare(a.createdAt));
    return { enquiries: rows } as T;
  }

  // ========== ADMIN CONSOLE ==========
  if (method === 'GET' && pathname === '/admin/overview') {
    await requireAdmin(headers);
    const [users, profiles, props, orders, enquiries, support] = await Promise.all([
      idbGetAll<DemoUserRecord>(DEMO_STORES.users),
      idbGetAll<VendorProfile>(DEMO_STORES.profiles),
      idbGetAll<DemoPropertyRecord>(DEMO_STORES.properties),
      idbGetAll<DemoOrderRecord>(DEMO_STORES.paymentOrders),
      idbGetAll<EnquiryRecord>(DEMO_STORES.enquiries),
      idbGetAll<SupportEnquiry>(DEMO_STORES.supportEnquiries),
    ]);
    return {
      metrics: {
        usersCount: users.length,
        vendorsPending: profiles.filter((p) => p.verificationStatus === 'submitted' || p.verificationStatus === 'under_review').length,
        listingsPending: props.filter((p) => p.status === 'pending_review').length,
        listingsPublished: props.filter((p) => p.status === 'published').length,
        revenueNgn: orders.filter((o) => o.status === 'successful').reduce((sum, o) => sum + o.totalNgn, 0),
        enquiriesCount: enquiries.length,
        openSupportCount: support.filter((s) => s.status !== 'resolved').length,
      },
    } as T;
  }

  if (method === 'GET' && pathname === '/admin/vendors') {
    await requireAdmin(headers);
    const profiles = await idbGetAll<VendorProfile>(DEMO_STORES.profiles);
    const docs = await idbGetAll<DemoKycDocRecord>(DEMO_STORES.kycDocuments);
    return {
      vendors: profiles.map((v) => ({
        ...v,
        email: v.businessEmail || '',
        phone: v.businessPhone || '',
        documents: docs
          .filter((d) => d.vendorId === v.id)
          .map((d) => ({ id: d.id, docType: d.docType, docLabel: d.docLabel, fileName: d.fileName, fileUrl: d.dataUrl, status: d.status })),
      })),
    } as T;
  }

  const adminIdMatch = pathname.match(/^\/admin\/vendors\/([^/]+)\/identity$/);
  if (method === 'POST' && adminIdMatch) {
    const admin = await requireAdmin(headers);
    const vendorId = decodeURIComponent(adminIdMatch[1]);
    const vp = await idbGet<VendorProfile>(DEMO_STORES.profiles, vendorId);
    if (!vp) throw new DemoApiError(404, 'Vendor not found.');
    const body = parseJsonBody(options.body);
    const decision = String(body.decision || 'approved') as 'approved' | 'rejected';
    await idbPut(DEMO_STORES.profiles, { ...vp, identityStatus: decision, identityNotes: String(body.notes || '') });
    await writeAuditLog(admin.id, 'admin', 'DEMO_IDENTITY_REVIEW', 'vendor_profile', vendorId, decision);
    return { updated: true } as T;
  }

  const adminVerifyMatch = pathname.match(/^\/admin\/vendors\/([^/]+)\/verify$/);
  if (method === 'POST' && adminVerifyMatch) {
    const admin = await requireAdmin(headers);
    const vendorId = decodeURIComponent(adminVerifyMatch[1]);
    const vp = await idbGet<VendorProfile>(DEMO_STORES.profiles, vendorId);
    if (!vp) throw new DemoApiError(404, 'Vendor not found.');
    const body = parseJsonBody(options.body);
    const decision = String(body.decision || 'under_review') as VendorProfile['verificationStatus'];
    const isApproved = isVerifiedStatus(decision);
    const updated: VendorProfile = {
      ...vp,
      verificationStatus: decision,
      verificationNotes: String(body.notes || vp.verificationNotes || ''),
      companyLocked: isApproved ? true : vp.companyLocked,
      websiteStatus: (body.websiteStatus as WebsiteProvisionStatus) || vp.websiteStatus,
      websiteUrl: typeof body.websiteUrl === 'string' ? body.websiteUrl.trim() : vp.websiteUrl,
      businessName: typeof body.overrideBusinessName === 'string' && body.overrideBusinessName.trim() ? body.overrideBusinessName.trim() : vp.businessName,
      address: typeof body.overrideAddress === 'string' && body.overrideAddress.trim() ? body.overrideAddress.trim() : vp.address,
    };
    await idbPut(DEMO_STORES.profiles, updated);
    await writeAuditLog(admin.id, 'admin', 'DEMO_VENDOR_VERIFY', 'vendor_profile', vendorId, decision);
    return { updated: true, vendor: updated } as T;
  }

  const adminSubMatch = pathname.match(/^\/admin\/vendors\/([^/]+)\/subscription$/);
  if (method === 'POST' && adminSubMatch) {
    const admin = await requireAdmin(headers);
    const vendorId = decodeURIComponent(adminSubMatch[1]);
    const vp = await idbGet<VendorProfile>(DEMO_STORES.profiles, vendorId);
    if (!vp) throw new DemoApiError(404, 'Vendor not found.');
    const body = parseJsonBody(options.body);
    const planCode = String(body.planCode || 'basic') as PlanCode;
    const prev = await idbGetAllByIndex<DemoSubscriptionRecord>(DEMO_STORES.subscriptions, 'vendorId', vendorId);
    for (const s of prev) {
      if (s.status === 'active') await idbPut(DEMO_STORES.subscriptions, { ...s, status: 'cancelled' });
    }
    const sub: DemoSubscriptionRecord = {
      id: generateId('sub'),
      vendorId,
      userId: vp.userId,
      planCode,
      billingMonths: planCode === 'basic' ? 0 : 1,
      status: 'active',
      startsAt: new Date().toISOString(),
      expiresAt: planCode === 'basic' ? null : new Date(Date.now() + 30 * 24 * 60 * 60 * 1000).toISOString(),
      autoRenew: false,
      createdAt: new Date().toISOString(),
      demoMode: true,
    };
    await idbPut(DEMO_STORES.subscriptions, sub);
    await writeAuditLog(admin.id, 'admin', 'DEMO_ASSIGN_PLAN', 'vendor_profile', vendorId, planCode);
    return { updated: true } as T;
  }

  if (method === 'GET' && pathname === '/admin/listings') {
    await requireAdmin(headers);
    const props = await idbGetAll<DemoPropertyRecord>(DEMO_STORES.properties);
    const allDocs = await idbGetAll<DemoPropertyLegalDocRecord>(DEMO_STORES.propertyLegalDocs);
    const listingsWithDocs = props.map((p) => ({
      ...p,
      legalDocuments: allDocs
        .filter((d) => d.propertyId === p.id)
        .map((d) => ({
          id: d.id,
          propertyId: d.propertyId,
          vendorId: d.vendorId,
          docType: d.docType,
          docLabel: d.docLabel,
          fileName: d.fileName,
          mimeType: d.mimeType,
          fileSize: d.fileSize,
          fileUrl: d.dataUrl,
          status: d.status,
          reviewerNote: d.reviewerNote,
          createdAt: d.createdAt,
        })),
    }));
    return { listings: listingsWithDocs } as T;
  }

  const adminLegalReviewMatch = pathname.match(/^\/admin\/listings\/([^/]+)\/legal-docs\/review$/);
  if (method === 'POST' && adminLegalReviewMatch) {
    const admin = await requireAdmin(headers);
    const propId = decodeURIComponent(adminLegalReviewMatch[1]);
    const prop = await idbGet<DemoPropertyRecord>(DEMO_STORES.properties, propId);
    if (!prop) throw new DemoApiError(404, 'Property not found.');
    const body = parseJsonBody(options.body);
    const status = String(body.status || 'under_review') as LegalDocStatus;
    const validStatuses: LegalDocStatus[] = [
      'not_submitted',
      'documents_uploaded',
      'awaiting_review',
      'under_review',
      'additional_documents_required',
      'approved',
      'rejected',
    ];
    if (!validStatuses.includes(status)) {
      throw new DemoApiError(400, 'Invalid legal documentation status.');
    }
    const note = String(body.note || '').trim();
    const docs = await idbGetAllByIndex<DemoPropertyLegalDocRecord>(DEMO_STORES.propertyLegalDocs, 'propertyId', propId);
    for (const d of docs) {
      await idbPut(DEMO_STORES.propertyLegalDocs, { ...d, status, reviewerNote: note });
    }
    await idbPut(DEMO_STORES.properties, {
      ...prop,
      legalDocStatus: status,
      legalDocNote: note,
      updatedAt: new Date().toISOString(),
    });
    await writeAuditLog(admin.id, 'admin', 'DEMO_LEGAL_DOC_REVIEW', 'property', propId, `${status}${note ? `: ${note}` : ''}`);
    return { updated: true, legalDocStatus: status } as T;
  }

  const modMatch = pathname.match(/^\/admin\/listings\/([^/]+)\/moderate$/);
  if (method === 'POST' && modMatch) {
    const admin = await requireAdmin(headers);
    const propId = decodeURIComponent(modMatch[1]);
    const prop = await idbGet<DemoPropertyRecord>(DEMO_STORES.properties, propId);
    if (!prop) throw new DemoApiError(404, 'Property not found.');
    const body = parseJsonBody(options.body);
    await idbPut(DEMO_STORES.properties, { ...prop, status: String(body.status || 'published') as PropertyListing['status'], updatedAt: new Date().toISOString() });
    await writeAuditLog(admin.id, 'admin', 'DEMO_MODERATE_LISTING', 'property', propId, String(body.status || ''));
    return { updated: true } as T;
  }

  const boostMatch = pathname.match(/^\/admin\/properties\/([^/]+)\/boost$/);
  if (method === 'POST' && boostMatch) {
    const admin = await requireAdmin(headers);
    const propId = decodeURIComponent(boostMatch[1]);
    const prop = await idbGet<DemoPropertyRecord>(DEMO_STORES.properties, propId);
    if (!prop) throw new DemoApiError(404, 'Property not found.');
    const body = parseJsonBody(options.body);
    await idbPut(DEMO_STORES.properties, { ...prop, isPromoted: Boolean(body.active), updatedAt: new Date().toISOString() });
    await writeAuditLog(admin.id, 'admin', 'DEMO_TOGGLE_BOOST', 'property', propId, String(Boolean(body.active)));
    return { updated: true } as T;
  }

  if (method === 'GET' && pathname === '/admin/users') {
    await requireAdmin(headers);
    const users = await idbGetAll<DemoUserRecord>(DEMO_STORES.users);
    return { users: users.map(toPublicUser) } as T;
  }

  const userStatusMatch = pathname.match(/^\/admin\/users\/([^/]+)\/status$/);
  if (method === 'POST' && userStatusMatch) {
    const admin = await requireAdmin(headers);
    const userId = decodeURIComponent(userStatusMatch[1]);
    const u = await idbGet<DemoUserRecord>(DEMO_STORES.users, userId);
    if (!u) throw new DemoApiError(404, 'User not found.');
    const body = parseJsonBody(options.body);
    await idbPut(DEMO_STORES.users, { ...u, status: String(body.status || 'active') as UserAccount['status'] });
    await writeAuditLog(admin.id, 'admin', 'DEMO_USER_STATUS', 'user', userId, String(body.status || ''));
    return { updated: true } as T;
  }

  if (method === 'GET' && pathname === '/admin/commercial') {
    await requireAdmin(headers);
    const orders = await idbGetAll<DemoOrderRecord>(DEMO_STORES.paymentOrders);
    const profiles = await idbGetAll<VendorProfile>(DEMO_STORES.profiles);
    const pMap = new Map(profiles.map((p) => [p.id, p.businessName]));
    return { orders: orders.map((o) => ({ ...o, business_name: pMap.get(o.vendorId) || '' })) } as T;
  }

  const payStatusMatch = pathname.match(/^\/admin\/payments\/([^/]+)\/status$/);
  if (method === 'POST' && payStatusMatch) {
    const admin = await requireAdmin(headers);
    const orderId = decodeURIComponent(payStatusMatch[1]);
    const order = await idbGet<DemoOrderRecord>(DEMO_STORES.paymentOrders, orderId);
    if (!order) throw new DemoApiError(404, 'Order not found.');
    const body = parseJsonBody(options.body);
    const status = String(body.status || 'pending') as PaymentOrderStatus;
    const now = new Date().toISOString();
    const updated: DemoOrderRecord = { ...order, status, verifiedAt: status === 'successful' ? now : order.verifiedAt };
    await idbPut(DEMO_STORES.paymentOrders, updated);
    if (status === 'successful') await activateOrderEntitlement(updated, now);
    await writeAuditLog(admin.id, 'admin', 'DEMO_ORDER_STATUS', 'payment_order', orderId, status);
    return { updated: true } as T;
  }

  if (method === 'GET' && pathname === '/admin/support') {
    await requireAdmin(headers);
    const rows = await idbGetAll<SupportEnquiry>(DEMO_STORES.supportEnquiries);
    rows.sort((a, b) => b.createdAt.localeCompare(a.createdAt));
    return { enquiries: rows } as T;
  }

  const supMatch = pathname.match(/^\/admin\/support\/([^/]+)$/);
  if (method === 'PATCH' && supMatch) {
    const admin = await requireAdmin(headers);
    const id = decodeURIComponent(supMatch[1]);
    const existing = await idbGet<SupportEnquiry>(DEMO_STORES.supportEnquiries, id);
    if (!existing) throw new DemoApiError(404, 'Support enquiry not found.');
    const body = parseJsonBody(options.body);
    await idbPut(DEMO_STORES.supportEnquiries, {
      ...existing,
      status: (body.status as SupportEnquiry['status']) || existing.status,
      adminNote: typeof body.adminNote === 'string' ? body.adminNote : existing.adminNote,
      updatedAt: new Date().toISOString(),
    });
    await writeAuditLog(admin.id, 'admin', 'DEMO_SUPPORT_UPDATE', 'support_enquiry', id, String(body.status || ''));
    return { updated: true } as T;
  }

  if (method === 'GET' && pathname === '/admin/audit-logs') {
    await requireAdmin(headers);
    const rows = await idbGetAll<AuditLogEntry>(DEMO_STORES.auditLogs);
    rows.sort((a, b) => b.createdAt.localeCompare(a.createdAt));
    return { logs: rows } as T;
  }

  if (method === 'POST' && pathname === '/admin/demo/reset') {
    await requireAdmin(headers);
    const body = parseJsonBody(options.body);
    if (body.confirm !== 'RESET_DEMO_DATA') {
      throw new DemoApiError(400, 'Explicit confirmation is required to reset demo data.');
    }
    await resetDemoDatabase();
    return { reset: true } as T;
  }

  throw new DemoApiError(404, `Demo API endpoint not implemented: ${method} ${pathname}`);
}
