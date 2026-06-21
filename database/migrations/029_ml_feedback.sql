-- ================================================================
-- Migration 029: ML analyst feedback table (active learning)
-- ================================================================
-- Every analyst verdict on a needs_review alert is stored here.
-- Monthly retrain script reads this table to fine-tune both models.
-- ================================================================
BEGIN;

CREATE TABLE IF NOT EXISTS ml_feedback (
    id                  BIGSERIAL PRIMARY KEY,
    alert_id            BIGINT NOT NULL REFERENCES alerts(id) ON DELETE CASCADE,
    client_id           BIGINT NOT NULL REFERENCES clients(id) ON DELETE CASCADE,
    sensor_id           BIGINT NOT NULL REFERENCES sensors(id) ON DELETE CASCADE,

    -- Analyst verdict
    analyst_label       VARCHAR(30) NOT NULL
                        CHECK (analyst_label IN ('true_positive','false_positive','uncertain')),
    analyst_id          BIGINT NULL REFERENCES users(id) ON DELETE SET NULL,
    analyst_notes       TEXT NULL,

    -- ML context at time of alert (snapshot for offline retraining)
    ml_pipeline         VARCHAR(20) NOT NULL CHECK (ml_pipeline IN ('network','host')),
    ml_class            VARCHAR(50) NOT NULL,
    ml_confidence       FLOAT       NOT NULL,
    ml_probabilities    JSONB NULL,
    endpoint_profile    VARCHAR(50) NULL,
    feature_vector      JSONB NULL,   -- stored for retraining scripts

    created_at          TIMESTAMP NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_ml_feedback_client ON ml_feedback(client_id);
CREATE INDEX IF NOT EXISTS idx_ml_feedback_label  ON ml_feedback(analyst_label, ml_pipeline);
CREATE INDEX IF NOT EXISTS idx_ml_feedback_date   ON ml_feedback(created_at DESC);

COMMENT ON TABLE ml_feedback IS
    'Analyst-labeled alert verdicts for active learning. Read by monthly_retrain.py.';

COMMIT;
