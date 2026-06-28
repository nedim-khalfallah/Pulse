-- Migration: 032_agent_config_overrides
-- Adds configuration overrides and proposed configurations for policy tuning

ALTER TABLE sensors
    ADD COLUMN IF NOT EXISTS config_overrides JSONB NOT NULL DEFAULT '{}',
    ADD COLUMN IF NOT EXISTS proposed_config JSONB NULL;
