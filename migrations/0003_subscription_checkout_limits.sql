-- Privacy-preserving daily checkout abuse control. Stores one-way rate keys only.
CREATE TABLE IF NOT EXISTS subscription_checkout_limits (
  rate_key TEXT PRIMARY KEY,
  window_started_at INTEGER NOT NULL,
  request_count INTEGER NOT NULL DEFAULT 0,
  updated_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
);
CREATE INDEX IF NOT EXISTS idx_subscription_checkout_limits_updated
  ON subscription_checkout_limits(updated_at);
