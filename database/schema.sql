-- ===================================================================
-- VetraGuard IDS/IPS - PostgreSQL Database Schema
-- ===================================================================
-- Version: 1.0
-- PostgreSQL Version: 14+
-- Description: Production-ready schema for intrusion detection system
-- ===================================================================

-- ===================================================================
-- EXTENSIONS
-- ===================================================================

-- Enable UUID generation (for session tokens, external references)
CREATE EXTENSION IF NOT EXISTS "uuid-ossp";

-- Enable cryptographic functions (optional, for additional security features)
CREATE EXTENSION IF NOT EXISTS "pgcrypto";

-- ===================================================================
-- CUSTOM TYPES
-- ===================================================================

-- Sensor types
CREATE TYPE sensor_type AS ENUM (
    'host_sensor',          -- Windows/Linux host sensor
    'network_sensor',       -- Network traffic sensor
    'cloud_sensor'          -- Cloud environment sensor
);

-- Sensor operational status
CREATE TYPE sensor_status AS ENUM (
    'active',               -- Sensor is online and sending data
    'inactive',             -- Sensor is offline
    'maintenance',          -- Sensor under maintenance
    'error',                -- Sensor experiencing errors
    'decommissioned',       -- Sensor permanently offline
    'learning'              -- New sensor in baseline learning mode (days 1-14)
);

-- Alert severity levels (NIST/SANS standard)
CREATE TYPE alert_severity AS ENUM (
    'low',                  -- Informational, minimal impact
    'medium',               -- Potential threat, monitoring required
    'high',                 -- Significant threat, action recommended
    'critical'              -- Immediate threat, urgent response required
);

-- Alert state machine
CREATE TYPE alert_state AS ENUM (
    'new',                  -- Newly detected, unreviewed
    'acknowledged',         -- Analyst aware, not yet investigating
    'investigating',        -- Active investigation in progress
    'resolved',             -- Threat mitigated/remediated
    'false_positive',       -- Determined to be benign
    'suppressed'            -- Alert suppressed by rule
);

-- Log levels (RFC 5424 Syslog severity)
CREATE TYPE log_level AS ENUM (
    'debug',
    'info',
    'notice',
    'warning',
    'error',
    'critical',
    'alert',
    'emergency'
);

-- Widget types for dashboard
CREATE TYPE widget_type AS ENUM (
    'alert_summary',        -- Alert count/severity distribution
    'sensor_status',        -- Sensor health overview
    'timeline',             -- Recent events timeline
    'threat_map',           -- Geographic threat visualization
    'metrics_chart',        -- Custom metrics chart
    'top_threats',          -- Most frequent signatures
    'system_health'         -- System performance metrics
);

-- ===================================================================
-- DOMAIN 1: USERS & AUTHENTICATION
-- ===================================================================

-- Users table (identity management)
CREATE TABLE users (
    id                  BIGSERIAL PRIMARY KEY,
    email               VARCHAR(255) NOT NULL UNIQUE,
    full_name           VARCHAR(255) NOT NULL,
    is_active           BOOLEAN NOT NULL DEFAULT true,
    
    -- Soft delete support
    deleted_at          TIMESTAMP NULL,
    
    -- Timestamps
    created_at          TIMESTAMP NOT NULL DEFAULT NOW(),
    updated_at          TIMESTAMP NOT NULL DEFAULT NOW(),
    
    -- Constraints
    CONSTRAINT users_email_format CHECK (email ~* '^[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Z|a-z]{2,}$')
);

-- User credentials (password hashing done at application layer)
-- Separated from users table for security isolation
CREATE TABLE user_credentials (
    id                  BIGSERIAL PRIMARY KEY,
    user_id             BIGINT NOT NULL UNIQUE REFERENCES users(id) ON DELETE CASCADE,
    
    -- Password hash (bcrypt/argon2 recommended)
    password_hash       VARCHAR(255) NOT NULL,
    
    -- Password metadata
    password_changed_at TIMESTAMP NOT NULL DEFAULT NOW(),
    must_change_password BOOLEAN NOT NULL DEFAULT false,
    
    -- Failed login tracking
    failed_login_attempts INTEGER NOT NULL DEFAULT 0,
    locked_until        TIMESTAMP NULL,
    
    -- Timestamps
    created_at          TIMESTAMP NOT NULL DEFAULT NOW(),
    updated_at          TIMESTAMP NOT NULL DEFAULT NOW()
);

