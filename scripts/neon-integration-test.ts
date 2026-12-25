import '../src/server/loadEnv.ts';
import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import { unlink } from 'node:fs/promises';
import path from 'node:path';
import { db } from '../src/server/db.ts';
import { initDatabase } from '../src/server/migrate.ts';

const baseUrl = (process.env.TREM_TEST_BASE_URL || 'http://127.0.0.1:3000').replace(/\/$/, '');
const suffix = crypto.randomUUID();
const password = `Tremp-Test-${crypto.randomBytes(12).toString('hex')}`;
const adminPasscode =
  process.env.TREM_ADMIN_PASSCODE || process.env.TREMP_ADMIN_PASSCODE || crypto.randomBytes(24).toString('hex');
const createdEmails: string[] = [];
const userIds: string[] = [];
const vendorIds: string[] = [];
const legalDocumentIds: string[] = [];
const kycDocumentIds: string[] = [];
const passing: string[] = [];

type JsonRecord = Record<string, unknown>;

async function request<T extends JsonRecord = JsonRecord>(
  route: string,
  options: {
    method?: string;
    token?: string;
    body?: unknown;
    expectedStatus?: number;
  } = {}
): Promise<T> {
  const headers = new Headers();
  if (options.body !== undefined) headers.set('Content-Type', 'application/json');
  if (options.token) headers.set('Authorization', `Bearer ${options.token}`);
  const response = await fetch(`${baseUrl}${route}`, {
    method: options.method || 'GET',
    headers,
    body: options.body === undefined ? undefined : JSON.stringify(options.body),
  });
  const text = await response.text();
  let result: unknown = {};
  if (text) {
    try {
      result = JSON.parse(text);
    } catch {
      result = { responseText: text.slice(0, 500) };
    }
  }
  const expectedStatus = options.expectedStatus ?? 200;
  assert.equal(
    response.status,
    expectedStatus,
    `${options.method || 'GET'} ${route}: expected ${expectedStatus}, received ${response.status} (${JSON.stringify(result)})`
  );
  return result as T;
}

function assertPassed(name: string): void {
  passing.push(name);
  console.log(`PASS ${name}`);
}

async function removePrivateFiles(directory: string, names: string[]): Promise<void> {
  const root = path.resolve(directory);
  for (const name of names) {
    const safeName = path.basename(name);
    if (safeName !== name) throw new Error(`Refusing to remove an unsafe test file name: ${name}`);
    const target = path.resolve(root, safeName);
    if (!target.startsWith(`${root}${path.sep}`)) throw new Error(`Refusing to remove an unsafe test path: ${name}`);
    try {
      await unlink(target);
    } catch (error) {
      if (!(error instanceof Error && 'code' in error && error.code === 'ENOENT')) throw error;
    }
  }
}

