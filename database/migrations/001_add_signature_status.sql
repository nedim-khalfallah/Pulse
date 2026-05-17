-- =============================================================================
-- Migration 001: Add Sigma Rule Review Workflow to detection_signatures
-- =============================================================================
-- This migration is BACKWARD COMPATIBLE:
--   * Existing manually-created rules get review_status = 'approved' by DEFAULT
--     and are not affected.
--   * Rules synced by the Sigma sync service arrive as review_status = 'pending'.
--   * ALTER TABLE ADD COLUMN with a DEFAULT is non-locking on PostgreSQL 11+.
-- =============================================================================

BEGIN;

-- 1. Create the review status enum type
CREATE TYPE signature_review_status AS ENUM ('pending', 'approved', 'rejected');

-- 2. Add review workflow columns
ALTER TABLE detection_signatures
    ADD COLUMN IF NOT EXISTS review_status  signature_review_status NOT NULL DEFAULT 'approved',
    ADD COLUMN IF NOT EXISTS sigma_id       VARCHAR(255)            NULL,
    ADD COLUMN IF NOT EXISTS sigma_source   TEXT                    NULL,
    ADD COLUMN IF NOT EXISTS reviewed_by    BIGINT                  NULL
        REFERENCES users(id) ON DELETE SET NULL DEFERRABLE INITIALLY DEFERRED,
    ADD COLUMN IF NOT EXISTS reviewed_at    TIMESTAMP               NULL;

-- 3. Indexes for query performance
CREATE INDEX IF NOT EXISTS idx_signatures_review_status
    ON detection_signatures(review_status);

CREATE UNIQUE INDEX IF NOT EXISTS idx_signatures_sigma_id
    ON detection_signatures(sigma_id)
    WHERE sigma_id IS NOT NULL;

-- 4. Column documentation
COMMENT ON COLUMN detection_signatures.review_status IS
    'Workflow state: pending=awaiting Super Admin review, approved=active, rejected=disabled';
COMMENT ON COLUMN detection_signatures.sigma_id IS
    'SigmaHQ rule UUID — used to deduplicate on re-sync';
COMMENT ON COLUMN detection_signatures.sigma_source IS
    'Source repository, e.g. SigmaHQ/sigma';
COMMENT ON COLUMN detection_signatures.reviewed_by IS
    'User ID of the Super Admin who approved or rejected the rule';
COMMENT ON COLUMN detection_signatures.reviewed_at IS
    'Timestamp when the rule was approved or rejected';

COMMIT;
