-- Add private customer self-service access to manual subscriptions.
-- The plaintext token is returned once to the customer; only its SHA-256 hash is stored.
ALTER TABLE subscription_requests ADD COLUMN access_token_hash TEXT;
ALTER TABLE subscription_requests ADD COLUMN cancel_requested_at TEXT;
ALTER TABLE subscription_requests ADD COLUMN cancel_request_message TEXT;
CREATE INDEX IF NOT EXISTS idx_subscription_requests_access_token ON subscription_requests(access_token_hash);
