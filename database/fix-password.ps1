# Set password for mediterasec@gmail.com using Node.js bcrypt
# This ensures the hash is generated correctly

Set-Location "c:\VetraGuard\backend"

Write-Host "`nGenerating password hash using bcrypt..." -ForegroundColor Cyan
$output = node -p "const bcrypt = require('bcrypt'); (async () => { const hash = await bcrypt.hash('SuperAdmin123!', 10); return hash; })()" 

# Wait for promise to resolve
Start-Sleep -Seconds 2

# Try a simpler approach - use a sync method
$jsCode = @"
const bcrypt = require('bcrypt');
const hash = bcrypt.hashSync('SuperAdmin123!', 10);
console.log(hash);
"@

$hash = node -e $jsCode

if ($hash) {
    Write-Host "Generated hash: $hash" -ForegroundColor Green
    
    # Escape the hash for SQL
    $escapedHash = $hash -replace '\$', '$$'
    
    # Update password in database
    Set-Location "c:\VetraGuard"
    Write-Host "`nUpdating password in database..." -ForegroundColor Cyan
    
    $sql = "UPDATE user_credentials SET password_hash = '$escapedHash', failed_login_attempts = 0, locked_until = NULL WHERE user_id = 16;"
    psql -U postgres -d vetraguard -c $sql
    
    Write-Host "`n✅ Password updated!" -ForegroundColor Green
    Write-Host "Try logging in now with:" -ForegroundColor Cyan
    Write-Host "  Email: mediterasec@gmail.com"
    Write-Host "  Password: SuperAdmin123!"
}
else {
    Write-Host "Failed to generate hash" -ForegroundColor Red
}
