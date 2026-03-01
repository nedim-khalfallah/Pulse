# ===================================================================
# VetraGuard - Restart Mosquitto Broker with Custom Configuration
# ===================================================================
# This script stops the current mosquitto broker and starts it with
# the VetraGuard custom configuration for improved connection stability
# ===================================================================

Write-Host "====================================================="-ForegroundColor Cyan
Write-Host "  VetraGuard - Mosquitto Broker Restart            " -ForegroundColor Cyan
Write-Host "=====================================================" -ForegroundColor Cyan
Write-Host ""

# Check if running as Administrator
$isAdmin = ([Security.Principal.WindowsPrincipal][Security.Principal.WindowsIdentity]::GetCurrent()).IsInRole([Security.Principal.WindowsBuiltInRole]::Administrator)

if (-not $isAdmin) {
    Write-Host "ERROR: This script must be run as Administrator" -ForegroundColor Red
    Write-Host "Please right-click PowerShell and select 'Run as Administrator'" -ForegroundColor Yellow
    Write-Host ""
    Read-Host "Press Enter to exit"
    exit 1
}

Write-Host "[1/4] Stopping mosquitto service..." -ForegroundColor Yellow

# Try to stop mosquitto service
try {
    $service = Get-Service -Name "mosquitto" -ErrorAction SilentlyContinue
    if ($service) {
        Stop-Service -Name "mosquitto" -Force -ErrorAction Stop
        Write-Host "  Mosquitto service stopped" -ForegroundColor Green
    }
}
catch {
    Write-Host "  Service not running or not installed" -ForegroundColor Gray
}

# Kill any mosquitto processes
Write-Host "[2/4] Terminating any mosquitto processes..." -ForegroundColor Yellow
$processes = Get-Process -Name "mosquitto" -ErrorAction SilentlyContinue
if ($processes) {
    $processes | Stop-Process -Force
    Write-Host "  $($processes.Count) mosquitto process(es) terminated" -ForegroundColor Green
}
else {
    Write-Host "  No mosquitto processes found" -ForegroundColor Gray
}

Start-Sleep -Seconds 2

# Copy configuration file
Write-Host "[3/4] Copying VetraGuard configuration..." -ForegroundColor Yellow
$configSource = "c:\VetraGuard\mosquitto-vetraguard.conf"
$configDest = "C:\Program Files\mosquitto\vetraguard.conf"

try {
    Copy-Item $configSource $configDest -Force -ErrorAction Stop
    Write-Host "  Configuration copied successfully" -ForegroundColor Green
}
catch {
    Write-Host "  ERROR: Failed to copy configuration file" -ForegroundColor Red
    Write-Host "  $($_.Exception.Message)" -ForegroundColor Red
    exit 1
}

# Start mosquitto with new configuration
Write-Host "[4/4] Starting mosquitto with VetraGuard config..." -ForegroundColor Yellow

$mosquittoExe = "C:\Program Files\mosquitto\mosquitto.exe"
$configFile = "C:\Program Files\mosquitto\vetraguard.conf"

if (-not (Test-Path $mosquittoExe)) {
    Write-Host "  ERROR: Mosquitto executable not found at $mosquittoExe" -ForegroundColor Red
    exit 1
}

# Start mosquitto in a new window
Start-Process powershell -ArgumentList @(
    "-NoExit",
    "-Command",
    "& 'C:\Program Files\mosquitto\mosquitto.exe' -c 'C:\Program Files\mosquitto\vetraguard.conf' -v"
) -Verb RunAs

Start-Sleep -Seconds 2

Write-Host ""
Write-Host "=====================================================" -ForegroundColor Cyan
Write-Host "  Mosquitto broker restarted successfully!         " -ForegroundColor Cyan
Write-Host "=====================================================" -ForegroundColor Cyan
Write-Host ""
Write-Host "Configuration: C:\Program Files\mosquitto\vetraguard.conf" -ForegroundColor White
Write-Host "Log file: C:\ProgramData\mosquitto\mosquitto.log" -ForegroundColor White
Write-Host ""
Write-Host "Next steps:" -ForegroundColor Yellow
Write-Host "  1. Check the mosquitto window for any errors" -ForegroundColor Gray
Write-Host "  2. Start the sensors using: .\start-sensors.ps1" -ForegroundColor Gray
Write-Host "  3. Monitor connection stability (should be stable now)" -ForegroundColor Gray
Write-Host ""