-- Active sessions (JWT alternatives or session tracking)
CREATE TABLE sessions (
    id                  BIGSERIAL PRIMARY KEY,
    user_id             BIGINT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    
    -- Session identifier
    session_token       UUID NOT NULL UNIQUE DEFAULT uuid_generate_v4(),
    
    -- Session metadata
    ip_address          INET NULL,
    user_agent          TEXT NULL,
    
    -- Expiration
    expires_at          TIMESTAMP NOT NULL,
    last_activity_at    TIMESTAMP NOT NULL DEFAULT NOW(),
    
    -- Timestamps
    created_at          TIMESTAMP NOT NULL DEFAULT NOW()
);

-- ===================================================================
-- DOMAIN 2: ROLES & PERMISSIONS (RBAC)
-- ===================================================================

-- Roles (e.g., admin, analyst, viewer, super_admin)
CREATE TABLE roles (
    id                  BIGSERIAL PRIMARY KEY,
    name                VARCHAR(50) NOT NULL UNIQUE,
    description         TEXT NULL,
    
    -- System roles cannot be deleted
    is_system_role      BOOLEAN NOT NULL DEFAULT false,
    
    -- Timestamps
    created_at          TIMESTAMP NOT NULL DEFAULT NOW(),
    updated_at          TIMESTAMP NOT NULL DEFAULT NOW()
);

-- Permissions (granular access control)
CREATE TABLE permissions (
    id                  BIGSERIAL PRIMARY KEY,
    name                VARCHAR(100) NOT NULL UNIQUE,
    description         TEXT NULL,
    
    -- Permission grouping (e.g., 'users', 'alerts', 'sensors')
    resource            VARCHAR(50) NOT NULL,
    
    -- Action (e.g., 'read', 'write', 'delete', 'manage')
    action              VARCHAR(50) NOT NULL,
    
    -- Timestamps
    created_at          TIMESTAMP NOT NULL DEFAULT NOW(),
    
    -- Ensure unique resource:action combinations
    CONSTRAINT permissions_resource_action_unique UNIQUE (resource, action)
);

-- Role-Permission junction table (many-to-many)
CREATE TABLE role_permissions (
    role_id             BIGINT NOT NULL REFERENCES roles(id) ON DELETE CASCADE,
    permission_id       BIGINT NOT NULL REFERENCES permissions(id) ON DELETE CASCADE,
    
    -- Timestamps
    created_at          TIMESTAMP NOT NULL DEFAULT NOW(),
    
    PRIMARY KEY (role_id, permission_id)
);

-- User-Role junction table (many-to-many)
CREATE TABLE user_roles (
    user_id             BIGINT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    role_id             BIGINT NOT NULL REFERENCES roles(id) ON DELETE CASCADE,
    
    -- Timestamps
    assigned_at         TIMESTAMP NOT NULL DEFAULT NOW(),
    assigned_by         BIGINT NULL REFERENCES users(id) ON DELETE SET NULL,
    
    PRIMARY KEY (user_id, role_id)
);

-- ===================================================================
-- DOMAIN 3: SENSORS & SENSOR METADATA
-- ===================================================================

-- Sensors (registered monitoring devices)
CREATE TABLE sensors (
    id                  BIGSERIAL PRIMARY KEY,
    
    -- Sensor identification
    serial_number       VARCHAR(100) NOT NULL UNIQUE,
    hostname            VARCHAR(255) NOT NULL,
    
    -- Sensor classification
    sensor_type         sensor_type NOT NULL,
    
    -- Current operational status (denormalized for performance)
    status              sensor_status NOT NULL DEFAULT 'inactive',
    
    -- Version information
    software_version    VARCHAR(50) NULL,
    
    -- Network information
    ip_address          INET NULL,
    mac_address         MACADDR NULL,
    
    -- Health monitoring
    last_seen_at        TIMESTAMP NULL,
    last_heartbeat_at   TIMESTAMP NULL,
    
    -- Soft delete support
    deleted_at          TIMESTAMP NULL,
    
    -- Timestamps
    created_at          TIMESTAMP NOT NULL DEFAULT NOW(),
    updated_at          TIMESTAMP NOT NULL DEFAULT NOW(),
    
    -- Config system
    config_overrides    JSONB NOT NULL DEFAULT '{}',
    proposed_config     JSONB NULL
);

-- Sensor metadata (flexible JSONB for diverse sensor types)
CREATE TABLE sensor_metadata (
    id                  BIGSERIAL PRIMARY KEY,
    sensor_id           BIGINT NOT NULL REFERENCES sensors(id) ON DELETE CASCADE,
    
    -- Metadata key-value pairs
    metadata            JSONB NOT NULL,
    
    -- Timestamps
    created_at          TIMESTAMP NOT NULL DEFAULT NOW(),
    updated_at          TIMESTAMP NOT NULL DEFAULT NOW(),
    
    -- Unique constraint: one metadata record per sensor
    CONSTRAINT sensor_metadata_sensor_unique UNIQUE (sensor_id)
);

