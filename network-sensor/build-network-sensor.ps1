#!/usr/bin/env pwsh
# Network Sensor Build Script
# This script will install vcpkg, dependencies, and build the network sensor

Write-Host "========================================" -ForegroundColor Cyan
Write-Host " Network Sensor Build Script" -ForegroundColor Cyan
Write-Host "========================================" -ForegroundColor Cyan
Write-Host ""

# Step 1: Check/Install vcpkg
Write-Host "[1/5] Checking vcpkg installation..." -ForegroundColor Yellow
if (!(Test-Path "C:\vcpkg\vcpkg.exe")) {
    Write-Host "  vcpkg not found. Installing..." -ForegroundColor Green
    Write-Host "  This may take 5-10 minutes..." -ForegroundColor Yellow
    
    cd C:\
    git clone https://github.com/Microsoft/vcpkg.git
    cd vcpkg
    .\bootstrap-vcpkg.bat
    
    Write-Host "  ✓ vcpkg installed" -ForegroundColor Green
}
else {
    Write-Host "  ✓ vcpkg already installed" -ForegroundColor Green
}

# Step 2: Install dependencies
Write-Host ""
Write-Host "[2/5] Installing dependencies..." -ForegroundColor Yellow
Write-Host "  This may take 10-15 minutes..." -ForegroundColor Yellow

cd C:\vcpkg

Write-Host "  Installing nlohmann-json..." -ForegroundColor Cyan
.\vcpkg install nlohmann-json:x64-windows

Write-Host "  Installing zlib..." -ForegroundColor Cyan
.\vcpkg install zlib:x64-windows

Write-Host "  Installing paho-mqtt..." -ForegroundColor Cyan
.\vcpkg install paho-mqtt:x64-windows

Write-Host "  ✓ All dependencies installed" -ForegroundColor Green

# Step 3: Configure CMake
Write-Host ""
Write-Host "[3/5] Configuring CMake..." -ForegroundColor Yellow

cd c:\VetraGuard\network-sensor

# Remove old build if exists
if (Test-Path "build") {
    Write-Host "  Removing old build directory..." -ForegroundColor Yellow
    Remove-Item -Recurse -Force build
}

# Create build directory
New-Item -ItemType Directory -Path "build" -Force | Out-Null
cd build

# Run CMake
Write-Host "  Running CMake configuration..." -ForegroundColor Cyan
cmake .. -DCMAKE_TOOLCHAIN_FILE=C:/vcpkg/scripts/buildsystems/vcpkg.cmake

if ($LASTEXITCODE -ne 0) {
    Write-Host "  ✗ CMake configuration failed!" -ForegroundColor Red
    exit 1
}

Write-Host "  ✓ CMake configured" -ForegroundColor Green

# Step 4: Build
Write-Host ""
Write-Host "[4/5] Building network sensor..." -ForegroundColor Yellow
Write-Host "  This may take 2-3 minutes..." -ForegroundColor Yellow

cmake --build . --config Release

if ($LASTEXITCODE -ne 0) {
    Write-Host "  ✗ Build failed!" -ForegroundColor Red
    exit 1
}

Write-Host "  ✓ Build completed" -ForegroundColor Green

# Step 5: Verify
Write-Host ""
Write-Host "[5/5] Verifying build..." -ForegroundColor Yellow

$exePath = "bin\Release\VetraGuardNetworkSensor.exe"
if (Test-Path $exePath) {
    $fileInfo = Get-Item $exePath
    Write-Host "  ✓ Executable created: $exePath" -ForegroundColor Green
    Write-Host "  Size: $($fileInfo.Length) bytes" -ForegroundColor White
}
else {
    Write-Host "  ✗ Executable not found!" -ForegroundColor Red
    exit 1
}

# Success!
Write-Host ""
Write-Host "========================================" -ForegroundColor Cyan
Write-Host " Build Complete!" -ForegroundColor Green
Write-Host "========================================" -ForegroundColor Cyan
Write-Host ""
Write-Host "To run the network sensor in console mode:" -ForegroundColor White
Write-Host "  cd c:\VetraGuard\network-sensor\build\bin\Release" -ForegroundColor Cyan
Write-Host "  .\VetraGuardNetworkSensor.exe --console" -ForegroundColor Cyan
Write-Host ""
Write-Host "Note: Make sure you've run the setup wizard to create" -ForegroundColor Yellow
Write-Host "the network sensor configuration file first!" -ForegroundColor Yellow
Write-Host ""
