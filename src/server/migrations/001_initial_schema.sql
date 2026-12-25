CREATE TABLE users (
  id TEXT PRIMARY KEY,
  email TEXT NOT NULL UNIQUE,
  password_hash TEXT NOT NULL,
  first_name TEXT NOT NULL,
  last_name TEXT NOT NULL,
  phone TEXT NOT NULL,
  role TEXT NOT NULL CHECK (role IN ('seeker', 'owner', 'estate_agent', 'developer', 'vendor', 'agency', 'admin')),
  status TEXT NOT NULL DEFAULT 'active' CHECK (status IN ('active', 'suspended')),
  email_verified SMALLINT NOT NULL DEFAULT 0 CHECK (email_verified IN (0, 1)),
  otp_code_hash TEXT NOT NULL DEFAULT '',
  otp_expires_at TEXT NOT NULL DEFAULT '',
  avatar_url TEXT NOT NULL DEFAULT '',
  onboarding_step INTEGER NOT NULL DEFAULT 1,
  onboarding_completed SMALLINT NOT NULL DEFAULT 0 CHECK (onboarding_completed IN (0, 1)),
  created_at TEXT NOT NULL
);

CREATE TABLE sessions (
  token_hash TEXT PRIMARY KEY,
  user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  expires_at TEXT NOT NULL,
  created_at TEXT NOT NULL
);

CREATE TABLE password_reset_tokens (
  token_hash TEXT PRIMARY KEY,
  user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  expires_at TEXT NOT NULL,
  used_at TEXT,
  created_at TEXT NOT NULL
);

CREATE TABLE vendor_profiles (
  id TEXT PRIMARY KEY,
  user_id TEXT NOT NULL UNIQUE REFERENCES users(id) ON DELETE CASCADE,
  entity_type TEXT NOT NULL CHECK (entity_type IN ('owner', 'estate_agent', 'developer', 'vendor', 'agency')),
  business_name TEXT NOT NULL,
  slug TEXT NOT NULL UNIQUE,
  representative_name TEXT NOT NULL,
  representative_role TEXT NOT NULL DEFAULT 'Principal Broker',
  business_email TEXT NOT NULL DEFAULT '',
  business_phone TEXT NOT NULL DEFAULT '',
  rc_number TEXT NOT NULL DEFAULT '',
  tin_number TEXT NOT NULL DEFAULT '',
  scuml_number TEXT NOT NULL DEFAULT '',
  redan_number TEXT NOT NULL DEFAULT '',
  lasrera_license TEXT NOT NULL DEFAULT '',
  address TEXT NOT NULL DEFAULT '',
  abuja_address TEXT NOT NULL DEFAULT '',
  city TEXT NOT NULL DEFAULT '',
  state TEXT NOT NULL DEFAULT '',
  country TEXT NOT NULL DEFAULT 'Nigeria',
  bio TEXT NOT NULL DEFAULT '',
  logo_url TEXT NOT NULL DEFAULT '',
  verification_status TEXT NOT NULL DEFAULT 'not_started'
    CHECK (verification_status IN ('unverified', 'pending', 'under_review', 'verified', 'rejected', 'not_started', 'identity_required', 'profile_incomplete', 'awaiting_documents', 'submitted', 'additional_info_required', 'approved')),
  verification_notes TEXT NOT NULL DEFAULT '',
  verification_provider TEXT NOT NULL DEFAULT 'manual_review',
  verification_reference TEXT NOT NULL DEFAULT '',
  verification_updated_at TEXT NOT NULL DEFAULT '',
  identity_status TEXT NOT NULL DEFAULT 'not_started',
  identity_notes TEXT NOT NULL DEFAULT '',
  company_locked SMALLINT NOT NULL DEFAULT 0 CHECK (company_locked IN (0, 1)),
  website_status TEXT NOT NULL DEFAULT 'not_requested',
  website_url TEXT NOT NULL DEFAULT '',
  onboarding_step INTEGER NOT NULL DEFAULT 1,
  onboarding_completed SMALLINT NOT NULL DEFAULT 0 CHECK (onboarding_completed IN (0, 1)),
  address_doc_type TEXT NOT NULL DEFAULT '',
  avg_response_time TEXT NOT NULL DEFAULT '< 1 hr',
  member_since TEXT NOT NULL DEFAULT '2025',
  rating DOUBLE PRECISION NOT NULL DEFAULT 4.8,
  review_count INTEGER NOT NULL DEFAULT 0,
  created_at TEXT NOT NULL
);

