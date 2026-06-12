-- ===================================================================
-- VetraGuard IDS/IPS - Add Billing and Addons Migration
-- ===================================================================

-- ── Clients Billing & Addons Columns ───────────────────────────────
ALTER TABLE clients ADD COLUMN IF NOT EXISTS add_ons JSONB NULL;
ALTER TABLE clients ADD COLUMN IF NOT EXISTS stripe_customer_id VARCHAR(255) NULL;
ALTER TABLE clients ADD COLUMN IF NOT EXISTS stripe_subscription_id VARCHAR(255) NULL;

-- ── Provision Tokens Revocation Column ──────────────────────────────
ALTER TABLE provision_tokens ADD COLUMN IF NOT EXISTS revoked BOOLEAN DEFAULT FALSE;

-- ── Sensor Status Enum Value ────────────────────────────────────────
ALTER TYPE sensor_status ADD VALUE IF NOT EXISTS 'suspended';

-- ── Sensor Audit Logs Table ─────────────────────────────────────────
CREATE TABLE IF NOT EXISTS sensor_audit_logs (
    id SERIAL PRIMARY KEY,
    sensor_id VARCHAR(255) NOT NULL,
    event_type VARCHAR(100) NOT NULL,
    event_data JSONB NOT NULL,
    occurred_at TIMESTAMP NOT NULL DEFAULT NOW()
);
