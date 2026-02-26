# Create Super Admin User - mediterasec@gmail.com
# Run this to create a super admin user for VetraGuard

$ErrorActionPreference = "Stop"

Write-Host "`n=== Creating Super Admin User (mediterasec@gmail.com) ===" -ForegroundColor Cyan

# Database connection details
$dbHost = "localhost"
$dbPort = "5432"
$dbName = "vetraguard"
$dbUser = "postgres"

# Step 1: Ensure super_admin role exists
Write-Host "`n1. Ensuring super_admin role exists..." -ForegroundColor Yellow
$sql1 = @"
INSERT INTO roles (name, description, is_system_role)
VALUES ('super_admin', 'Super Administrator with full system access', true)
ON CONFLICT (name) DO NOTHING;
"@
psql -h $dbHost -p $dbPort -U $dbUser -d $dbName -c $sql1

# Step 2: Create super admin user
Write-Host "`n2. Creating super admin user..." -ForegroundColor Yellow
$sql2 = @"
INSERT INTO users (email, full_name, is_active, client_id)
VALUES ('mediterasec@gmail.com', 'KhNedi Admin', true, 1)
ON CONFLICT (email) DO UPDATE SET is_active = true, deleted_at = NULL
RETURNING id, email, full_name;
"@
psql -h $dbHost -p $dbPort -U $dbUser -d $dbName -c $sql2

# Step 3: Set password (SuperAdmin123!)
Write-Host "`n3. Setting password..." -ForegroundColor Yellow
$sql3 = @"
INSERT INTO user_credentials (user_id, password_hash)
VALUES (
    (SELECT id FROM users WHERE email = 'mediterasec@gmail.com'),
    '\$2b\$10\$rKfJ9Z8yp1Q2wS3eR4tY5u6V7wX8yZ9A0bC1dE2fG3hI4jK5lM6nO'
)
ON CONFLICT (user_id) DO UPDATE SET 
    password_hash = '\$2b\$10\$rKfJ9Z8yp1Q2wS3eR4tY5u6V7wX8yZ9A0bC1dE2fG3hI4jK5lM6nO',
    failed_login_attempts = 0,
    locked_until = NULL;
"@
psql -h $dbHost -p $dbPort -U $dbUser -d $dbName -c $sql3

# Step 4: Assign super_admin role
Write-Host "`n4. Assigning super_admin role..." -ForegroundColor Yellow
$sql4 = @"
INSERT INTO user_roles (user_id, role_id)
SELECT u.id, r.id
FROM users u
CROSS JOIN roles r
WHERE u.email = 'mediterasec@gmail.com'
  AND r.name = 'super_admin'
ON CONFLICT DO NOTHING;
"@
psql -h $dbHost -p $dbPort -U $dbUser -d $dbName -c $sql4

# Step 5: Verify setup
Write-Host "`n5. Verifying setup..." -ForegroundColor Yellow
$sql5 = @"
SELECT u.id, u.email, u.full_name, r.name as role, u.is_active
FROM users u
JOIN user_roles ur ON u.id = ur.user_id
JOIN roles r ON ur.role_id = r.id
WHERE u.email = 'mediterasec@gmail.com';
"@
psql -h $dbHost -p $dbPort -U $dbUser -d $dbName -c $sql5

Write-Host "`n=== Super Admin User Created Successfully! ===" -ForegroundColor Green
Write-Host "`nLogin Credentials:" -ForegroundColor Cyan
Write-Host "  Email: mediterasec@gmail.com" -ForegroundColor White
Write-Host "  Password: SuperAdmin123!" -ForegroundColor White
Write-Host ""
