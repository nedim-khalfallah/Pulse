# Manual Run Guide for VetraGuard

This guide describes how to manually run the VetraGuard components (Detection Engine, Host Sensor, and Network Sensor) from the command line for testing and debugging purposes.

---

## Quick Start

To easily start the Backend, Admin Dashboard, and Super Admin Dashboard, run the provided helper script:

```powershell
.\start-services.ps1
```

This will open three separate PowerShell windows, one for each service.

### Sensors and Detection Engine

To start the Detection Engine and all sensors (host sensor + network sensor):

```powershell
.\start-sensors.ps1
```

This will open three separate PowerShell windows for the Detection Engine, Host Sensor, and Network Sensor.

> **Note**: The MQTT broker (Mosquitto) must be running before starting sensors.

---

## Default Credentials

### Super Admin Dashboard
- **URL:** [http://localhost:3002](http://localhost:3002)
- **Email:** `superadmin@vetraguard.local`
- **Password:** `SuperAdmin123!`

### Admin Dashboard
- **URL:** [http://localhost:3000](http://localhost:3000)
- **Email:** `jane.admin@vetraguard.local` (or `admin@vetraguard.local`)
- **Password:** `VetraGuard2026!`

---

## Prerequisites

### 1. MQTT Broker (Mosquitto)
Start the Mosquitto MQTT broker before running any components:
```powershell
# If installed as a Windows service
Start-Service mosquitto

# Or run from command line
& "C:\Program Files\mosquitto\mosquitto.exe" -v
```

### 2. PostgreSQL (Optional)
Only required if you want alerts stored in the database:
```powershell
Start-Service postgresql*
```

### 3. Python Dependencies (for Detection Engine)
```powershell
cd c:\VetraGuard\detection-engine
pip install -r requirements.txt
```

---

## Running Components

### 1. Detection Engine (Run First)
The Detection Engine aggregates telemetry and generates alerts.

```powershell
cd c:\VetraGuard\detection-engine
python src/main.py
```

**Expected Output:**
```
==================================================
VetraGuard Detection Engine v1.0.0
==================================================

Loaded configuration from config/engine_config.yaml
Initializing VetraGuard Detection Engine...
Loaded 5 rules from host_rules.yaml
Loaded X rules from network_rules.yaml
Total rules loaded: X
Connecting to MQTT broker at localhost:1883
Connected to MQTT broker
Subscribed to topic: vetraguard/telemetry/host
Subscribed to topic: vetraguard/telemetry/network
Detection engine started successfully
Waiting for telemetry from sensors...
```

---

### 2. Host Sensor
The Host Sensor monitors local system activity (processes, files, network connections).

```powershell
cd c:\VetraGuard\host-sensor\build\bin\Release
.\VetraGuardHostSensor.exe --console
```

**Expected Output:**
```
VetraGuard Host Sensor v1.0.0
==============================
VetraGuard Host Sensor Starting...
Configuration loaded. Sensor ID: host-sensor-001
Connecting to MQTT broker: localhost:1883
Connected to MQTT broker
Starting process collector...
Starting file collector...
Starting network collector...
VetraGuard Host Sensor Running
Telemetry publishing thread started
Press Ctrl+C to stop...
Got batch with X events
Published batch successfully
```

---

### 3. Network Sensor (Requires Administrator)
The Network Sensor captures and analyzes network traffic.

> **Note**: Run PowerShell as Administrator for packet capture to work.

```powershell
cd c:\VetraGuard\network-sensor\build\bin\Release
.\VetraGuardNetworkSensor.exe --console
```

**Expected Output:**
```
VetraGuard Network Sensor v1.0.0
=================================
VetraGuard Network Sensor Starting...
Configuration loaded. Sensor ID: network-sensor-001
Connecting to MQTT broker: localhost:1883
Connected to MQTT broker
Starting packet capture on interface: auto
VetraGuard Network Sensor Running
Telemetry publishing thread started
Press Ctrl+C to stop...
```

---

## Testing with Simulated Telemetry

If you want to test the Detection Engine without running actual sensors:

```powershell
cd c:\VetraGuard\detection-engine
python tests/simulate_telemetry.py
```

**Options:**
- `--compress`: Send compressed payloads
- `--count N`: Send N batches (default: 3)
- `--benign-only`: Only send benign events (no alerts)

**Expected Detection Engine Output:**
```
Parsed 6 events from batch 1 (sensor: simulated-host-sensor-001)
ALERT: [HIGH] Suspicious Process Execution - Suspicious process powershell.exe executed by DOMAIN\admin
ALERT: [CRITICAL] Critical File Modification - Critical system file modified: C:\Windows\System32\config\SAM
ALERT: [MEDIUM] Unauthorized Network Connection - Suspicious outbound connection to 10.0.0.5:4444
```

---

## Running Unit Tests

```powershell
cd c:\VetraGuard\detection-engine
python -m pytest tests/ -v
```

**Expected Output:**
```
=============== test session starts ===============
tests/test_integration.py::TestFullPipeline::test_host_sensor_suspicious_process_alert PASSED
tests/test_integration.py::TestFullPipeline::test_host_sensor_file_modification_alert PASSED
...
=============== 32 passed in 0.67s ================
```

---

## Verification Checklist

Once all components are running:

| Component | Indicator | Status |
|-----------|-----------|--------|
| MQTT Broker | No connection errors in sensor logs | ✓ |
| Detection Engine | "Subscribed to topic" messages appear | ✓ |
| Host Sensor | "Published batch successfully" appears | ✓ |
| Network Sensor | "Packet capture started" appears | ✓ |
| Alerts | "ALERT: ..." messages in Detection Engine | ✓ |

---

## Troubleshooting

### MQTT Connection Failed
```
Failed to connect to MQTT broker
```
**Solution**: Ensure Mosquitto is running:
```powershell
Get-Service mosquitto
Start-Service mosquitto
```

### Network Sensor: Packet Capture Failed
```
Failed to initialize packet capture
```
**Solution**: 
1. Run as Administrator
2. Check if Npcap/WinPcap is installed
3. Verify network interface name in config

### Detection Engine: No Events Parsed
```
Waiting for telemetry from sensors...
```
(No "Parsed X events" messages)

**Solution**:
1. Verify sensors are publishing: check for "Published batch successfully"
2. Check MQTT topics match between sensor config and engine config
3. Test with simulation script to isolate the issue

### Configuration Not Found
```
Failed to load configuration, using defaults
```
**Solution**: Ensure config file exists in the working directory:
- Detection Engine: `config/engine_config.yaml`
- Host Sensor: `sensor_config.json` (in same directory as executable)
- Network Sensor: `sensor_config.json` (in same directory as executable)

---

## Stopping Components

Press `Ctrl+C` in each console window to gracefully stop the components.

Stop order (reverse of start):
1. Host/Network Sensors
2. Detection Engine
3. MQTT Broker (if running standalone)
