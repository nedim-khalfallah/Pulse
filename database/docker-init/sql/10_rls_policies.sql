-- ===================================================================
-- VetraGuard — Row-Level Security Policies
-- Migration: 002_add_rls_policies.sql
-- ===================================================================
-- Adds PostgreSQL Row-Level Security (RLS) on the four core
-- tenant-scoped tables using the existing client_id columns.
--
-- How it works:
--   1. The backend middleware calls:
--        SET LOCAL app.current_client_id = '<id>';
--      at the start of every request, inside a transaction.
--   2. Each RLS policy checks this session variable.
--   3. Rows whose client_id doesn't match are invisible
--      to application queries — they don't error, they just
--      return zero rows, exactly like they don't exist.
--
-- Superadmin bypass:
--   The 'postgres' superuser role bypasses all RLS by default
--   (it's a PostgreSQL superuser). Application queries run as
--   the 'postgres' role but RLS is still enforced because we
--   use ALTER TABLE ... FORCE ROW LEVEL SECURITY.
--   A dedicated app role is recommended for production.
-- ===================================================================

-- ── Create a dedicated application database role ──────────────────
-- Grants connect + DML on all tables, but NOT superuser privileges.
-- This role is subject to RLS policies (unlike the postgres superuser).
DO $$
BEGIN
    IF NOT EXISTS (SELECT FROM pg_roles WHERE rolname = 'pulse_app') THEN
        CREATE ROLE pulse_app LOGIN PASSWORD 'changeme-pulse-app';
        RAISE NOTICE 'Created role: pulse_app';
    END IF;
END $$;

GRANT CONNECT ON DATABASE vetraguard TO pulse_app;
GRANT USAGE ON SCHEMA public TO pulse_app;
GRANT SELECT, INSERT, UPDATE, DELETE ON ALL TABLES IN SCHEMA public TO pulse_app;
GRANT USAGE, SELECT ON ALL SEQUENCES IN SCHEMA public TO pulse_app;

-- ── Helper function: get current client ID from session ────────────
CREATE OR REPLACE FUNCTION current_client_id() RETURNS BIGINT AS $$
BEGIN
    RETURN NULLIF(current_setting('app.current_client_id', true), '')::BIGINT;
EXCEPTION WHEN OTHERS THEN
    RETURN NULL;
END;
$$ LANGUAGE plpgsql STABLE;

-- ── alerts ────────────────────────────────────────────────────────
ALTER TABLE alerts ENABLE ROW LEVEL SECURITY;
ALTER TABLE alerts FORCE ROW LEVEL SECURITY;

-- Drop existing policies if re-running
DROP POLICY IF EXISTS tenant_isolation    ON alerts;
DROP POLICY IF EXISTS superadmin_bypass   ON alerts;

-- Normal users: see only their tenant's rows
CREATE POLICY tenant_isolation ON alerts
    USING (client_id = current_client_id());

-- Superadmin (no client context set): sees all rows
CREATE POLICY superadmin_bypass ON alerts
    USING (current_client_id() IS NULL);

-- ── sensors ───────────────────────────────────────────────────────
ALTER TABLE sensors ENABLE ROW LEVEL SECURITY;
ALTER TABLE sensors FORCE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS tenant_isolation    ON sensors;
DROP POLICY IF EXISTS superadmin_bypass   ON sensors;

CREATE POLICY tenant_isolation ON sensors
    USING (client_id = current_client_id());

CREATE POLICY superadmin_bypass ON sensors
    USING (current_client_id() IS NULL);

-- ── users ─────────────────────────────────────────────────────────
ALTER TABLE users ENABLE ROW LEVEL SECURITY;
ALTER TABLE users FORCE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS tenant_isolation    ON users;
DROP POLICY IF EXISTS superadmin_bypass   ON users;

CREATE POLICY tenant_isolation ON users
    USING (client_id = current_client_id());

CREATE POLICY superadmin_bypass ON users
    USING (current_client_id() IS NULL);

-- ── audit_logs (nullable client_id — system logs have NULL) ───────
ALTER TABLE audit_logs ENABLE ROW LEVEL SECURITY;
ALTER TABLE audit_logs FORCE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS tenant_isolation    ON audit_logs;
DROP POLICY IF EXISTS system_logs_visible ON audit_logs;
DROP POLICY IF EXISTS superadmin_bypass   ON audit_logs;

-- Tenant users see their own audit logs
CREATE POLICY tenant_isolation ON audit_logs
    USING (client_id = current_client_id());

-- System-level logs (NULL client_id) visible to all authenticated users
CREATE POLICY system_logs_visible ON audit_logs
    USING (client_id IS NULL AND current_client_id() IS NOT NULL);

-- Superadmin sees everything
CREATE POLICY superadmin_bypass ON audit_logs
    USING (current_client_id() IS NULL);

-- ── Seed: Default tenant "MediteraSec Demo" ───────────────────────
-- (In addition to 'primary' client seeded in 001_multi_tenant.sql)
INSERT INTO clients (
    name,
    slug,
    is_active,
    contact_email,
    subscription_plan,
    subscription_status,
    max_users,
    max_sensors,
    settings
) VALUES (
    'MediteraSec Demo',
    'mediterasec',
    true,
    'admin@mediterasec.com',
    'professional',
    'active',
    10,
    50,
    '{"is_demo": true, "timezone": "Africa/Algiers"}'::jsonb
)
ON CONFLICT (slug) DO NOTHING;

-- ===================================================================
-- VERIFICATION QUERIES (run after applying this migration):
-- ===================================================================
-- SET app.current_client_id = '1';
-- SELECT count(*) FROM alerts;   -- Should only return tenant 1's alerts
-- RESET app.current_client_id;
-- SELECT count(*) FROM alerts;   -- Should return all alerts (superadmin view)
-- ===================================================================
