-- Migration: Populate missing permissions and standard role permissions
-- Description: Inserts all missing system permissions into the database and maps granular permissions to the standard system roles.

-- 1. Insert missing permissions into the permissions table if they do not exist
INSERT INTO permissions (name, resource, action, description) VALUES
    ('signatures.delete', 'signatures', 'delete', 'Delete detection signatures'),
    ('telemetry.read', 'telemetry', 'read', 'View telemetry data and events'),
    ('logs.read', 'logs', 'read', 'View system and audit logs'),
    ('reports.read', 'reports', 'read', 'View and export reports'),
    ('reports.create', 'reports', 'create', 'Generate reports'),
    ('reports.write', 'reports', 'write', 'Update reports'),
    ('reports.delete', 'reports', 'delete', 'Delete reports'),
    ('integrations.read', 'integrations', 'read', 'View third-party integrations'),
    ('integrations.write', 'integrations', 'write', 'Create/update third-party integrations'),
    ('integrations.delete', 'integrations', 'delete', 'Delete third-party integrations')
ON CONFLICT (name) DO NOTHING;

-- 2. Grant ALL permissions (including new ones) to 'super_admin' role
INSERT INTO role_permissions (role_id, permission_id, created_at)
SELECT r.id, p.id, NOW()
FROM roles r
CROSS JOIN permissions p
WHERE r.name = 'super_admin'
  AND NOT EXISTS (
      SELECT 1 FROM role_permissions rp
      WHERE rp.role_id = r.id AND rp.permission_id = p.id
  );

-- 3. Grant appropriate permissions to 'admin' role (Client Admin — manages everything within their tenant)
INSERT INTO role_permissions (role_id, permission_id, created_at)
SELECT r.id, p.id, NOW()
FROM roles r
CROSS JOIN permissions p
WHERE r.name = 'admin'
  AND p.name IN (
    'users.read', 'users.write', 'users.delete',
    'alerts.read', 'alerts.write', 'alerts.manage',
    'sensors.read', 'sensors.write', 'sensors.delete',
    'signatures.read', 'signatures.write', 'signatures.delete',
    'config.read', 'config.write',
    'telemetry.read',
    'logs.read',
    'reports.read', 'reports.create', 'reports.write', 'reports.delete',
    'integrations.read', 'integrations.write', 'integrations.delete'
  )
  AND NOT EXISTS (
      SELECT 1 FROM role_permissions rp
      WHERE rp.role_id = r.id AND rp.permission_id = p.id
  );

-- 4. Grant appropriate permissions to 'analyst' role (Security Analyst — views and manages alerts and threat signatures)
INSERT INTO role_permissions (role_id, permission_id, created_at)
SELECT r.id, p.id, NOW()
FROM roles r
CROSS JOIN permissions p
WHERE r.name = 'analyst'
  AND p.name IN (
    'alerts.read', 'alerts.write', 'alerts.manage',
    'sensors.read',
    'signatures.read',
    'telemetry.read',
    'logs.read',
    'reports.read', 'reports.create',
    'integrations.read'
  )
  AND NOT EXISTS (
      SELECT 1 FROM role_permissions rp
      WHERE rp.role_id = r.id AND rp.permission_id = p.id
  );

-- 5. Grant appropriate permissions to 'viewer' role (Read-only viewer)
INSERT INTO role_permissions (role_id, permission_id, created_at)
SELECT r.id, p.id, NOW()
FROM roles r
CROSS JOIN permissions p
WHERE r.name = 'viewer'
  AND p.name IN (
    'alerts.read',
    'sensors.read',
    'signatures.read',
    'telemetry.read',
    'logs.read',
    'reports.read',
    'integrations.read'
  )
  AND NOT EXISTS (
      SELECT 1 FROM role_permissions rp
      WHERE rp.role_id = r.id AND rp.permission_id = p.id
  );
