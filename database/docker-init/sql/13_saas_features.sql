-- =========================================================================
-- VetraGuard Schema Migration - 13_saas_features.sql
-- Mutates pricing_plans and clients tables to support granular SaaS features,
-- custom contract overrides, and flexible billing intervals.
-- =========================================================================

-- 1. Upgrade pricing_plans table
ALTER TABLE pricing_plans 
    ADD COLUMN IF NOT EXISTS rules BOOLEAN NOT NULL DEFAULT true,
    ADD COLUMN IF NOT EXISTS log_visibility_period_days INTEGER NOT NULL DEFAULT 30,
    ADD COLUMN IF NOT EXISTS cold_storage_enabled BOOLEAN NOT NULL DEFAULT false,
    ADD COLUMN IF NOT EXISTS ml_latest_access BOOLEAN NOT NULL DEFAULT false,
    ADD COLUMN IF NOT EXISTS max_agent_version VARCHAR(50) NOT NULL DEFAULT 'latest';

-- Update existing pricing plans with initial reasonable defaults
UPDATE pricing_plans SET 
    rules = true, 
    log_visibility_period_days = 30, 
    cold_storage_enabled = false, 
    ml_latest_access = false, 
    max_agent_version = 'latest' 
WHERE name = 'Starter';

UPDATE pricing_plans SET 
    rules = true, 
    log_visibility_period_days = 90, 
    cold_storage_enabled = true, 
    ml_latest_access = false, 
    max_agent_version = 'latest' 
WHERE name = 'Professional';

UPDATE pricing_plans SET 
    rules = true, 
    log_visibility_period_days = 365, 
    cold_storage_enabled = true, 
    ml_latest_access = true, 
    max_agent_version = 'latest' 
WHERE name = 'Enterprise';

UPDATE pricing_plans SET 
    rules = true, 
    log_visibility_period_days = 90, 
    cold_storage_enabled = false, 
    ml_latest_access = false, 
    max_agent_version = '1.3.0' 
WHERE name = 'Legacy Pro';

-- 2. Upgrade clients table
ALTER TABLE clients
    ADD COLUMN IF NOT EXISTS pricing_plan_id BIGINT REFERENCES pricing_plans(id) ON DELETE SET NULL,
    ADD COLUMN IF NOT EXISTS subscription_interval VARCHAR(50) NOT NULL DEFAULT 'mo',
    ADD COLUMN IF NOT EXISTS custom_plan_overrides JSONB NULL;

-- Automatically link existing clients to their matching dynamic plans
UPDATE clients c
SET pricing_plan_id = p.id
FROM pricing_plans p
WHERE LOWER(c.subscription_plan) = LOWER(p.name) OR (LOWER(c.subscription_plan) = 'basic' AND p.name = 'Starter');
