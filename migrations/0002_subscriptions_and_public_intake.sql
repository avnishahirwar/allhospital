-- AllHospital customer request intake and recurring plan records.
-- This additive schema was applied to the existing allhospital-directory D1 database on 2026-12-26.
CREATE TABLE IF NOT EXISTS subscription_requests (
  request_id TEXT PRIMARY KEY,
  request_type TEXT NOT NULL CHECK(request_type IN ('subscription','claim','correction','cancel','question')),
  organization_name TEXT NOT NULL, facility_name TEXT, facility_url TEXT,
  contact_name TEXT NOT NULL, contact_role TEXT NOT NULL, email TEXT NOT NULL, phone TEXT NOT NULL,
  country TEXT NOT NULL, state TEXT, district TEXT, plan_code TEXT,
  billing_cycle TEXT CHECK(billing_cycle IN ('one_time','monthly','yearly') OR billing_cycle IS NULL),
  currency TEXT NOT NULL DEFAULT 'INR' CHECK(currency IN ('INR','USD')),
  amount_minor INTEGER CHECK(amount_minor IS NULL OR amount_minor >= 0), message TEXT,
  consent_version TEXT NOT NULL, consented_at TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'new' CHECK(status IN ('new','in_review','awaiting_payment','active','rejected','closed')),
  payment_status TEXT NOT NULL DEFAULT 'not_due' CHECK(payment_status IN ('not_due','invoice_issued','pending','paid','failed','refunded','cancelled')),
  created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP, updated_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
);
CREATE INDEX IF NOT EXISTS idx_subscription_requests_status_created ON subscription_requests(status, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_subscription_requests_email_created ON subscription_requests(email, created_at DESC);
CREATE TABLE IF NOT EXISTS hospital_subscriptions (
  subscription_id TEXT PRIMARY KEY, request_id TEXT NOT NULL REFERENCES subscription_requests(request_id),
  organization_name TEXT NOT NULL, plan_code TEXT NOT NULL,
  billing_cycle TEXT NOT NULL CHECK(billing_cycle IN ('monthly','yearly')),
  amount_minor INTEGER NOT NULL CHECK(amount_minor >= 0), currency TEXT NOT NULL CHECK(currency IN ('INR','USD')),
  payment_status TEXT NOT NULL DEFAULT 'invoice_issued' CHECK(payment_status IN ('invoice_issued','pending','paid','failed','refunded','cancelled')),
  subscription_status TEXT NOT NULL DEFAULT 'pending' CHECK(subscription_status IN ('pending','active','paused','cancelled','expired')),
  payment_reference TEXT, period_starts_at TEXT, period_ends_at TEXT, next_renewal_at TEXT,
  cancel_at_period_end INTEGER NOT NULL DEFAULT 0 CHECK(cancel_at_period_end IN (0,1)),
  created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP, updated_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
);
CREATE INDEX IF NOT EXISTS idx_hospital_subscriptions_status ON hospital_subscriptions(subscription_status, next_renewal_at);
CREATE TABLE IF NOT EXISTS intake_rate_limits (ip_hash TEXT NOT NULL, day_key TEXT NOT NULL, request_count INTEGER NOT NULL DEFAULT 0, PRIMARY KEY (ip_hash, day_key));