CREATE TABLE verification_applications (
  id TEXT PRIMARY KEY,
  vendor_id TEXT NOT NULL UNIQUE REFERENCES vendor_profiles(id) ON DELETE CASCADE,
  account_type TEXT NOT NULL,
  identity_confirmed SMALLINT NOT NULL DEFAULT 0 CHECK (identity_confirmed IN (0, 1)),
  profile_confirmed SMALLINT NOT NULL DEFAULT 0 CHECK (profile_confirmed IN (0, 1)),
  reg_doc_id TEXT NOT NULL DEFAULT '',
  address_doc_type TEXT NOT NULL DEFAULT '',
  address_doc_id TEXT NOT NULL DEFAULT '',
  status TEXT NOT NULL DEFAULT 'not_started',
  reviewer_note TEXT NOT NULL DEFAULT '',
  submitted_at TEXT,
  reviewed_at TEXT,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
);

CREATE TABLE agency_team_members (
  id TEXT PRIMARY KEY,
  vendor_id TEXT NOT NULL REFERENCES vendor_profiles(id) ON DELETE CASCADE,
  full_name TEXT NOT NULL,
  title TEXT NOT NULL,
  credentials TEXT NOT NULL DEFAULT '',
  bio TEXT NOT NULL DEFAULT '',
  avatar_url TEXT NOT NULL DEFAULT '',
  phone TEXT NOT NULL DEFAULT '',
  email TEXT NOT NULL DEFAULT ''
);

CREATE TABLE kyc_documents (
  id TEXT PRIMARY KEY,
  vendor_id TEXT NOT NULL REFERENCES vendor_profiles(id) ON DELETE CASCADE,
  doc_type TEXT NOT NULL,
  doc_label TEXT NOT NULL,
  file_name TEXT NOT NULL,
  file_url TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'pending' CHECK (status IN ('pending', 'approved', 'rejected')),
  reviewer_note TEXT NOT NULL DEFAULT '',
  created_at TEXT NOT NULL
);

CREATE TABLE subscriptions (
  id TEXT PRIMARY KEY,
  vendor_id TEXT NOT NULL REFERENCES vendor_profiles(id) ON DELETE CASCADE,
  plan_code TEXT NOT NULL CHECK (plan_code IN ('basic', 'standard', 'premium')),
  billing_months INTEGER NOT NULL CHECK (billing_months IN (0, 1, 3, 6, 12)),
  status TEXT NOT NULL CHECK (status IN ('active', 'pending_payment', 'expired', 'cancelled')),
  starts_at TEXT NOT NULL,
  expires_at TEXT,
  auto_renew SMALLINT NOT NULL DEFAULT 0 CHECK (auto_renew IN (0, 1)),
  created_at TEXT NOT NULL
);

CREATE TABLE properties (
  id TEXT PRIMARY KEY,
  ref_code TEXT NOT NULL UNIQUE,
  vendor_id TEXT NOT NULL REFERENCES vendor_profiles(id) ON DELETE CASCADE,
  title TEXT NOT NULL,
  slug TEXT NOT NULL,
  purpose TEXT NOT NULL DEFAULT 'buy',
  category TEXT NOT NULL CHECK (category IN ('residential', 'commercial', 'land_banking', 'buy_build')),
  subcategory TEXT NOT NULL DEFAULT '',
  description TEXT NOT NULL DEFAULT '',
  price_ngn BIGINT NOT NULL DEFAULT 0,
  price_usd BIGINT NOT NULL DEFAULT 0,
  price_unit TEXT NOT NULL DEFAULT '',
  shortlet_details_json TEXT,
  address TEXT NOT NULL DEFAULT '',
  building_number TEXT NOT NULL DEFAULT '',
  corridor TEXT NOT NULL DEFAULT '',
  lga TEXT NOT NULL DEFAULT '',
  city TEXT NOT NULL DEFAULT '',
  state TEXT NOT NULL DEFAULT '',
  country TEXT NOT NULL DEFAULT 'Nigeria',
  latitude DOUBLE PRECISION,
  longitude DOUBLE PRECISION,
  beacon_ref TEXT NOT NULL DEFAULT '',
  bedrooms INTEGER NOT NULL DEFAULT 0,
  bathrooms INTEGER NOT NULL DEFAULT 0,
  area_sqm INTEGER NOT NULL DEFAULT 0,
  garage_bays INTEGER NOT NULL DEFAULT 0,
  year_built INTEGER NOT NULL DEFAULT 2024,
  smart_iot SMALLINT NOT NULL DEFAULT 0 CHECK (smart_iot IN (0, 1)),
  title_doc_type TEXT NOT NULL DEFAULT 'Certificate of Occupancy (C of O)',
  survey_plan_no TEXT NOT NULL DEFAULT '',
  bureau_file_no TEXT NOT NULL DEFAULT '',
  legal_doc_status TEXT NOT NULL DEFAULT 'not_submitted',
  legal_doc_note TEXT NOT NULL DEFAULT '',
  scuml_cleared SMALLINT NOT NULL DEFAULT 1 CHECK (scuml_cleared IN (0, 1)),
  escrow_locked SMALLINT NOT NULL DEFAULT 0 CHECK (escrow_locked IN (0, 1)),
  walk_score INTEGER NOT NULL DEFAULT 85,
  amenities_json TEXT NOT NULL DEFAULT '[]',
  features_json TEXT NOT NULL DEFAULT '[]',
  images_json TEXT NOT NULL DEFAULT '[]',
  video_url TEXT NOT NULL DEFAULT '',
  health_score INTEGER NOT NULL DEFAULT 80,
  status TEXT NOT NULL DEFAULT 'draft' CHECK (status IN ('draft', 'pending_review', 'published', 'rejected', 'suspended', 'sold')),
  moderation_note TEXT NOT NULL DEFAULT '',
  is_featured SMALLINT NOT NULL DEFAULT 0 CHECK (is_featured IN (0, 1)),
  is_promoted SMALLINT NOT NULL DEFAULT 0 CHECK (is_promoted IN (0, 1)),
  promotion_tier TEXT,
  views_count BIGINT NOT NULL DEFAULT 0,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
);

