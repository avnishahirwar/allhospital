-- AllHospital subscription and public service-request workflows.
-- Additive only: existing hospital directory tables are preserved.

CREATE TABLE IF NOT EXISTS subscription_requests (
  id TEXT PRIMARY KEY,
  reference_code TEXT NOT NULL UNIQUE,
  organisation_name TEXT NOT NULL,
  contact_name TEXT NOT NULL,
  contact_role TEXT NOT NULL,
  email TEXT NOT NULL COLLATE NOCASE,
  phone TEXT NOT NULL,
  country_code TEXT NOT NULL,
  plan_code TEXT NOT NULL,
  plan_name TEXT NOT NULL,
  currency TEXT NOT NULL CHECK(currency IN ('INR','USD')),
  amount_minor INTEGER CHECK(amount_minor IS NULL OR amount_minor >= 0),
  billing_cycle TEXT NOT NULL DEFAULT 'monthly' CHECK(billing_cycle IN ('monthly','one_time')),
  locations_count INTEGER NOT NULL DEFAULT 1 CHECK(locations_count >= 1),
  request_message TEXT,
  status TEXT NOT NULL DEFAULT 'submitted'
    CHECK(status IN ('submitted','contacted','quoted','awaiting_payment','active','rejected','cancelled')),
  consent_at TEXT NOT NULL,
  privacy_policy_version TEXT NOT NULL DEFAULT '2026-12-26',
  source_path TEXT,
  created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
);
CREATE INDEX IF NOT EXISTS idx_subscription_requests_status
  ON subscription_requests(status, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_subscription_requests_email
  ON subscription_requests(email, created_at DESC);

CREATE TABLE IF NOT EXISTS subscriptions (
  id TEXT PRIMARY KEY,
  subscription_code TEXT NOT NULL UNIQUE,
  request_id TEXT NOT NULL REFERENCES subscription_requests(id),
  organisation_name TEXT NOT NULL,
  contact_name TEXT NOT NULL,
  contact_role TEXT NOT NULL,
  email TEXT NOT NULL COLLATE NOCASE,
  phone TEXT NOT NULL,
  country_code TEXT NOT NULL,
  plan_code TEXT NOT NULL,
  plan_name TEXT NOT NULL,
  currency TEXT NOT NULL CHECK(currency IN ('INR','USD')),
  amount_minor INTEGER NOT NULL CHECK(amount_minor > 0),
  billing_cycle TEXT NOT NULL DEFAULT 'monthly' CHECK(billing_cycle = 'monthly'),
  payment_method TEXT NOT NULL CHECK(payment_method IN ('bank_transfer','merchant_upi')),
  status TEXT NOT NULL DEFAULT 'active'
    CHECK(status IN ('active','past_due','cancelled','expired')),
  current_period_start TEXT NOT NULL,
  current_period_end TEXT NOT NULL,
  next_due_at TEXT NOT NULL,
  last_invoice_reference TEXT NOT NULL,
  last_payment_reference TEXT NOT NULL,
  activated_at TEXT NOT NULL,
  cancelled_at TEXT,
  created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
);
CREATE INDEX IF NOT EXISTS idx_subscriptions_status_due
  ON subscriptions(status, next_due_at);
CREATE INDEX IF NOT EXISTS idx_subscriptions_email
  ON subscriptions(email, created_at DESC);

CREATE TABLE IF NOT EXISTS subscription_events (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  subscription_id TEXT REFERENCES subscriptions(id),
  request_id TEXT REFERENCES subscription_requests(id),
  event_type TEXT NOT NULL,
  actor_id TEXT NOT NULL,
  details_json TEXT NOT NULL DEFAULT '{}',
  created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
);
CREATE INDEX IF NOT EXISTS idx_subscription_events_entity
  ON subscription_events(subscription_id, created_at DESC);

CREATE TABLE IF NOT EXISTS cancellation_requests (
  id TEXT PRIMARY KEY,
  reference_code TEXT NOT NULL UNIQUE,
  subscription_id TEXT NOT NULL REFERENCES subscriptions(id),
  subscription_code TEXT NOT NULL,
  email TEXT NOT NULL COLLATE NOCASE,
  reason TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'pending'
    CHECK(status IN ('pending','approved','rejected')),
  decision_notes TEXT,
  consent_at TEXT NOT NULL,
  created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
  reviewed_at TEXT
);
CREATE INDEX IF NOT EXISTS idx_cancellation_requests_status
  ON cancellation_requests(status, created_at DESC);

CREATE TABLE IF NOT EXISTS hospital_claim_requests (
  id TEXT PRIMARY KEY,
  reference_code TEXT NOT NULL UNIQUE,
  facility_name TEXT NOT NULL,
  state_name TEXT NOT NULL,
  district_name TEXT NOT NULL,
  profile_url TEXT,
  claimant_name TEXT NOT NULL,
  claimant_role TEXT NOT NULL,
  official_email TEXT NOT NULL COLLATE NOCASE,
  phone TEXT NOT NULL,
  authority_note TEXT,
  evidence_url TEXT,
  correction_details TEXT,
  status TEXT NOT NULL DEFAULT 'submitted'
    CHECK(status IN ('submitted','under_review','needs_information','approved','rejected')),
  reviewer_notes TEXT,
  consent_at TEXT NOT NULL,
  created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
  reviewed_at TEXT
);
CREATE INDEX IF NOT EXISTS idx_hospital_claim_requests_status
  ON hospital_claim_requests(status, created_at DESC);

CREATE TABLE IF NOT EXISTS privacy_requests (
  id TEXT PRIMARY KEY,
  reference_code TEXT NOT NULL UNIQUE,
  email TEXT NOT NULL COLLATE NOCASE,
  request_type TEXT NOT NULL
    CHECK(request_type IN ('access','correction','deletion','other')),
  request_details TEXT,
  status TEXT NOT NULL DEFAULT 'submitted'
    CHECK(status IN ('submitted','under_review','completed','rejected')),
  reviewer_notes TEXT,
  created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
  resolved_at TEXT
);
CREATE INDEX IF NOT EXISTS idx_privacy_requests_status
  ON privacy_requests(status, created_at DESC);

CREATE TABLE IF NOT EXISTS subscription_rate_limits (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  ip_hash TEXT NOT NULL,
  endpoint TEXT NOT NULL,
  created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
);
CREATE INDEX IF NOT EXISTS idx_subscription_rate_limits_ip_time
  ON subscription_rate_limits(ip_hash, endpoint, created_at);
