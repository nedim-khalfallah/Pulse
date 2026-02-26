# ===================================================================
# VetraGuard - Network Sensor Diagnostics
# ===================================================================
# This script checks for common network sensor issues
# ===================================================================

Write-Host "=====================================================" -ForegroundColor Cyan
Write-Host "  VetraGuard Network Sensor Diagnostics            " -ForegroundColor Cyan
Write-Host "=====================================================" -ForegroundColor Cyan
Write-Host ""

# Check if running as Administrator
$isAdmin = ([Security.Principal.WindowsPrincipal][Security.Principal.WindowsIdentity]::GetCurrent()).IsInRole([Security.Principal.WindowsBuiltInRole]::Administrator)

Write-Host "[1/5] Checking Administrator Privileges..." -ForegroundColor Yellow
if ($isAdmin) {
    Write-Host "  ✓ Running as Administrator" -ForegroundColor Green
}
else {
    Write-Host "  ✗ NOT running as Administrator" -ForegroundColor Red
    Write-Host "  Network sensor requires Administrator privileges for packet capture" -ForegroundColor Yellow
}
Write-Host ""

# Check for Npcap
Write-Host "[2/5] Checking for Npcap installation..." -ForegroundColor Yellow
$npcapService = Get-Service -Name "npcap" -ErrorAction SilentlyContinue
if ($npcapService) {
    Write-Host "  ✓ Npcap service found: $($npcapService.Status)" -ForegroundColor Green
    if ($npcapService.Status -ne "Running") {
        Write-Host "  ⚠ Npcap service is not running - attempting to start..." -ForegroundColor Yellow
        try {
            Start-Service -Name "npcap" -ErrorAction Stop
            Write-Host "  ✓ Npcap service started" -ForegroundColor Green
        }
        catch {
            Write-Host "  ✗ Failed to start Npcap service: $($_.Exception.Message)" -ForegroundColor Red
        }
    }
}
else {
    Write-Host "  ✗ Npcap service not found" -ForegroundColor Red
    Write-Host "  Npcap is required for packet capture" -ForegroundColor Yellow
    Write-Host "  Download from: https://npcap.com/" -ForegroundColor Cyan
}
Write-Host ""

# Check for sensor executable
Write-Host "[3/5] Checking for network sensor executable..." -ForegroundColor Yellow
$sensorPath = "c:\VetraGuard\network-sensor\build\bin\Release\VetraGuardNetworkSensor.exe"
if (Test-Path $sensorPath) {
    Write-Host "  ✓ Network sensor executable found" -ForegroundColor Green
}
else {
    Write-Host "  ✗ Network sensor executable not found at:" -ForegroundColor Red
    Write-Host "    $sensorPath" -ForegroundColor Yellow
    Write-Host "  You may need to rebuild the sensor" -ForegroundColor Yellow
}
Write-Host ""

# Check network interfaces
Write-Host "[4/5] Checking network interfaces..." -ForegroundColor Yellow
$adapters = Get-NetAdapter | Where-Object { $_.Status -eq "Up" }
if ($adapters) {
    Write-Host "  ✓ Found $($adapters.Count) active network adapter(s):" -ForegroundColor Green
    foreach ($adapter in $adapters) {
        Write-Host "    - $($adapter.Name) ($($adapter.InterfaceDescription))" -ForegroundColor Gray
    }
}
else {
    Write-Host "  ✗ No active network adapters found" -ForegroundColor Red
}
Write-Host ""

# Check mosquitto
Write-Host "[5/5] Checking MQTT broker (Mosquitto)..." -ForegroundColor Yellow
$mosquittoProcess = Get-Process -Name "mosquitto" -ErrorAction SilentlyContinue
if ($mosquittoProcess) {
    Write-Host "  ✓ Mosquitto broker is running (PID: $($mosquittoProcess.Id))" -ForegroundColor Green
}
else {
    Write-Host "  ✗ Mosquitto broker is not running" -ForegroundColor Red
    Write-Host "  Network sensor requires MQTT broker for telemetry" -ForegroundColor Yellow
}
Write-Host ""

# Summary
Write-Host "=====================================================" -ForegroundColor Cyan
Write-Host "  Diagnostic Summary                                " -ForegroundColor Cyan
Write-Host "=====================================================" -ForegroundColor Cyan
Write-Host ""

$issues = @()
if (-not $isAdmin) { $issues += "Not running as Administrator" }
if (-not $npcapService) { $issues += "Npcap not installed" }
if ($npcapService -and $npcapService.Status -ne "Running") { $issues += "Npcap service not running" }
if (-not (Test-Path $sensorPath)) { $issues += "Network sensor executable not found" }
if (-not $mosquittoProcess) { $issues += "Mosquitto broker not running" }

if ($issues.Count -eq 0) {
    Write-Host "✓ All checks passed! Network sensor should work." -ForegroundColor Green
    Write-Host ""
    Write-Host "To start the network sensor:" -ForegroundColor Cyan
    Write-Host "  cd c:\VetraGuard\network-sensor\build\bin\Release" -ForegroundColor White
    Write-Host "  .\VetraGuardNetworkSensor.exe --console" -ForegroundColor White
}
else {
    Write-Host "✗ Found $($issues.Count) issue(s):" -ForegroundColor Red
    foreach ($issue in $issues) {
        Write-Host "  - $issue" -ForegroundColor Yellow
    }
    Write-Host ""
    Write-Host "Fix these issues before running the network sensor." -ForegroundColor Yellow
}
Write-Host ""
