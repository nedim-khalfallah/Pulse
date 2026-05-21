@echo off
echo Stopping service...
sc stop PulseAgent >nul 2>&1
taskkill /F /IM PulseAgent.exe >nul 2>&1
timeout /t 2 /nobreak >nul

echo Copying new agent...
copy /Y "C:\VetraGuard\pulse-agent\build\bin\Release\PulseAgent.exe" "C:\ProgramData\MediteraSec\Pulse\PulseAgent.exe"

echo Starting service...
sc start PulseAgent >nul 2>&1

echo Done!
pause
