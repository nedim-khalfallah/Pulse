# Register Sensor Manually
# This script registers the sensor with the backend API

$ErrorActionPreference = "Stop"

Write-Host "`n=== VetraGuard Sensor Registration ===" -ForegroundColor Cyan

# Get API key from database
$apiKey = psql -U postgres -d vetraguard -t -A -c "SELECT api_key FROM clients WHERE slug = 'fatma-inc';" 2>$null
$apiKey = $apiKey.Trim()

Write-Host "API Key: $($apiKey.Substring(0, 30))..." -ForegroundColor Yellow

# Get sensor info from config
$configPath = "c:\VetraGuard\host-sensor\config\sensor_config.json"
$config = Get-Content $configPath | ConvertFrom-Json

$serialNumber = $config.serial_number
$clientSlug = $config.client_slug
$hostname = $env:COMPUTERNAME

Write-Host "Serial Number: $serialNumber" -ForegroundColor Yellow
Write-Host "Client Slug: $clientSlug" -ForegroundColor Yellow
Write-Host "Hostname: $hostname" -ForegroundColor Yellow

# Build registration payload
$body = @{
    serialNumber = $serialNumber
    clientSlug   = $clientSlug
    hostname     = $hostname
    sensorType   = "host_sensor"
    os           = "Windows"
    osVersion    = [System.Environment]::OSVersion.VersionString
    ipAddress    = (Get-NetIPAddress -AddressFamily IPv4 | Where-Object { $_.InterfaceAlias -notmatch 'Loopback' } | Select-Object -First 1).IPAddress
} | ConvertTo-Json

Write-Host "`nRegistering sensor..." -ForegroundColor Cyan

try {
    $headers = @{
        "X-API-Key"    = $apiKey
        "Content-Type" = "application/json"
    }
    
    $response = Invoke-RestMethod -Uri "http://localhost:3001/api/sensors/auto-register" -Method POST -Body $body -Headers $headers
    
    Write-Host "`n✅ Sensor Registered Successfully!" -ForegroundColor Green
    Write-Host "Sensor ID: $($response.sensorId)" -ForegroundColor White
    Write-Host "Message: $($response.message)" -ForegroundColor White
}
catch {
    Write-Host "`n❌ Registration Failed!" -ForegroundColor Red
    Write-Host "Status: $($_.Exception.Response.StatusCode.value__)" -ForegroundColor Yellow
    Write-Host "Error: $($_.Exception.Message)" -ForegroundColor Yellow
    
    if ($_.Exception.Response) {
        $reader = New-Object System.IO.StreamReader($_.Exception.Response.GetResponseStream())
        $responseBody = $reader.ReadToEnd()
        Write-Host "Response: $responseBody" -ForegroundColor Yellow
    }
}

Write-Host ""