-- ===================================================================
-- DOMAIN 4: TELEMETRY BATCHES & EVENTS
-- ===================================================================

-- Telemetry batches (compressed event collections from sensors)
-- RECOMMENDATION: Partition this table by received_at (monthly)
CREATE TABLE telemetry_batches (
    id                  BIGSERIAL PRIMARY KEY,
    sensor_id           BIGINT NOT NULL REFERENCES sensors(id) ON DELETE CASCADE,
    
    -- Batch metadata
    batch_sequence      BIGINT NOT NULL,
    event_count         INTEGER NOT NULL,
    
    -- Compression info
    compression_type    VARCHAR(20) NOT NULL DEFAULT 'zstd', -- zstd, gzip, lz4
    compressed_size     INTEGER NOT NULL,
    uncompressed_size   INTEGER NOT NULL,
    
    -- Timestamps
    received_at         TIMESTAMP NOT NULL DEFAULT NOW(),
    created_at          TIMESTAMP NOT NULL DEFAULT NOW(),
    
    -- Composite unique constraint
    CONSTRAINT telemetry_batches_sensor_sequence_unique UNIQUE (sensor_id, batch_sequence)
) PARTITION BY RANGE (received_at);

-- Telemetry events (individual parsed events)
-- RECOMMENDATION: Partition this table by received_at (monthly)
CREATE TABLE telemetry_events (
    id                  BIGSERIAL PRIMARY KEY,
    batch_id            BIGINT NOT NULL, -- Foreign key to telemetry_batches
    sensor_id           BIGINT NOT NULL REFERENCES sensors(id) ON DELETE CASCADE,
    
    -- Event classification
    event_type          VARCHAR(50) NOT NULL, -- process_create, network_connection, file_access, etc.
    
    -- Event payload (flexible JSONB)
    payload             JSONB NOT NULL,
    
    -- Timestamps
    event_timestamp     TIMESTAMP NOT NULL,  -- When event occurred on sensor
    received_at         TIMESTAMP NOT NULL DEFAULT NOW(), -- When received by system
    
    -- Indexing
    created_at          TIMESTAMP NOT NULL DEFAULT NOW()
) PARTITION BY RANGE (received_at);

-- Note: Partition creation example (create monthly partitions as needed)
-- CREATE TABLE telemetry_batches_2026_01 PARTITION OF telemetry_batches
-- FOR VALUES FROM ('2026-01-01') TO ('2026-02-01');

-- ===================================================================
-- DOMAIN 5: DETECTION SIGNATURES
-- ===================================================================

-- Detection signatures (threat detection rules)
CREATE TABLE detection_signatures (
    id                  BIGSERIAL PRIMARY KEY,
    
    -- Signature identification
    signature_name      VARCHAR(255) NOT NULL UNIQUE,
    signature_version   VARCHAR(20) NOT NULL,
    
    -- Classification
    severity            alert_severity NOT NULL,
    category            VARCHAR(100) NOT NULL, -- malware, intrusion, data_exfiltration, etc.
    
    -- Detection logic
    rule_definition     TEXT NOT NULL, -- YAML, JSON, or custom DSL
    rule_format         VARCHAR(20) NOT NULL DEFAULT 'yaml', -- yaml, json, sigma, etc.
    
    -- Metadata
    description         TEXT NULL,
    mitre_attack_ids    TEXT[] NULL, -- MITRE ATT&CK technique IDs
    references          TEXT[] NULL, -- CVE IDs, URLs, etc.
    
    -- Status
    is_enabled          BOOLEAN NOT NULL DEFAULT true,
    
    -- Timestamps
    created_at          TIMESTAMP NOT NULL DEFAULT NOW(),
    updated_at          TIMESTAMP NOT NULL DEFAULT NOW(),
    
    -- Authorship
    created_by          BIGINT NULL REFERENCES users(id) ON DELETE SET NULL,
    updated_by          BIGINT NULL REFERENCES users(id) ON DELETE SET NULL
);

-- ===================================================================
-- DOMAIN 6: ALERTS & STATE TRANSITIONS
-- ===================================================================

