#!/usr/bin/env pwsh
# VetraGuard Host Sensor - Test Runner
# This script runs the host sensor in console mode for testing

Write-Host "========================================" -ForegroundColor Cyan
Write-Host " VetraGuard Host Sensor - Test Mode" -ForegroundColor Cyan
Write-Host "========================================" -ForegroundColor Cyan
Write-Host ""

# Navigate to sensor directory
$sensorDir = "c:\VetraGuard\host-sensor\build\bin\Release"
Set-Location $sensorDir

Write-Host "[INFO] Sensor Directory: $sensorDir" -ForegroundColor Green
Write-Host "[INFO] Config File: sensor_config.json" -ForegroundColor Green
Write-Host ""

# Check if config exists
if (!(Test-Path "sensor_config.json")) {
    Write-Host "[ERROR] Config file not found! Run the setup wizard first." -ForegroundColor Red
    exit 1
}

# Display config summary
Write-Host "[CONFIG] Loading configuration..." -ForegroundColor Yellow
$config = Get-Content "sensor_config.json" | ConvertFrom-Json
Write-Host "  Serial Number: $($config.serial_number)" -ForegroundColor White
Write-Host "  Client: $($config.client_slug)" -ForegroundColor White
Write-Host "  MQTT Broker: $($config.mqtt.broker_host):$($config.mqtt.broker_port)" -ForegroundColor White
Write-Host "  Backend: $($config.backend_url)" -ForegroundColor White
Write-Host ""

# Tail log file in background
Write-Host "[INFO] Starting log monitor..." -ForegroundColor Green
$logPath = "C:\ProgramData\VetraGuard\sensor.log"
$logJob = Start-Job -ScriptBlock {
    param($logPath)
    if (Test-Path $logPath) {
        Get-Content $logPath -Wait -Tail 20
    }
} -ArgumentList $logPath

Write-Host "[INFO] Starting sensor executable..." -ForegroundColor Green
Write-Host "Press Ctrl+C to stop" -ForegroundColor Yellow
Write-Host "========================================" -ForegroundColor Cyan
Write-Host ""

# Run the sensor
try {
    # Try to run as console app - it will fail but we can see the output
    .\VetraGuardHostSensor.exe
    
    # If it exits immediately, show the log instead
    Write-Host ""
    Write-Host "[INFO] Sensor exited. Checking logs..." -ForegroundColor Yellow
    if (Test-Path $logPath) {
        Write-Host ""
        Write-Host "========================================" -ForegroundColor Cyan
        Write-Host " Last 30 Log Entries" -ForegroundColor Cyan
        Write-Host "========================================" -ForegroundColor Cyan
        Get-Content $logPath -Tail 30
    }
    else {
        Write-Host "[WARNING] No log file created at: $logPath" -ForegroundColor Yellow
        Write-Host "[INFO] Sensor may have failed to initialize" -ForegroundColor Yellow
    }
}
finally {
    # Cleanup
    if ($logJob) {
        Stop-Job $logJob -ErrorAction SilentlyContinue
        Remove-Job $logJob -ErrorAction SilentlyContinue
    }
}

Write-Host ""
Write-Host "========================================" -ForegroundColor Cyan
Write-Host " Test session ended" -ForegroundColor Cyan
Write-Host "========================================" -ForegroundColor Cyan
