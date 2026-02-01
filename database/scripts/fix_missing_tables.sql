-- Create missing custom types first
DO $$ BEGIN
    CREATE TYPE alert_severity AS ENUM ('low', 'medium', 'high', 'critical');
EXCEPTION
    WHEN duplicate_object THEN null;
END $$;

DO $$ BEGIN
    CREATE TYPE alert_state AS ENUM ('new', 'acknowledged', 'investigating', 'resolved', 'false_positive', 'suppressed');
EXCEPTION
    WHEN duplicate_object THEN null;
END $$;

DO $$ BEGIN
    CREATE TYPE log_level AS ENUM ('debug', 'info', 'notice', 'warning', 'error', 'critical', 'alert', 'emergency');
EXCEPTION
    WHEN duplicate_object THEN null;
END $$;

-- Now create the missing tables
CREATE TABLE IF NOT EXISTS detection_signatures (
    id                  BIGSERIAL PRIMARY KEY,
    signature_name      VARCHAR(255) NOT NULL UNIQUE,
    signature_version   VARCHAR(20) NOT NULL,
    severity            alert_severity NOT NULL,
    category            VARCHAR(100) NOT NULL,
    rule_definition     TEXT NOT NULL,
    rule_format         VARCHAR(20) NOT NULL DEFAULT 'yaml',
    description         TEXT NULL,
    mitre_attack_ids    TEXT[] NULL,
    references          TEXT[] NULL,
    is_enabled          BOOLEAN NOT NULL DEFAULT true,
    created_at          TIMESTAMP NOT NULL DEFAULT NOW(),
    updated_at          TIMESTAMP NOT NULL DEFAULT NOW(),
    created_by          BIGINT NULL,
    updated_by          BIGINT NULL
);

CREATE TABLE IF NOT EXISTS alerts (
    id                  BIGSERIAL PRIMARY KEY,
    sensor_id           BIGINT NOT NULL,
    signature_id        BIGINT NULL,
    severity            alert_severity NOT NULL,
    current_state       alert_state NOT NULL DEFAULT 'new',
    title               VARCHAR(500) NOT NULL,
    description         TEXT NULL,
    context             JSONB NULL,
    assigned_to         BIGINT NULL,
    assigned_at         TIMESTAMP NULL,
    resolution_notes    TEXT NULL,
    resolved_at         TIMESTAMP NULL,
    resolved_by         BIGINT NULL,
    detected_at         TIMESTAMP NOT NULL,
    created_at          TIMESTAMP NOT NULL DEFAULT NOW(),
    updated_at          TIMESTAMP NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS alert_state_transitions (
    id                  BIGSERIAL PRIMARY KEY,
    alert_id            BIGINT NOT NULL,
    from_state          alert_state NULL,
    to_state            alert_state NOT NULL,
    changed_by          BIGINT NULL,
    change_reason       TEXT NULL,
    changed_at          TIMESTAMP NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS telemetry_batches (
    id                  BIGSERIAL PRIMARY KEY,
    sensor_id           BIGINT NOT NULL,
    batch_sequence      BIGINT NOT NULL,
    event_count         INTEGER NOT NULL,
    compression_type    VARCHAR(20) NOT NULL DEFAULT 'zstd',
    compressed_size     INTEGER NOT NULL,
    uncompressed_size   INTEGER NOT NULL,
    received_at         TIMESTAMP NOT NULL DEFAULT NOW(),
    created_at          TIMESTAMP NOT NULL DEFAULT NOW(),
    CONSTRAINT telemetry_batches_sensor_sequence_unique UNIQUE (sensor_id, batch_sequence)
);

CREATE TABLE IF NOT EXISTS telemetry_events (
    id                  BIGSERIAL PRIMARY KEY,
    batch_id            BIGINT NOT NULL,
    sensor_id           BIGINT NOT NULL,
    event_type          VARCHAR(50) NOT NULL,
    payload             JSONB NOT NULL,
    event_timestamp     TIMESTAMP NOT NULL,
    received_at         TIMESTAMP NOT NULL DEFAULT NOW(),
    created_at          TIMESTAMP NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS audit_logs (
    id                  BIGSERIAL PRIMARY KEY,
    user_id             BIGINT NULL,
    username            VARCHAR(255) NOT NULL,
    action              VARCHAR(100) NOT NULL,
    resource_type       VARCHAR(50) NULL,
    resource_id         BIGINT NULL,
    ip_address          INET NULL,
    user_agent          TEXT NULL,
    changes             JSONB NULL,
    success             BOOLEAN NOT NULL DEFAULT true,
    error_message       TEXT NULL,
    created_at          TIMESTAMP NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS system_logs (
    id                  BIGSERIAL PRIMARY KEY,
    level               log_level NOT NULL,
    component           VARCHAR(100) NOT NULL,
    message             TEXT NOT NULL,
    context             JSONB NULL,
    stack_trace         TEXT NULL,
    error_code          VARCHAR(50) NULL,
    created_at          TIMESTAMP NOT NULL DEFAULT NOW()
);

-- Create indexes
CREATE INDEX IF NOT EXISTS idx_alerts_sensor_id ON alerts(sensor_id);
CREATE INDEX IF NOT EXISTS idx_alerts_severity ON alerts(severity);
CREATE INDEX IF NOT EXISTS idx_alerts_current_state ON alerts(current_state);
CREATE INDEX IF NOT EXISTS idx_telemetry_events_sensor_id ON telemetry_events(sensor_id);
CREATE INDEX IF NOT EXISTS idx_telemetry_events_event_type ON telemetry_events(event_type);
