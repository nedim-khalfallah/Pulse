-- ===================================================================
-- VetraGuard IDS/IPS - Sensor Integration Enhancements
-- ===================================================================
-- Version: 3.0
-- Description: Add client telemetry settings and sensor performance indexes
-- ===================================================================

-- ===================================================================
-- STEP 1: ADD TELEMETRY STORAGE SETTINGS TO CLIENTS TABLE
-- ===================================================================

ALTER TABLE clients 
ADD COLUMN IF NOT EXISTS store_telemetry_events BOOLEAN DEFAULT false,
ADD COLUMN IF NOT EXISTS telemetry_retention_days INTEGER DEFAULT 30,
ADD COLUMN IF NOT EXISTS api_key VARCHAR(255) NULL UNIQUE;

-- Create index for API key lookups
CREATE INDEX IF NOT EXISTS idx_clients_api_key ON clients(api_key) WHERE api_key IS NOT NULL;

COMMENT ON COLUMN clients.store_telemetry_events IS 'Enable full telemetry event storage for this client';
COMMENT ON COLUMN clients.telemetry_retention_days IS 'Number of days to retain telemetry events';
COMMENT ON COLUMN clients.api_key IS 'API key for sensor auto-registration';

-- ===================================================================
-- STEP 2: UPDATE DEFAULT CLIENT TO ENABLE TELEMETRY STORAGE
-- ===================================================================

UPDATE clients 
SET store_telemetry_events = true,
    telemetry_retention_days = 90
WHERE slug = 'primary';

-- ===================================================================
-- STEP 3: ADD PERFORMANCE INDEXES FOR SENSOR LOOKUPS
-- ===================================================================

-- Index for sensor lookup by serial_number (used by detection engine)
CREATE INDEX IF NOT EXISTS idx_sensors_serial_client 
ON sensors(serial_number, client_id) 
WHERE deleted_at IS NULL;

-- Index for sensor quota checking
CREATE INDEX IF NOT EXISTS idx_sensors_client_status 
ON sensors(client_id, status) 
WHERE deleted_at IS NULL;

-- Index for sensor heartbeat queries
CREATE INDEX IF NOT EXISTS idx_sensors_client_last_seen 
ON sensors(client_id, last_seen_at DESC) 
WHERE deleted_at IS NULL;

-- ===================================================================
-- STEP 4: ADD INDEXES FOR ALERT CLIENT QUERIES
-- ===================================================================

-- Composite index for client alert queries (already may exist)
CREATE INDEX IF NOT EXISTS idx_alerts_client_detected 
ON alerts(client_id, detected_at DESC);

-- Index for alert state filtering per client
CREATE INDEX IF NOT EXISTS idx_alerts_client_state 
ON alerts(client_id, current_state, detected_at DESC);

-- ===================================================================
-- STEP 5: HELPER FUNCTION FOR SENSOR LOOKUP (OPTIONAL)
-- ===================================================================

CREATE OR REPLACE FUNCTION get_sensor_client_info(sensor_serial VARCHAR)
RETURNS TABLE(sensor_id BIGINT, client_id BIGINT, client_slug VARCHAR) AS $$
BEGIN
    RETURN QUERY
    SELECT s.id, s.client_id, c.slug
    FROM sensors s
    JOIN clients c ON s.client_id = c.id
    WHERE s.serial_number = sensor_serial
      AND s.deleted_at IS NULL
      AND c.deleted_at IS NULL
    LIMIT 1;
END;
$$ LANGUAGE plpgsql;

COMMENT ON FUNCTION get_sensor_client_info IS 'Get sensor and client information by serial number for detection engine';

-- ===================================================================
-- END OF MIGRATION
-- ===================================================================
