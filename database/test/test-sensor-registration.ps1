# VetraGuard Sensor Auto-Registration Test Script
# Tests multi-tenant sensor registration

$baseUrl = "http://localhost:3000/api/sensors"

Write-Host "========================================" -ForegroundColor Cyan
Write-Host "VetraGuard Sensor Auto-Registration Test" -ForegroundColor Cyan
Write-Host "========================================" -ForegroundColor Cyan
Write-Host ""

# Test 1: Register sensor for ALPHA client
Write-Host "Test 1: Registering sensor for ALPHA client..." -ForegroundColor Yellow
$alphaBody = @{
    serialNumber    = "VG-HS-ALPHA-TESTHOST01"
    clientSlug      = "alpha"
    hostname        = "ALPHA-TESTHOST01"
    sensorType      = "host_sensor"
    ipAddress       = "192.168.10.101"
    softwareVersion = "1.0.0"
    metadata        = @{
        os   = "Windows Server 2022"
        test = $true
    }
} | ConvertTo-Json

try {
    $response = Invoke-RestMethod -Uri "$baseUrl/auto-register" -Method Post `
        -Headers @{"X-API-Key" = "alpha_test_key_123456" } `
        -ContentType "application/json" `
        -Body $alphaBody

    Write-Host "[SUCCESS] ALPHA sensor registered successfully!" -ForegroundColor Green
    Write-Host "  Sensor ID: $($response.sensorId)" -ForegroundColor Gray
    Write-Host "  Client ID: $($response.clientId)" -ForegroundColor Gray
    Write-Host "  Quota Status: $($response.quotaStatus)" -ForegroundColor Gray
    Write-Host ""
}
catch {
    Write-Host "[FAILED] ALPHA sensor registration failed!" -ForegroundColor Red
    Write-Host "  Error: $($_.Exception.Message)" -ForegroundColor Red
    Write-Host ""
}

# Test 2: Register sensor for BETA client
Write-Host "Test 2: Registering sensor for BETA client..." -ForegroundColor Yellow
$betaBody = @{
    serialNumber    = "VG-HS-BETA-TESTHOST01"
    clientSlug      = "beta"
    hostname        = "BETA-TESTHOST01"
    sensorType      = "host_sensor"
    ipAddress       = "192.168.20.101"
    softwareVersion = "1.0.0"
    metadata        = @{
        os   = "Ubuntu 22.04 LTS"
        test = $true
    }
} | ConvertTo-Json

try {
    $response = Invoke-RestMethod -Uri "$baseUrl/auto-register" -Method Post `
        -Headers @{"X-API-Key" = "beta_test_key_789012" } `
        -ContentType "application/json" `
        -Body $betaBody

    Write-Host "[SUCCESS] BETA sensor registered successfully!" -ForegroundColor Green
    Write-Host "  Sensor ID: $($response.sensorId)" -ForegroundColor Gray
    Write-Host "  Client ID: $($response.clientId)" -ForegroundColor Gray
    Write-Host "  Quota Status: $($response.quotaStatus)" -ForegroundColor Gray
    Write-Host ""
}
catch {
    Write-Host "[FAILED] BETA sensor registration failed!" -ForegroundColor Red
    Write-Host "  Error: $($_.Exception.Message)" -ForegroundColor Red
    Write-Host ""
}

# Test 3: Register second sensor for ALPHA (test quota)
Write-Host "Test 3: Registering second sensor for ALPHA..." -ForegroundColor Yellow
$alpha2Body = @{
    serialNumber    = "VG-NS-ALPHA-TESTHOST02"
    clientSlug      = "alpha"
    hostname        = "ALPHA-TESTHOST02"
    sensorType      = "network_sensor"
    ipAddress       = "192.168.10.102"
    softwareVersion = "1.0.0"
} | ConvertTo-Json

try {
    $response = Invoke-RestMethod -Uri "$baseUrl/auto-register" -Method Post `
        -Headers @{"X-API-Key" = "alpha_test_key_123456" } `
        -ContentType "application/json" `
        -Body $alpha2Body

    Write-Host "[SUCCESS] ALPHA second sensor registered successfully!" -ForegroundColor Green
    Write-Host "  Sensor ID: $($response.sensorId)" -ForegroundColor Gray
    Write-Host "  Client ID: $($response.clientId)" -ForegroundColor Gray
    Write-Host "  Quota Status: $($response.quotaStatus)" -ForegroundColor Gray
    Write-Host ""
}
catch {
    Write-Host "[FAILED] ALPHA second sensor registration failed!" -ForegroundColor Red
    Write-Host "  Error: $($_.Exception.Message)" -ForegroundColor Red
    Write-Host ""
}

# Test 4: Invalid API key (should fail)
Write-Host "Test 4: Testing invalid API key (should fail)..." -ForegroundColor Yellow
$invalidBody = @{
    serialNumber = "VG-HS-INVALID-TEST"
    clientSlug   = "alpha"
    hostname     = "INVALID-HOST"
    sensorType   = "host_sensor"
} | ConvertTo-Json

try {
    $response = Invoke-RestMethod -Uri "$baseUrl/auto-register" -Method Post `
        -Headers @{"X-API-Key" = "invalid_key_999999" } `
        -ContentType "application/json" `
        -Body $invalidBody

    Write-Host "[UNEXPECTED] This should have failed but did not!" -ForegroundColor Red
    Write-Host ""
}
catch {
    if ($_.Exception.Response.StatusCode -eq 401) {
        Write-Host "[SUCCESS] Invalid API key correctly rejected (401)!" -ForegroundColor Green
        Write-Host ""
    }
    else {
        Write-Host "[FAILED] Unexpected error: $($_.Exception.Message)" -ForegroundColor Red
        Write-Host ""
    }
}

# Verify database state
Write-Host "========================================" -ForegroundColor Cyan
Write-Host "Database Verification" -ForegroundColor Cyan
Write-Host "========================================" -ForegroundColor Cyan
Write-Host ""

Write-Host "Querying database for registered sensors..." -ForegroundColor Yellow
$dbQuery = "SELECT s.id, s.serial_number, s.hostname, s.sensor_type, s.client_id, c.slug as client_slug FROM sensors s JOIN clients c ON s.client_id = c.id WHERE s.deleted_at IS NULL ORDER BY s.created_at DESC LIMIT 10;"

& psql -U postgres -d vetraguard -c $dbQuery

Write-Host ""
Write-Host "========================================" -ForegroundColor Cyan
Write-Host "Test Complete!" -ForegroundColor Cyan
Write-Host "========================================" -ForegroundColor Cyan