async function cleanupTestData(): Promise<void> {
  const usersByEmail = await db.query<{ id: string }>(
    'SELECT id FROM users WHERE email = ANY($1::text[])',
    [createdEmails]
  );
  const userIdsToDelete = [...new Set([...userIds, ...usersByEmail.rows.map((row) => row.id)])];
  if (!userIdsToDelete.length) return;

  const vendors = await db.query<{ id: string }>(
    'SELECT id FROM vendor_profiles WHERE user_id = ANY($1::text[])',
    [userIdsToDelete]
  );
  const vendorIdsToDelete = [...new Set([...vendorIds, ...vendors.rows.map((row) => row.id)])];
  if (vendorIdsToDelete.length) {
    const legalFiles = await db.query<{ stored_name: string }>(
      'SELECT stored_name FROM property_legal_documents WHERE vendor_id = ANY($1::text[])',
      [vendorIdsToDelete]
    );
    const kycFiles = await db.query<{ file_name: string }>(
      'SELECT file_name FROM kyc_documents WHERE vendor_id = ANY($1::text[])',
      [vendorIdsToDelete]
    );
    await removePrivateFiles(path.join(process.cwd(), 'private_uploads', 'legal_docs'), legalFiles.rows.map((row) => row.stored_name));
    await removePrivateFiles(path.join(process.cwd(), 'private_uploads', 'kyc'), kycFiles.rows.map((row) => row.file_name));
  }

  await db.transaction(async () => {
    await db.query(
      `DELETE FROM payment_events
       WHERE order_reference IN (SELECT reference FROM payment_orders WHERE user_id = ANY($1::text[]))`,
      [userIdsToDelete]
    );
    if (vendorIdsToDelete.length) {
      await db.query('DELETE FROM boost_batch_items WHERE vendor_id = ANY($1::text[])', [vendorIdsToDelete]);
      await db.query('DELETE FROM property_promotions WHERE vendor_id = ANY($1::text[])', [vendorIdsToDelete]);
      await db.query('DELETE FROM payment_orders WHERE vendor_id = ANY($1::text[])', [vendorIdsToDelete]);
      await db.query('DELETE FROM property_legal_documents WHERE vendor_id = ANY($1::text[])', [vendorIdsToDelete]);
      await db.query('DELETE FROM saved_properties WHERE property_id IN (SELECT id FROM properties WHERE vendor_id = ANY($1::text[]))', [vendorIdsToDelete]);
      await db.query('DELETE FROM enquiries WHERE vendor_id = ANY($1::text[])', [vendorIdsToDelete]);
      await db.query('DELETE FROM verification_applications WHERE vendor_id = ANY($1::text[])', [vendorIdsToDelete]);
      await db.query('DELETE FROM kyc_documents WHERE vendor_id = ANY($1::text[])', [vendorIdsToDelete]);
      await db.query('DELETE FROM agency_team_members WHERE vendor_id = ANY($1::text[])', [vendorIdsToDelete]);
      await db.query('DELETE FROM subscriptions WHERE vendor_id = ANY($1::text[])', [vendorIdsToDelete]);
      await db.query('DELETE FROM properties WHERE vendor_id = ANY($1::text[])', [vendorIdsToDelete]);
    }
    await db.query('DELETE FROM admin_bootstrap WHERE claimed_by_user_id = ANY($1::text[])', [userIdsToDelete]);
    await db.query('DELETE FROM audit_logs WHERE actor_user_id = ANY($1::text[])', [userIdsToDelete]);
    await db.query('DELETE FROM support_enquiries WHERE user_id = ANY($1::text[])', [userIdsToDelete]);
    await db.query('DELETE FROM sessions WHERE user_id = ANY($1::text[])', [userIdsToDelete]);
    await db.query('DELETE FROM password_reset_tokens WHERE user_id = ANY($1::text[])', [userIdsToDelete]);
    await db.query('DELETE FROM notifications WHERE user_id = ANY($1::text[])', [userIdsToDelete]);
    await db.query('DELETE FROM saved_properties WHERE user_id = ANY($1::text[])', [userIdsToDelete]);
    await db.query('DELETE FROM enquiries WHERE seeker_id = ANY($1::text[])', [userIdsToDelete]);
    if (vendorIdsToDelete.length) {
      await db.query('DELETE FROM vendor_profiles WHERE id = ANY($1::text[])', [vendorIdsToDelete]);
    }
    await db.query('DELETE FROM users WHERE id = ANY($1::text[])', [userIdsToDelete]);
  });
}

