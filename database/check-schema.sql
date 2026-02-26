-- Check schema and fix mediterasec client reference
-- The mediterasec super admin shouldn't need a client_id

-- First, let's check current state
SELECT u.id, u.email, u.client_id, c.name as client_name 
FROM users u 
LEFT JOIN clients c ON u.client_id = c.id;

-- Check if client_id allows NULL
SELECT column_name, is_nullable, data_type 
FROM information_schema.columns 
WHERE table_name = 'users' AND column_name = 'client_id';
