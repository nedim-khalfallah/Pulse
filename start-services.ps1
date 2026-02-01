# Start VetraGuard Services
# Backend:              Port 3001
# Admin Dashboard:      Port 3000
# Super Admin Dashboard: Port 3002

Write-Host "Starting VetraGuard Services..." -ForegroundColor Green

# Kill any processes using the required ports
$Ports = @(3000, 3001, 3002)
foreach ($Port in $Ports) {
    $Connections = Get-NetTCPConnection -LocalPort $Port -ErrorAction SilentlyContinue
    if ($Connections) {
        $ProcessIds = $Connections | Select-Object -ExpandProperty OwningProcess -Unique
        foreach ($ProcessId in $ProcessIds) {
            Write-Host "Port $Port is in use by PID $ProcessId. Killing process..." -ForegroundColor Yellow
            Stop-Process -Id $ProcessId -Force -ErrorAction SilentlyContinue
        }
    }
}
Start-Sleep -Seconds 2

# Backend (Port 3001)
$BackendPath = Join-Path $PSScriptRoot "backend"
if (Test-Path $BackendPath) {
    Write-Host "Starting Backend on port 3001..." -ForegroundColor Cyan
    Start-Process powershell -ArgumentList "-NoExit", "-Command", "cd '$BackendPath'; npm run start:dev"
}
else {
    Write-Host "Backend directory not found at $BackendPath" -ForegroundColor Red
}

# Wait for backend to start before dashboards
Start-Sleep -Seconds 3

# Admin Dashboard (Port 3000)
$AdminPath = Join-Path $PSScriptRoot "dashboard-admin\app-src"
if (Test-Path $AdminPath) {
    Write-Host "Starting Admin Dashboard on port 3000..." -ForegroundColor Cyan
    Start-Process powershell -ArgumentList "-NoExit", "-Command", "cd '$AdminPath'; `$env:PORT=3000; npm run dev"
}
else {
    Write-Host "Admin Dashboard directory not found at $AdminPath" -ForegroundColor Red
}

# Super Admin Dashboard (Port 3002)
$SuperAdminPath = Join-Path $PSScriptRoot "dashboard-superadmin"
if (Test-Path $SuperAdminPath) {
    Write-Host "Starting Super Admin Dashboard on port 3002..." -ForegroundColor Cyan
    Start-Process powershell -ArgumentList "-NoExit", "-Command", "cd '$SuperAdminPath'; `$env:PORT=3002; npm run dev"
}
else {
    Write-Host "Super Admin Dashboard directory not found at $SuperAdminPath" -ForegroundColor Red
}

Write-Host "" -ForegroundColor Green
Write-Host "========================================" -ForegroundColor Cyan
Write-Host "VetraGuard Services Starting..." -ForegroundColor Cyan
Write-Host "========================================" -ForegroundColor Cyan
Write-Host "Backend API:           http://localhost:3001" -ForegroundColor White
Write-Host "Admin Dashboard:       http://localhost:3000" -ForegroundColor White
Write-Host "Super Admin Dashboard: http://localhost:3002" -ForegroundColor White
Write-Host "========================================" -ForegroundColor Cyan
Write-Host "Check the new terminal windows for status." -ForegroundColor Yellow
