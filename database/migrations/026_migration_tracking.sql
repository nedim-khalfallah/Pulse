-- ===================================================================
-- VetraGuard IDS/IPS - Schema Migration Version Tracking
-- ===================================================================

CREATE TABLE IF NOT EXISTS schema_migrations (
    version VARCHAR(255) PRIMARY KEY,
    applied_at TIMESTAMP WITH TIME ZONE DEFAULT NOW() NOT NULL
);

-- Seed history of already applied migrations
INSERT INTO schema_migrations (version) VALUES
('001_multi_tenant.sql'),
('001b_add_signature_status.sql'),
('002_create_superadmin_user.sql'),
('003_sensor_integration_enhancements.sql'),
('008_update_audit_logs_schema.sql'),
('009_add_global_config.sql'),
('010_add_rls_policies.sql'),
('010b_grant_health_permissions.sql'),
('011_add_integrations.sql'),
('012_add_reports.sql'),
('013_add_password_reset_tokens.sql'),
('014_populate_role_permissions.sql'),
('015_agent_foundation.sql'),
('016_client_exclusions.sql'),
('017_filter_engine_config.sql'),
('018_default_exclusions.sql'),
('019_subscription_enforcement.sql'),
('020_add_dashboard_read_only.sql'),
('021_add_billing_and_addons.sql'),
('022_suppressed_events.sql'),
('023_add_exclusion_shadow_candidate.sql'),
('024_seed_trusted_publishers.sql'),
('025_seed_lolbas_processes.sql'),
('026_migration_tracking.sql')
ON CONFLICT (version) DO NOTHING;
