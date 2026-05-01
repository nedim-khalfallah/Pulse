-- =====================================================
-- Migration: Add Integrations Tables
-- Description: Tables for managing external integrations (webhooks, Slack, Teams, PagerDuty)
-- =====================================================

-- Integration types enum
DO $$ BEGIN
    CREATE TYPE integration_type AS ENUM (
        'webhook',
        'slack',
        'microsoft_teams', 
        'pagerduty',
        'email'
    );
EXCEPTION
    WHEN duplicate_object THEN null;
END $$;

-- Integration status
DO $$ BEGIN
    CREATE TYPE integration_status AS ENUM (
        'active',
        'inactive',
        'error'
    );
EXCEPTION
    WHEN duplicate_object THEN null;
END $$;

-- Integrations table
CREATE TABLE IF NOT EXISTS integrations (
    id                  BIGSERIAL PRIMARY KEY,
    
    -- Identification
    name                VARCHAR(255) NOT NULL,
    description         TEXT NULL,
    type                integration_type NOT NULL,
    
    -- Configuration (type-specific settings)
    config              JSONB NOT NULL,
    
    -- Filtering (which events to send)
    event_filters       JSONB NULL,
    
    -- Status
    status              integration_status NOT NULL DEFAULT 'active',
    is_enabled          BOOLEAN NOT NULL DEFAULT true,
    
    -- Health metrics
    last_triggered_at   TIMESTAMP NULL,
    last_success_at     TIMESTAMP NULL,
    last_error_at       TIMESTAMP NULL,
    last_error_message  TEXT NULL,
    success_count       BIGINT NOT NULL DEFAULT 0,
    failure_count       BIGINT NOT NULL DEFAULT 0,
    
    -- Timestamps
    created_at          TIMESTAMP NOT NULL DEFAULT NOW(),
    updated_at          TIMESTAMP NOT NULL DEFAULT NOW(),
    created_by          BIGINT NULL REFERENCES users(id) ON DELETE SET NULL
);

-- Integration delivery log (audit trail)
CREATE TABLE IF NOT EXISTS integration_deliveries (
    id                  BIGSERIAL PRIMARY KEY,
    integration_id      BIGINT NOT NULL REFERENCES integrations(id) ON DELETE CASCADE,
    
    -- Trigger details
    alert_id            BIGINT NULL REFERENCES alerts(id) ON DELETE SET NULL,
    event_type          VARCHAR(50) NOT NULL,
    
    -- Delivery status
    success             BOOLEAN NOT NULL,
    status_code         INTEGER NULL,
    response_body       TEXT NULL,
    error_message       TEXT NULL,
    
    -- Payload sent
    payload             JSONB NOT NULL,
    
    -- Timing
    delivered_at        TIMESTAMP NOT NULL DEFAULT NOW(),
    response_duration_ms INTEGER NULL
);

-- Indexes
CREATE INDEX IF NOT EXISTS idx_integrations_type ON integrations(type);
CREATE INDEX IF NOT EXISTS idx_integrations_status ON integrations(status) WHERE is_enabled = true;
CREATE INDEX IF NOT EXISTS idx_integrations_created_at ON integrations(created_at);
CREATE INDEX IF NOT EXISTS idx_integration_deliveries_integration_id ON integration_deliveries(integration_id);
CREATE INDEX IF NOT EXISTS idx_integration_deliveries_delivered_at ON integration_deliveries(delivered_at);
CREATE INDEX IF NOT EXISTS idx_integration_deliveries_alert_id ON integration_deliveries(alert_id);

-- Trigger for updated_at
CREATE TRIGGER update_integrations_updated_at
    BEFORE UPDATE ON integrations
    FOR EACH ROW
    EXECUTE FUNCTION update_updated_at_column();

-- Comments
COMMENT ON TABLE integrations IS 'External notification integrations (Slack, Teams, PagerDuty, webhooks)';
COMMENT ON TABLE integration_deliveries IS 'Audit trail of integration notification deliveries';
COMMENT ON COLUMN integrations.config IS 'Type-specific configuration (webhook URL, API keys, etc.)';
COMMENT ON COLUMN integrations.event_filters IS 'Optional filters for which events trigger this integration';
