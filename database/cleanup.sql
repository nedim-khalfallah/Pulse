-- VetraGuard Database Cleanup Script
-- Keeps only mediterasec@gmail.com as super admin

-- First check the mediterasec user ID
-- Run: psql -U postgres -d vetraguard -f cleanup.sql

-- Step 1: Delete all alerts
DELETE FROM alerts;

-- Step 2: Delete all telemetry_events
DELETE FROM telemetry_events;

-- Step 3: Delete all sensor_metadata
DELETE FROM sensor_metadata;

-- Step 4: Delete all sensors
DELETE FROM sensors;

-- Step 5: Delete all audit_logs
DELETE FROM audit_logs;

-- Step 6: Delete all system_logs
DELETE FROM system_logs;

-- Step 7: Delete user_roles for non-mediterasec users
DELETE FROM user_roles WHERE user_id IN (SELECT id FROM users WHERE email != 'mediterasec@gmail.com');

-- Step 8: Delete user_credentials for non-mediterasec users  
DELETE FROM user_credentials WHERE user_id IN (SELECT id FROM users WHERE email != 'mediterasec@gmail.com');

-- Step 9: Delete all users except mediterasec
DELETE FROM users WHERE email != 'mediterasec@gmail.com';

-- Step 10: Now we can safely delete clients (no users reference them anymore)
DELETE FROM clients;

-- Verify
SELECT 'CLEANUP COMPLETE' as status;
SELECT 'Users remaining:' as info, COUNT(*) as count FROM users;
SELECT 'Clients remaining:' as info, COUNT(*) as count FROM clients;
SELECT 'Sensors remaining:' as info, COUNT(*) as count FROM sensors;
SELECT 'Alerts remaining:' as info, COUNT(*) as count FROM alerts;
SELECT email, 'super_admin' as role FROM users WHERE email = 'mediterasec@gmail.com';
