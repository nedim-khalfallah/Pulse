@echo off
echo Stopping service...
sc stop PulseAgent >nul 2>&1
taskkill /F /IM PulseAgent.exe >nul 2>&1
taskkill /F /IM pulse-watchdog.exe >nul 2>&1
timeout /t 2 /nobreak >nul

echo Copying new agent and watchdog...
copy /Y "C:\VetraGuard\pulse-agent\build\bin\Release\PulseAgent.exe" "C:\ProgramData\MediteraSec\Pulse\PulseAgent.exe"
copy /Y "C:\VetraGuard\pulse-agent\build\bin\Release\pulse-watchdog.exe" "C:\ProgramData\MediteraSec\Pulse\pulse-watchdog.exe"

echo Publishing and copying PulseUpdater...
dotnet publish "C:\VetraGuard\pulse-updater" -c Release -o "C:\VetraGuard\pulse-updater\dist"
copy /Y "C:\VetraGuard\pulse-updater\dist\PulseUpdater.exe" "C:\ProgramData\MediteraSec\Pulse\PulseUpdater.exe"

echo Starting service...
sc start PulseAgent >nul 2>&1

echo Done!
pause
