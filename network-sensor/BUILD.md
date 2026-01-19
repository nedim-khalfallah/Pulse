# Building VetraGuard Network Sensor

## Prerequisites

### 1. Install Npcap
Download and install [Npcap](https://npcap.com/#download) with:
- ✅ WinPcap API-compatible mode
- ✅ Install Npcap in WinPcap API-compatible Mode

### 2. Install vcpkg
```powershell
git clone https://github.com/Microsoft/vcpkg.git c:\vcpkg
cd c:\vcpkg
.\bootstrap-vcpkg.bat
.\vcpkg integrate install
```

### 3. Install Dependencies
```powershell
cd c:\vcpkg
.\vcpkg install zlib:x64-windows
.\vcpkg install nlohmann-json:x64-windows
.\vcpkg install paho-mqtt:x64-windows
.\vcpkg install paho-mqttpp3:x64-windows
```

## Build Steps

### 1. Configure with CMake
```powershell
cd c:\VetraGuard\network-sensor
mkdir build
cd build
cmake .. -DCMAKE_TOOLCHAIN_FILE=c:\vcpkg\scripts\buildsystems\vcpkg.cmake
```

### 2. Build
```powershell
cmake --build . --config Release
```

### 3. Output
Executable and config will be in: `build\bin\Release\`

## Running

### Console Mode
```powershell
cd build\bin\Release
.\VetraGuardNetworkSensor.exe --console
```

### Install as Service
```powershell
.\VetraGuardNetworkSensor.exe --install
Start-Service VetraGuardNetworkSensor
```

## Troubleshooting

### Packet Capture Issues
- Ensure Npcap is installed with WinPcap compatibility
- Run as Administrator for packet capture permissions
- Check firewall settings

### MQTT Connection Failed
- Verify MQTT broker is running: `mosquitto -v`
- Check `sensor_config.json` broker settings
- Test connectivity: `telnet localhost 1883`

### Build Errors
- Ensure all vcpkg packages are installed for x64-windows
- Verify CMake can find vcpkg toolchain
- Check Visual Studio is installed (MSVC compiler)

## Development

### Debug Build
```powershell
cmake --build . --config Debug
```

### Clean Build
```powershell
cmake --build . --target clean
cmake --build . --config Release
```