-- Alerts (security incidents)
CREATE TABLE alerts (
    id                  BIGSERIAL PRIMARY KEY,
    
    -- Source information
    sensor_id           BIGINT NOT NULL REFERENCES sensors(id) ON DELETE CASCADE,
    signature_id        BIGINT NULL REFERENCES detection_signatures(id) ON DELETE SET NULL,
    
    -- Alert classification
    severity            alert_severity NOT NULL,
    current_state       alert_state NOT NULL DEFAULT 'new',
    
    -- Alert details
    title               VARCHAR(500) NOT NULL,
    description         TEXT NULL,
    
    -- Contextual data (event details, IOCs, etc.)
    context             JSONB NULL,
    
    -- Assignment
    assigned_to         BIGINT NULL REFERENCES users(id) ON DELETE SET NULL,
    assigned_at         TIMESTAMP NULL,
    
    -- Resolution
    resolution_notes    TEXT NULL,
    resolved_at         TIMESTAMP NULL,
    resolved_by         BIGINT NULL REFERENCES users(id) ON DELETE SET NULL,
    
    -- Timestamps
    detected_at         TIMESTAMP NOT NULL,
    created_at          TIMESTAMP NOT NULL DEFAULT NOW(),
    updated_at          TIMESTAMP NOT NULL DEFAULT NOW()
);

-- Alert state transitions (immutable audit trail)
CREATE TABLE alert_state_transitions (
    id                  BIGSERIAL PRIMARY KEY,
    alert_id            BIGINT NOT NULL REFERENCES alerts(id) ON DELETE CASCADE,
    
    -- State change
    from_state          alert_state NULL,        -- NULL for initial state
    to_state            alert_state NOT NULL,
    
    -- Change metadata
    changed_by          BIGINT NULL REFERENCES users(id) ON DELETE SET NULL,
    change_reason       TEXT NULL,
    
    -- Timestamp
    changed_at          TIMESTAMP NOT NULL DEFAULT NOW()
);

-- ===================================================================
-- DOMAIN 7: AUDIT LOGS & SYSTEM LOGS
-- ===================================================================

-- Audit logs (user actions, security-relevant events)
-- RECOMMENDATION: Partition by created_at (monthly), retain 1 year
CREATE TABLE audit_logs (
    id                  BIGSERIAL PRIMARY KEY,
    
    -- Actor
    user_id             BIGINT NULL REFERENCES users(id) ON DELETE SET NULL,
    username            VARCHAR(255) NOT NULL, -- Denormalized for retention after user deletion
    
    -- Action
    action              VARCHAR(100) NOT NULL, -- login, logout, create_user, delete_alert, etc.
    resource_type       VARCHAR(50) NULL,      -- users, alerts, sensors, etc.
    resource_id         BIGINT NULL,           -- ID of affected resource
    
    -- Request metadata
    ip_address          INET NULL,
    user_agent          TEXT NULL,
    
    -- Change details
    changes             JSONB NULL,            -- Before/after values
    
    -- Result
    success             BOOLEAN NOT NULL DEFAULT true,
    error_message       TEXT NULL,
    
    -- Timestamp
    created_at          TIMESTAMP NOT NULL DEFAULT NOW()
) PARTITION BY RANGE (created_at);

-- System logs (application logs, errors, diagnostics)
-- RECOMMENDATION: Partition by created_at (weekly), retain 30 days
CREATE TABLE system_logs (
    id                  BIGSERIAL PRIMARY KEY,
    
    -- Log classification
    level               log_level NOT NULL,
    component           VARCHAR(100) NOT NULL, -- api, detection_engine, sensor_manager, etc.
    
    -- Log message
    message             TEXT NOT NULL,
    
    -- Contextual data
    context             JSONB NULL,
    
    -- Error tracking
    stack_trace         TEXT NULL,
    error_code          VARCHAR(50) NULL,
    
    -- Timestamp
    created_at          TIMESTAMP NOT NULL DEFAULT NOW()
) PARTITION BY RANGE (created_at);

-- ===================================================================
-- DOMAIN 8: DASHBOARD WIDGETS & LAYOUTS
-- ===================================================================

-- Dashboard layouts (saved dashboard configurations)
CREATE TABLE dashboard_layouts (
    id                  BIGSERIAL PRIMARY KEY,
    user_id             BIGINT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    
    -- Layout identification
    name                VARCHAR(255) NOT NULL,
    is_default          BOOLEAN NOT NULL DEFAULT false,
    
    -- Layout configuration
    grid_config         JSONB NULL, -- Grid dimensions, breakpoints, etc.
    
    -- Timestamps
    created_at          TIMESTAMP NOT NULL DEFAULT NOW(),
    updated_at          TIMESTAMP NOT NULL DEFAULT NOW(),
    
    -- Constraint: unique layout names per user
    CONSTRAINT dashboard_layouts_user_name_unique UNIQUE (user_id, name)
);

