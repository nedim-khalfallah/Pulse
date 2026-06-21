-- ================================================================
-- Migration 030: Per-client ML thresholds
-- ================================================================
BEGIN;

ALTER TABLE global_config
    ADD COLUMN IF NOT EXISTS client_id BIGINT
        NULL REFERENCES clients(id) ON DELETE CASCADE;

-- Drop old unique key constraint and index
ALTER TABLE global_config DROP CONSTRAINT IF EXISTS global_config_key_key;
DROP INDEX IF EXISTS idx_global_config_key;

-- Re-scope uniqueness to (key, client_id) — NULL client = system-wide default
CREATE UNIQUE INDEX IF NOT EXISTS idx_global_config_key_client
    ON global_config(key, COALESCE(client_id, -1));

COMMENT ON COLUMN global_config.client_id IS
    'NULL = system-wide. Non-null = per-client override for this key.';

COMMIT;
