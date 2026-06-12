-- ===================================================================
-- VetraGuard IDS/IPS - Subscription Enforcement Migration
-- ===================================================================

-- ── Sensors Suspension Columns ──────────────────────────────────────
ALTER TABLE sensors ADD COLUMN IF NOT EXISTS suspended_at TIMESTAMP NULL;
ALTER TABLE sensors ADD COLUMN IF NOT EXISTS suspension_reason VARCHAR(100) NULL;

-- ── Clients Dunning & Suspension Columns ────────────────────────────
ALTER TABLE clients ADD COLUMN IF NOT EXISTS grace_period_ends_at TIMESTAMP NULL;
ALTER TABLE clients ADD COLUMN IF NOT EXISTS suspended_at TIMESTAMP NULL;
ALTER TABLE clients ADD COLUMN IF NOT EXISTS cancelled_at TIMESTAMP NULL;
ALTER TABLE clients ADD COLUMN IF NOT EXISTS suspension_reason VARCHAR(100) NULL;
ALTER TABLE clients ADD COLUMN IF NOT EXISTS dunning_emails_sent INT DEFAULT 0;

-- ── Enforce Subscription Status Constraint ──────────────────────────
ALTER TABLE clients DROP CONSTRAINT IF EXISTS clients_subscription_status_check;
ALTER TABLE clients ADD CONSTRAINT clients_subscription_status_check 
    CHECK (subscription_status IN ('active', 'grace_period', 'suspended', 'cancelled'));