-- Dashboard widgets (individual dashboard components)
CREATE TABLE dashboard_widgets (
    id                  BIGSERIAL PRIMARY KEY,
    layout_id           BIGINT NOT NULL REFERENCES dashboard_layouts(id) ON DELETE CASCADE,
    
    -- Widget classification
    widget_type         widget_type NOT NULL,
    
    -- Widget configuration
    title               VARCHAR(255) NOT NULL,
    config              JSONB NOT NULL, -- Widget-specific settings (filters, display options, etc.)
    
    -- Grid position
    position_x          INTEGER NOT NULL,
    position_y          INTEGER NOT NULL,
    width               INTEGER NOT NULL,
    height              INTEGER NOT NULL,
    
    -- Display order (z-index)
    display_order       INTEGER NOT NULL DEFAULT 0,
    
    -- Timestamps
    created_at          TIMESTAMP NOT NULL DEFAULT NOW(),
    updated_at          TIMESTAMP NOT NULL DEFAULT NOW()
);

-- ===================================================================
-- DOMAIN 9: CONFIGURATION SETTINGS
-- ===================================================================

-- System configuration (key-value settings)
CREATE TABLE configuration_settings (
    id                  BIGSERIAL PRIMARY KEY,
    
    -- Setting identification
    key                 VARCHAR(255) NOT NULL UNIQUE,
    
    -- Setting value
    value               TEXT NOT NULL,
    value_type          VARCHAR(20) NOT NULL DEFAULT 'string', -- string, integer, boolean, json
    
    -- Metadata
    description         TEXT NULL,
    is_sensitive        BOOLEAN NOT NULL DEFAULT false, -- Hide from UI, encrypt in backups
    is_system           BOOLEAN NOT NULL DEFAULT false, -- System settings cannot be deleted
    
    -- Timestamps
    created_at          TIMESTAMP NOT NULL DEFAULT NOW(),
    updated_at          TIMESTAMP NOT NULL DEFAULT NOW(),
    updated_by          BIGINT NULL REFERENCES users(id) ON DELETE SET NULL
);

-- ===================================================================
-- INDEXES
-- ===================================================================

-- Users
CREATE INDEX idx_users_email ON users(email);
CREATE INDEX idx_users_is_active ON users(is_active) WHERE deleted_at IS NULL;
CREATE INDEX idx_users_deleted_at ON users(deleted_at);

-- Sessions
CREATE INDEX idx_sessions_user_id ON sessions(user_id);
CREATE INDEX idx_sessions_token ON sessions(session_token);
CREATE INDEX idx_sessions_expires_at ON sessions(expires_at);

-- Sensors
CREATE INDEX idx_sensors_status ON sensors(status) WHERE deleted_at IS NULL;
CREATE INDEX idx_sensors_last_seen_at ON sensors(last_seen_at);
CREATE INDEX idx_sensors_sensor_type ON sensors(sensor_type);

-- Sensor metadata (JSONB GIN index for containment queries)
CREATE INDEX idx_sensor_metadata_jsonb ON sensor_metadata USING GIN (metadata);

-- Telemetry batches
CREATE INDEX idx_telemetry_batches_sensor_id ON telemetry_batches(sensor_id);
CREATE INDEX idx_telemetry_batches_received_at ON telemetry_batches(received_at);
CREATE INDEX idx_telemetry_batches_sensor_received ON telemetry_batches(sensor_id, received_at);

-- Telemetry events
CREATE INDEX idx_telemetry_events_batch_id ON telemetry_events(batch_id);
CREATE INDEX idx_telemetry_events_sensor_id ON telemetry_events(sensor_id);
CREATE INDEX idx_telemetry_events_event_type ON telemetry_events(event_type);
CREATE INDEX idx_telemetry_events_received_at ON telemetry_events(received_at);
CREATE INDEX idx_telemetry_events_sensor_received ON telemetry_events(sensor_id, received_at);
CREATE INDEX idx_telemetry_events_payload ON telemetry_events USING GIN (payload);

-- Detection signatures
CREATE INDEX idx_detection_signatures_severity ON detection_signatures(severity);
CREATE INDEX idx_detection_signatures_category ON detection_signatures(category);
CREATE INDEX idx_detection_signatures_is_enabled ON detection_signatures(is_enabled);

