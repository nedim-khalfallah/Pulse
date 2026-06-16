-- ===================================================================
-- VetraGuard IDS/IPS - Add exclusion_shadow_candidate to Alerts
-- ===================================================================

ALTER TABLE alerts ADD COLUMN IF NOT EXISTS exclusion_shadow_candidate JSONB NULL;
