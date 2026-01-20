# VetraGuard

**Enterprise-Grade Intrusion Detection and Prevention System**

[![License](https://img.shields.io/badge/license-MIT-blue.svg)](LICENSE)
[![Platform](https://img.shields.io/badge/platform-Windows%20%7C%20Linux-lightgrey.svg)](README.md)

VetraGuard is a comprehensive security monitoring platform that detects and prevents intrusions through host-based and network-based sensors, a central detection engine, and administrative dashboards.

## 🏗️ Architecture

```
┌─────────────┐     ┌──────────────┐
│ Host Sensor │────►│              │
└─────────────┘     │ MQTT Broker  │
                    │              │
┌─────────────┐     │              │     ┌──────────────────┐
│Network Sensor├───►│              │────►│ Detection Engine │
└─────────────┘     └──────────────┘     └─────────┬────────┘
                                                   │
                                         ┌─────────▼─────────┐
                                         │   PostgreSQL DB   │
                                         └─────────┬─────────┘
                                                   │
                              ┌────────────────────┼────────────────────┐
                              │                    │                    │
                        ┌─────▼──────┐    ┌───────▼───────┐   ┌───────▼──────┐
                        │  Backend   │    │  Admin Panel  │   │ Super Admin  │
                        │    API     │    │  (Dashboard)  │   │  Dashboard   │
                        └────────────┘    └───────────────┘   └──────────────┘
```

## 📦 Components

### ✅ Host Sensor (C++)
Windows-based host monitoring agent that tracks:
- Process creation/termination
- File system changes
- Network connections
- System events

**Status:** Operational  
**Location:** [`host-sensor/`](file:///c:/VetraGuard/host-sensor)  
**Documentation:** [Host Sensor README](file:///c:/VetraGuard/host-sensor/README.md)

### ✅ Network Sensor (C++)
Network traffic analyzer with deep packet inspection:
- TCP/UDP connection tracking
- HTTP/HTTPS request analysis
- DNS query monitoring
- Threat detection (port scans, SYN floods, SQL injection, XSS)

**Status:** Operational  
**Location:** [`network-sensor/`](file:///c:/VetraGuard/network-sensor)  
**Documentation:** [Network Sensor README](file:///c:/VetraGuard/network-sensor/README.md)

### 🚧 Detection Engine (Python)
Central threat analysis and alert generation:
- Real-time telemetry processing
- Rule-based threat detection
- Event correlation
- Alert management

**Status:** In Development  
**Location:** `detection-engine/`

### 📋 Backend API (Node.js/Python)
RESTful API for management and data access:
- Sensor management
- Alert retrieval
- Rule configuration
- User authentication

**Status:** Planned

### 🖥️ Admin Dashboard (React)
Web-based interface for security analysts:
- Real-time alert monitoring
- Sensor health status
- Investigation tools
- Report generation

**Status:** Planned

### 👑 Super Admin Dashboard (React)
System-wide management interface:
- Multi-tenant management
- System configuration
- User role management
- Audit logs

**Status:** Planned

## 🚀 Quick Start

### Prerequisites

**For Sensors (Windows):**
- Windows 10/11 or Windows Server
- Visual Studio 2019+ or MSVC compiler
- vcpkg package manager
- MQTT broker (Mosquitto recommended)
- For Network Sensor: Npcap driver

**For Detection Engine:**
- Python 3.11+
- PostgreSQL 14+
- MQTT broker

### Installation

#### 1. Install MQTT Broker
```powershell
# Using Chocolatey
choco install mosquitto

# Start broker
mosquitto -v
```

#### 2. Build Host Sensor
```powershell
cd host-sensor/build
cmake .. -DCMAKE_TOOLCHAIN_FILE=c:\vcpkg\scripts\buildsystems\vcpkg.cmake
cmake --build . --config Release
```

#### 3. Build Network Sensor
```powershell
cd network-sensor/build
cmake .. -DCMAKE_TOOLCHAIN_FILE=c:\vcpkg\scripts\buildsystems\vcpkg.cmake
cmake --build . --config Release
```

#### 4. Run Sensors
```powershell
# Host Sensor
cd host-sensor\build\bin\Release
.\VetraGuardHostSensor.exe --console

# Network Sensor
cd network-sensor\build\bin\Release
.\VetraGuardNetworkSensor.exe --console
```

## 📖 Documentation

- [Host Sensor Build Guide](file:///c:/VetraGuard/host-sensor/BUILD.md)
- [Network Sensor Build Guide](file:///c:/VetraGuard/network-sensor/BUILD.md)
- [Architecture Overview](ARCHITECTURE.md) *(Coming Soon)*
- [API Documentation](API.md) *(Coming Soon)*

## 🔧 Configuration

Each component uses JSON configuration files:

**Host Sensor:** `host-sensor/config/sensor_config.json`  
**Network Sensor:** `network-sensor/config/sensor_config.json`  
**Detection Engine:** `detection-engine/config/engine_config.yaml`

Example sensor configuration:
```json
{
  "sensor_id": "host-sensor-001",
  "mqtt": {
    "broker_host": "localhost",
    "broker_port": 1883,
    "topic": "vetraguard/telemetry/host"
  }
}
```

## 🎯 Features

### Host Monitoring
- ✅ Real-time process monitoring
- ✅ File integrity monitoring (FIM)
- ✅ Network connection tracking
- ✅ Windows Event Log integration

### Network Analysis
- ✅ Deep packet inspection
- ✅ Protocol-specific analyzers (HTTP, DNS, TCP, UDP)
- ✅ Threat detection (port scans, SYN floods, amplification attacks)
- ✅ Application layer attack detection (SQL injection, XSS)

### Detection & Response
- 🚧 Rule-based threat detection
- 🚧 Event correlation
- 🚧 Alert prioritization
- 📋 Automated response actions (Planned)

### Management
- 📋 Web-based dashboards (Planned)
- 📋 Multi-tenant support (Planned)
- 📋 Role-based access control (Planned)
- 📋 Compliance reporting (Planned)

**Legend:** ✅ Complete | 🚧 In Progress | 📋 Planned

## 🛠️ Development

### Project Structure
```
VetraGuard/
├── host-sensor/          # Windows host monitoring agent (C++)
├── network-sensor/       # Network traffic analyzer (C++)
├── detection-engine/     # Central threat detection (Python)
├── backend/             # API server (Node.js/Python)
├── admin-dashboard/     # Security analyst UI (React)
├── super-admin/         # System management UI (React)
├── database/            # Schema and migrations
└── README.md            # This file
```

### Technology Stack

| Component | Language | Framework/Libraries |
|-----------|----------|---------------------|
| Host Sensor | C++17 | Windows API, MQTT, zlib |
| Network Sensor | C++17 | Npcap, MQTT, zlib |
| Detection Engine | Python 3.11+ | paho-mqtt, PostgreSQL |
| Backend API | Node.js/Python | Express/FastAPI |
| Dashboards | TypeScript | React, TailwindCSS |
| Database | PostgreSQL | TimescaleDB extension |

## 🤝 Contributing

Contributions are welcome! Please follow these guidelines:
1. Fork the repository
2. Create a feature branch
3. Commit your changes
4. Push to the branch
5. Create a Pull Request

## 📄 License

Copyright © 2026 VetraGuard  
Licensed under the MIT License. See [LICENSE](LICENSE) for details.

## 🔒 Security

VetraGuard is designed for security monitoring but is provided as-is. For production deployments:
- Use TLS for MQTT connections
- Implement proper authentication
- Follow security hardening guides
- Regularly update dependencies
- Monitor system logs

## 📞 Support

- **Documentation:** [Wiki](https://github.com/vetraguard/vetraguard/wiki)
- **Issues:** [GitHub Issues](https://github.com/vetraguard/vetraguard/issues)
- **Discussions:** [GitHub Discussions](https://github.com/vetraguard/vetraguard/discussions)

## 🗺️ Roadmap

### Phase 1: Core Monitoring (Current)
- ✅ Host sensor implementation
- ✅ Network sensor implementation
- 🚧 Detection engine

### Phase 2: Detection & Response
- 🚧 Advanced threat detection rules
- 📋 Automated response actions
- 📋 Threat intelligence integration

### Phase 3: Management & Dashboards
- 📋 Backend API
- 📋 Admin dashboard
- 📋 Super admin dashboard

### Phase 4: Enterprise Features
- 📋 Multi-tenant support
- 📋 Compliance reporting (PCI-DSS, HIPAA)
- 📋 Active Directory integration
- 📋 SIEM integration

## 🏆 Acknowledgments

Built with:
- [Eclipse Paho MQTT](https://www.eclipse.org/paho/)
- [nlohmann/json](https://github.com/nlohmann/json)
- [Npcap](https://npcap.com/)
- [PostgreSQL](https://www.postgresql.org/)

---

**VetraGuard** - Enterprise Security, Simplified.
