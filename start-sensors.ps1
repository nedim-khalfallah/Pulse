# ===================================================================
# Pulse Sensors and Detection Engine Launcher
# ===================================================================
# Description: Starts the Pulse unified sensor agent and the detection engine
# Author: Pulse Team
# Version: 1.0
# ===================================================================

Write-Host "=====================================================" -ForegroundColor Cyan
Write-Host "  Pulse Sensors and Detection Engine Launcher        " -ForegroundColor Cyan
Write-Host "=====================================================" -ForegroundColor Cyan
Write-Host ""

# ===================================================================
# STEP 1: Start Detection Engine
# ===================================================================

Write-Host "[1/2] Starting Threat Detection Engine..." -ForegroundColor Yellow

Start-Process powershell -ArgumentList @(
    "-NoExit",
    "-Command",
    "cd 'c:\VetraGuard\detection-engine'; Write-Host 'Threat Detection Engine Starting...' -ForegroundColor Green; python src/main.py"
)

Write-Host "  Detection Engine started in new window" -ForegroundColor Green

# Wait for Detection Engine to initialize and connect to MQTT
Write-Host "  Waiting for Detection Engine to initialize..." -ForegroundColor Gray
Start-Sleep -Seconds 3

# ===================================================================
# STEP 2: Start Pulse Agent (Unified Sensor)
# ===================================================================

Write-Host "[2/2] Starting Pulse Unified Agent..." -ForegroundColor Yellow

# Check if running as Administrator (required for raw packet telemetry capture)
$isAdmin = ([Security.Principal.WindowsPrincipal][Security.Principal.WindowsIdentity]::GetCurrent()).IsInRole([Security.Principal.WindowsBuiltInRole]::Administrator)

if (-not $isAdmin) {
    Write-Host "  WARNING: Pulse Agent requires Administrator privileges for packet capture" -ForegroundColor Yellow
    Write-Host "  Starting anyway (may have limited functionality)..." -ForegroundColor Yellow
}

Start-Process powershell -ArgumentList @(
    "-NoExit",
    "-Command",
    "cd 'c:\VetraGuard\pulse-agent\build\bin\Release'; Write-Host 'Pulse Unified Agent Starting...' -ForegroundColor Green; .\PulseAgent.exe --console"
)

Write-Host "  Pulse Unified Agent started in new window" -ForegroundColor Green

# ===================================================================
# COMPLETION
# ===================================================================

Write-Host ""
Write-Host "=====================================================" -ForegroundColor Cyan
Write-Host "  All components started successfully!              " -ForegroundColor Cyan
Write-Host "=====================================================" -ForegroundColor Cyan
Write-Host ""
Write-Host "Components running:" -ForegroundColor White
Write-Host "  - Threat Detection Engine (Python)" -ForegroundColor Gray
# Keep them simple
Write-Host "  - Pulse Unified Agent (C++)" -ForegroundColor Gray
Write-Host ""
Write-Host "Notes:" -ForegroundColor White
Write-Host "  - Press Ctrl+C in each window to stop a component" -ForegroundColor Gray
Write-Host "  - Pulse Agent requires Administrator privileges" -ForegroundColor Gray
Write-Host "  - MQTT broker must be running (localhost:1883)" -ForegroundColor Gray
Write-Host ""
