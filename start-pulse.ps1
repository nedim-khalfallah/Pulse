# ===================================================================
#  Pulse -- Full Stack Launcher
# ===================================================================
#  Starts in order:
#    1. Infrastructure    -- PostgreSQL, Mosquitto
#    2. Backend           -- NestJS API       (port 3001)
#    3. Dashboards        -- Admin (3000)  +  Super-Admin (3002)
#    4. Detection Engine  -- Python ML pipeline
#    5. Sensors           -- Unified Pulse C++ Agent
#    6. Browser           -- opens all three dashboards
# ===================================================================

param(
    [switch]$SkipSensors,          # skip C++ sensors (if not yet built)
    [switch]$NoBrowser,            # don't auto-open browser tabs
    [switch]$SkipDetectionEngine   # skip Python detection engine
)

$Root = $PSScriptRoot

# ----------------------------------------------------------------
# Colour helper functions (plain ASCII labels)
# ----------------------------------------------------------------
function Write-Banner { param($t) Write-Host "" ; Write-Host $t -ForegroundColor Cyan }
function Write-Step   { param($t) Write-Host "  >>  $t" -ForegroundColor Yellow }
function Write-OK     { param($t) Write-Host "  OK  $t" -ForegroundColor Green }
function Write-Warn   { param($t) Write-Host "  !!  $t" -ForegroundColor Yellow }
function Write-Fail   { param($t) Write-Host "  XX  $t" -ForegroundColor Red }
function Write-Info   { param($t) Write-Host "      $t" -ForegroundColor Gray }

# ----------------------------------------------------------------
# Admin check
# ----------------------------------------------------------------
$IsAdmin = ([Security.Principal.WindowsPrincipal][Security.Principal.WindowsIdentity]::GetCurrent()).IsInRole(
    [Security.Principal.WindowsBuiltInRole]::Administrator
)

Clear-Host
Write-Host ""
Write-Host "  =================================================" -ForegroundColor Cyan
Write-Host "       Pulse Unified Operations Console Launcher   " -ForegroundColor Cyan
Write-Host "  =================================================" -ForegroundColor Cyan
Write-Host ""
if (-not $IsAdmin) {
    Write-Warn "Not running as Administrator -- Network telemetry capture may be limited."
}

# ===================================================================
# STEP 0 -- Free ports 3000, 3001, 3002
# ===================================================================
Write-Banner "[ 0/6 ] Freeing ports 3000 / 3001 / 3002 ..."

foreach ($Port in @(3000, 3001, 3002)) {
    $conns = Get-NetTCPConnection -LocalPort $Port -ErrorAction SilentlyContinue
    if ($conns) {
        $pids = $conns | Select-Object -ExpandProperty OwningProcess -Unique
        foreach ($pid in $pids) {
            Write-Step "Port $Port in use by PID $pid -- terminating..."
            Stop-Process -Id $pid -Force -ErrorAction SilentlyContinue
        }
    }
}
Start-Sleep -Seconds 2
Write-OK "Ports cleared."

# ===================================================================
# STEP 1 -- Infrastructure: PostgreSQL + Mosquitto
# ===================================================================
Write-Banner "[ 1/6 ] Starting infrastructure services ..."

# PostgreSQL
$pg = Get-Service -Name "postgresql*" -ErrorAction SilentlyContinue
if ($pg) {
    if ($pg.Status -ne "Running") {
        Write-Step "Starting PostgreSQL..."
        try {
            Start-Service -Name $pg.Name -ErrorAction Stop
            Write-OK "PostgreSQL started."
        } catch {
            Write-Warn "Could not start PostgreSQL automatically -- please start it manually."
        }
    } else {
        Write-OK "PostgreSQL already running."
    }
} else {
    Write-Warn "PostgreSQL service not found -- backend may fail to connect to the database."
}

