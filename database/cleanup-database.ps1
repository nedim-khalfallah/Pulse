# Clean Database Script
# Keeps only mediterasec@gmail.com as super admin

$ErrorActionPreference = "Stop"

Write-Host "`n=== VetraGuard Database Cleanup ===" -ForegroundColor Cyan
Write-Host "This will delete all data except mediterasec super admin" -ForegroundColor Yellow

# First, get mediterasec user ID to preserve
$mediterasecId = psql -U postgres -d vetraguard -t -A -c "SELECT id FROM users WHERE email = 'mediterasec@gmail.com';" 2>$null
$mediterasecId = $mediterasecId.Trim()

if ([string]::IsNullOrEmpty($mediterasecId)) {
    Write-Host "ERROR: mediterasec@gmail.com user not found!" -ForegroundColor Red
    exit 1
}

Write-Host "`nPreserving user: mediterasec@gmail.com (ID: $mediterasecId)" -ForegroundColor Green

# Execute cleanup SQL
$sql = @"
-- Disable foreign key checks temporarily by using CASCADE and proper order

-- 1. Delete all alerts
DELETE FROM alerts;

-- 2. Delete all telemetry events
DELETE FROM telemetry_events;

-- 3. Delete all sensor metadata
DELETE FROM sensor_metadata;

-- 4. Delete all sensors
DELETE FROM sensors;

-- 5. Delete all audit logs
DELETE FROM audit_logs;

-- 6. Delete all system logs
DELETE FROM system_logs;

-- 7. Delete user_roles for all users except mediterasec
DELETE FROM user_roles WHERE user_id != '$mediterasecId';

-- 8. Delete user_credentials for all users except mediterasec
DELETE FROM user_credentials WHERE user_id != '$mediterasecId';

-- 9. Delete all users except mediterasec
DELETE FROM users WHERE id != '$mediterasecId';

-- 10. Delete all clients (this will cascade to related records)
DELETE FROM clients;

-- Verify what's left
SELECT 'Users remaining:' as info, COUNT(*) as count FROM users
UNION ALL
SELECT 'Clients remaining:', COUNT(*) FROM clients
UNION ALL
SELECT 'Sensors remaining:', COUNT(*) FROM sensors
UNION ALL
SELECT 'Alerts remaining:', COUNT(*) FROM alerts;
"@

Write-Host "`nExecuting cleanup..." -ForegroundColor Cyan

# Run the SQL
$result = $sql | psql -U postgres -d vetraguard 2>&1

Write-Host $result

Write-Host "`n=== Verification ===" -ForegroundColor Cyan

# Verify mediterasec still exists with super_admin role
$verification = psql -U postgres -d vetraguard -t -A -c @"
SELECT u.email, r.name as role 
FROM users u 
JOIN user_roles ur ON u.id = ur.user_id 
JOIN roles r ON ur.role_id = r.id 
WHERE u.email = 'mediterasec@gmail.com';
"@ 2>$null

Write-Host "Remaining super admin: $verification" -ForegroundColor Green

Write-Host "`n=== Cleanup Complete ===" -ForegroundColor Green
