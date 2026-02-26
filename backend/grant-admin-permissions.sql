-- Grant necessary permissions to admin role
-- This script adds read permissions for alerts, sensors, and other dashboard features

-- Insert alerts.read permission if it doesn't exist
INSERT INTO permissions (name, description, resource, action, created_at)
VALUES ('alerts.read', 'Read alerts', 'alerts', 'read', NOW())
ON CONFLICT (name) DO NOTHING;

-- Insert sensors.read permission if it doesn't exist
INSERT INTO permissions (name, description, resource, action, created_at)
VALUES ('sensors.read', 'Read sensors', 'sensors', 'read', NOW())
ON CONFLICT (name) DO NOTHING;

-- Insert dashboard.read permission if it doesn't exist  
INSERT INTO permissions (name, description, resource, action, created_at)
VALUES ('dashboard.read', 'Read dashboard', 'dashboard', 'read', NOW())
ON CONFLICT (name) DO NOTHING;

-- Grant permissions to admin role
INSERT INTO role_permissions (role_id, permission_id)
SELECT r.id, p.id
FROM roles r
CROSS JOIN permissions p
WHERE r.name = 'admin'
  AND p.name IN ('alerts.read', 'sensors.read', 'dashboard.read')
ON CONFLICT (role_id, permission_id) DO NOTHING;

-- Verify the permissions were granted
SELECT r.name as role, p.name as permission
FROM roles r
JOIN role_permissions rp ON r.id = rp.role_id
JOIN permissions p ON rp.permission_id = p.id
WHERE r.name = 'admin'
ORDER BY p.name;
