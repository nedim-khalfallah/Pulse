-- ===================================================================
-- VetraGuard IDS/IPS - Add Dashboard Read Only Column
-- ===================================================================

ALTER TABLE clients ADD COLUMN IF NOT EXISTS dashboard_read_only BOOLEAN DEFAULT FALSE;
