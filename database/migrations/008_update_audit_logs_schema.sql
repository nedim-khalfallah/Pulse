-- Migration: Update audit_logs table schema for HTTP request tracking
-- Date: 2026-02-08
-- Purpose: Add HTTP-specific fields and remove legacy columns

-- Drop old columns that are no longer needed
ALTER TABLE audit_logs DROP COLUMN IF EXISTS username;
ALTER TABLE audit_logs DROP COLUMN IF EXISTS resource_type;
ALTER TABLE audit_logs DROP COLUMN IF EXISTS resource_id;
ALTER TABLE audit_logs DROP COLUMN IF EXISTS changes;
ALTER TABLE audit_logs DROP COLUMN IF EXISTS success;

-- Add new columns for HTTP request tracking
ALTER TABLE audit_logs ADD COLUMN IF NOT EXISTS resource VARCHAR(100);
ALTER TABLE audit_logs ADD COLUMN IF NOT EXISTS method VARCHAR(10) NOT NULL DEFAULT 'GET';
ALTER TABLE audit_logs ADD COLUMN IF NOT EXISTS path VARCHAR(500) NOT NULL DEFAULT '/';
ALTER TABLE audit_logs ADD COLUMN IF NOT EXISTS status_code INT NOT NULL DEFAULT 200;
ALTER TABLE audit_logs ADD COLUMN IF NOT EXISTS request_body TEXT;
ALTER TABLE audit_logs ADD COLUMN IF NOT EXISTS query_params TEXT;
ALTER TABLE audit_logs ADD COLUMN IF NOT EXISTS result VARCHAR(20) NOT NULL DEFAULT 'success';
ALTER TABLE audit_logs ADD COLUMN IF NOT EXISTS duration INT;

-- Make client_id nullable (for unauthenticated requests like login)
ALTER TABLE audit_logs ALTER COLUMN client_id DROP NOT NULL;

-- Add index for common queries
CREATE INDEX IF NOT EXISTS idx_audit_logs_user_id ON audit_logs(user_id);
CREATE INDEX IF NOT EXISTS idx_audit_logs_client_id ON audit_logs(client_id);
CREATE INDEX IF NOT EXISTS idx_audit_logs_action ON audit_logs(action);
CREATE INDEX IF NOT EXISTS idx_audit_logs_created_at ON audit_logs(created_at DESC);

-- Verify changes
SELECT column_name, data_type, is_nullable 
FROM information_schema.columns 
WHERE table_name = 'audit_logs' 
ORDER BY ordinal_position;
