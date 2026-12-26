-- Additive Razorpay checkout and recurring subscription ledger.
-- Existing hospital/request data is retained; no rows or tables are deleted.

ALTER TABLE subscription_requests ADD COLUMN billing_consent_version TEXT;
ALTER TABLE subscription_requests ADD COLUMN billing_consented_at TEXT;
ALTER TABLE hospital_subscriptions ADD COLUMN provider_subscription_id TEXT;
ALTER TABLE hospital_subscriptions ADD COLUMN provider_subscription_status TEXT;

CREATE UNIQUE INDEX IF NOT EXISTS idx_hospital_subscriptions_provider_id
  ON hospital_subscriptions(provider_subscription_id)
  WHERE provider_subscription_id IS NOT NULL;

CREATE TABLE IF NOT EXISTS razorpay_plans (
  plan_key TEXT PRIMARY KEY,
  plan_code TEXT NOT NULL,
  billing_cycle TEXT NOT NULL CHECK (billing_cycle IN ('monthly','yearly')),
  currency TEXT NOT NULL CHECK (currency='INR'),
  amount_minor INTEGER NOT NULL CHECK (amount_minor > 0),
  provider_plan_id TEXT NOT NULL UNIQUE,
  created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
);
CREATE INDEX IF NOT EXISTS idx_razorpay_plans_catalog
  ON razorpay_plans(plan_code,billing_cycle,currency,amount_minor);

CREATE TABLE IF NOT EXISTS payment_orders (
  payment_order_id TEXT PRIMARY KEY,
  request_id TEXT NOT NULL REFERENCES subscription_requests(request_id),
  provider TEXT NOT NULL CHECK (provider='razorpay'),
  checkout_type TEXT NOT NULL CHECK (checkout_type IN ('order','subscription')),
  provider_order_id TEXT UNIQUE,
  provider_subscription_id TEXT UNIQUE,
  provider_payment_id TEXT,
  amount_minor INTEGER NOT NULL CHECK (amount_minor > 0),
  currency TEXT NOT NULL CHECK (currency='INR'),
  status TEXT NOT NULL DEFAULT 'created'
    CHECK (status IN ('created','authorized','paid','failed','refunded','cancelled')),
  mode TEXT NOT NULL CHECK (mode IN ('test','live')),
  signature_verified INTEGER NOT NULL DEFAULT 0 CHECK (signature_verified IN (0,1)),
  paid_at TEXT,
  created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
);
CREATE INDEX IF NOT EXISTS idx_payment_orders_request_created
  ON payment_orders(request_id,created_at DESC);
CREATE INDEX IF NOT EXISTS idx_payment_orders_subscription
  ON payment_orders(provider_subscription_id,status);

CREATE TABLE IF NOT EXISTS payment_webhook_events (
  event_id TEXT PRIMARY KEY,
  event_type TEXT NOT NULL,
  payload_sha256 TEXT NOT NULL,
  processing_status TEXT NOT NULL DEFAULT 'received'
    CHECK (processing_status IN ('received','processed','failed')),
  error_message TEXT,
  received_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
  processed_at TEXT
);
CREATE INDEX IF NOT EXISTS idx_payment_webhook_events_status
  ON payment_webhook_events(processing_status,received_at DESC);