-- Alerts
CREATE INDEX idx_alerts_sensor_id ON alerts(sensor_id);
CREATE INDEX idx_alerts_signature_id ON alerts(signature_id);
CREATE INDEX idx_alerts_severity ON alerts(severity);
CREATE INDEX idx_alerts_current_state ON alerts(current_state);
CREATE INDEX idx_alerts_assigned_to ON alerts(assigned_to);
CREATE INDEX idx_alerts_detected_at ON alerts(detected_at);
CREATE INDEX idx_alerts_created_at ON alerts(created_at);
CREATE INDEX idx_alerts_sensor_detected ON alerts(sensor_id, detected_at);
CREATE INDEX idx_alerts_context ON alerts USING GIN (context);

-- Alert state transitions
CREATE INDEX idx_alert_state_transitions_alert_id ON alert_state_transitions(alert_id);
CREATE INDEX idx_alert_state_transitions_changed_at ON alert_state_transitions(changed_at);
CREATE INDEX idx_alert_state_transitions_alert_changed ON alert_state_transitions(alert_id, changed_at);

-- Audit logs
CREATE INDEX idx_audit_logs_user_id ON audit_logs(user_id);
CREATE INDEX idx_audit_logs_action ON audit_logs(action);
CREATE INDEX idx_audit_logs_resource_type ON audit_logs(resource_type);
CREATE INDEX idx_audit_logs_created_at ON audit_logs(created_at);
CREATE INDEX idx_audit_logs_user_created ON audit_logs(user_id, created_at);

-- System logs
CREATE INDEX idx_system_logs_level ON system_logs(level);
CREATE INDEX idx_system_logs_component ON system_logs(component);
CREATE INDEX idx_system_logs_created_at ON system_logs(created_at);
CREATE INDEX idx_system_logs_component_created ON system_logs(component, created_at);

-- Dashboard
CREATE INDEX idx_dashboard_layouts_user_id ON dashboard_layouts(user_id);
CREATE INDEX idx_dashboard_widgets_layout_id ON dashboard_widgets(layout_id);

-- Configuration
CREATE INDEX idx_configuration_settings_key ON configuration_settings(key);

-- ===================================================================
-- FUNCTIONS
-- ===================================================================

-- Function to automatically update updated_at timestamp
CREATE OR REPLACE FUNCTION update_updated_at_column()
RETURNS TRIGGER AS $$
BEGIN
    NEW.updated_at = NOW();
    RETURN NEW;
END;
$$ LANGUAGE plpgsql;

-- ===================================================================
-- TRIGGERS
-- ===================================================================

-- Auto-update updated_at for all relevant tables
CREATE TRIGGER update_users_updated_at
    BEFORE UPDATE ON users
    FOR EACH ROW
    EXECUTE FUNCTION update_updated_at_column();

CREATE TRIGGER update_user_credentials_updated_at
    BEFORE UPDATE ON user_credentials
    FOR EACH ROW
    EXECUTE FUNCTION update_updated_at_column();

CREATE TRIGGER update_roles_updated_at
    BEFORE UPDATE ON roles
    FOR EACH ROW
    EXECUTE FUNCTION update_updated_at_column();

CREATE TRIGGER update_sensors_updated_at
    BEFORE UPDATE ON sensors
    FOR EACH ROW
    EXECUTE FUNCTION update_updated_at_column();

CREATE TRIGGER update_sensor_metadata_updated_at
    BEFORE UPDATE ON sensor_metadata
    FOR EACH ROW
    EXECUTE FUNCTION update_updated_at_column();

CREATE TRIGGER update_detection_signatures_updated_at
    BEFORE UPDATE ON detection_signatures
    FOR EACH ROW
    EXECUTE FUNCTION update_updated_at_column();

CREATE TRIGGER update_alerts_updated_at
    BEFORE UPDATE ON alerts
    FOR EACH ROW
    EXECUTE FUNCTION update_updated_at_column();

CREATE TRIGGER update_dashboard_layouts_updated_at
    BEFORE UPDATE ON dashboard_layouts
    FOR EACH ROW
    EXECUTE FUNCTION update_updated_at_column();

CREATE TRIGGER update_dashboard_widgets_updated_at
    BEFORE UPDATE ON dashboard_widgets
    FOR EACH ROW
    EXECUTE FUNCTION update_updated_at_column();

CREATE TRIGGER update_configuration_settings_updated_at
    BEFORE UPDATE ON configuration_settings
    FOR EACH ROW
    EXECUTE FUNCTION update_updated_at_column();

-- ===================================================================
-- SEED DATA (Optional - for development/testing)
-- ===================================================================

