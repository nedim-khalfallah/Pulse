-- ─────────────────────────────────────────────────────────────────────────────
-- Migration: Add release notes and mandatory flag to agent_version_config
-- Run: docker exec vetraguard-db-1 psql -U postgres -d vetraguard -f /tmp/002_agent_version_release_notes.sql
-- ─────────────────────────────────────────────────────────────────────────────

ALTER TABLE agent_version_config
    ADD COLUMN IF NOT EXISTS release_notes TEXT,
    ADD COLUMN IF NOT EXISTS is_mandatory   BOOLEAN NOT NULL DEFAULT FALSE,
    ADD COLUMN IF NOT EXISTS min_version    VARCHAR(20);

COMMENT ON COLUMN agent_version_config.release_notes IS
    'Human-readable changelog shown in the dashboard UPDATE badge tooltip.';

COMMENT ON COLUMN agent_version_config.is_mandatory IS
    'If true, agents below min_version must update immediately regardless of plan version caps.';

COMMENT ON COLUMN agent_version_config.min_version IS
    'Minimum allowed agent version. Agents below this are forced to update even if is_mandatory=false.';
