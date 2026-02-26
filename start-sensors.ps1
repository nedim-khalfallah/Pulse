# ===================================================================
# VetraGuard Sensors and Detection Engine Launcher
# ===================================================================
# Description: Starts all VetraGuard sensors and the detection engine
# Author: VetraGuard Team
# Version: 1.0
# ===================================================================

Write-Host "=====================================================" -ForegroundColor Cyan
Write-Host "  VetraGuard Sensors and Detection Engine Launcher  " -ForegroundColor Cyan
Write-Host "=====================================================" -ForegroundColor Cyan
Write-Host ""

# ===================================================================
# STEP 1: Start Detection Engine
# ===================================================================

Write-Host "[1/3] Starting Detection Engine..." -ForegroundColor Yellow

Start-Process powershell -ArgumentList @(
    "-NoExit",
    "-Command",
    "cd 'c:\VetraGuard\detection-engine'; Write-Host 'Detection Engine Starting...' -ForegroundColor Green; python src/main.py"
)

Write-Host "  Detection Engine started in new window" -ForegroundColor Green

# Wait for Detection Engine to initialize and connect to MQTT
Write-Host "  Waiting for Detection Engine to initialize..." -ForegroundColor Gray
Start-Sleep -Seconds 3

# ===================================================================
# STEP 2: Start Host Sensor
# ===================================================================

Write-Host "[2/3] Starting Host Sensor..." -ForegroundColor Yellow

Start-Process powershell -ArgumentList @(
    "-NoExit",
    "-Command",
    "cd 'c:\VetraGuard\host-sensor\build\bin\Release'; Write-Host 'Host Sensor Starting...' -ForegroundColor Green; .\VetraGuardHostSensor.exe --console"
)

Write-Host "  Host Sensor started in new window" -ForegroundColor Green

# Wait for Host Sensor to initialize
Write-Host "  Waiting for Host Sensor to initialize..." -ForegroundColor Gray
Start-Sleep -Seconds 2

# ===================================================================
# STEP 3: Start Network Sensor
# ===================================================================

Write-Host "[3/3] Starting Network Sensor..." -ForegroundColor Yellow

# Check if running as Administrator (required for packet capture)
$isAdmin = ([Security.Principal.WindowsPrincipal][Security.Principal.WindowsIdentity]::GetCurrent()).IsInRole([Security.Principal.WindowsBuiltInRole]::Administrator)

if (-not $isAdmin) {
    Write-Host "  WARNING: Network Sensor requires Administrator privileges for packet capture" -ForegroundColor Yellow
    Write-Host "  Starting anyway (may have limited functionality)..." -ForegroundColor Yellow
}

Start-Process powershell -ArgumentList @(
    "-NoExit",
    "-Command",
    "cd 'c:\VetraGuard\network-sensor\build\bin\Release'; Write-Host 'Network Sensor Starting...' -ForegroundColor Green; .\VetraGuardNetworkSensor.exe --console"
)

Write-Host "  Network Sensor started in new window" -ForegroundColor Green

# ===================================================================
# COMPLETION
# ===================================================================

Write-Host ""
Write-Host "=====================================================" -ForegroundColor Cyan
Write-Host "  All components started successfully!              " -ForegroundColor Cyan
Write-Host "=====================================================" -ForegroundColor Cyan
Write-Host ""
Write-Host "Components running:" -ForegroundColor White
Write-Host "  - Detection Engine (Python)" -ForegroundColor Gray
Write-Host "  - Host Sensor (C++)" -ForegroundColor Gray
Write-Host "  - Network Sensor (C++)" -ForegroundColor Gray
Write-Host ""
Write-Host "Notes:" -ForegroundColor White
Write-Host "  - Press Ctrl+C in each window to stop a component" -ForegroundColor Gray
Write-Host "  - Network Sensor requires Administrator privileges" -ForegroundColor Gray
Write-Host "  - MQTT broker must be running (localhost:1883)" -ForegroundColor Gray
Write-Host ""
