#Requires -Version 5.1
<#
.SYNOPSIS
    VetraGuard Dev Stack Launcher
    Starts Backend (3001), Admin Dashboard (3000), Super Admin (3002)

.USAGE
    .\start-services.ps1                # start everything
    .\start-services.ps1 -Backend       # backend only
    .\start-services.ps1 -Admin         # admin dashboard only
    .\start-services.ps1 -SuperAdmin    # superadmin only
#>

param(
    [switch]$Backend,
    [switch]$Admin,
    [switch]$SuperAdmin
)

$Root        = $PSScriptRoot
$BackendPath = Join-Path $Root "backend"
$AdminPath   = Join-Path $Root "dashboard-admin\app-src"
$SAPath      = Join-Path $Root "dashboard-superadmin"

# If no flags, run everything
$All = -not ($Backend -or $Admin -or $SuperAdmin)

# ---------------------------------------------------------------------------
function Kill-Port([int]$Port) {
    $conns = Get-NetTCPConnection -LocalPort $Port -ErrorAction SilentlyContinue
    if ($conns) {
        $ids = $conns | Select-Object -ExpandProperty OwningProcess -Unique
        foreach ($id in $ids) {
            $proc = Get-Process -Id $id -ErrorAction SilentlyContinue
            if ($proc) {
                Write-Host "  [WARN] Port $Port used by '$($proc.Name)' (PID $id) - terminating" -ForegroundColor Yellow
                Stop-Process -Id $id -Force -ErrorAction SilentlyContinue
            }
        }
    }
}

function Start-ServiceWindow([string]$Label, [string]$WorkDir, [string]$Cmd, [string]$Color) {
    if (-not (Test-Path $WorkDir)) {
        Write-Host "  [ERROR] $Label - directory not found: $WorkDir" -ForegroundColor Red
        return
    }

    # Build the command that runs inside the new window
    $inner = "Set-Location '$WorkDir'; Write-Host '' ; Write-Host '  [$Label]' -ForegroundColor $Color ; Write-Host '' ; $Cmd"
    Start-Process powershell -ArgumentList "-NoExit", "-Command", $inner -WindowStyle Normal
    Write-Host "  [OK]   $Label" -ForegroundColor $Color
}

# ---------------------------------------------------------------------------
Clear-Host

Write-Host ""
Write-Host "  ========================================" -ForegroundColor Green
Write-Host "   VetraGuard Dev Stack" -ForegroundColor Green
Write-Host "  ========================================" -ForegroundColor Green
Write-Host ""

# Free ports
Write-Host "  Freeing ports 3000, 3001, 3002..." -ForegroundColor DarkGray
Kill-Port 3000
Kill-Port 3001
Kill-Port 3002
Start-Sleep -Milliseconds 800

Write-Host ""

# Launch services
if ($All -or $Backend) {
    Start-ServiceWindow `
        -Label   "Backend API  :3001" `
        -WorkDir $BackendPath `
        -Cmd     "npm run start:dev" `
        -Color   "Magenta"
    # Give NestJS time to boot before dashboards start making requests
    Write-Host "  Waiting for backend to initialise (4s)..." -ForegroundColor DarkGray
    Start-Sleep -Seconds 4
}

if ($All -or $Admin) {
    Start-ServiceWindow `
        -Label   "Admin Dashboard  :3000" `
        -WorkDir $AdminPath `
        -Cmd     "`$env:PORT=3000; npm run dev" `
        -Color   "Cyan"
}

if ($All -or $SuperAdmin) {
    Start-ServiceWindow `
        -Label   "Super Admin  :3002" `
        -WorkDir $SAPath `
        -Cmd     "`$env:PORT=3002; npm run dev" `
        -Color   "Blue"
}

# Summary
Write-Host ""
Write-Host "  ========================================" -ForegroundColor Green
Write-Host "   Services starting in separate windows" -ForegroundColor Green
Write-Host "  ========================================" -ForegroundColor Green
Write-Host ""

if ($All -or $Backend)    { Write-Host "  Backend API     ->  http://localhost:3001" -ForegroundColor Magenta }
if ($All -or $Admin)      { Write-Host "  Admin Dashboard ->  http://localhost:3000" -ForegroundColor Cyan    }
if ($All -or $SuperAdmin) { Write-Host "  Super Admin     ->  http://localhost:3002" -ForegroundColor Blue    }

Write-Host ""
Write-Host "  Check the new terminal windows for logs." -ForegroundColor DarkGray
Write-Host ""
