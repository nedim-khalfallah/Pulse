-- ===================================================================
-- VetraGuard IDS/IPS - Suppressed Events Audit Table Migration
-- ===================================================================

CREATE TABLE IF NOT EXISTS suppressed_events (
    id           BIGSERIAL,
    exclusion_id BIGINT REFERENCES client_exclusions(id) ON DELETE SET NULL,
    client_id    BIGINT REFERENCES clients(id) ON DELETE CASCADE,
    sensor_id    BIGINT REFERENCES sensors(id) ON DELETE CASCADE,
    event_type   VARCHAR(100),
    event_payload JSONB NOT NULL,
    suppressed_at TIMESTAMP WITH TIME ZONE DEFAULT NOW() NOT NULL,
    PRIMARY KEY (id, suppressed_at)
) PARTITION BY RANGE (suppressed_at);

-- Create DEFAULT partition to hold all events
CREATE TABLE IF NOT EXISTS suppressed_events_default PARTITION OF suppressed_events DEFAULT;

-- GIN index on event_payload for faster queries
CREATE INDEX IF NOT EXISTS idx_suppressed_events_payload ON suppressed_events USING gin (event_payload);

-- Index on exclusion_id and timestamp for targeted queries and replay
CREATE INDEX IF NOT EXISTS idx_suppressed_events_excl_date ON suppressed_events (exclusion_id, suppressed_at);
