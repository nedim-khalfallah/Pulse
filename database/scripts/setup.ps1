# VetraGuard Database Setup Script
# ===================================================================
# This script creates the PostgreSQL database and runs the schema

param(
    [string]$PgHost = "localhost",
    [string]$PgPort = "5432",
    [string]$PgUser = "postgres",
    [string]$PgPassword = "",
    [switch]$SkipMockData
)

Write-Host "==================================================================" -ForegroundColor Cyan
Write-Host " VetraGuard Database Setup" -ForegroundColor Cyan
Write-Host "==================================================================" -ForegroundColor Cyan
Write-Host ""

# Set PostgreSQL password environment variable if provided
if ($PgPassword) {
    $env:PGPASSWORD = $PgPassword
}

# Check if PostgreSQL is installed
Write-Host "[1/5] Checking PostgreSQL installation..." -ForegroundColor Yellow
$psqlPath = Get-Command psql -ErrorAction SilentlyContinue

if (-not $psqlPath) {
    Write-Host "ERROR: PostgreSQL is not installed or not in PATH" -ForegroundColor Red
    Write-Host "Please install PostgreSQL 14+ from: https://www.postgresql.org/download/windows/" -ForegroundColor Red
    exit 1
}

Write-Host "  [OK] PostgreSQL found at: $($psqlPath.Source)" -ForegroundColor Green
Write-Host ""

# Check if database already exists
Write-Host "[2/5] Checking if database 'vetraguard' exists..." -ForegroundColor Yellow
$dbExists = & psql -h $PgHost -p $PgPort -U $PgUser -lqt | Select-String -Pattern "vetraguard"

if ($dbExists) {
    Write-Host "  [WARNING] Database 'vetraguard' already exists" -ForegroundColor Yellow
    $response = Read-Host "Do you want to drop and recreate it? (yes/no)"
    
    if ($response -eq "yes") {
        Write-Host "  Dropping existing database..." -ForegroundColor Yellow
        & psql -h $PgHost -p $PgPort -U $PgUser -c "DROP DATABASE vetraguard;" 2>&1 | Out-Null
        Write-Host "  [OK] Database dropped" -ForegroundColor Green
    }
    else {
        Write-Host "  Skipping database creation" -ForegroundColor Yellow
        Write-Host ""
        Write-Host "[3/5] Applying schema updates (if any)..." -ForegroundColor Yellow
        & psql -h $PgHost -p $PgPort -U $PgUser -d vetraguard -f "..\schema.sql"
        if ($LASTEXITCODE -ne 0) {
            Write-Host "  [ERROR] Schema update failed" -ForegroundColor Red
            exit 1
        }
        Write-Host "  [OK] Schema updated successfully" -ForegroundColor Green
        Write-Host ""
        Write-Host "==================================================================" -ForegroundColor Cyan
        Write-Host " Setup Complete!" -ForegroundColor Green
        Write-Host "==================================================================" -ForegroundColor Cyan
        exit 0
    }
}

# Create database
Write-Host "  Creating database 'vetraguard'..." -ForegroundColor Yellow
& psql -h $PgHost -p $PgPort -U $PgUser -c "CREATE DATABASE vetraguard WITH OWNER = postgres ENCODING = 'UTF8' CONNECTION LIMIT = -1;"

if ($LASTEXITCODE -ne 0) {
    Write-Host "  [ERROR] Database creation failed" -ForegroundColor Red
    exit 1
}

Write-Host "  [OK] Database 'vetraguard' created successfully" -ForegroundColor Green
Write-Host ""

# Run schema
Write-Host "[3/5] Running schema.sql..." -ForegroundColor Yellow
& psql -h $PgHost -p $PgPort -U $PgUser -d vetraguard -f "..\schema.sql"

if ($LASTEXITCODE -ne 0) {
    Write-Host "  [ERROR] Schema creation failed" -ForegroundColor Red
    exit 1
}

Write-Host "  [OK] Schema created successfully" -ForegroundColor Green
Write-Host ""

# Seed mock data
if (-not $SkipMockData) {
    Write-Host "[4/5] Seeding mock data..." -ForegroundColor Yellow
    
    # Check if Node.js is installed for complex seeding
    $nodePath = Get-Command node -ErrorAction SilentlyContinue
    
    if ($nodePath) {
        Write-Host "  Using Node.js for data generation..." -ForegroundColor Yellow
        & node ..\seeds\generate_mock_data.js $PgHost $PgPort $PgUser $PgPassword
        
        if ($LASTEXITCODE -ne 0) {
            Write-Host "  [ERROR] Mock data generation failed" -ForegroundColor Red
            exit 1
        }
    }
    else {
        Write-Host "  Node.js not found, using SQL seed file..." -ForegroundColor Yellow
        & psql -h $PgHost -p $PgPort -U $PgUser -d vetraguard -f "..\seeds\01_generate_mock_data.sql"
        
        if ($LASTEXITCODE -ne 0) {
            Write-Host "  [ERROR] Mock data seeding failed" -ForegroundColor Red
            exit 1
        }
    }
    
    Write-Host "  [OK] Mock data seeded successfully" -ForegroundColor Green
}
else {
    Write-Host "[4/5] Skipping mock data seeding (--SkipMockData flag set)" -ForegroundColor Yellow
}
Write-Host ""

# Verify setup
Write-Host "[5/5] Verifying database setup..." -ForegroundColor Yellow

$tableCount = & psql -h $PgHost -p $PgPort -U $PgUser -d vetraguard -t -c "SELECT COUNT(*) FROM information_schema.tables WHERE table_schema = 'public' AND table_type = 'BASE TABLE';"

Write-Host "  Tables created: $($tableCount.Trim())" -ForegroundColor Green

if (-not $SkipMockData) {
    $userCount = & psql -h $PgHost -p $PgPort -U $PgUser -d vetraguard -t -c "SELECT COUNT(*) FROM users;"
    $sensorCount = & psql -h $PgHost -p $PgPort -U $PgUser -d vetraguard -t -c "SELECT COUNT(*) FROM sensors;"
    $alertCount = & psql -h $PgHost -p $PgPort -U $PgUser -d vetraguard -t -c "SELECT COUNT(*) FROM alerts;"
    
    Write-Host "  Users: $($userCount.Trim())" -ForegroundColor Green
    Write-Host "  Sensors: $($sensorCount.Trim())" -ForegroundColor Green
    Write-Host "  Alerts: $($alertCount.Trim())" -ForegroundColor Green
}

Write-Host ""
Write-Host "==================================================================" -ForegroundColor Cyan
Write-Host " Setup Complete!" -ForegroundColor Green
Write-Host "==================================================================" -ForegroundColor Cyan
Write-Host ""
Write-Host "Database Connection Details:" -ForegroundColor Yellow
Write-Host "  Host: $PgHost" -ForegroundColor White
Write-Host "  Port: $PgPort" -ForegroundColor White
Write-Host "  Database: vetraguard" -ForegroundColor White
Write-Host "  User: $PgUser" -ForegroundColor White
Write-Host ""
Write-Host "Next Steps:" -ForegroundColor Yellow
Write-Host "  1. Set up NestJS backend (cd ..\..\..\backend)" -ForegroundColor White
Write-Host "  2. Configure .env with database credentials" -ForegroundColor White
Write-Host "  3. Run the API server (npm run start:dev)" -ForegroundColor White
Write-Host ""

# Clean up password from environment
if ($PgPassword) {
    Remove-Item Env:\PGPASSWORD
}
