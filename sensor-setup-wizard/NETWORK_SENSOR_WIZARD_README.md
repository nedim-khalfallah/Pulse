# VetraGuard Network Sensor Setup Wizard

## Overview

The VetraGuard Sensor Setup Wizard now supports both **Host Sensors** and **Network Sensors**. This allows you to easily configure and deploy either type of sensor with the appropriate settings.

## Features

### Network Sensor Support
- ✅ Network-specific configuration model (`NetworkSensorConfig`)
- ✅ Dedicated configuration service (`NetworkConfigService`)
- ✅ Interactive sensor type selection UI
- ✅ Automatic network interface detection
- ✅ Protocol analyzer configuration (TCP, UDP, HTTP, DNS)
- ✅ Packet capture settings
- ✅ Auto-registration support

## Files Created

### Core Models
- **`VetraGuard.SensorSetup.Core/Models/NetworkSensorConfig.cs`**
  - Network sensor configuration model
  - Includes capture config, analyzers config, network MQTT settings
  - Serial number format: `VG-NS-{clientSlug}-{hostname}`

### Services
- **`VetraGuard.SensorSetup.Core/Services/NetworkConfigService.cs`**
  - Configuration creation and management
  - Network interface enumeration
  - JSON serialization/deserialization

### UI Views
- **`VetraGuard.SensorSetup.UI/Views/SensorTypeView.xaml`**
  - Interactive sensor type selection
  - Visual cards for host and network sensors
  - Requirements information panel

- **`VetraGuard.SensorSetup.UI/Views/SensorTypeView.xaml.cs`**
  - Code-behind for sensor type selection
  - Card interaction handlers

## Configuration Structure

### Network Sensor Config

```json
{
  "serialNumber": "VG-NS-clientslug-HOSTNAME",
  "clientSlug": "client-identifier",
  "sensorId": "network-sensor-hostname",
  "apiKey": "your-api-key",
  "backendUrl": "http://localhost:3001",
  "mqtt": {
    "brokerHost": "localhost",
    "brokerPort": 1883,
    "clientId": "vetraguard_network_sensor",
    "topic": "vetraguard/telemetry/network",
    "qos": 1,
    "keepAliveSeconds": 90,
    "reconnectIntervalSeconds": 5
  },
  "batching": {
    "intervalSeconds": 30,
    "maxEventsPerBatch": 1000
  },
  "compression": {
    "enabled": true,
    "level": 6
  },
  "capture": {
    "interface": "auto",
    "promiscuousMode": true,
    "bufferSizeMb": 10,
    "snapshotLength": 65535,
    "bpfFilter": ""
  },
  "analyzers": {
    "tcp": {
      "enabled": true,
      "trackConnections": true,
      "detectPortScans": true,
      "detectSynFloods": true
    },
    "udp": {
      "enabled": true,
      "detectAmplification": true
    },
    "http": {
      "enabled": true,
      "parseHeaders": true,
      "detectAnomalies": true
    },
    "dns": {
      "enabled": true,
      "detectTunneling": true,
      "detectDga": true
    }
  },
  "logging": {
    "level": "INFO",
    "logToFile": true,
    "logFilePath": "C:\\ProgramData\\VetraGuard\\network_sensor.log"
  }
}
```

## Usage

### Building the Wizard

```powershell
cd c:\VetraGuard\sensor-setup-wizard
dotnet build VetraGuard.SensorSetup.sln --configuration Release
```

### Running the Wizard

```powershell
# Run as Administrator (required for sensor installation)
.\publish\VetraGuard.SensorSetup.exe
```

### Wizard Flow

1. **Welcome** - Introduction screen
2. **Sensor Type Selection** (NEW) - Choose Host or Network Sensor
3. **Credentials** - Enter client slug, API key, backend URL
4. **Validation** - Verify credentials with backend
5. **Installation** - Install and configure the selected sensor
6. **Success** - Installation complete

## Network Interface Selection

The Network Sensor Config Service includes automatic network interface detection:

```csharp
var networkConfigService = new NetworkConfigService();
var interfaces = networkConfigService.GetNetworkInterfaces();
// Returns: ["auto", "Ethernet (Intel I211)", "Wi-Fi (Realtek 8822CE)", ...]
```

By default, the network sensor uses `"auto"` which automatically selects the best interface.

## Integration Points

### Host Sensor
- Serial Number: `VG-HS-{clientSlug}-{hostname}`
- MQTT Client ID: `vetraguard_host_sensor`
- MQTT Topic: `vetraguard/telemetry/host`
- Config Path: `C:\ProgramData\VetraGuard\sensor_config.json`
- Executable: `VetraGuardHostSensor.exe`

### Network Sensor  
- Serial Number: `VG-NS-{clientSlug}-{hostname}`
- MQTT Client ID: `vetraguard_network_sensor`
- MQTT Topic: `vetraguard/telemetry/network`
- Config Path: `C:\ProgramData\VetraGuard\network_sensor_config.json`
- Executable: `VetraGuardNetworkSensor.exe`

## Next Steps

### To Complete Integration:

1. **Update InstallationView** to handle network sensor installation
   - Copy network sensor executable
   - Register as Windows service
   - Start service

2. **Add Network Interface Selection**  
   - Optional view after sensor type selection for network sensors
   - Allow user to choose specific interface or use "auto"

3. **Update SuccessView**
   - Show sensor-specific success information
   - Display relevant configuration details

4. **Compile and Test**
   ```powershell
   # Build the project
   cd c:\VetraGuard\sensor-setup-wizard
   msbuild VetraGuard.SensorSetup.sln /p:Configuration=Release
   
   # Test network sensor setup
   .\bin\Release\VetraGuard.SensorSetup.exe
   ```

## Requirements

- Windows 10/11 or Windows Server 2016+
- .NET 6.0 or later
- Administrator privileges
- For Network Sensor: Npcap driver installed

## Troubleshooting

### Network Interface Not Detected
- Ensure Npcap is installed
- Run wizard as Administrator
- Check network adapters are enabled

### Configuration Save Failed
- Run wizard as Administrator
- Verify `C:\ProgramData\VetraGuard` directory permissions

### Validation Failed
- Verify backend is running
- Check backend URL is correct
- Confirm API key is valid
- Ensure client slug exists in database

## Related Documentation

- [Network Sensor Implementation Walkthrough](file:///C:/Users/knedi/.gemini/antigravity/brain/e49527aa-7569-4377-81d8-cd00034b44fd/walkthrough.md)
- [Implementation Plan](file:///C:/Users/knedi/.gemini/antigravity/brain/e49527aa-7569-4377-81d8-cd00034b44fd/implementation_plan.md)
