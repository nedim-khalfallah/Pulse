# Debug client and sensor registration

Write-Host "`n=== Debug Client Registration ===" -ForegroundColor Cyan

# Check client exists
Write-Host "`n1. Checking fatma-inc client..." -ForegroundColor Yellow
$clientInfo = psql -U postgres -d vetraguard -t -A -F "|" -c "SELECT id, name, slug, LEFT(api_key, 30) as api_key_prefix, max_sensors FROM clients WHERE slug = 'fatma-inc' OR name LIKE '%Fatma%';" 2>$null
Write-Host "Client: $clientInfo"

# Check if api_key column exists
Write-Host "`n2. Checking if api_key column exists..." -ForegroundColor Yellow
$colCheck = psql -U postgres -d vetraguard -t -A -c "SELECT column_name FROM information_schema.columns WHERE table_name = 'clients' AND column_name = 'api_key';" 2>$null
Write-Host "api_key column exists: $colCheck"

# Get full API key
$apiKey = psql -U postgres -d vetraguard -t -A -c "SELECT api_key FROM clients WHERE slug = 'fatma-inc';" 2>$null
$apiKey = $apiKey.Trim()
Write-Host "`n3. Full API key: $apiKey"

# Test API directly
Write-Host "`n4. Testing direct API call..."
$body = @{
    serialNumber = "VG-HS-fatma-inc-Nediem"
    clientSlug   = "fatma-inc"
    hostname     = $env:COMPUTERNAME
    sensorType   = "host_sensor"
} | ConvertTo-Json

Write-Host "Body: $body"

try {
    $response = Invoke-WebRequest -Uri "http://localhost:3001/api/sensors/auto-register" -Method POST -Body $body -ContentType "application/json" -Headers @{"X-API-Key" = $apiKey }
    Write-Host "`nResponse Status: $($response.StatusCode)" -ForegroundColor Green
    Write-Host "Response: $($response.Content)"
}
catch {
    Write-Host "`nError: $($_.Exception.Message)" -ForegroundColor Red
    $stream = $_.Exception.Response.GetResponseStream()
    $reader = New-Object System.IO.StreamReader($stream)
    $body = $reader.ReadToEnd()
    Write-Host "Response Body: $body" -ForegroundColor Yellow
}
