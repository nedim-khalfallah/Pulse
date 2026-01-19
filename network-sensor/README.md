# VetraGuard Network Sensor

Windows-based network packet analyzer that captures and analyzes network traffic, detecting threats and sending telemetry to the detection engine via MQTT.

## Features

- **Packet Capture**: Npcap-based packet capture with BPF filtering
- **Protocol Analysis**:
  - TCP: Connection tracking, port scan detection, SYN flood detection
  - UDP: Amplification attack detection
  - HTTP: Request parsing, SQL injection/XSS detection
  - DNS: Query analysis, tunneling detection, DGA detection
- **Telemetry**: Batched and compressed event publishing via MQTT
- **Service**: Windows service integration for production deployment

## Quick Start

### Console Mode (Testing)
```powershell
cd build\bin\Release
.\VetraGuardNetworkSensor.exe --console
```

### Windows Service
```powershell
# Install
.\VetraGuardNetworkSensor.exe --install

# Start
Start-Service VetraGuardNetworkSensor
```

## Configuration

Edit `config\sensor_config.json`:

```json
{
  "sensor_id": "network-sensor-001",
  "mqtt": {
    "broker_host": "localhost",
    "broker_port": 1883,
    "topic": "vetraguard/telemetry/network"
  },
  "capture": {
    "interface": "auto",
    "promiscuous_mode": true,
    "bpf_filter": ""
  },
  "analyzers": {
    "tcp": { "enabled": true },
    "udp": { "enabled": true },
    "http": { "enabled": true },
    "dns": { "enabled": true }
  }
}
```

## Architecture

```
Packet Capture → Decoder → Analyzers → Batcher → MQTT
```

## Requirements

- Windows 10/11 or Windows Server
- Npcap (packet capture driver)
- MQTT broker (mosquitto)
- vcpkg dependencies (auto-installed)

## Documentation

See [BUILD.md](BUILD.md) for build instructions.

## License

Copyright © 2026 VetraGuard
