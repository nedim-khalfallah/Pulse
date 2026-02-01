-- ===================================================================
-- Add Missing Tables to VetraGuard Database
-- ===================================================================
-- This script adds the tables that failed to create initially

-- Detection signatures (threat detection rules)
CREATE TABLE IF NOT EXISTS detection_signatures (
    id                  BIGSERIAL PRIMARY KEY,
    
    -- Signature identification
    signature_name      VARCHAR(255) NOT NULL UNIQUE,
    signature_version   VARCHAR(20) NOT NULL,
    
    -- Classification
    severity            alert_severity NOT NULL,
    category            VARCHAR(100) NOT NULL,
    
    -- Detection logic
    rule_definition     TEXT NOT NULL,
    rule_format         VARCHAR(20) NOT NULL DEFAULT 'yaml',
    
    -- Metadata
    description         TEXT NULL,
    mitre_attack_ids    TEXT[] NULL,
    references          TEXT[] NULL,
    
    -- Status
    is_enabled          BOOLEAN NOT NULL DEFAULT true,
    
    -- Timestamps
    created_at          TIMESTAMP NOT NULL DEFAULT NOW(),
    updated_at          TIMESTAMP NOT NULL DEFAULT NOW(),
    
    -- Authorship
    created_by          BIGINT NULL REFERENCES users(id) ON DELETE SET NULL,
    updated_by          BIGINT NULL REFERENCES users(id) ON DELETE SET NULL
);

