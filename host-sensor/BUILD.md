# VetraGuard Host Sensor - Quick Build Guide

## Prerequisites Check

Before building, ensure you have:

1. **Visual Studio 2022** with C++ Desktop Development
2. **CMake** 3.20+
3. **vcpkg** installed and integrated

## Step-by-Step Build

### 1. Install vcpkg (if not already installed)

```powershell
# Clone vcpkg to C:\vcpkg
git clone https://github.com/Microsoft/vcpkg.git C:\vcpkg
cd C:\vcpkg

# Bootstrap
.\bootstrap-vcpkg.bat

# Integrate with system
.\vcpkg integrate install
```

### 2. Install Dependencies

```powershell
cd C:\vcpkg

# Install all required packages
.\vcpkg install zlib:x64-windows
.\vcpkg install paho-mqttpp3:x64-windows
.\vcpkg install nlohmann-json:x64-windows
```

This may take 10-15 minutes depending on your system.

### 3. Configure Project

```powershell
cd C:\VetraGuard\host-sensor

# Configure with CMake (specify vcpkg toolchain)
cmake -B build -S . -DCMAKE_TOOLCHAIN_FILE=C:/vcpkg/scripts/buildsystems/vcpkg.cmake
```

### 4. Build

```powershell
# Build Release configuration
cmake --build build --config Release

# Output will be in: build\bin\Release\VetraGuardHostSensor.exe
```

### 5. Test Run (Console Mode)

```powershell
# Copy config to output directory (already done by CMake)
# Run in console mode (requires Administrator)
.\build\bin\Release\VetraGuardHostSensor.exe --console
```

## Troubleshooting

### CMake can't find packages

Make sure you specified the vcpkg toolchain file:
```powershell
-DCMAKE_TOOLCHAIN_FILE=C:/vcpkg/scripts/buildsystems/vcpkg.cmake
```

### Build errors about missing headers

Verify all vcpkg packages are installed:
```powershell
.\vcpkg list
```

Should show:
- zlib:x64-windows
- paho-mqttpp3:x64-windows
- nlohmann-json:x64-windows
- paho-mqtt3as:x64-windows (dependency)

### "Access Denied" when running

The sensor requires Administrator privileges. Right-click PowerShell and select "Run as Administrator".

### MQTT connection fails

1. Ensure you have an MQTT broker running (e.g., Mosquitto)
2. Check `sensor_config.json` has correct broker host/port
3. Test broker connectivity: `mosquitto_pub -h localhost -t test -m "hello"`

## Quick Test Setup

### Install Mosquitto MQTT Broker

```powershell
# Using Chocolatey
choco install mosquitto

# Or download from: https://mosquitto.org/download/
```

### Start Mosquitto

```powershell
# Start broker
mosquitto -v

# In another terminal, subscribe to telemetry topic
mosquitto_sub -h localhost -t "vetraguard/telemetry/host" -v
```

### Run the Sensor

```powershell
# In another terminal (as Administrator)
cd C:\VetraGuard\host-sensor
.\build\bin\Release\VetraGuardHostSensor.exe --console
```

You should see:
1. Sensor starting and connecting to MQTT
2. Collectors starting
3. Batches being created every 30 seconds
4. Messages appearing in the mosquitto_sub terminal (compressed binary data)

Press Ctrl+C to stop.

## Next Steps

- Review README.md for service installation
- Customize sensor_config.json for your environment
- Set up the central detection engine to receive telemetry
