-- Additive subscription and customer self-service storage.
-- Existing hospital directory tables and records are not modified.
PRAGMA foreign_keys = ON;

CREATE TABLE IF NOT EXISTS service_subscriptions (
  id TEXT PRIMARY KEY,
  provider TEXT NOT NULL DEFAULT 'cashfree',
  provider_subscription_ref TEXT UNIQUE,
  provider_session_id TEXT,
  business_name TEXT NOT NULL,
  customer_name TEXT NOT NULL,
  customer_email TEXT NOT NULL,
  customer_phone TEXT NOT NULL,
  plan_code TEXT NOT NULL,
  plan_name TEXT NOT NULL,
  billing_interval TEXT NOT NULL CHECK(billing_interval IN ('month','year')),
  amount_minor INTEGER NOT NULL CHECK(amount_minor > 0),
  currency TEXT NOT NULL DEFAULT 'INR' CHECK(currency = 'INR'),
  provider_status TEXT NOT NULL DEFAULT 'CREATED',
  entitlement_status TEXT NOT NULL DEFAULT 'inactive'
    CHECK(entitlement_status IN ('inactive','active','past_due','cancelled','expired')),
  next_schedule_date TEXT,
  access_token_hash TEXT NOT NULL,
  terms_version TEXT NOT NULL,
  consent_at TEXT NOT NULL,
  last_payment_status TEXT,
  last_payment_at TEXT,
  cancelled_at TEXT,
  created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
);
CREATE INDEX IF NOT EXISTS idx_service_subscriptions_email
  ON service_subscriptions(customer_email, created_at);
CREATE INDEX IF NOT EXISTS idx_service_subscriptions_status
  ON service_subscriptions(provider_status, entitlement_status);

CREATE TABLE IF NOT EXISTS service_subscription_payments (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  subscription_id TEXT NOT NULL REFERENCES service_subscriptions(id),
  provider_payment_id TEXT NOT NULL UNIQUE,
  payment_amount_minor INTEGER NOT NULL CHECK(payment_amount_minor >= 0),
  currency TEXT NOT NULL DEFAULT 'INR',
  payment_status TEXT NOT NULL,
  payment_message TEXT,
  event_time TEXT,
  created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
);
CREATE INDEX IF NOT EXISTS idx_service_sub_payments_subscription
  ON service_subscription_payments(subscription_id, created_at);

CREATE TABLE IF NOT EXISTS service_subscription_events (
  event_hash TEXT PRIMARY KEY,
  event_type TEXT NOT NULL,
  subscription_id TEXT,
  provider_subscription_ref TEXT,
  received_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
  processed_at TEXT,
  processing_status TEXT NOT NULL DEFAULT 'received',
  error_code TEXT
);
CREATE INDEX IF NOT EXISTS idx_service_subscription_events_sub
  ON service_subscription_events(subscription_id, received_at);

-- Public directory corrections are requests, not automatic edits.
-- No patient data, identity document or attachment fields are accepted.
CREATE TABLE IF NOT EXISTS listing_enquiries (
  id TEXT PRIMARY KEY,
  request_type TEXT NOT NULL CHECK(request_type IN ('claim','correction','general')),
  facility_name TEXT NOT NULL,
  state_name TEXT,
  district_name TEXT,
  listing_url TEXT,
  organisation_name TEXT,
  claimant_name TEXT NOT NULL,
  claimant_role TEXT NOT NULL,
  official_email TEXT NOT NULL,
  contact_phone TEXT NOT NULL,
  message TEXT NOT NULL,
  privacy_consent INTEGER NOT NULL CHECK(privacy_consent = 1),
  request_status TEXT NOT NULL DEFAULT 'pending'
    CHECK(request_status IN ('pending','in_review','resolved','rejected')),
  ip_hash TEXT,
  created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
);
CREATE INDEX IF NOT EXISTS idx_listing_enquiries_status
  ON listing_enquiries(request_status, created_at);
CREATE INDEX IF NOT EXISTS idx_listing_enquiries_email
  ON listing_enquiries(official_email, created_at);
