# Debug sensor registration
Write-Host "=== Checking Sensors in Database ===" -ForegroundColor Cyan
$sensors = psql -U postgres -d vetraguard -t -A -F "|" -c "SELECT id, serial_number, hostname, status, client_id FROM sensors;" 2>$null
if ([string]::IsNullOrEmpty($sensors)) {
    Write-Host "No sensors found in database!" -ForegroundColor Yellow
}
else {
    Write-Host $sensors
}

Write-Host "`n=== Checking Clients in Database ===" -ForegroundColor Cyan
$clients = psql -U postgres -d vetraguard -t -A -F "|" -c "SELECT id, name, slug, LEFT(api_key, 30) as api_key_prefix FROM clients;" 2>$null
if ([string]::IsNullOrEmpty($clients)) {
    Write-Host "No clients found in database!" -ForegroundColor Yellow
}
else {
    Write-Host $clients
}

Write-Host "`n=== Current Sensor Config ===" -ForegroundColor Cyan
$config = Get-Content "c:\VetraGuard\host-sensor\build\bin\Release\sensor_config.json" | ConvertFrom-Json
Write-Host "Serial: $($config.serial_number)"
Write-Host "Client Slug: $($config.client_slug)"
Write-Host "API Key (first 30): $($config.api_key.Substring(0, [Math]::Min(30, $config.api_key.Length)))"

Write-Host "`n=== Testing Registration API ===" -ForegroundColor Cyan
$payload = @{
    serialNumber = $config.serial_number
    clientSlug   = $config.client_slug
    hostname     = $env:COMPUTERNAME
    sensorType   = "host_sensor"
} | ConvertTo-Json

try {
    $response = Invoke-RestMethod -Uri "$($config.backend_url)/api/sensors/auto-register" -Method POST -Body $payload -Headers @{"X-API-Key" = $config.api_key; "Content-Type" = "application/json" } -UseBasicParsing
    Write-Host "SUCCESS: $($response | ConvertTo-Json)" -ForegroundColor Green
}
catch {
    Write-Host "ERROR: $($_.Exception.Message)" -ForegroundColor Red
    $stream = $_.Exception.Response.GetResponseStream()
    if ($stream) {
        $reader = New-Object System.IO.StreamReader($stream)
        Write-Host "Response: $($reader.ReadToEnd())" -ForegroundColor Yellow
    }
}
