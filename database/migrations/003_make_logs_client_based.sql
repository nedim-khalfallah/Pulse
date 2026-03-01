-- ===================================================================
-- VetraGuard - Make Logs Client-Based Migration
-- ===================================================================
-- Version: 1.0
-- Description: Makes audit_logs and system_logs client_id NOT NULL
-- ===================================================================

BEGIN;

-- ===================================================================
-- STEP 1: Update NULL client_id in audit_logs
-- ===================================================================

-- Assign all NULL client_id to the primary client
UPDATE audit_logs 
SET client_id = (SELECT id FROM clients WHERE slug = 'primary' LIMIT 1)
WHERE client_id IS NULL;

-- Make client_id NOT NULL
ALTER TABLE audit_logs 
ALTER COLUMN client_id SET NOT NULL;

COMMENT ON COLUMN audit_logs.client_id IS 'Client that owns this audit log entry';

-- ===================================================================
-- STEP 2: Update NULL client_id in system_logs
-- ===================================================================

-- Assign all NULL client_id to the primary client
UPDATE system_logs 
SET client_id = (SELECT id FROM clients WHERE slug = 'primary' LIMIT 1)
WHERE client_id IS NULL;

-- Make client_id NOT NULL
ALTER TABLE system_logs 
ALTER COLUMN client_id SET NOT NULL;

COMMENT ON COLUMN system_logs.client_id IS 'Client that owns this system log entry';

-- ===================================================================
-- STEP 3: Update Foreign Key Constraints
-- ===================================================================

-- Drop existing constraints if they exist
ALTER TABLE audit_logs 
DROP CONSTRAINT IF EXISTS fk_audit_logs_client;

ALTER TABLE system_logs 
DROP CONSTRAINT IF EXISTS fk_system_logs_client;

-- Re-add with ON DELETE RESTRICT to prevent client deletion with logs
ALTER TABLE audit_logs 
ADD CONSTRAINT fk_audit_logs_client
    FOREIGN KEY (client_id) REFERENCES clients(id) ON DELETE RESTRICT;

ALTER TABLE system_logs 
ADD CONSTRAINT fk_system_logs_client
    FOREIGN KEY (client_id) REFERENCES clients(id) ON DELETE RESTRICT;

-- ===================================================================
-- END OF MIGRATION
-- ===================================================================

COMMIT;
