-- Migration: Grant Health Monitoring Permissions to SuperAdmin
-- Description: Adds superadmin.health.read permission to the super_admin role

-- Insert the health read permission if it doesn't exist
INSERT INTO permissions (name, description, resource, action, created_at, updated_at)
VALUES (
    'superadmin.health.read',
    'Read system health metrics and monitoring data',
    'health',
    'read',
    NOW(),
    NOW()
)
ON CONFLICT (name) DO NOTHING;

-- Grant the permission to the super_admin role
INSERT INTO role_permissions (role_id, permission_id, created_at)
SELECT r.id, p.id, NOW()
FROM roles r
CROSS JOIN permissions p
WHERE r.name = 'super_admin'
  AND p.name = 'superadmin.health.read'
  AND NOT EXISTS (
      SELECT 1 FROM role_permissions rp
      WHERE rp.role_id = r.id AND rp.permission_id = p.id
  );
