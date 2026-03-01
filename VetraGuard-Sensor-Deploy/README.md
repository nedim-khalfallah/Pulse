# VetraGuard Sensor Installation Guide

## System Requirements

- **Operating System**: Windows 10/11 (64-bit)
- **.NET Runtime**: .NET 8.0 Runtime (included in installer)
- **Permissions**: Administrator privileges required
- **Network**: Internet connection for backend API communication

## Installation Steps

### 1. Extract the Package

Extract `VetraGuard-Sensor-Setup-v1.0.zip` to a temporary folder.

### 2. Run the Setup Wizard

1. Right-click `VetraGuardSensorSetup.exe`
2. Select **"Run as Administrator"**
3. Follow the installation wizard

### 3. Configuration

You will need the following information from your VetraGuard administrator:

- **Client ID**: Your organization's unique identifier (e.g., `acme-corp`)
- **API Key**: Sensor registration key (e.g., `acme_sk_abc123...`)
- **Backend URL**: VetraGuard backend address (e.g., `https://vetraguard.yourcompany.com:3001`)

### 4. Installation Process

The wizard will automatically:

1. ✓ Validate your credentials with the backend
2. ✓ Generate sensor configuration
3. ✓ Register the sensor
4. ✓ Deploy sensor binary
5. ✓ Install Windows service
6. ✓ Start the monitoring service

## Post-Installation

### Verify Service is Running

```powershell
Get-Service VetraGuardHostSensor
```

Expected output:
```
Status   Name                               DisplayName
------   ----                               -----------
Running  VetraGuardHostSensor               VetraGuard Host Sensor
```

### Check Logs

View sensor logs at:
```
C:\ProgramData\VetraGuard\sensor.log
```

### Verify Connectivity

Log into your VetraGuard dashboard to confirm the sensor appears in the Sensors list.

## Troubleshooting

### Installation Fails

- **Error**: "Access Denied"
  - **Solution**: Ensure you ran the installer as Administrator

- **Error**: "Client ID not recognized"
  - **Solution**: Verify the Client ID with your administrator

- **Error**: "Cannot reach backend server"
  - **Solution**: Check firewall settings and backend URL

### Service Won't Start

```powershell
# Check service status
Get-Service VetraGuardHostSensor | Format-List *

# View Windows Event Logs
Get-EventLog -LogName Application -Source VetraGuardHostSensor -Newest 10
```

### Configuration Changes

To reconfigure the sensor:

1. Stop the service:
```powershell
Stop-Service VetraGuardHostSensor
```

2. Edit configuration:
```
C:\Program Files\VetraGuard\sensor_config.json
```

3. Restart the service:
```powershell
Start-Service VetraGuardHostSensor
```

## Uninstallation

To remove VetraGuard Sensor:

```powershell
# Stop the service
Stop-Service VetraGuardHostSensor

# Remove the service
sc.exe delete VetraGuardHostSensor

# Delete files
Remove-Item "C:\Program Files\VetraGuard" -Recurse -Force
Remove-Item "C:\ProgramData\VetraGuard" -Recurse -Force
```

## Support

For technical support, contact your VetraGuard administrator or visit:
https://vetraguard.io/support
