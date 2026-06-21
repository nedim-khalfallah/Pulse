-- ================================================================
-- Migration 028: Sensor endpoint_profile column
-- ================================================================
BEGIN;

ALTER TABLE sensors
    ADD COLUMN IF NOT EXISTS endpoint_profile VARCHAR(50)
        NOT NULL DEFAULT 'standard';

ALTER TABLE sensors
    ADD CONSTRAINT sensors_endpoint_profile_check CHECK (
        endpoint_profile IN (
            'standard', 'developer_workstation', 'server',
            'domain_controller', 'jump_host', 'iot_device', 'kiosk'
        )
    );

CREATE INDEX IF NOT EXISTS idx_sensors_endpoint_profile
    ON sensors(endpoint_profile) WHERE deleted_at IS NULL;

COMMENT ON COLUMN sensors.endpoint_profile IS
    'ML detection sensitivity profile. Chosen by client admin in dashboard.
     Controls per-class threshold multipliers and class suppression rules.
     Values: standard | developer_workstation | server |
             domain_controller | jump_host | iot_device | kiosk';

COMMIT;