async function runIntegrationTests(): Promise<void> {
  await initDatabase();

  const migrationRows = await db.query<{ version: string }>(
    'SELECT version FROM tremp_schema_migrations ORDER BY version'
  );
  assert.deepEqual(
    migrationRows.rows.map((row) => row.version),
    ['001_initial_schema.sql', '002_query_indexes.sql']
  );
  assertPassed('versioned schema migration');

  let rollbackObserved = false;
  const rollbackId = `rollback_${suffix}`;
  try {
    await db.transaction(async () => {
      await db.query(
        `INSERT INTO users (id, email, password_hash, first_name, last_name, phone, role, created_at)
         VALUES ($1, $2, 'test-hash', 'Rollback', 'Test', '0000000', 'seeker', now()::text)`,
        [rollbackId, `${rollbackId}@invalid.test`]
      );
      throw new Error('expected integration rollback');
    });
  } catch (error) {
    rollbackObserved = error instanceof Error && error.message === 'expected integration rollback';
    if (!rollbackObserved) throw error;
  }
  const rolledBackUser = await db.query('SELECT id FROM users WHERE id = $1', [rollbackId]);
  assert.equal(rollbackObserved, true);
  assert.equal(rolledBackUser.rowCount, 0);

  let foreignKeyEnforced = false;
  try {
    await db.query(
      'INSERT INTO sessions (token_hash, user_id, expires_at, created_at) VALUES ($1, $2, now()::text, now()::text)',
      [`fk_${suffix}`, `missing_${suffix}`]
    );
  } catch (error) {
    foreignKeyEnforced =
      typeof error === 'object' && error !== null && 'code' in error && error.code === '23503';
    if (!foreignKeyEnforced) throw error;
  }
  assert.equal(foreignKeyEnforced, true);
  assertPassed('transaction rollback and foreign-key enforcement');

  const vendorEmail = `integration-vendor-${suffix}@invalid.test`;
  const otherVendorEmail = `integration-other-vendor-${suffix}@invalid.test`;
  const seekerEmail = `integration-seeker-${suffix}@invalid.test`;
  const otherSeekerEmail = `integration-other-seeker-${suffix}@invalid.test`;
  const adminEmail = `integration-admin-${suffix}@invalid.test`;
  createdEmails.push(vendorEmail, otherVendorEmail, seekerEmail, otherSeekerEmail, adminEmail);

  const vendorRegistration = await request<{ token: string; user: { id: string } }>('/api/auth/register', {
    method: 'POST',
    expectedStatus: 201,
    body: {
      firstName: 'Neon',
      lastName: 'Vendor',
      email: vendorEmail,
      phone: '+2348012345678',
      password,
      role: 'estate_agent',
      businessName: `Neon Integration ${suffix}`,
      address: '12 Integration Road, Lagos',
      city: 'Lagos',
      state: 'Lagos',
    },
  });
  userIds.push(vendorRegistration.user.id);
  const vendorLogin = await request<{ token: string }>('/api/auth/login', {
    method: 'POST',
    expectedStatus: 200,
    body: { email: vendorEmail, password },
  });
  const vendorToken = vendorLogin.token;
  const vendorSession = await request<{ user: { id: string }; vendorProfile: { id: string } }>(
    '/api/auth/me',
    { token: vendorToken }
  );
  vendorIds.push(vendorSession.vendorProfile.id);
  assert.equal(vendorSession.user.id, vendorRegistration.user.id);
  assertPassed('registration, password login, and authenticated profile retrieval');

  const otherVendor = await request<{ user: { id: string }; token: string }>('/api/auth/register', {
    method: 'POST',
    expectedStatus: 201,
    body: {
      firstName: 'Other',
      lastName: 'Vendor',
      email: otherVendorEmail,
      phone: '+2348012345679',
      password,
      role: 'owner',
    },
  });
  userIds.push(otherVendor.user.id);
  const otherVendorSession = await request<{ token: string }>('/api/auth/login', {
    method: 'POST',
    body: { email: otherVendorEmail, password },
  });
  const otherVendorProfile = await request<{ vendorProfile: { id: string } }>('/api/auth/me', {
    token: otherVendorSession.token,
  });
  vendorIds.push(otherVendorProfile.vendorProfile.id);

  const seekerRegistration = await request<{ token: string; user: { id: string } }>('/api/auth/register', {
    method: 'POST',
    expectedStatus: 201,
    body: {
      firstName: 'Neon',
      lastName: 'Seeker',
      email: seekerEmail,
      phone: '+2348012345680',
      password,
      role: 'seeker',
    },
  });
  userIds.push(seekerRegistration.user.id);
  const seekerToken = seekerRegistration.token;
  const otherSeeker = await request<{ token: string; user: { id: string } }>('/api/auth/register', {
    method: 'POST',
    expectedStatus: 201,
    body: {
      firstName: 'Other',
      lastName: 'Seeker',
      email: otherSeekerEmail,
      phone: '+2348012345681',
      password,
      role: 'seeker',
    },
  });
  userIds.push(otherSeeker.user.id);
  await request('/api/auth/profile', {
    method: 'PATCH',
    token: seekerToken,
    body: { firstName: 'Updated', onboardingStep: 2, onboardingCompleted: true },
  });
  const updatedProfile = await request<{ user: { firstName: string; onboardingCompleted: boolean } }>(
    '/api/auth/me',
    { token: seekerToken }
  );
  assert.equal(updatedProfile.user.firstName, 'Updated');
  assert.equal(updatedProfile.user.onboardingCompleted, true);
  assertPassed('profile update and independent seeker accounts');

  const basic = await request<{ activated: boolean }>('/api/billing/activate-free-basic', {
    method: 'POST',
    token: vendorToken,
    body: {},
    expectedStatus: 201,
  });
  assert.equal(basic.activated, true);

  const createProperty = async (index: number, submitForReview = true) => {
    const result = await request<{ property: { id: string; status: string } }>('/api/vendor/properties', {
      method: 'POST',
      token: vendorToken,
      expectedStatus: 201,
      body: {
        title: `Neon Integration ${suffix} Listing ${index}`,
        purpose: index === 1 ? 'shortlet' : 'buy',
        category: 'residential',
        description: 'A test listing used to validate the PostgreSQL-backed marketplace API.',
        priceNgn: 25000000 + index,
        address: '12 Integration Road',
        city: 'Lagos',
        state: 'Lagos',
        bedrooms: 2,
        bathrooms: 2,
        areaSqm: 120,
        shortletDetails: index === 1 ? { maxGuests: 4, ratePeriod: 'night' } : undefined,
        submitForReview,
      },
    });
    return result.property;
  };

  const propertyOne = await createProperty(1);
  const propertyTwo = await createProperty(2);
  await createProperty(3);
  const shortletFixture = await db.query<{ purpose: string; shortlet_details_json: string | null }>(
    'SELECT purpose, shortlet_details_json FROM properties WHERE id = $1',
    [propertyOne.id]
  );
  assert.equal(
    shortletFixture.rows[0]?.purpose,
    'shortlet',
    `Shortlet fixture was not persisted correctly: ${JSON.stringify({ propertyOne, row: shortletFixture.rows[0] })}`
  );
  assert.equal(
    JSON.parse(shortletFixture.rows[0]?.shortlet_details_json || '{}').maxGuests,
    4,
    `Shortlet guest capacity was not persisted correctly: ${JSON.stringify(shortletFixture.rows[0])}`
  );
  const overLimit = await request('/api/vendor/properties', {
    method: 'POST',
    token: vendorToken,
    expectedStatus: 403,
    body: {
      title: `Neon Integration ${suffix} Listing 4`,
      category: 'residential',
      priceNgn: 25000004,
      submitForReview: true,
    },
  });
  assert.ok(overLimit.error);
  await request(`/api/vendor/properties/${propertyOne.id}`, {
    method: 'PATCH',
    token: vendorToken,
    body: { title: `Edited ${suffix} Property` },
  });
  await request(`/api/vendor/properties/${propertyOne.id}`, {
    token: otherVendorSession.token,
    expectedStatus: 403,
  });
  await request(`/api/vendor/properties/${propertyOne.id}`, {
    method: 'PATCH',
    token: otherVendorSession.token,
    expectedStatus: 403,
    body: { title: 'Unauthorized edit attempt' },
  });
  assertPassed('property CRUD ownership checks and subscription listing cap');

  const adminAccess = await request<{ token: string; user: { id: string } }>('/api/auth/admin-access', {
    method: 'POST',
    expectedStatus: 200,
    body: { email: adminEmail, passcode: adminPasscode, firstName: 'Integration', lastName: 'Admin' },
  });
  userIds.push(adminAccess.user.id);
  const adminToken = adminAccess.token;
  await request(`/api/admin/listings/${propertyOne.id}/moderate`, {
    method: 'POST',
    token: adminToken,
    body: { status: 'published', note: 'Integration test publish', isFeatured: true },
  });
  const publishedProperty = await db.query<{
    status: string;
    state: string;
    price_ngn: string;
    purpose: string;
    shortlet_details_json: string | null;
  }>('SELECT status, state, price_ngn, purpose, shortlet_details_json FROM properties WHERE id = $1', [propertyOne.id]);
  assert.equal(publishedProperty.rows[0]?.status, 'published');
  const publicSearch = await request<{ items: Array<{ id: string }> }>(
    `/api/public/properties?${new URLSearchParams({ state: 'Lagos', minPrice: '20000000' })}`
  );
  assert.ok(
    publicSearch.items.some((property) => property.id === propertyOne.id),
    JSON.stringify({ publicSearch, publishedProperty: publishedProperty.rows[0] })
  );
  const guestSearch = await request<{ items: Array<{ id: string }> }>(
    `/api/public/properties?${new URLSearchParams({ guests: '3' })}`
  );
  assert.ok(
    guestSearch.items.some((property) => property.id === propertyOne.id),
    JSON.stringify({ guestSearch, publishedProperty: publishedProperty.rows[0] })
  );
  await request(`/api/public/properties/${propertyOne.id}`);
  assertPassed('moderation, public discovery filters, and property detail retrieval');

  const saved = await request<{ saved: boolean }>(`/api/seeker/saved/${propertyOne.id}`, {
    method: 'POST',
    token: seekerToken,
  });
  assert.equal(saved.saved, true);
  const seekerSaved = await request<{ saved: Array<{ id: string }> }>('/api/seeker/saved', {
    token: seekerToken,
  });
  const otherSaved = await request<{ saved: Array<{ id: string }> }>('/api/seeker/saved', {
    token: otherSeeker.token,
  });
  assert.ok(seekerSaved.saved.some((property) => property.id === propertyOne.id));
  assert.equal(otherSaved.saved.length, 0);
  await request('/api/public/enquiries', {
    method: 'POST',
    token: seekerToken,
    expectedStatus: 201,
    body: {
      propertyId: propertyOne.id,
      vendorId: vendorSession.vendorProfile.id,
      fullName: 'Neon Seeker',
      email: seekerEmail,
      phone: '+2348012345680',
      enquiryType: 'formal',
      message: `Integration enquiry ${suffix}`,
    },
  });
  const vendorEnquiries = await request<{ enquiries: Array<{ propertyId: string }> }>('/api/vendor/enquiries', {
    token: vendorToken,
  });
  assert.ok(vendorEnquiries.enquiries.some((enquiry) => enquiry.propertyId === propertyOne.id));
  const seekerEnquiries = await request<{ enquiries: Array<{ propertyId: string }> }>('/api/seeker/enquiries', {
    token: seekerToken,
  });
  assert.ok(seekerEnquiries.enquiries.some((enquiry) => enquiry.propertyId === propertyOne.id));
  assertPassed('saved-property isolation and enquiry read/write paths');

  const legalTypes = [
    'deed_of_conveyance',
    'power_of_attorney',
    'certificate_of_occupancy',
    'governors_consent',
    'government_gazette',
    'registered_survey_plan',
  ];
  for (const docType of legalTypes) {
    const result = await request<{ document: { id: string } }>(
      `/api/vendor/properties/${propertyOne.id}/legal-docs`,
      {
        method: 'POST',
        token: vendorToken,
        expectedStatus: 201,
        body: {
          docType,
          fileName: `${docType}.pdf`,
          mimeType: 'application/pdf',
          dataBase64: 'JVBERi0xLjQK',
        },
      }
    );
    legalDocumentIds.push(result.document.id);
  }
  await request(`/api/vendor/properties/${propertyOne.id}/legal-docs/submit`, {
    method: 'POST',
    token: vendorToken,
    body: {},
  });
  const privateDoc = await fetch(`${baseUrl}/api/vendor/properties/${propertyOne.id}/legal-docs/${legalDocumentIds[0]}/file`, {
    headers: { Authorization: `Bearer ${vendorToken}` },
  });
  assert.equal(privateDoc.status, 200);
  const deniedPrivateDoc = await request(
    `/api/vendor/properties/${propertyOne.id}/legal-docs/${legalDocumentIds[0]}/file`,
    { token: otherVendorSession.token, expectedStatus: 403 }
  );
  assert.ok(deniedPrivateDoc.error);
  await request(`/api/admin/listings/${propertyOne.id}/legal-docs/review`, {
    method: 'POST',
    token: adminToken,
    body: { status: 'approved', note: 'Integration test review' },
  });
  assertPassed('all six legal-title categories, private file access, and administrative review');

  const kycTypes = ['representative_id', 'company_reg', 'proof_of_address'];
  for (const docType of kycTypes) {
    const result = await request<{ document: { id: string } }>('/api/vendor/kyc/upload', {
      method: 'POST',
      token: vendorToken,
      expectedStatus: 201,
      body: {
        docType,
        docLabel: `Integration ${docType}`,
        fileName: `${docType}.pdf`,
        mimeType: 'application/pdf',
        dataBase64: 'JVBERi0xLjQK',
      },
    });
    kycDocumentIds.push(result.document.id);
  }
  await request('/api/vendor/verification/identity', {
    method: 'POST',
    token: vendorToken,
    body: {},
  });
  await request('/api/vendor/verification/application', {
    method: 'POST',
    token: vendorToken,
    body: { rcNumber: `RC-${suffix.slice(0, 8)}`, addressDocType: 'utility_bill' },
  });
  await request(`/api/vendor/kyc/documents/${kycDocumentIds[0]}`, { token: vendorToken });
  await request(`/api/vendor/kyc/documents/${kycDocumentIds[0]}`, {
    token: otherVendorSession.token,
    expectedStatus: 403,
  });
  await request(`/api/admin/vendors/${vendorSession.vendorProfile.id}/verify`, {
    method: 'POST',
    token: adminToken,
    body: { decision: 'approved', notes: 'Integration verification review' },
  });
  const verifiedVendor = await request<{ verificationStatus: string }>('/api/vendor/kyc', {
    token: vendorToken,
  });
  assert.equal(verifiedVendor.verificationStatus, 'approved');
  assertPassed('vendor identity, company verification records, and private KYC access');

  await request('/api/billing/orders', {
    method: 'POST',
    token: vendorToken,
    expectedStatus: 403,
    body: {
      orderType: 'boost',
      packageCode: 'boost_3',
      propertyIds: [propertyOne.id, propertyTwo.id, propertyOne.id],
      idempotencyKey: `boost-block-${suffix}`,
    },
  });
  const boostOrder = await request<{ order: { reference: string; status: string } }>('/api/billing/orders', {
    method: 'POST',
    token: vendorToken,
    expectedStatus: 201,
    body: {
      orderType: 'boost',
      packageCode: 'boost_2',
      propertyIds: [propertyOne.id, propertyTwo.id],
      idempotencyKey: `boost-ok-${suffix}`,
    },
  });
  const boostResult = await request<{ activated: boolean }>(
    `/api/billing/sandbox-confirm/${boostOrder.order.reference}`,
    { method: 'POST', token: vendorToken }
  );
  assert.equal(boostResult.activated, true);
  const subscriptionOrder = await request<{ order: { reference: string } }>('/api/billing/orders', {
    method: 'POST',
    token: vendorToken,
    expectedStatus: 201,
    body: {
      orderType: 'subscription',
      planCode: 'standard',
      billingMonths: 1,
      idempotencyKey: `sub-ok-${suffix}`,
    },
  });
  await request(`/api/billing/sandbox-confirm/${subscriptionOrder.order.reference}`, {
    method: 'POST',
    token: vendorToken,
  });
  const billing = await request<{ subscription: { planCode: string } }>('/api/billing/overview', {
    token: vendorToken,
  });
  assert.equal(billing.subscription.planCode, 'standard');
  assertPassed('boost restrictions, idempotent billing, subscription activation, and entitlements');

  await request('/api/support/enquiries', {
    method: 'POST',
    token: seekerToken,
    expectedStatus: 201,
    body: {
      fullName: 'Neon Seeker',
      email: seekerEmail,
      phone: '+2348012345680',
      category: 'technical',
      subject: `Integration support ${suffix}`,
      message: 'A support request created during PostgreSQL integration testing.',
    },
  });
  const supportList = await request<{ enquiries: Array<{ id: string; subject: string }> }>('/api/admin/support', {
    token: adminToken,
  });
  const support = supportList.enquiries.find((row) => row.subject === `Integration support ${suffix}`);
  assert.ok(support);
  await request(`/api/admin/support/${support.id}`, {
    method: 'PATCH',
    token: adminToken,
    body: { status: 'resolved', adminNote: 'Integration test resolved' },
  });
  await request('/api/admin/overview', { token: adminToken });
  await request('/api/admin/audit-logs', { token: adminToken });
  assertPassed('support workflow, administrative operations, and audit history');

  const deletedProperty = await createProperty(99, false);
  await request(`/api/vendor/properties/${deletedProperty.id}`, {
    method: 'DELETE',
    token: vendorToken,
  });
  await request(`/api/vendor/properties/${deletedProperty.id}`, {
    token: vendorToken,
    expectedStatus: 404,
  });
  await request('/api/auth/logout', { method: 'POST', token: vendorToken });
  await request('/api/auth/me', { token: vendorToken, expectedStatus: 401 });
  assertPassed('property deletion and session logout');
}

runIntegrationTests()
  .catch((error) => {
    console.error('Neon integration test failed:', error);
    process.exitCode = 1;
  })
  .finally(async () => {
    try {
      await cleanupTestData();
    } catch (error) {
      console.error('Failed to clean up Neon integration test records:', error);
      process.exitCode = 1;
    }
    await db.close();
    if (process.exitCode !== 1) {
      console.log(`Passed ${passing.length} integration test groups.`);
    }
  });
