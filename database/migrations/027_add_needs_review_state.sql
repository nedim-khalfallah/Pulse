-- ================================================================
-- Migration 027: Add 'needs_review' to alert_state enum
-- ================================================================
-- PostgreSQL cannot remove enum values — addition only.
-- 'needs_review' sits between 'new' (confirmed threat) and
-- 'suppressed' (noise). It captures ML-only, moderate-confidence
-- alerts (0.55–0.79) and high-confidence alerts with no secondary
-- corroboration. Analysts triage these in a separate queue.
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
