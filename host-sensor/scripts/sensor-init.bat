@echo off
REM VetraGuard Host Sensor - Initialization Script
REM This script generates a unique sensor configuration and registers it with the VetraGuard backend

setlocal enabledelayedexpansion

echo ========================================
echo VetraGuard Host Sensor Setup
echo ========================================
echo.

REM Check if running as administrator
net session >nul 2>&1
if %errorlevel% neq 0 (
    echo ERROR: This script must be run as Administrator
    echo Right-click and select "Run as administrator"
    pause
    exit /b 1
)

REM Get client slug from config or environment
set CLIENT_SLUG=%1
if "%CLIENT_SLUG%"=="" (
    set /p CLIENT_SLUG="Enter your client slug (provided by VetraGuard admin): "
)

if "%CLIENT_SLUG%"=="" (
    echo ERROR: Client slug is required
    pause
    exit /b 1
)

REM Get hostname
for /f "tokens=*" %%A in ('hostname') do set HOSTNAME=%%A

REM Generate unique serial number (CLIENT_SLUG-HOSTNAME or with timestamp if duplicate)
set SERIAL_NUMBER=VG-HS-%CLIENT_SLUG%-%HOSTNAME%

echo.
echo Configuration:
echo   Client Slug: %CLIENT_SLUG%
echo   Hostname: %HOSTNAME%
echo   Serial Number: %SERIAL_NUMBER%
echo.

REM Update sensor_config.json with actual values
set CONFIG_FILE=config\sensor_config.json
set TEMP_CONFIG=config\sensor_config.tmp

if not exist "%CONFIG_FILE%" (
    echo ERROR: sensor_config.json not found
    pause
    exit /b 1
)

REM Replace placeholders in config file
powershell -Command "(Get-Content '%CONFIG_FILE%') -replace '\{CLIENT_SLUG\}', '%CLIENT_SLUG%' -replace '\{HOSTNAME\}', '%HOSTNAME%' | Set-Content '%TEMP_CONFIG%'"
move /y "%TEMP_CONFIG%" "%CONFIG_FILE%" >nul

echo Updated sensor configuration file: %CONFIG_FILE%
echo.

REM Install sensor service (if VetraGuardHostSensor.exe exists)
if exist "VetraGuardHostSensor.exe" (
    echo Installing VetraGuard Host Sensor service...
    sc create VetraGuardHostSensor binPath= "%CD%\VetraGuardHostSensor.exe" start= auto DisplayName= "VetraGuard Host Sensor"
    
    if %errorlevel% equ 0 (
        echo Service installed successfully
        echo Starting service...
        sc start VetraGuardHostSensor
        
        if %errorlevel% equ 0 (
            echo.
            echo ========================================
            echo SUCCESS: VetraGuard Host Sensor is now running
            echo ========================================
            echo.
            echo The sensor will automatically register with your VetraGuard dashboard.
            echo Check your dashboard in 1-2 minutes to see this sensor appear.
            echo.
            echo Sensor Details:
            echo   Serial Number: %SERIAL_NUMBER%
            echo   Client: %CLIENT_SLUG%
            echo   Hostname: %HOSTNAME%
            echo.
        ) else (
            echo WARNING: Service installation succeeded but failed to start
            echo You can start it manually from Services or run: sc start VetraGuardHostSensor
        )
    ) else (
        echo ERROR: Failed to install service
        echo Please check if the service already exists or run as administrator
    )
) else (
    echo.
    echo NOTE: VetraGuardHostSensor.exe not found
    echo Configuration has been updated. Please compile and install the sensor manually.
)

echo.
pause
