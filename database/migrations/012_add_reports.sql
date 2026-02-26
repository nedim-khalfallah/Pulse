-- ============================================
-- VetraGuard Reports System Migration
-- ============================================
-- Description: Adds reporting functionality with support for 
--              multiple formats, report history, and scheduled reports
-- Version: 012
-- ============================================

-- Report enums
DO $$ BEGIN
    CREATE TYPE report_type AS ENUM (
        'system_health',
        'alerts_summary', 
        'sensor_status',
        'client_activity',
        'custom'
    );
EXCEPTION
    WHEN duplicate_object THEN null;
END $$;

DO $$ BEGIN
    CREATE TYPE report_format AS ENUM (
        'pdf',
        'csv',
        'json',
        'html'
    );
EXCEPTION
    WHEN duplicate_object THEN null;
END $$;

DO $$ BEGIN
    CREATE TYPE report_status AS ENUM (
        'pending',
        'generating',
        'completed',
        'failed'
    );
EXCEPTION
    WHEN duplicate_object THEN null;
END $$;

-- Reports table
CREATE TABLE IF NOT EXISTS reports (
    id                  BIGSERIAL PRIMARY KEY,
    name                VARCHAR(255) NOT NULL,
    type                report_type NOT NULL,
    format              report_format NOT NULL,
    status              report_status NOT NULL DEFAULT 'pending',
    
    -- Report configuration
    parameters          JSONB NULL,
    
    -- Results
    file_path           VARCHAR(500) NULL,
    file_size_bytes     BIGINT NULL,
    
    -- Metadata
    generated_at        TIMESTAMP NULL,
    error_message       TEXT NULL,
    
    -- Timestamps
    created_at          TIMESTAMP NOT NULL DEFAULT NOW(),
    requested_by        BIGINT NULL REFERENCES users(id) ON DELETE SET NULL
);

-- Scheduled reports table
CREATE TABLE IF NOT EXISTS scheduled_reports (
    id                  BIGSERIAL PRIMARY KEY,
    name                VARCHAR(255) NOT NULL,
    type                report_type NOT NULL,
    format              report_format NOT NULL,
    
    -- Schedule configuration
    cron_expression     VARCHAR(100) NOT NULL,
    parameters          JSONB NULL,
    
    -- Delivery
    recipients          TEXT[] NOT NULL,
    is_enabled          BOOLEAN NOT NULL DEFAULT true,
    
    -- Stats
    last_run_at         TIMESTAMP NULL,
    next_run_at         TIMESTAMP NULL,
    success_count       BIGINT NOT NULL DEFAULT 0,
    failure_count       BIGINT NOT NULL DEFAULT 0,
    
    -- Timestamps
    created_at          TIMESTAMP NOT NULL DEFAULT NOW(),
    updated_at          TIMESTAMP NOT NULL DEFAULT NOW(),
    created_by          BIGINT NULL REFERENCES users(id) ON DELETE SET NULL
);

-- Indexes for reports
CREATE INDEX IF NOT EXISTS idx_reports_type ON reports(type);
CREATE INDEX IF NOT EXISTS idx_reports_status ON reports(status);
CREATE INDEX IF NOT EXISTS idx_reports_created_at ON reports(created_at DESC);
CREATE INDEX IF NOT EXISTS idx_reports_requested_by ON reports(requested_by);

-- Indexes for scheduled_reports
CREATE INDEX IF NOT EXISTS idx_scheduled_reports_enabled ON scheduled_reports(is_enabled);
CREATE INDEX IF NOT EXISTS idx_scheduled_reports_next_run ON scheduled_reports(next_run_at) WHERE is_enabled = true;

-- Trigger for scheduled_reports updated_at
CREATE OR REPLACE FUNCTION update_scheduled_reports_updated_at()
RETURNS TRIGGER AS $$
BEGIN
    NEW.updated_at = NOW();
    RETURN NEW;
END;
$$ LANGUAGE plpgsql;

CREATE TRIGGER trigger_scheduled_reports_updated_at
    BEFORE UPDATE ON scheduled_reports
    FOR EACH ROW
    EXECUTE FUNCTION update_scheduled_reports_updated_at();

-- Comments
COMMENT ON TABLE reports IS 'Stores generated reports with metadata and file references';
COMMENT ON TABLE scheduled_reports IS 'Manages recurring automated report generation';
COMMENT ON COLUMN reports.parameters IS 'JSON configuration for report filters (date ranges, clients, etc.)';
COMMENT ON COLUMN scheduled_reports.cron_expression IS 'Cron expression for schedule (e.g., 0 0 * * * for daily at midnight)';
