-- Migration: Phase 0 — Pulse Agent Backend Foundation
-- Run these statements in order against the VetraGuard/Pulse PostgreSQL database.

-- ─────────────────────────────────────────────────────────────────────────────
-- T0.1 — provision_tokens table
-- ─────────────────────────────────────────────────────────────────────────────
-- Stores hashed provision tokens. Plaintext is NEVER stored.
-- Token is single-use (used_at transitions from NULL → timestamp on first use).
-- Expires 48 hours after creation.

CREATE TABLE IF NOT EXISTS provision_tokens (
    id           UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    token_hash   VARCHAR(64) NOT NULL UNIQUE,   -- SHA-256 hex digest of plaintext token
    client_id    BIGINT      NOT NULL REFERENCES clients(id) ON DELETE CASCADE,
    created_at   TIMESTAMP   NOT NULL DEFAULT NOW(),
    expires_at   TIMESTAMP   NOT NULL,          -- created_at + 48 hours
    used_at      TIMESTAMP,                     -- NULL = unused
    used_by_agent_id UUID                       -- NULL = unused
);

CREATE INDEX IF NOT EXISTS idx_provision_tokens_client_id ON provision_tokens(client_id);
CREATE INDEX IF NOT EXISTS idx_provision_tokens_expires_at ON provision_tokens(expires_at)
    WHERE used_at IS NULL;  -- only index unused tokens for fast expiry sweeps

-- ─────────────────────────────────────────────────────────────────────────────
-- T0.2 — agent_version column on sensors table
-- ─────────────────────────────────────────────────────────────────────────────
-- Tracks the version string of the running Pulse agent binary.
-- Updated on every MQTT heartbeat (vetraguard/agents/+/heartbeat).

ALTER TABLE sensors
    ADD COLUMN IF NOT EXISTS agent_version VARCHAR(20);

-- ─────────────────────────────────────────────────────────────────────────────
-- T0.5 — agent_version_config table (one row, id = 'current')
-- ─────────────────────────────────────────────────────────────────────────────
-- Holds the latest published agent binary metadata for update-check comparisons.

CREATE TABLE IF NOT EXISTS agent_version_config (
    id            VARCHAR(32)  PRIMARY KEY,           -- always 'current'
    latest_version VARCHAR(20) NOT NULL,              -- semver e.g. '1.0.0'
    storage_path  TEXT         NOT NULL,              -- internal S3/storage key
    checksum      VARCHAR(80)  NOT NULL,              -- 'sha256:<hex>'
    updated_at    TIMESTAMP    NOT NULL DEFAULT NOW()
);

-- Seed the initial row so update-check never returns 404
INSERT INTO agent_version_config (id, latest_version, storage_path, checksum)
VALUES (
    'current',
    '1.0.0',
    'releases/pulse-agent/1.0.0/PulseSetup.zip',
    'sha256:0000000000000000000000000000000000000000000000000000000000000000'
)
ON CONFLICT (id) DO NOTHING;
