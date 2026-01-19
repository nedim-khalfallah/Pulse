# VetraGuard Host Sensor

A lightweight Windows host-based intrusion detection sensor that monitors system activity and forwards telemetry to a central detection engine via MQTT.

## Features

- **Process Monitoring**: Track process creation and termination using Event Tracing for Windows (ETW)
- **File Monitoring**: Monitor file system changes in configured directories
- **Network Monitoring**: Track network connections using Windows IP Helper API
- **Efficient Data Handling**: Batching and zlib compression to minimize network usage
- **MQTT Integration**: Reliable telemetry forwarding with automatic reconnection
- **Windows Service**: Runs as a background service with minimal overhead

## Prerequisites

### Development Environment

- **Windows 10/11** (64-bit)
- **Visual Studio 2022** with C++ Desktop Development workload
- **CMake** 3.20 or higher
- **vcpkg** for dependency management

### Dependencies

The following libraries are required and will be installed via vcpkg:

- `zlib` - Data compression
- `paho-mqttpp3` - MQTT client library
- `nlohmann-json` - JSON parsing
- `gtest` (optional) - Unit testing

## Building from Source

### 1. Install vcpkg

```powershell
# Clone vcpkg
git clone https://github.com/Microsoft/vcpkg.git C:\vcpkg
cd C:\vcpkg

# Bootstrap vcpkg
.\bootstrap-vcpkg.bat

# Integrate with Visual Studio
.\vcpkg integrate install
```

### 2. Install Dependencies

```powershell
# Install required packages
.\vcpkg install zlib:x64-windows
.\vcpkg install paho-mqttpp3:x64-windows
.\vcpkg install nlohmann-json:x64-windows

# Optional: for testing
.\vcpkg install gtest:x64-windows
```

### 3. Build the Project

```powershell
# Navigate to project directory
cd C:\VetraGuard\host-sensor

# Configure with CMake (specify vcpkg toolchain)
cmake -B build -S . -DCMAKE_TOOLCHAIN_FILE=C:/vcpkg/scripts/buildsystems/vcpkg.cmake

# Build
cmake --build build --config Release

# The executable will be in: build\bin\Release\VetraGuardHostSensor.exe
```

### 4. Build with Tests (Optional)

```powershell
cmake -B build -S . -DCMAKE_TOOLCHAIN_FILE=C:/vcpkg/scripts/buildsystems/vcpkg.cmake -DBUILD_TESTS=ON
cmake --build build --config Release

# Run tests
.\build\bin\Release\host_sensor_tests.exe
```

## Configuration

Edit `config\sensor_config.json` to configure the sensor:

```json
{
  "sensor_id": "host-sensor-001",
  "mqtt": {
    "broker_host": "localhost",
    "broker_port": 1883,
    "topic": "vetraguard/telemetry/host"
  },
  "batching": {
    "interval_seconds": 30,
    "max_events_per_batch": 1000
  },
  "collectors": {
    "file_monitoring": {
      "monitored_directories": [
        "C:\\Windows\\System32",
        "C:\\Program Files"
      ]
    }
  }
}
```

**Key Settings:**
- `sensor_id`: Unique identifier for this sensor
- `mqtt.broker_host`: MQTT broker address
- `batching.interval_seconds`: How often to send batches (default: 30s)
- `collectors.*`: Enable/disable and configure each collector

## Running the Sensor

### Console Mode (Testing)

Run directly from command line for testing:

```powershell
# Copy config to build directory (already done by CMake)
# Run sensor
.\build\bin\Release\VetraGuardHostSensor.exe --console
```

**Note**: Requires Administrator privileges for system-level monitoring.

### Windows Service Mode (Production)

#### Install Service

```powershell
# Open PowerShell as Administrator
cd C:\VetraGuard\host-sensor

# Install service
.\build\bin\Release\VetraGuardHostSensor.exe --install

# Start service
Start-Service VetraGuardHostSensor

# Check status
Get-Service VetraGuardHostSensor
```