CREATE TABLE property_promotions (
  id TEXT PRIMARY KEY,
  property_id TEXT NOT NULL REFERENCES properties(id) ON DELETE CASCADE,
  vendor_id TEXT NOT NULL REFERENCES vendor_profiles(id) ON DELETE CASCADE,
  package_code TEXT NOT NULL CHECK (package_code IN ('boost_2', 'boost_3', 'boost_5', 'boost_10', 'boost_20', 'promo_1w', 'promo_2w', 'promo_1m')),
  status TEXT NOT NULL CHECK (status IN ('awaiting_payment', 'pending_payment', 'active', 'expired', 'payment_failed')),
  starts_at TEXT NOT NULL,
  expires_at TEXT,
  views_generated BIGINT NOT NULL DEFAULT 0,
  leads_generated BIGINT NOT NULL DEFAULT 0,
  created_at TEXT NOT NULL
);

CREATE TABLE payment_orders (
  id TEXT PRIMARY KEY,
  reference TEXT NOT NULL UNIQUE,
  user_id TEXT NOT NULL REFERENCES users(id) ON DELETE RESTRICT,
  vendor_id TEXT NOT NULL REFERENCES vendor_profiles(id) ON DELETE RESTRICT,
  order_type TEXT NOT NULL CHECK (order_type IN ('subscription', 'promotion', 'boost')),
  target_id TEXT NOT NULL,
  payment_method TEXT NOT NULL CHECK (payment_method IN ('card', 'bank_transfer', 'test_sandbox')),
  subtotal_ngn BIGINT NOT NULL,
  discount_ngn BIGINT NOT NULL DEFAULT 0,
  vat_ngn BIGINT NOT NULL,
  total_ngn BIGINT NOT NULL,
  total_usd DOUBLE PRECISION NOT NULL DEFAULT 0,
  status TEXT NOT NULL DEFAULT 'pending' CHECK (status IN ('pending', 'successful', 'verified', 'failed', 'cancelled', 'refunded')),
  idempotency_key TEXT NOT NULL UNIQUE,
  created_at TEXT NOT NULL,
  verified_at TEXT
);

CREATE TABLE boost_batch_items (
  id TEXT PRIMARY KEY,
  order_id TEXT NOT NULL REFERENCES payment_orders(id) ON DELETE CASCADE,
  promotion_id TEXT NOT NULL REFERENCES property_promotions(id) ON DELETE CASCADE,
  property_id TEXT NOT NULL REFERENCES properties(id) ON DELETE CASCADE,
  vendor_id TEXT NOT NULL REFERENCES vendor_profiles(id) ON DELETE CASCADE,
  created_at TEXT NOT NULL,
  UNIQUE (order_id, property_id)
);

