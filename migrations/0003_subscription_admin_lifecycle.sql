-- Subscription admin, cancellation and privacy support. Additive only.
ALTER TABLE subscription_requests ADD COLUMN invoice_reference TEXT;
ALTER TABLE subscription_requests ADD COLUMN payment_reference TEXT;
ALTER TABLE subscription_requests ADD COLUMN payment_confirmed_at TEXT;
ALTER TABLE subscription_requests ADD COLUMN admin_notes TEXT;

ALTER TABLE hospital_subscriptions ADD COLUMN subscription_code TEXT;
ALTER TABLE hospital_subscriptions ADD COLUMN invoice_reference TEXT;
ALTER TABLE hospital_subscriptions ADD COLUMN activated_at TEXT;

CREATE UNIQUE INDEX IF NOT EXISTS idx_hospital_subscriptions_code
  ON hospital_subscriptions(subscription_code) WHERE subscription_code IS NOT NULL;

CREATE TABLE IF NOT EXISTS subscription_cancellation_requests (
  cancellation_id TEXT PRIMARY KEY,
  reference_code TEXT NOT NULL UNIQUE,
  subscription_id TEXT NOT NULL REFERENCES hospital_subscriptions(subscription_id),
  subscription_code TEXT NOT NULL,
  email TEXT NOT NULL COLLATE NOCASE,
  reason TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'new' CHECK(status IN ('new','in_review','approved','rejected')),
  admin_notes TEXT,
  created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
  resolved_at TEXT
);
CREATE INDEX IF NOT EXISTS idx_subscription_cancellations_status ON subscription_cancellation_requests(status, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_subscription_cancellations_email ON subscription_cancellation_requests(email, created_at DESC);

CREATE TABLE IF NOT EXISTS privacy_data_requests (
  privacy_request_id TEXT PRIMARY KEY,
  reference_code TEXT NOT NULL UNIQUE,
  email TEXT NOT NULL COLLATE NOCASE,
  request_type TEXT NOT NULL CHECK(request_type IN ('access','correction','deletion','other')),
  details TEXT,
  status TEXT NOT NULL DEFAULT 'new' CHECK(status IN ('new','in_review','completed','rejected')),
  admin_notes TEXT,
  created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
  resolved_at TEXT
);
CREATE INDEX IF NOT EXISTS idx_privacy_data_requests_status ON privacy_data_requests(status, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_privacy_data_requests_email ON privacy_data_requests(email, created_at DESC);

CREATE TABLE IF NOT EXISTS subscription_admin_events (
  event_id INTEGER PRIMARY KEY AUTOINCREMENT,
  request_id TEXT,
  subscription_id TEXT,
  event_type TEXT NOT NULL,
  details_json TEXT NOT NULL DEFAULT '{}',
  created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
);
