# Get API key and update sensor config

$ErrorActionPreference = "Stop"

# Get API key from database
$apiKey = psql -U postgres -d vetraguard -t -A -c "SELECT api_key FROM clients WHERE slug = 'fatma-inc';" 2>$null
$apiKey = $apiKey.Trim()

if ([string]::IsNullOrEmpty($apiKey)) {
    Write-Host "No API key found for fatma-inc! Generating one..." -ForegroundColor Yellow
    Set-Location "c:\VetraGuard\backend"
    $apiKey = node -e "const crypto = require('crypto'); console.log('fatma-inc_sk_' + crypto.randomBytes(32).toString('hex'));"
    $apiKey = $apiKey.Trim()
    
    # Update database
    Set-Location "c:\VetraGuard"
    psql -U postgres -d vetraguard -c "UPDATE clients SET api_key = '$apiKey' WHERE slug = 'fatma-inc';"
}

Write-Host "`nAPI Key: $apiKey" -ForegroundColor Green

# Read current sensor config
$configPath = "c:\VetraGuard\host-sensor\config\sensor_config.json"
$config = Get-Content $configPath | ConvertFrom-Json

# Add api_key and backend_url fields
$config | Add-Member -NotePropertyName "api_key" -NotePropertyValue $apiKey -Force
$config | Add-Member -NotePropertyName "backend_url" -NotePropertyValue "http://localhost:3001" -Force

# Save updated config
$config | ConvertTo-Json -Depth 10 | Set-Content $configPath

Write-Host "`nUpdated sensor_config.json with:" -ForegroundColor Cyan
Write-Host "  api_key: $apiKey"
Write-Host "  backend_url: http://localhost:3001"
Write-Host "`nSensor is ready for auto-registration!" -ForegroundColor Green
