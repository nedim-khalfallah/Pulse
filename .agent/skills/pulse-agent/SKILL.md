# Pulse Unified Agent — C++ Development Skill

## What This Component Is
The Pulse Unified Agent is a single lightweight C++ Windows service that collects both host telemetry and network telemetry from the machine it is installed on. It replaces two previously separate sensors (host sensor + network sensor) with one merged binary. It runs as a Windows Service, communicates with the Pulse backend over MQTT on port 443, and is managed remotely from the Pulse dashboard.

## Tech Stack & Constraints
- **Language:** C++ (same codebase as the existing host and network sensors)
- **Platform:** Windows only (Windows 10/11, x64) — no Linux, no macOS for v1
- **Build system:** Use whatever the existing sensors use (MSVC / CMake)
- **MQTT:** Mosquitto client, port 443 (NOT 8883 — SME firewalls block 8883)
- **No Npcap:** Raw packet capture is explicitly dropped. Do not introduce Npcap or any kernel driver dependency.
- **Network telemetry source:** Windows iphlpapi (already in the existing host sensor's NetworkCollector) for TCP/UDP connections + ETW Microsoft-Windows-DNS-Client provider for DNS queries
- **Host telemetry source:** ETW (Event Tracing for Windows) — process creation/termination, Windows Event Log (Security channel only), user login/logout events
- **Runtime dependency:** Zero — the agent must be a standalone native binary with no runtime installer required on the client machine
- **Resource constraint:** Must stay under 50MB RAM idle, under 2% CPU average on a typical SME machine

## Architecture Decisions Already Made — Do Not Re-Propose
- ❌ Do NOT suggest Npcap or raw packet capture — explicitly dropped for v1
- ❌ Do NOT suggest Go, Rust, Python, or any other language — C++ only
- ❌ Do NOT suggest MQTT on port 8883 — must be port 443
- ❌ Do NOT suggest combining wizard and agent into one binary — they are separate
- ✅ The agent publishes on TWO MQTT topics simultaneously: `vetraguard/telemetry/host` and `vetraguard/telemetry/network`
- ✅ The detection engine (Python, backend) already routes by topic — zero backend parser changes needed
- ✅ The agent reads its config from `agent_config.json` written by the WPF wizard during setup
- ✅ The agent runs as a Windows Service — it must support install/uninstall/start/stop as a service
- ✅ ~70% of code from the two existing sensors is shared (batcher, MQTT client, compressor, config loader, service harness) — merge and extend, do not rewrite from scratch

## MQTT Topic Structure
```
vetraguard/telemetry/host         ← process events, Event Log, login/logout
vetraguard/telemetry/network      ← TCP/UDP connections, DNS queries, outbound traffic
vetraguard/agents/{agent_id}/status      ← LWT (Last Will and Testament) on disconnect
vetraguard/agents/{agent_id}/heartbeat  ← every 60 seconds
vetraguard/agents/{agent_id}/health     ← every 5 minutes, collector status
vetraguard/agents/{agent_id}/commands   ← incoming commands from backend (update, etc.)
```

## Heartbeat Payload Schema
```json
{
  "agent_id": "string",
  "version": "1.0.0",
  "timestamp": "ISO8601",
  "os": "Windows 11 Pro 23H2"
}
```

## Health Payload Schema
```json
{
  "agent_id": "string",
  "collectors": {
    "etw_process": "ok|degraded|failed",
    "etw_dns": "ok|degraded|failed",
    "event_log": "ok|degraded|failed",
    "network_connections": "ok|degraded|failed"
  }
}
```

## Config File Schema (written by wizard, read by agent)
```json
{
  "agent_id": "uuid",
  "mqtt_host": "mqtt.mediterasec.com",
  "mqtt_port": 443,
  "mqtt_username": "string",
  "mqtt_password": "string",
  "mqtt_tls": true,
  "tenant_id": "string"
}
```

## Auto-Update Flow
1. Backend publishes to `vetraguard/agents/{agent_id}/commands`:
```json
{ "command": "update", "version": "1.1.0", "download_url": "https://...", "checksum": "sha256:..." }
```
2. Agent downloads binary over HTTPS, verifies SHA256 checksum
3. A separate small updater binary (~50KB) stops the service, replaces the exe, restarts the service
4. Agent reports new version in next heartbeat
5. If update fails, updater restores previous binary and reports `update_failed`

## Coding Conventions
- All new modules follow the same pattern as existing sensor modules
- Error handling: log to Windows Event Log under source "PulseAgent"
- No exceptions across module boundaries — use return codes
- All MQTT payloads are JSON, serialized with the existing JSON library in the codebase
- Config file path: `C:\ProgramData\MediteraSec\Pulse\agent_config.json`
- Log file path: `C:\ProgramData\MediteraSec\Pulse\logs\agent.log`
- Previous agent binary backup path (for rollback): `C:\ProgramData\MediteraSec\Pulse\agent_backup.exe`
