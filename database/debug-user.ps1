# Debug Login Issue - Check Database State

Write-Host "`n=== Checking User Setup ===" -ForegroundColor Cyan

# Check user exists
Write-Host "`n1. Checking if user exists..." -ForegroundColor Yellow
$userCheck = psql -U postgres -d vetraguard -t -A -F "|" -c "SELECT id, email, is_active, client_id FROM users WHERE email = 'mediterasec@gmail.com';"
Write-Host "User: $userCheck"

# Check password exists
Write-Host "`n2. Checking if password is set..." -ForegroundColor Yellow
$pwdCheck = psql -U postgres -d vetraguard -t -A -c "SELECT COUNT(*) FROM user_credentials WHERE user_id = (SELECT id FROM users WHERE email = 'mediterasec@gmail.com');"
Write-Host "Password records: $pwdCheck"

# Check role assignment
Write-Host "`n3. Checking role assignment..." -ForegroundColor Yellow
$roleCheck = psql -U postgres -d vetraguard -t -A -F "|" -c "SELECT r.name FROM user_roles ur JOIN roles r ON ur.role_id = r.id WHERE ur.user_id = (SELECT id FROM users WHERE email = 'mediterasec@gmail.com');"
Write-Host "Roles: $roleCheck"

# Get password hash (first 20 chars)
Write-Host "`n4. Checking password hash..." -ForegroundColor Yellow
$hashCheck = psql -U postgres -d vetraguard -t -A -c "SELECT SUBSTRING(password_hash, 1, 20) || '...' FROM user_credentials WHERE user_id = (SELECT id FROM users WHERE email = 'mediterasec@gmail.com');"
Write-Host "Hash prefix: $hashCheck"

Write-Host "`n=== Analysis ===" -ForegroundColor Cyan
if ($userCheck -match '\|') {
    Write-Host "✓ User exists" -ForegroundColor Green
}
else {
    Write-Host "✗ User NOT found!" -ForegroundColor Red
}

if ($pwdCheck -gt 0) {
    Write-Host "✓ Password is set" -ForegroundColor Green
}
else {
    Write-Host "✗ Password NOT set!" -ForegroundColor Red
}

if ($roleCheck) {
    Write-Host "✓ Role assigned: $roleCheck" -ForegroundColor Green
}
else {
    Write-Host "✗ No role assigned!" -ForegroundColor Red
}

if ($hashCheck -match '\$2b\$') {
    Write-Host "✓ Valid bcrypt hash" -ForegroundColor Green
}
else {
    Write-Host "✗ Invalid hash format!" -ForegroundColor Red
}

Write-Host ""
