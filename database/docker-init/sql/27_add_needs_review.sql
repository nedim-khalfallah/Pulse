-- ================================================================
-- Migration 027: Add 'needs_review' to alert_state enum
-- ================================================================
BEGIN;

ALTER TYPE alert_state
    ADD VALUE IF NOT EXISTS 'needs_review' AFTER 'acknowledged';

COMMENT ON TYPE alert_state IS
  'Alert state machine:
   new            — high confidence + secondary evidence corroboration
   needs_review   — ML-only, 0.55–0.79 confidence OR unconfirmed high-conf
   acknowledged   — analyst aware, not yet investigating
   investigating  — active investigation in progress
   resolved       — threat mitigated / remediated
   false_positive — determined benign (feeds active learning pipeline)
   suppressed     — below 0.55 confidence threshold (stored, hidden in UI)';

COMMIT;
