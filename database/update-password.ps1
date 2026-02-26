# Update Password for mediterasec@gmail.com
# Password: SuperAdmin123!

$ErrorActionPreference = "Stop"

Write-Host "`n=== Updating Password for mediterasec@gmail.com ===" -ForegroundColor Cyan

# Generate fresh bcrypt hash using Node.js
Write-Host "`nGenerating password hash..." -ForegroundColor Yellow
Set-Location "c:\VetraGuard\backend"
$hash = node -e "const bcrypt = require('bcrypt'); bcrypt.hash('SuperAdmin123!', 10).then(h => console.log(h));"

if ([string]::IsNullOrEmpty($hash)) {
    Write-Host "Error: Failed to generate hash" -ForegroundColor Red
    exit 1
}

Write-Host "Hash generated: $hash" -ForegroundColor Green

# Update password in database
Write-Host "`nUpdating password in database..." -ForegroundColor Yellow
Set-Location "c:\VetraGuard"

$escapedHash = $hash -replace '\$', '\$'
$sql = @"
UPDATE user_credentials 
SET password_hash = '$escapedHash',
    failed_login_attempts = 0,
    locked_until = NULL
WHERE user_id = (SELECT id FROM users WHERE email = 'mediterasec@gmail.com');
"@

psql -U postgres -d vetraguard -c $sql

# Verify user exists and is active
Write-Host "`nVerifying user..." -ForegroundColor Yellow
$verifySQL = @"
SELECT u.id, u.email, u.full_name, u.is_active, 
       CASE WHEN uc.password_hash IS NOT NULL THEN 'YES' ELSE 'NO' END as has_password,
       r.name as role
FROM users u
LEFT JOIN user_credentials uc ON u.id = uc.user_id
LEFT JOIN user_roles ur ON u.id = ur.user_id
LEFT JOIN roles r ON ur.role_id = r.id
WHERE u.email = 'mediterasec@gmail.com';
"@
psql -U postgres -d vetraguard -c $verifySQL

Write-Host "`n=== Password Updated Successfully! ===" -ForegroundColor Green
Write-Host "`nYou can now login with:" -ForegroundColor Cyan
Write-Host "  Email: mediterasec@gmail.com" -ForegroundColor White
Write-Host "  Password: SuperAdmin123!" -ForegroundColor White
Write-Host ""