-- Insert default roles
INSERT INTO roles (name, description, is_system_role) VALUES
    ('super_admin', 'Full system access', true),
    ('admin', 'Administrative access', true),
    ('analyst', 'Security analyst access', true),
    ('viewer', 'Read-only access', true);

-- Insert default permissions
INSERT INTO permissions (name, resource, action, description) VALUES
    ('users.read', 'users', 'read', 'View users'),
    ('users.write', 'users', 'write', 'Create/update users'),
    ('users.delete', 'users', 'delete', 'Delete users'),
    ('alerts.read', 'alerts', 'read', 'View alerts'),
    ('alerts.write', 'alerts', 'write', 'Create/update alerts'),
    ('alerts.manage', 'alerts', 'manage', 'Assign and resolve alerts'),
    ('sensors.read', 'sensors', 'read', 'View sensors'),
    ('sensors.write', 'sensors', 'write', 'Register/update sensors'),
    ('sensors.delete', 'sensors', 'delete', 'Delete sensors'),
    ('signatures.read', 'signatures', 'read', 'View detection signatures'),
    ('signatures.write', 'signatures', 'write', 'Create/update signatures'),
    ('config.read', 'config', 'read', 'View configuration'),
    ('config.write', 'config', 'write', 'Modify configuration');

-- Assign permissions to roles (example: super_admin gets all permissions)
INSERT INTO role_permissions (role_id, permission_id)
SELECT r.id, p.id
FROM roles r
CROSS JOIN permissions p
WHERE r.name = 'super_admin';

-- Insert default configuration settings
INSERT INTO configuration_settings (key, value, value_type, description, is_system) VALUES
    ('system.name', 'VetraGuard', 'string', 'System name', true),
    ('system.version', '1.0.0', 'string', 'System version', true),
    ('alerts.retention_days', '730', 'integer', 'Alert retention period in days', false),
    ('telemetry.retention_days', '90', 'integer', 'Telemetry retention period in days', false),
    ('session.timeout_minutes', '60', 'integer', 'Session timeout in minutes', false),
    ('alerts.auto_acknowledge', 'false', 'boolean', 'Automatically acknowledge low severity alerts', false);

-- ===================================================================
-- COMMENTS (PostgreSQL schema documentation)
-- ===================================================================

COMMENT ON TABLE users IS 'System users with authentication and profile information';
COMMENT ON TABLE user_credentials IS 'Password hashes and authentication metadata (isolated for security)';
COMMENT ON TABLE sessions IS 'Active user sessions with expiration tracking';
COMMENT ON TABLE roles IS 'User roles for RBAC authorization';
COMMENT ON TABLE permissions IS 'Granular permissions for resource access control';
COMMENT ON TABLE sensors IS 'Registered monitoring sensors (host, network, cloud)';
COMMENT ON TABLE telemetry_batches IS 'Compressed batches of events from sensors (partition by received_at)';
COMMENT ON TABLE telemetry_events IS 'Individual parsed telemetry events (partition by received_at)';
COMMENT ON TABLE detection_signatures IS 'Threat detection rules and signatures';
COMMENT ON TABLE alerts IS 'Security incidents detected by signatures';
COMMENT ON TABLE alert_state_transitions IS 'Immutable audit trail of alert state changes';
COMMENT ON TABLE audit_logs IS 'User action audit trail (partition by created_at)';
COMMENT ON TABLE system_logs IS 'Application logs and diagnostics (partition by created_at)';
COMMENT ON TABLE dashboard_layouts IS 'Saved dashboard configurations per user';
COMMENT ON TABLE dashboard_widgets IS 'Individual widgets within dashboard layouts';
COMMENT ON TABLE configuration_settings IS 'System-wide key-value configuration settings';

-- Global System Configuration table for Super Admin
CREATE TABLE global_config (
    id                  BIGSERIAL PRIMARY KEY,
    key                 VARCHAR(255) NOT NULL UNIQUE,
    value               JSONB NOT NULL,
    description         TEXT NULL,
    updated_by          BIGINT NULL REFERENCES users(id) ON DELETE SET NULL,
    created_at          TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP NOT NULL,
    updated_at          TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP NOT NULL
);

-- Trigger to update updated_at for global_config
CREATE TRIGGER update_global_config_updated_at
    BEFORE UPDATE ON global_config
    FOR EACH ROW
    EXECUTE FUNCTION update_updated_at_column();

COMMENT ON TABLE global_config IS 'Global system policies, limits, and core engine configurations';

-- ===================================================================
-- DOMAIN 11: FALSE POSITIVE PREVENTION — CLIENT EXCLUSIONS
-- ===================================================================

