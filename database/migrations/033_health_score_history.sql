-- Migration: 033_health_score_history
-- Description: Creates table for daily tenant security health scores with RLS policies

-- Ensure role and session function exist (failsafe for local dev)
DO $$
BEGIN
    IF NOT EXISTS (SELECT FROM pg_roles WHERE rolname = 'pulse_app') THEN
        CREATE ROLE pulse_app LOGIN PASSWORD 'changeme-pulse-app';
    END IF;
END $$;

CREATE OR REPLACE FUNCTION current_client_id() RETURNS BIGINT AS $$
BEGIN
    RETURN NULLIF(current_setting('app.current_client_id', true), '')::BIGINT;
EXCEPTION WHEN OTHERS THEN
    RETURN NULL;
END;
$$ LANGUAGE plpgsql STABLE;

-- Table definition
CREATE TABLE IF NOT EXISTS health_score_history (
    id          SERIAL PRIMARY KEY,
    client_id   INTEGER REFERENCES clients(id) ON DELETE CASCADE,
    score       INTEGER NOT NULL CHECK (score >= 0 AND score <= 100),
    pillars     JSONB NOT NULL,
    recorded_at TIMESTAMP WITH TIME ZONE DEFAULT NOW()
);

-- Indexes for performance
CREATE INDEX IF NOT EXISTS idx_health_score_history_client ON health_score_history(client_id);
CREATE INDEX IF NOT EXISTS idx_health_score_history_recorded ON health_score_history(recorded_at DESC);

-- Enable RLS
ALTER TABLE health_score_history ENABLE ROW LEVEL SECURITY;
ALTER TABLE health_score_history FORCE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS tenant_isolation ON health_score_history;
DROP POLICY IF EXISTS superadmin_bypass ON health_score_history;

CREATE POLICY tenant_isolation ON health_score_history
    USING (client_id = current_client_id());

CREATE POLICY superadmin_bypass ON health_score_history
    USING (current_client_id() IS NULL);

-- Grant privileges to application role
GRANT SELECT, INSERT, UPDATE, DELETE ON health_score_history TO pulse_app;