# Mosquitto
$mosq = Get-Service -Name "mosquitto" -ErrorAction SilentlyContinue
if ($mosq) {
    if ($mosq.Status -ne "Running") {
        Write-Step "Starting Mosquitto MQTT broker..."
        try {
            Start-Service -Name "mosquitto" -ErrorAction Stop
            Write-OK "Mosquitto started."
        } catch {
            Write-Warn "Could not start Mosquitto automatically."
        }
    } else {
        Write-OK "Mosquitto already running."
    }
} else {
    $MosqExe  = "C:\Program Files\mosquitto\mosquitto.exe"
    $MosqConf = Join-Path $Root "mosquitto-pulse.conf"
    if (-not (Test-Path $MosqConf)) {
        $MosqConf = Join-Path $Root "mosquitto-vetraguard.conf"
    }
    if (Test-Path $MosqExe) {
        Write-Step "Launching Mosquitto from executable..."
        if (Test-Path $MosqConf) {
            $mosqCmd = "Write-Host 'MQTT Broker (Mosquitto)' -ForegroundColor Cyan; & '$MosqExe' -v -c '$MosqConf'"
        } else {
            $mosqCmd = "Write-Host 'MQTT Broker (Mosquitto)' -ForegroundColor Cyan; & '$MosqExe' -v"
        }
        Start-Process powershell -ArgumentList "-NoExit", "-Command", $mosqCmd
        Write-OK "Mosquitto launched in new window."
        Start-Sleep -Seconds 2
    } else {
        Write-Warn "Mosquitto not found -- sensors and detection engine may fail."
    }
}

# ===================================================================
# STEP 2 -- Backend (NestJS)
# ===================================================================
Write-Banner "[ 2/6 ] Starting Backend API (port 3001) ..."

$BackendPath = Join-Path $Root "backend"
if (Test-Path $BackendPath) {
    $backendCmd = "cd '$BackendPath'; Write-Host '=== Pulse Backend API (NestJS) ===' -ForegroundColor Cyan; npm run start:dev"
    Start-Process powershell -ArgumentList "-NoExit", "-Command", $backendCmd
    Write-OK "Backend starting  -->  http://localhost:3001"
    Write-Info "Swagger docs      -->  http://localhost:3001/api"
} else {
    Write-Fail "Backend directory not found: $BackendPath"
}

# Give NestJS a head-start before dashboards connect
Write-Info "Waiting 10 s for backend to initialise..."
Start-Sleep -Seconds 10

# ===================================================================
# STEP 3 -- Dashboards
# ===================================================================
Write-Banner "[ 3/6 ] Starting Dashboards ..."

# Admin Dashboard (port 3000)
$AdminPath = Join-Path $Root "dashboard-admin\app-src"
if (Test-Path $AdminPath) {
    $adminCmd = "cd '$AdminPath'; Write-Host '=== Admin Dashboard (Next.js) ===' -ForegroundColor Cyan; `$env:PORT=3000; npm run dev"
    Start-Process powershell -ArgumentList "-NoExit", "-Command", $adminCmd
    Write-OK "Admin Dashboard starting  -->  http://localhost:3000"
} else {
    Write-Fail "Admin Dashboard not found: $AdminPath"
}

# Super-Admin Dashboard (port 3002 -- already baked into package.json: next dev -p 3002)
$SuperAdminPath = Join-Path $Root "dashboard-superadmin"
if (Test-Path $SuperAdminPath) {
    $superCmd = "cd '$SuperAdminPath'; Write-Host '=== Super-Admin Dashboard (Next.js) ===' -ForegroundColor Cyan; npm run dev"
    Start-Process powershell -ArgumentList "-NoExit", "-Command", $superCmd
    Write-OK "Super-Admin Dashboard starting  -->  http://localhost:3002"
} else {
    Write-Fail "Super-Admin Dashboard not found: $SuperAdminPath"
}

# ===================================================================
# STEP 4 -- Detection Engine (Python ML pipeline)
# ===================================================================
if (-not $SkipDetectionEngine) {
    Write-Banner "[ 4/6 ] Starting Detection Engine (ML pipeline) ..."

    $EnginePath = Join-Path $Root "detection-engine"
    $EngineMain = Join-Path $EnginePath "src\main.py"
    if (Test-Path $EngineMain) {
        $engineCmd = "cd '$EnginePath'; Write-Host '=== Pulse Threat Detection Engine ===' -ForegroundColor Cyan; python src/main.py"
        Start-Process powershell -ArgumentList "-NoExit", "-Command", $engineCmd
        Write-OK "Detection Engine starting..."
        Start-Sleep -Seconds 3
    } else {
        Write-Fail "Detection Engine main.py not found: $EngineMain"
    }
} else {
    Write-Warn "[ 4/6 ] Detection Engine skipped (-SkipDetectionEngine flag)."
}

