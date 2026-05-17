-- Create Super Admin User
-- Password: SuperAdmin123! (hashed with bcrypt)

-- First, ensure we have a super_admin role
INSERT INTO roles (name, description, is_system_role, created_at)
VALUES ('super_admin', 'Super administrator with system-wide access', true, NOW())
ON CONFLICT (name) DO NOTHING;

-- Get the default client ID (or create one)
INSERT INTO clients (id, name, slug, is_active, created_at)
VALUES (1, 'VetraGuard System', 'vetraguard-system', true, NOW())
ON CONFLICT (id) DO NOTHING;

-- Create the super admin user
INSERT INTO users (id, client_id, email, full_name, is_active, created_at)
VALUES (1, 1, 'superadmin@vetraguard.local', 'Super Administrator', true, NOW())
ON CONFLICT (email) DO UPDATE SET full_name = 'Super Administrator';

-- Create credentials (password: SuperAdmin123!)
INSERT INTO user_credentials (user_id, password_hash, password_changed_at, created_at)
VALUES (
    1,
    '$2b$10$dHW1pdD9OsOECkmUjgS3.uQlh51Jg84pqwUEUn.zEEDTntfOY20JIm',
    NOW(),
    NOW()
)
ON CONFLICT (user_id) DO UPDATE SET 
    password_hash = '$2b$10$dHW1pdD9OsOECkmUjgS3.uQlh51Jg84pqwUEUn.zEEDTntfOY20JIm',
    password_changed_at = NOW();

-- Assign super_admin role
INSERT INTO user_roles (user_id, role_id, assigned_at)
SELECT 1, id, NOW() FROM roles WHERE name = 'super_admin'
ON CONFLICT (user_id, role_id) DO NOTHING;

-- Grant all permissions to super_admin role
INSERT INTO role_permissions (role_id, permission_id)
SELECT r.id, p.id FROM roles r CROSS JOIN permissions p WHERE r.name = 'super_admin'
ON CONFLICT DO NOTHING;

COMMIT;