-- Alerts (security incidents)
CREATE TABLE IF NOT EXISTS alerts (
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
    
    -- Contextual data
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
CREATE TABLE IF NOT EXISTS alert_state_transitions (
    id                  BIGSERIAL PRIMARY KEY,
    alert_id            BIGINT NOT NULL REFERENCES alerts(id) ON DELETE CASCADE,
    
    -- State change
    from_state          alert_state NULL,
    to_state            alert_state NOT NULL,
    
    -- Change metadata
    changed_by          BIGINT NULL REFERENCES users(id) ON DELETE SET NULL,
    change_reason       TEXT NULL,
    
    -- Timestamp
    changed_at          TIMESTAMP NOT NULL DEFAULT NOW()
);

-- Telemetry batches (non-partitioned version for simplicity)
CREATE TABLE IF NOT EXISTS telemetry_batches (
    id                  BIGSERIAL PRIMARY KEY,
    sensor_id           BIGINT NOT NULL REFERENCES sensors(id) ON DELETE CASCADE,
    
    -- Batch metadata
    batch_sequence      BIGINT NOT NULL,
    event_count         INTEGER NOT NULL,
    
    -- Compression info
    compression_type    VARCHAR(20) NOT NULL DEFAULT 'zstd',
    compressed_size     INTEGER NOT NULL,
    uncompressed_size   INTEGER NOT NULL,
    
    -- Timestamps
    received_at         TIMESTAMP NOT NULL DEFAULT NOW(),
    created_at          TIMESTAMP NOT NULL DEFAULT NOW(),
    
    -- Composite unique constraint
    CONSTRAINT telemetry_batches_sensor_sequence_unique UNIQUE (sensor_id, batch_sequence)
);

-- Telemetry events (non-partitioned version for simplicity)
CREATE TABLE IF NOT EXISTS telemetry_events (
    id                  BIGSERIAL PRIMARY KEY,
    batch_id            BIGINT NOT NULL REFERENCES telemetry_batches(id) ON DELETE CASCADE,
    sensor_id           BIGINT NOT NULL REFERENCES sensors(id) ON DELETE CASCADE,
    
    -- Event classification
    event_type          VARCHAR(50) NOT NULL,
    
    -- Event payload
    payload             JSONB NOT NULL,
    
    -- Timestamps
    event_timestamp     TIMESTAMP NOT NULL,
    received_at         TIMESTAMP NOT NULL DEFAULT NOW(),
    created_at          TIMESTAMP NOT NULL DEFAULT NOW()
);

-- Audit logs (non-partitioned version for simplicity)
CREATE TABLE IF NOT EXISTS audit_logs (
    id                  BIGSERIAL PRIMARY KEY,
    
    -- Actor
    user_id             BIGINT NULL REFERENCES users(id) ON DELETE SET NULL,
    username            VARCHAR(255) NOT NULL,
    
    -- Action
    action              VARCHAR(100) NOT NULL,
    resource_type       VARCHAR(50) NULL,
    resource_id         BIGINT NULL,
    
    -- Request metadata
    ip_address          INET NULL,
    user_agent          TEXT NULL,
    
    -- Change details
    changes             JSONB NULL,
    
    -- Result
    success             BOOLEAN NOT NULL DEFAULT true,
    error_message       TEXT NULL,
    
    -- Timestamp
    created_at          TIMESTAMP NOT NULL DEFAULT NOW()
);

-- System logs (non-partitioned version for simplicity)
CREATE TABLE IF NOT EXISTS system_logs (
    id                  BIGSERIAL PRIMARY KEY,
    
    -- Log classification
    level               log_level NOT NULL,
    component           VARCHAR(100) NOT NULL,
    
    -- Log message
    message             TEXT NOT NULL,
    
    -- Contextual data
    context             JSONB NULL,
    
    -- Error tracking
    stack_trace         TEXT NULL,
    error_code          VARCHAR(50) NULL,
    
    -- Timestamp
    created_at          TIMESTAMP NOT NULL DEFAULT NOW()
);

-- Create indexes for the new tables
CREATE INDEX IF NOT EXISTS idx_detection_signatures_severity ON detection_signatures(severity);
CREATE INDEX IF NOT EXISTS idx_detection_signatures_category ON detection_signatures(category);
CREATE INDEX IF NOT EXISTS idx_detection_signatures_is_enabled ON detection_signatures(is_enabled);

CREATE INDEX IF NOT EXISTS idx_alerts_sensor_id ON alerts(sensor_id);
CREATE INDEX IF NOT EXISTS idx_alerts_signature_id ON alerts(signature_id);
CREATE INDEX IF NOT EXISTS idx_alerts_severity ON alerts(severity);
CREATE INDEX IF NOT EXISTS idx_alerts_current_state ON alerts(current_state);
CREATE INDEX IF NOT EXISTS idx_alerts_assigned_to ON alerts(assigned_to);
CREATE INDEX IF NOT EXISTS idx_alerts_detected_at ON alerts(detected_at);
CREATE INDEX IF NOT EXISTS idx_alerts_created_at ON alerts(created_at);
CREATE INDEX IF NOT EXISTS idx_alerts_sensor_detected ON alerts(sensor_id, detected_at);
CREATE INDEX IF NOT EXISTS idx_alerts_context ON alerts USING GIN (context);

CREATE INDEX IF NOT EXISTS idx_alert_state_transitions_alert_id ON alert_state_transitions(alert_id);
CREATE INDEX IF NOT EXISTS idx_alert_state_transitions_changed_at ON alert_state_transitions(changed_at);
CREATE INDEX IF NOT EXISTS idx_alert_state_transitions_alert_changed ON alert_state_transitions(alert_id, changed_at);

CREATE INDEX IF NOT EXISTS idx_telemetry_batches_sensor_id ON telemetry_batches(sensor_id);
CREATE INDEX IF NOT EXISTS idx_telemetry_batches_received_at ON telemetry_batches(received_at);
CREATE INDEX IF NOT EXISTS idx_telemetry_batches_sensor_received ON telemetry_batches(sensor_id, received_at);

CREATE INDEX IF NOT EXISTS idx_telemetry_events_batch_id ON telemetry_events(batch_id);
CREATE INDEX IF NOT EXISTS idx_telemetry_events_sensor_id ON telemetry_events(sensor_id);
CREATE INDEX IF NOT EXISTS idx_telemetry_events_event_type ON telemetry_events(event_type);
CREATE INDEX IF NOT EXISTS idx_telemetry_events_received_at ON telemetry_events(received_at);
CREATE INDEX IF NOT EXISTS idx_telemetry_events_sensor_received ON telemetry_events(sensor_id, received_at);
CREATE INDEX IF NOT EXISTS idx_telemetry_events_payload ON telemetry_events USING GIN (payload);

CREATE INDEX IF NOT EXISTS idx_audit_logs_user_id ON audit_logs(user_id);
CREATE INDEX IF NOT EXISTS idx_audit_logs_action ON audit_logs(action);
CREATE INDEX IF NOT EXISTS idx_audit_logs_resource_type ON audit_logs(resource_type);
CREATE INDEX IF NOT EXISTS idx_audit_logs_created_at ON audit_logs(created_at);
CREATE INDEX IF NOT EXISTS idx_audit_logs_user_created ON audit_logs(user_id, created_at);

CREATE INDEX IF NOT EXISTS idx_system_logs_level ON system_logs(level);
CREATE INDEX IF NOT EXISTS idx_system_logs_component ON system_logs(component);
CREATE INDEX IF NOT EXISTS idx_system_logs_created_at ON system_logs(created_at);
CREATE INDEX IF NOT EXISTS idx_system_logs_component_created ON system_logs(component, created_at);

-- Add triggers for updated_at
CREATE TRIGGER IF NOT EXISTS update_detection_signatures_updated_at
    BEFORE UPDATE ON detection_signatures
    FOR EACH ROW
    EXECUTE FUNCTION update_updated_at_column();

CREATE TRIGGER IF NOT EXISTS update_alerts_updated_at
    BEFORE UPDATE ON alerts
    FOR EACH ROW
    EXECUTE FUNCTION update_updated_at_column();

-- Add comments
COMMENT ON TABLE detection_signatures IS 'Threat detection rules and signatures';
COMMENT ON TABLE alerts IS 'Security incidents detected by signatures';
COMMENT ON TABLE alert_state_transitions IS 'Immutable audit trail of alert state changes';
COMMENT ON TABLE telemetry_batches IS 'Compressed batches of events from sensors';
COMMENT ON TABLE telemetry_events IS 'Individual parsed telemetry events';
COMMENT ON TABLE audit_logs IS 'User action audit trail';
COMMENT ON TABLE system_logs IS 'Application logs and diagnostics';
