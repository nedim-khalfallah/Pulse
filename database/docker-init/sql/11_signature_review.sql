-- ===================================================================
-- VetraGuard / Pulse — Signature Review Workflow
-- ===================================================================
-- Adds support for Sigma rule review queue and tracking.
-- ===================================================================

-- 1. Create Review Status ENUM if it doesn't exist
DO $$ 
BEGIN
    IF NOT EXISTS (SELECT 1 FROM pg_type WHERE typname = 'signature_review_status') THEN
        CREATE TYPE signature_review_status AS ENUM ('pending', 'approved', 'rejected');
    END IF;
END $$;

-- 2. Add columns to detection_signatures
ALTER TABLE detection_signatures 
    ADD COLUMN IF NOT EXISTS review_status signature_review_status NOT NULL DEFAULT 'approved',
    ADD COLUMN IF NOT EXISTS sigma_id VARCHAR(255) UNIQUE,
    ADD COLUMN IF NOT EXISTS sigma_source TEXT,
    ADD COLUMN IF NOT EXISTS reviewed_by BIGINT REFERENCES users(id) ON DELETE SET NULL,
    ADD COLUMN IF NOT EXISTS reviewed_at TIMESTAMP;

-- 3. Add index for review status
CREATE INDEX IF NOT EXISTS idx_detection_signatures_review_status ON detection_signatures(review_status);

-- 4. Seed a few pending rules for testing the UI if the table is empty
-- (Only if there are no pending rules already)
DO $$
BEGIN
    IF NOT EXISTS (SELECT 1 FROM detection_signatures WHERE review_status = 'pending') THEN
        INSERT INTO detection_signatures 
            (signature_name, signature_version, severity, category, rule_definition, rule_format, description, mitre_attack_ids, is_enabled, review_status, sigma_id, sigma_source)
        VALUES 
            ('Suspicious PowerShell Download', '1.0', 'high', 'malware', 'powershell.exe -Command "Invoke-WebRequest ..."', 'sigma', 'Detects PowerShell download commands used by malware.', ARRAY['T1059.001'], false, 'pending', 'sigma-001', 'SigmaHQ'),
            ('Rare Process Execution', '1.0', 'medium', 'intrusion', 'process_name: uncommon.exe', 'sigma', 'Detects execution of processes not commonly seen in the environment.', ARRAY['T1204.002'], false, 'pending', 'sigma-002', 'Community'),
            ('Data Exfiltration to Rare Domain', '1.0', 'critical', 'data_exfiltration', 'destination_domain: evil.com', 'sigma', 'Detects large data transfers to domains with low reputation.', ARRAY['T1048'], false, 'pending', 'sigma-003', 'Pulse Internal');
    END IF;
END $$;