CREATE TABLE saved_properties (
  user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  property_id TEXT NOT NULL REFERENCES properties(id) ON DELETE CASCADE,
  created_at TEXT NOT NULL,
  PRIMARY KEY (user_id, property_id)
);

CREATE TABLE enquiries (
  id TEXT PRIMARY KEY,
  property_id TEXT REFERENCES properties(id) ON DELETE SET NULL,
  vendor_id TEXT NOT NULL REFERENCES vendor_profiles(id) ON DELETE CASCADE,
  seeker_id TEXT REFERENCES users(id) ON DELETE SET NULL,
  full_name TEXT NOT NULL,
  email TEXT NOT NULL,
  phone TEXT NOT NULL,
  enquiry_type TEXT NOT NULL CHECK (enquiry_type IN ('formal', 'inspection', 'whatsapp_intent')),
  inspection_date TEXT NOT NULL DEFAULT '',
  inspection_session TEXT NOT NULL DEFAULT '',
  tour_preference TEXT NOT NULL DEFAULT '',
  purpose TEXT NOT NULL DEFAULT '',
  message TEXT NOT NULL DEFAULT '',
  budget_note TEXT NOT NULL DEFAULT '',
  status TEXT NOT NULL DEFAULT 'new' CHECK (status IN ('new', 'responded', 'scheduled', 'closed')),
  created_at TEXT NOT NULL
);

CREATE TABLE support_enquiries (
  id TEXT PRIMARY KEY,
  user_id TEXT REFERENCES users(id) ON DELETE SET NULL,
  full_name TEXT NOT NULL,
  email TEXT NOT NULL,
  phone TEXT NOT NULL DEFAULT '',
  category TEXT NOT NULL DEFAULT 'general',
  subject TEXT NOT NULL,
  message TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'open' CHECK (status IN ('open', 'in_progress', 'resolved')),
  admin_note TEXT NOT NULL DEFAULT '',
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
);

CREATE TABLE payment_events (
  id TEXT PRIMARY KEY,
  order_reference TEXT NOT NULL REFERENCES payment_orders(reference) ON DELETE RESTRICT,
  event_id TEXT NOT NULL UNIQUE,
  event_type TEXT NOT NULL,
  signature_valid SMALLINT NOT NULL DEFAULT 0 CHECK (signature_valid IN (0, 1)),
  payload_json TEXT NOT NULL,
  processed_at TEXT NOT NULL
);

CREATE TABLE notifications (
  id TEXT PRIMARY KEY,
  user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  title TEXT NOT NULL,
  body TEXT NOT NULL,
  link TEXT NOT NULL DEFAULT '/',
  is_read SMALLINT NOT NULL DEFAULT 0 CHECK (is_read IN (0, 1)),
  created_at TEXT NOT NULL
);

CREATE TABLE audit_logs (
  id TEXT PRIMARY KEY,
  actor_user_id TEXT NOT NULL,
  actor_role TEXT NOT NULL,
  action TEXT NOT NULL,
  target_type TEXT NOT NULL,
  target_id TEXT NOT NULL,
  details TEXT NOT NULL DEFAULT '',
  created_at TEXT NOT NULL
);

CREATE TABLE newsletter_subscribers (
  email TEXT PRIMARY KEY,
  created_at TEXT NOT NULL
);

CREATE TABLE admin_bootstrap (
  id TEXT PRIMARY KEY,
  passcode_hash TEXT NOT NULL,
  claimed_by_user_id TEXT NOT NULL REFERENCES users(id) ON DELETE RESTRICT,
  created_at TEXT NOT NULL
);

CREATE TABLE property_legal_documents (
  id TEXT PRIMARY KEY,
  property_id TEXT NOT NULL REFERENCES properties(id) ON DELETE CASCADE,
  vendor_id TEXT NOT NULL REFERENCES vendor_profiles(id) ON DELETE CASCADE,
  user_id TEXT NOT NULL REFERENCES users(id) ON DELETE RESTRICT,
  doc_type TEXT NOT NULL CHECK (doc_type IN ('deed_of_conveyance', 'power_of_attorney', 'certificate_of_occupancy', 'governors_consent', 'government_gazette', 'registered_survey_plan')),
  doc_label TEXT NOT NULL,
  file_name TEXT NOT NULL,
  stored_name TEXT NOT NULL,
  mime_type TEXT NOT NULL,
  file_size BIGINT NOT NULL DEFAULT 0,
  status TEXT NOT NULL DEFAULT 'documents_uploaded',
  reviewer_note TEXT NOT NULL DEFAULT '',
  created_at TEXT NOT NULL
);
