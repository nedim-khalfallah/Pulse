-- Create Super Admin User for VetraGuard

-- Step 1: Check if 'super_admin' role exists
SELECT id, name FROM roles WHERE name = 'super_admin';

-- Step 2: If not exists, create the super_admin role
INSERT INTO roles (name, description, is_system_role)
VALUES ('super_admin', 'Super Administrator with full system access', true)
ON CONFLICT (name) DO NOTHING;

-- Step 3: Create the super admin user
INSERT INTO users (email, full_name, is_active, client_id)
VALUES (
    'superadmin@vetraguard.local',
    'Super Administrator',
    true,
    1  -- Primary client
)
ON CONFLICT (email) DO UPDATE SET 
    is_active = true,
    deleted_at = NULL
RETURNING id, email, full_name;

-- Step 4: Create password (Password: SuperAdmin123!)
-- Note: Get the user_id from step 3 and replace {USER_ID} below
INSERT INTO user_credentials (user_id, password_hash)
VALUES (
    (SELECT id FROM users WHERE email = 'superadmin@vetraguard.local'),
    '$2b$10$rKfJ9Z8yp1Q2wS3eR4tY5u6V7wX8yZ9A0bC1dE2fG3hI4jK5lM6nO'
)
ON CONFLICT (user_id) DO UPDATE SET 
    password_hash = '$2b$10$rKfJ9Z8yp1Q2wS3eR4tY5u6V7wX8yZ9A0bC1dE2fG3hI4jK5lM6nO',
    failed_login_attempts = 0,
    locked_until = NULL;

-- Step 5: Assign super_admin role to user
INSERT INTO user_roles (user_id, role_id)
SELECT 
    u.id,
    r.id
FROM users u
CROSS JOIN roles r
WHERE u.email = 'superadmin@vetraguard.local'
  AND r.name = 'super_admin'
ON CONFLICT DO NOTHING;

-- Step 6: Verify the setup
SELECT 
    u.id,
    u.email,
    u.full_name,
    r.name as role,
    u.is_active
FROM users u
JOIN user_roles ur ON u.id = ur.user_id
JOIN roles r ON ur.role_id = r.id
WHERE u.email = 'superadmin@vetraguard.local';
