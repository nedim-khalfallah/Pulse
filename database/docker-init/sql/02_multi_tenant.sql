-- ===================================================================
-- VetraGuard IDS/IPS - Multi-Tenant Migration
-- ===================================================================
-- Version: 2.0
-- Description: Adds client-based multi-tenancy support
-- ===================================================================

-- ===================================================================
-- STEP 1: CREATE CLIENTS TABLE
-- ===================================================================

CREATE TABLE IF NOT EXISTS clients (
    id                  BIGSERIAL PRIMARY KEY,
    name                VARCHAR(255) NOT NULL UNIQUE,
    slug                VARCHAR(100) NOT NULL UNIQUE,  -- URL-friendly identifier
    is_active           BOOLEAN NOT NULL DEFAULT true,
    contact_email       VARCHAR(255) NULL,
    contact_phone       VARCHAR(50) NULL,
    address             TEXT NULL,
    settings            JSONB NULL,  -- Client-specific settings
    logo_url            VARCHAR(500) NULL,
    
    -- SaaS and Licensing columns (added to match backend Client entity)
    add_ons             JSONB NULL,
    subscription_plan   VARCHAR(255) NOT NULL DEFAULT 'basic',
    subscription_status VARCHAR(255) NOT NULL DEFAULT 'active',
    pricing_plan_id     BIGINT NULL, -- foreign key set in 13_saas_features.sql
    subscription_interval VARCHAR(50) NOT NULL DEFAULT 'mo',
    custom_plan_overrides JSONB NULL,
    discount_amount     DOUBLE PRECISION NOT NULL DEFAULT 0,
    discount_type       VARCHAR(50) NOT NULL DEFAULT 'fixed',
    max_users           INTEGER NOT NULL DEFAULT 5,
    max_sensors         INTEGER NOT NULL DEFAULT 10,
    activated_at        TIMESTAMP NOT NULL DEFAULT NOW(),
    expires_at          TIMESTAMP NULL,
    store_telemetry_events BOOLEAN NOT NULL DEFAULT false,
    telemetry_retention_days INTEGER NOT NULL DEFAULT 30,
    api_key             VARCHAR(255) NULL UNIQUE,

    deleted_at          TIMESTAMP NULL,
    created_at          TIMESTAMP NOT NULL DEFAULT NOW(),
    updated_at          TIMESTAMP NOT NULL DEFAULT NOW(),
    
    -- Constraints
    CONSTRAINT clients_slug_format CHECK (slug ~* '^[a-z0-9-]+$')
);

-- Trigger for updated_at
CREATE TRIGGER update_clients_updated_at
    BEFORE UPDATE ON clients
    FOR EACH ROW
    EXECUTE FUNCTION update_updated_at_column();

-- Index for active clients
CREATE INDEX idx_clients_is_active ON clients(is_active) WHERE deleted_at IS NULL;
CREATE INDEX idx_clients_slug ON clients(slug);

COMMENT ON TABLE clients IS 'Client organizations for multi-tenant data isolation';

-- ===================================================================
-- STEP 2: CREATE DEFAULT CLIENT FOR EXISTING DATA
-- ===================================================================

INSERT INTO clients (name, slug, is_active, settings) 
VALUES ('Primary Client', 'primary', true, '{"is_default": true}'::jsonb)
ON CONFLICT (slug) DO NOTHING;

-- ===================================================================
-- STEP 3: ADD client_id TO USERS TABLE
-- ===================================================================

-- Add nullable column first
ALTER TABLE users ADD COLUMN IF NOT EXISTS client_id BIGINT NULL;

-- Update existing users to default client
UPDATE users SET client_id = (SELECT id FROM clients WHERE slug = 'primary') WHERE client_id IS NULL;

-- Make column NOT NULL and add FK
ALTER TABLE users ALTER COLUMN client_id SET NOT NULL;

ALTER TABLE users ADD CONSTRAINT fk_users_client
    FOREIGN KEY (client_id) REFERENCES clients(id) ON DELETE RESTRICT;

CREATE INDEX idx_users_client_id ON users(client_id);

-- ===================================================================
-- STEP 4: ADD client_id TO SENSORS TABLE
-- ===================================================================

ALTER TABLE sensors ADD COLUMN IF NOT EXISTS client_id BIGINT NULL;