#### Manage Service

```powershell
# Stop service
Stop-Service VetraGuardHostSensor

# Restart service
Restart-Service VetraGuardHostSensor

# Uninstall service
.\build\bin\Release\VetraGuardHostSensor.exe --uninstall
```

#### View Logs

Service logs are written to:
- **Windows Event Log**: Application and Services Logs → VetraGuard
- **File Log**: `C:\ProgramData\VetraGuard\sensor.log` (if enabled in config)

## Architecture

```
┌─────────────────────────────────────────────────┐
│              Host Sensor                        │
│                                                 │
│  ┌─────────────┐  ┌──────────────┐  ┌────────┐│
│  │   Process   │  │     File     │  │Network ││
│  │  Collector  │  │  Collector   │  │Collect.││
│  └──────┬──────┘  └──────┬───────┘  └───┬────┘│
│         │                │              │     │
│         └────────────────┴──────────────┘     │
│                      │                        │
│                 ┌────▼────┐                   │
│                 │ Batcher │                   │
│                 └────┬────┘                   │
│                      │                        │
│                 ┌────▼────┐                   │
│                 │Compress │                   │
│                 └────┬────┘                   │
│                      │                        │
│                 ┌────▼────┐                   │
│                 │  MQTT   │                   │
│                 │ Client  │                   │
│                 └────┬────┘                   │
└──────────────────────┼──────────────────────────┘
                       │
                       ▼
              MQTT Broker (Central System)
```

## Telemetry Format

The sensor collects three types of events:

### Process Events
- Process ID, Parent Process ID
- Executable path, Command line
- Username, Session ID
- Timestamp

### File Events
- File path, Operation type (create/modify/delete)
- Process ID and name
- Timestamp

### Network Events
- Local/Remote IP and Port
- Protocol (TCP/UDP), Connection state
- Process ID and name
- Timestamp

All events are batched, serialized, compressed (zlib), and published to the configured MQTT topic.

## Performance Characteristics

**Target Metrics:**
- CPU Usage: < 5% (idle system)
- Memory: < 50MB
- Network: ~10-50KB per batch (compressed)
- Latency: < 1 minute (with 30s batch interval)

## Troubleshooting

### Service won't start

1. Check Windows Event Log for error messages
2. Verify Administrator privileges
3. Ensure MQTT broker is accessible
4. Check config file syntax

### No telemetry received

1. Verify MQTT broker is running
2. Check network connectivity
3. Verify topic name in config matches subscriber
4. Test in console mode with verbose logging

### High CPU usage

1. Reduce monitored directories for file collector
2. Increase batching interval
3. Disable collectors not needed
4. Check for excessive file system activity

## Development

### Project Structure

```
host-sensor/
├── CMakeLists.txt          # Build configuration
├── include/                # Public headers
│   ├── config.h
│   ├── telemetry.h
│   ├── batcher.h
│   ├── compressor.h
│   ├── mqtt_client.h
│   ├── service.h
│   └── collectors/
│       ├── process_collector.h
│       ├── file_collector.h
│       └── network_collector.h
├── src/                    # Implementation
│   ├── main.cpp
│   ├── config.cpp
│   ├── batcher.cpp
│   ├── compressor.cpp
│   ├── mqtt_client.cpp
│   ├── service.cpp
│   └── collectors/
│       ├── process_collector.cpp
│       ├── file_collector.cpp
│       └── network_collector.cpp
├── config/
│   └── sensor_config.json  # Configuration
└── tests/                  # Unit tests
    ├── test_batcher.cpp
    ├── test_compressor.cpp
    └── test_collectors.cpp
```

### Adding New Features

1. Update relevant header in `include/`
2. Implement in corresponding `src/` file
3. Add tests in `tests/`
4. Update CMakeLists.txt if adding new files
5. Rebuild and test

## License

Part of the VetraGuard project. For academic and research use.

## Support

For issues or questions, refer to the main VetraGuard documentation.
