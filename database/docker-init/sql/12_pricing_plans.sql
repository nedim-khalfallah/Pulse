-- ===================================================================
-- VetraGuard / Pulse — Pricing Plans Table
-- ===================================================================
-- Adds support for dynamic subscription/pricing plans management.
-- ===================================================================

-- 1. Create pricing_plans table
CREATE TABLE IF NOT EXISTS pricing_plans (
    id                  BIGSERIAL PRIMARY KEY,
    name                VARCHAR(255) NOT NULL UNIQUE,
    price               DOUBLE PRECISION NOT NULL,
    interval            VARCHAR(50) NOT NULL DEFAULT 'mo',
    sensors             INTEGER NOT NULL DEFAULT 10,
    users               INTEGER NOT NULL DEFAULT 5,
    ml                  BOOLEAN NOT NULL DEFAULT false,
    status              VARCHAR(50) NOT NULL DEFAULT 'active',
    color               VARCHAR(255) NULL,
    created_at          TIMESTAMP NOT NULL DEFAULT NOW(),
    updated_at          TIMESTAMP NOT NULL DEFAULT NOW()
);

-- 2. Trigger for updated_at
CREATE TRIGGER update_pricing_plans_updated_at
    BEFORE UPDATE ON pricing_plans
    FOR EACH ROW
    EXECUTE FUNCTION update_updated_at_column();

-- 3. Seed default plans
INSERT INTO pricing_plans (name, price, interval, sensors, users, ml, status, color)
VALUES 
    ('Starter', 99, 'mo', 5, 2, false, 'active', 'text-brand-sage bg-brand-sage/10 border-brand-sage/20'),
    ('Professional', 299, 'mo', 50, 10, true, 'active', 'text-brand-teal bg-brand-teal/10 border-brand-teal/20'),
    ('Enterprise', 999, 'mo', 9999, 9999, true, 'active', 'text-brand-navy bg-brand-navy/10 border-brand-navy/20'),
    ('Legacy Pro', 199, 'mo', 25, 5, false, 'grandfathered', 'text-text-secondary bg-bg-tertiary border-border-medium')
ON CONFLICT (name) DO NOTHING;