UPDATE sensors SET client_id = (SELECT id FROM clients WHERE slug = 'primary') WHERE client_id IS NULL;

ALTER TABLE sensors ALTER COLUMN client_id SET NOT NULL;

ALTER TABLE sensors ADD CONSTRAINT fk_sensors_client
    FOREIGN KEY (client_id) REFERENCES clients(id) ON DELETE RESTRICT;

CREATE INDEX idx_sensors_client_id ON sensors(client_id);

-- ===================================================================
-- STEP 5: ADD client_id TO ALERTS TABLE (denormalized for performance)
-- ===================================================================

ALTER TABLE alerts ADD COLUMN IF NOT EXISTS client_id BIGINT NULL;

-- Update based on sensor's client
UPDATE alerts a SET client_id = s.client_id 
FROM sensors s WHERE a.sensor_id = s.id AND a.client_id IS NULL;

-- For any orphaned alerts, assign to default client
UPDATE alerts SET client_id = (SELECT id FROM clients WHERE slug = 'primary') WHERE client_id IS NULL;

ALTER TABLE alerts ALTER COLUMN client_id SET NOT NULL;

ALTER TABLE alerts ADD CONSTRAINT fk_alerts_client
    FOREIGN KEY (client_id) REFERENCES clients(id) ON DELETE RESTRICT;

CREATE INDEX idx_alerts_client_id ON alerts(client_id);

-- ===================================================================
-- STEP 6: ADD client_id TO DASHBOARD_LAYOUTS TABLE
-- ===================================================================

ALTER TABLE dashboard_layouts ADD COLUMN IF NOT EXISTS client_id BIGINT NULL;

-- Update based on user's client
UPDATE dashboard_layouts dl SET client_id = u.client_id 
FROM users u WHERE dl.user_id = u.id AND dl.client_id IS NULL;

-- For any orphaned layouts, assign to default client
UPDATE dashboard_layouts SET client_id = (SELECT id FROM clients WHERE slug = 'primary') WHERE client_id IS NULL;

ALTER TABLE dashboard_layouts ALTER COLUMN client_id SET NOT NULL;

ALTER TABLE dashboard_layouts ADD CONSTRAINT fk_dashboard_layouts_client
    FOREIGN KEY (client_id) REFERENCES clients(id) ON DELETE RESTRICT;

CREATE INDEX idx_dashboard_layouts_client_id ON dashboard_layouts(client_id);

-- ===================================================================
-- STEP 7: ADD client_id TO AUDIT_LOGS TABLE (nullable for system logs)
-- ===================================================================

ALTER TABLE audit_logs ADD COLUMN IF NOT EXISTS client_id BIGINT NULL;

-- Update based on user's client where possible
UPDATE audit_logs al SET client_id = u.client_id 
FROM users u WHERE al.user_id = u.id AND al.client_id IS NULL;

ALTER TABLE audit_logs ADD CONSTRAINT fk_audit_logs_client
    FOREIGN KEY (client_id) REFERENCES clients(id) ON DELETE SET NULL;

CREATE INDEX idx_audit_logs_client_id ON audit_logs(client_id);

-- ===================================================================
-- STEP 8: ADD client_id TO SYSTEM_LOGS TABLE (nullable)
-- ===================================================================

ALTER TABLE system_logs ADD COLUMN IF NOT EXISTS client_id BIGINT NULL;

ALTER TABLE system_logs ADD CONSTRAINT fk_system_logs_client
    FOREIGN KEY (client_id) REFERENCES clients(id) ON DELETE SET NULL;

CREATE INDEX idx_system_logs_client_id ON system_logs(client_id);

-- ===================================================================
-- SEED DATA: Additional Clients for Testing
-- ===================================================================

INSERT INTO clients (name, slug, is_active, contact_email, settings) VALUES
    ('Acme Corporation', 'acme', true, 'admin@acme.example.com', '{"timezone": "America/New_York"}'::jsonb),
    ('TechStart Inc', 'techstart', true, 'security@techstart.example.com', '{"timezone": "Europe/London"}'::jsonb)
ON CONFLICT (slug) DO NOTHING;

-- ===================================================================
-- END OF MIGRATION
-- ===================================================================
