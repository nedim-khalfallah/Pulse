-- Migration: Add Global Configuration Table
-- Description: Creates table for storing system-wide configuration settings

-- Create global_config table
CREATE TABLE IF NOT EXISTS global_config (
    id BIGSERIAL PRIMARY KEY,
    key VARCHAR(255) UNIQUE NOT NULL,
    value JSONB NOT NULL,
    description TEXT,
    updated_by BIGINT,
    created_at TIMESTAMP DEFAULT NOW(),
    updated_at TIMESTAMP DEFAULT NOW()
);

-- Create index on key for faster lookups
CREATE INDEX IF NOT EXISTS idx_global_config_key ON global_config(key);

-- Insert default system configuration
INSERT INTO global_config (key, value, description)
VALUES (
    'system_config',
    '{
        "detection": {
            "sensitivity": "medium",
            "autoBlock": true,
            "blockDuration": 3600,
            "minConfidence": 85
        },
        "retention": {
            "alertsDays": 90,
            "telemetryDays": 30,
            "logsDays": 180
        },
        "system": {
            "logLevel": "info",
            "maxBatchSize": 1000,
            "apiRateLimit": 100
        },
        "notifications": {
            "emailEnabled": true,
            "webhookEnabled": false,
            "slackEnabled": false
        }
    }'::jsonb,
    'Global system configuration'
)
ON CONFLICT (key) DO NOTHING;

-- Add updated_at trigger
CREATE OR REPLACE FUNCTION update_global_config_updated_at()
RETURNS TRIGGER AS $$
BEGIN
    NEW.updated_at = NOW();
    RETURN NEW;
END;
$$ LANGUAGE plpgsql;

CREATE TRIGGER trigger_update_global_config_updated_at
    BEFORE UPDATE ON global_config
    FOR EACH ROW
    EXECUTE FUNCTION update_global_config_updated_at();