# ===================================================================
# STEP 5 -- Pulse Agent (Unified Sensor)
# ===================================================================
if (-not $SkipSensors) {
    Write-Banner "[ 5/6 ] Starting Pulse Unified Agent ..."

    # Pulse C++ Agent
    $AgentExe = Join-Path $Root "pulse-agent\build\bin\Release\PulseAgent.exe"
    if (Test-Path $AgentExe) {
        $AgentDir = Split-Path $AgentExe
        $agentCmd = "cd '$AgentDir'; Write-Host '=== Pulse Unified Agent ===' -ForegroundColor Cyan; .\PulseAgent.exe --console"
        if ($IsAdmin) {
            Start-Process powershell -ArgumentList "-NoExit", "-Command", $agentCmd
            Write-OK "Pulse Unified Agent starting..."
        } else {
            Write-Step "Elevating Agent to Administrator (required for full packet telemetry capture)..."
            Start-Process powershell -ArgumentList "-NoExit", "-Command", $agentCmd -Verb RunAs -ErrorAction SilentlyContinue
            Write-OK "Pulse Unified Agent launching (elevated window)..."
        }
    } else {
        Write-Warn "Pulse Agent executable not found -- skipping."
        Write-Info "Expected: $AgentExe"
    }
} else {
    Write-Warn "[ 5/6 ] Sensors skipped (-SkipSensors flag)."
}

# ===================================================================
# STEP 6 -- Open browser tabs
# ===================================================================
if (-not $NoBrowser) {
    Write-Banner "[ 6/6 ] Waiting for Next.js to compile, then opening browser ..."
    Write-Info "Waiting 15 s for dashboards to finish compiling..."
    Start-Sleep -Seconds 15

    $urls = @(
        @{ Label = "Admin Dashboard";       Url = "http://localhost:3000" },
        @{ Label = "Super-Admin Dashboard"; Url = "http://localhost:3002" },
        @{ Label = "Backend Swagger";       Url = "http://localhost:3001/api" }
    )

    foreach ($entry in $urls) {
        try {
            Invoke-WebRequest -Uri $entry.Url -UseBasicParsing -TimeoutSec 5 -ErrorAction Stop | Out-Null
            Write-OK "$($entry.Label) is up -- opening tab..."
        } catch {
            Write-Warn "$($entry.Label) not yet ready -- opening anyway..."
        }
        Start-Process $entry.Url
        Start-Sleep -Milliseconds 600
    }
} else {
    Write-Warn "[ 6/6 ] Browser launch skipped (-NoBrowser flag)."
}

# ===================================================================
# SUMMARY
# ===================================================================
Write-Host ""
Write-Host "  =================================================" -ForegroundColor Cyan
Write-Host "       Pulse Stack is Running                      " -ForegroundColor Cyan
Write-Host "  =================================================" -ForegroundColor Cyan
Write-Host "  Backend API        -->  http://localhost:3001     " -ForegroundColor White
Write-Host "  Swagger Docs       -->  http://localhost:3001/api " -ForegroundColor White
Write-Host "  Admin Dashboard    -->  http://localhost:3000     " -ForegroundColor White
Write-Host "  Super-Admin        -->  http://localhost:3002     " -ForegroundColor White
Write-Host "  -------------------------------------------------" -ForegroundColor DarkCyan
Write-Host "  Admin creds:       jane.admin@pulse.local         " -ForegroundColor Gray
Write-Host "                     Pulse2026!                     " -ForegroundColor Gray
Write-Host "  Super-Admin creds: superadmin@pulse.local         " -ForegroundColor Gray
Write-Host "                     SuperAdmin123!                 " -ForegroundColor Gray
Write-Host "  -------------------------------------------------" -ForegroundColor DarkCyan
Write-Host "  Flags: -SkipSensors  -SkipDetectionEngine  -NoBrowser" -ForegroundColor DarkGray
Write-Host "  =================================================" -ForegroundColor Cyan
Write-Host ""
