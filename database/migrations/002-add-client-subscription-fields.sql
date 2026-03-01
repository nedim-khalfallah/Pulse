-- Add subscription fields to clients table
ALTER TABLE clients 
ADD COLUMN subscription_plan VARCHAR(50) DEFAULT 'basic',
ADD COLUMN subscription_status VARCHAR(20) DEFAULT 'active', -- active, expired, suspended, trial
ADD COLUMN max_users INTEGER DEFAULT 5,
ADD COLUMN max_sensors INTEGER DEFAULT 10,
ADD COLUMN activated_at TIMESTAMP DEFAULT NOW(),
ADD COLUMN expires_at TIMESTAMP NULL;

-- Update existing system client to be perpetual
UPDATE clients 
SET subscription_plan = 'system', 
    max_users = 999, 
    max_sensors = 9999, 
    expires_at = NULL 
WHERE slug = 'system';