-- Per-client pre-detection filter rules.
-- Loaded by FilterEngine BEFORE the rule engine and ML detector.
-- Eliminates known-benign events before any CPU is spent on them.
--
-- Scoping:
--   client_id = NULL, sensor_id = NULL  → global (all clients, all sensors)
--   client_id = X,    sensor_id = NULL  → applies to all sensors for client X
--   client_id = X,    sensor_id = Y    → single sensor override
--
-- Lifecycle:
--   shadow_until set → observe mode: events pass but are tagged
--   shadow_until expires → enforce mode: events are silently dropped
--   hit_count tracked → analytics: stale rules auto-archived after 90 days
--   revalidate_after reached → ExclusionEnricher re-checks hash with source API

CREATE TABLE client_exclusions (
    id                BIGSERIAL PRIMARY KEY,

    -- Scope
    client_id         BIGINT REFERENCES clients(id) ON DELETE CASCADE,
    sensor_id         BIGINT REFERENCES sensors(id) ON DELETE CASCADE,

    -- Identity
    name              VARCHAR(255) NOT NULL,
    description       TEXT,

    -- Optional scope limiters
    rule_id           VARCHAR(100),
    ml_class          VARCHAR(100),

    -- Match conditions (same DSL as rule_engine.py)
    conditions        JSONB NOT NULL,

    -- Source tracking
    source            VARCHAR(50) NOT NULL DEFAULT 'manual',

    -- Shadow mode
    shadow_until      TIMESTAMP NULL,

    -- Anti-poisoning / Review
    auto_approved     BOOLEAN NOT NULL DEFAULT false,
    review_notes      TEXT,
    reviewed_by       BIGINT REFERENCES users(id) ON DELETE SET NULL,
    reviewed_at       TIMESTAMP NULL,

    -- Analytics
    hit_count         BIGINT NOT NULL DEFAULT 0,
    last_hit_at       TIMESTAMP NULL,
    last_reviewed_at  TIMESTAMP NULL,

    -- Re-validation (auto-enriched only)
    revalidate_after  TIMESTAMP NULL,
    expires_at        TIMESTAMP NULL,

    -- Lifecycle
    is_enabled        BOOLEAN NOT NULL DEFAULT true,
    created_by        BIGINT REFERENCES users(id) ON DELETE SET NULL,
    created_at        TIMESTAMP NOT NULL DEFAULT NOW(),
    updated_at        TIMESTAMP NOT NULL DEFAULT NOW(),

    -- Constraints
    CONSTRAINT ce_source_valid CHECK (
        source IN ('manual', 'from_alert', 'api_circl', 'api_virustotal', 'cross_client')
    ),
    CONSTRAINT ce_name_not_empty CHECK (char_length(trim(name)) > 0),
    CONSTRAINT ce_conditions_not_empty CHECK (conditions != '{}'::jsonb)
);

CREATE INDEX idx_ce_client         ON client_exclusions(client_id);
CREATE INDEX idx_ce_sensor         ON client_exclusions(sensor_id);
CREATE INDEX idx_ce_enabled        ON client_exclusions(is_enabled) WHERE is_enabled = true;
CREATE INDEX idx_ce_source         ON client_exclusions(source);
CREATE INDEX idx_ce_shadow         ON client_exclusions(shadow_until);
CREATE INDEX idx_ce_revalidate     ON client_exclusions(revalidate_after) WHERE revalidate_after IS NOT NULL;
CREATE INDEX idx_ce_conditions     ON client_exclusions USING GIN (conditions);
CREATE INDEX idx_ce_client_enabled ON client_exclusions(client_id, is_enabled) WHERE is_enabled = true;
CREATE INDEX idx_ce_last_hit       ON client_exclusions(last_hit_at) WHERE is_enabled = true;

CREATE OR REPLACE FUNCTION update_client_exclusions_updated_at()
RETURNS TRIGGER AS $$
BEGIN
    NEW.updated_at = NOW();
    RETURN NEW;
END;
$$ LANGUAGE plpgsql;

CREATE TRIGGER trigger_ce_updated_at
    BEFORE UPDATE ON client_exclusions
    FOR EACH ROW
    EXECUTE FUNCTION update_client_exclusions_updated_at();

COMMENT ON TABLE client_exclusions IS
    'Per-client pre-detection filter rules loaded by FilterEngine before '
    'the rule engine and ML detector. Global rules have client_id = NULL '
    '(super_admin only). Supports shadow mode, auto-enrichment, cross-client '
    'pattern promotion, and emergency kill switch via global_config.';

-- ===================================================================
-- END OF SCHEMA
-- ===================================================================
