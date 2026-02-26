# Create Fatma Inc Client with API Key

$ErrorActionPreference = "Stop"

Write-Host "`n=== Creating Fatma Inc Client ===" -ForegroundColor Cyan

Set-Location "c:\VetraGuard\backend"

# Generate API key
$apiKey = node -e "const crypto = require('crypto'); console.log('fatma-inc_sk_' + crypto.randomBytes(32).toString('hex'));"

Write-Host "Generated API Key: $apiKey" -ForegroundColor Green

Set-Location "c:\VetraGuard"

# Create client with API key
$sql = @"
INSERT INTO clients (name, slug, is_active, max_users, max_sensors, api_key)
VALUES ('Fatma Inc', 'fatma-inc', true, 10, 10, '$apiKey')
ON CONFLICT (slug) DO UPDATE SET api_key = '$apiKey'
RETURNING id, name, slug, api_key;
"@

Write-Host "`nCreating client in database..." -ForegroundColor Yellow
psql -U postgres -d vetraguard -c $sql

Write-Host "`n=== Add this API key to sensor config ===" -ForegroundColor Cyan
Write-Host "API Key: $apiKey" -ForegroundColor White
Write-Host ""
