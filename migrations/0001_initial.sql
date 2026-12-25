PRAGMA foreign_keys = ON;
CREATE TABLE IF NOT EXISTS hospital_sources (
  source_key TEXT PRIMARY KEY,
  source_name TEXT NOT NULL,
  source_url TEXT NOT NULL,
  source_owner TEXT,
  access_method TEXT NOT NULL CHECK(access_method IN ('public_api','public_dataset','public_pdf','authorized_export','manual_official_confirmation')),
  access_status TEXT NOT NULL CHECK(access_status IN ('public_accessible','login_required','access_denied','awaiting_review','inactive')),
  source_license TEXT,
  source_updated_at TEXT,
  last_checked_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
  notes TEXT
);
CREATE TABLE IF NOT EXISTS hospitals (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  slug TEXT NOT NULL UNIQUE,
  source_key TEXT NOT NULL REFERENCES hospital_sources(source_key),
  source_record_id TEXT,
  name TEXT NOT NULL,
  legal_name TEXT,
  facility_type TEXT,
  ownership TEXT CHECK(ownership IN ('government','private','trust','other','unknown') OR ownership IS NULL),
  state_code TEXT,
  state_name TEXT NOT NULL,
  district_lgd_code TEXT,
  district_name TEXT NOT NULL,
  address TEXT,
  locality TEXT,
  city TEXT,
  pincode TEXT,
  public_phone TEXT,
  emergency_phone TEXT,
  official_email TEXT,
  official_website TEXT,
  photo_url TEXT,
  photo_source_url TEXT,
  photo_license TEXT,
  owner_operator_name TEXT,
  specialities_json TEXT NOT NULL DEFAULT '[]',
  services_json TEXT NOT NULL DEFAULT '[]',
  bed_count INTEGER,
  registration_number TEXT,
  accreditation_json TEXT NOT NULL DEFAULT '[]',
  latitude REAL,
  longitude REAL,
  data_source_label TEXT,
  source_updated_at TEXT,
  last_checked_at TEXT,
  verification_status TEXT NOT NULL DEFAULT 'unverified'
    CHECK(verification_status IN ('unverified','pending','verified','expired','rejected')),
  verified_at TEXT,
  verified_until TEXT,
  verified_scope TEXT,
  verified_by TEXT,
  listing_tier TEXT NOT NULL DEFAULT 'free'
    CHECK(listing_tier IN ('free','featured','premium')),
  listing_status TEXT NOT NULL DEFAULT 'inactive'
    CHECK(listing_status IN ('inactive','pending_payment','active','expired','cancelled')),
  listing_starts_at TEXT,
  listing_ends_at TEXT,
  is_published INTEGER NOT NULL DEFAULT 0 CHECK(is_published IN (0,1)),
  created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
  UNIQUE(source_key, source_record_id)
);
CREATE INDEX IF NOT EXISTS idx_hospitals_state_district ON hospitals(state_name, district_name);
CREATE INDEX IF NOT EXISTS idx_hospitals_name ON hospitals(name);
CREATE INDEX IF NOT EXISTS idx_hospitals_type ON hospitals(facility_type);
CREATE INDEX IF NOT EXISTS idx_hospitals_ownership ON hospitals(ownership);
CREATE INDEX IF NOT EXISTS idx_hospitals_verification ON hospitals(verification_status);
CREATE INDEX IF NOT EXISTS idx_hospitals_listing ON hospitals(listing_status, listing_tier);
CREATE TABLE IF NOT EXISTS hospital_claims (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  hospital_id INTEGER NOT NULL REFERENCES hospitals(id),
  claimant_name TEXT NOT NULL,
  claimant_role TEXT NOT NULL,
  official_email TEXT NOT NULL,
  contact_phone TEXT NOT NULL,
  authority_note TEXT,
  evidence_reference TEXT,
  status TEXT NOT NULL DEFAULT 'pending'
    CHECK(status IN ('pending','under_review','approved','rejected','withdrawn')),
  reviewer_id TEXT,
  reviewer_notes TEXT,
  submitted_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
  reviewed_at TEXT
);
CREATE INDEX IF NOT EXISTS idx_hospital_claims_status ON hospital_claims(status, submitted_at);
CREATE TABLE IF NOT EXISTS listing_orders (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  hospital_id INTEGER NOT NULL REFERENCES hospitals(id),
  plan_code TEXT NOT NULL,
  amount_minor INTEGER NOT NULL CHECK(amount_minor >= 0),
  currency TEXT NOT NULL DEFAULT 'INR',
  payment_provider TEXT,
  provider_order_id TEXT,
  provider_payment_id TEXT,
  payment_status TEXT NOT NULL DEFAULT 'not_started'
    CHECK(payment_status IN ('not_started','pending','paid','failed','refunded','cancelled')),
  entitlement_status TEXT NOT NULL DEFAULT 'inactive'
    CHECK(entitlement_status IN ('inactive','active','expired','revoked')),
  starts_at TEXT,
  ends_at TEXT,
  created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
);
CREATE UNIQUE INDEX IF NOT EXISTS idx_listing_provider_order ON listing_orders(payment_provider, provider_order_id)
  WHERE provider_order_id IS NOT NULL;
CREATE TABLE IF NOT EXISTS verification_reviews (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  hospital_id INTEGER NOT NULL REFERENCES hospitals(id),
  reviewer_id TEXT NOT NULL,
  evidence_type TEXT NOT NULL,
  evidence_reference TEXT,
  scope TEXT NOT NULL,
  decision TEXT NOT NULL CHECK(decision IN ('approved','rejected','needs_more_evidence')),
  decision_notes TEXT,
  reviewed_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
  valid_until TEXT
);
CREATE TABLE IF NOT EXISTS audit_events (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  actor_id TEXT,
  action TEXT NOT NULL,
  entity_type TEXT NOT NULL,
  entity_id TEXT,
  details_json TEXT NOT NULL DEFAULT '{}',
  created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
);
