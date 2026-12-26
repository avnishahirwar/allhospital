-- Immutable payment transaction ledger: one row per unique Razorpay payment ID.
-- Prevents duplicate fulfillment and preserves each recurring collection separately.

CREATE TABLE IF NOT EXISTS payment_transactions (
  transaction_id TEXT PRIMARY KEY,
  provider_payment_id TEXT NOT NULL UNIQUE,
  request_id TEXT NOT NULL REFERENCES subscription_requests(request_id),
  payment_order_id TEXT REFERENCES payment_orders(payment_order_id),
  provider_order_id TEXT,
  provider_subscription_id TEXT,
  amount_minor INTEGER NOT NULL CHECK (amount_minor > 0),
  currency TEXT NOT NULL CHECK (currency='INR'),
  status TEXT NOT NULL CHECK (status IN ('captured','failed','refunded')),
  captured_at TEXT NOT NULL,
  created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
);
CREATE INDEX IF NOT EXISTS idx_payment_transactions_request
  ON payment_transactions(request_id,captured_at DESC);
CREATE INDEX IF NOT EXISTS idx_payment_transactions_subscription
  ON payment_transactions(provider_subscription_id,captured_at DESC);
