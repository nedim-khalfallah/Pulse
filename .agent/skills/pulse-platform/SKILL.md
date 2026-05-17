# Pulse Platform — Master Project Skill

## What This Project Is
Pulse is a cybersecurity intrusion detection platform by MediteraSec targeting SMEs (small and medium enterprises). This repository contains all components of the Pulse platform. Before working on any task, identify which component it belongs to and load the corresponding skill.

## How to Use the Skills in This Project

### Step 1 — Identify the component
Every task belongs to one of four components. Use this table:

| If the task involves... | Load this skill |
|---|---|
| `pulse-agent/` — C++ Windows Service, collectors, analyzers, MQTT publishing, UpdateChecker, DnsCollector | **@pulse-agent** |
| `pulse-setup-wizard/` — WPF wizard screens, TokenReader, ProvisionService, InstallService, silent update mode | **@pulse-wizard** |
| `backend/src/agents/` — NestJS provisioning endpoint, update-check endpoint, provision tokens, agent_version | **@pulse-backend** |
| Dashboard UI — agent status panel, version badge, update button, telemetry health warning | **@pulse-dashboard** |

### Step 2 — Always load the skill before writing any code
Do NOT write code for any component before reading its SKILL.md. The skills contain hard constraints (forbidden patterns, naming conventions, API schemas) that must be respected.

**Correct:**
> "Using @pulse-agent, implement T1.12 — DnsCollector.cpp using ETW"

**Incorrect:**
> "Implement DnsCollector.cpp" ← no skill loaded, will make wrong assumptions

### Step 3 — Cross-component tasks
If a task touches multiple components (e.g. the provisioning flow touches both the wizard and the backend), load both skills:
> "Using @pulse-wizard and @pulse-backend, implement the full token exchange flow from wizard Screen 2 through to agent_config.json being written"

---

## Project Structure
```
VetraGuard/
├── pulse-agent/               ← C++ unified agent (@pulse-agent skill)
│   ├── CMakeLists.txt
│   ├── src/
│   │   ├── core/              ← Config, MqttClient, Batcher, Compressor, UpdateChecker
│   │   ├── host_collectors/   ← ProcessCollector, FileCollector, NetworkCollector
│   │   └── network_analyzers/ ← DnsCollector (ETW), TcpAnalyzer, UdpAnalyzer
│   └── scripts/
│
├── pulse-setup-wizard/        ← C# WPF wizard (@pulse-wizard skill)
│   ├── Pulse.Setup.Core/      ← TokenReader, ProvisionService, InstallService
│   └── Pulse.Setup.UI/        ← WPF screens: Welcome, Activate, Consent, Installing, Done
│
├── backend/src/agents/        ← NestJS additions (@pulse-backend skill)
├── dashboard/                 ← Frontend additions (@pulse-dashboard skill)
│
├── host-sensor/               ← ARCHIVED — do not modify, reference only
├── network-sensor/            ← ARCHIVED — do not modify, reference only
└── sensor-setup-wizard/       ← ARCHIVED — do not modify, reference only
```

## Task List — Current Phase
Work through phases in order. Do not start Phase 1 before Phase 0 is complete.

### Phase 0 — Backend Foundation (@pulse-backend)
- [x] T0.1 — `provision_tokens` table migration
- [x] T0.2 — `agent_version` column on `sensors` table
- [x] T0.3 — Create `backend/src/agents/` NestJS module
- [x] T0.4 — `POST /api/agents/provision`
- [x] T0.5 — `GET /api/agents/update-check`
- [x] T0.6 — `POST /api/sensors/:id/trigger-update`
- [x] T0.7 — Update `heartbeat()` to store `agent_version`
- [x] T0.8 — Super Admin UI: generate provision tokens per tenant

### Phase 1 — Unified C++ Agent (@pulse-agent)
- [x] T1.1 — Create `pulse-agent/` with CMakeLists.txt
- [x] T1.2 — Port ProcessCollector.cpp
- [x] T1.3 — Port FileCollector.cpp
- [x] T1.4 — Port NetworkCollector.cpp
- [x] T1.5 — Port and extend Batcher.cpp
- [x] T1.6 — Port MqttClient.cpp (TLS, port 443)
- [x] T1.7 — Port Compressor.cpp
- [x] T1.8 — Port and update Config.cpp
- [x] T1.9 — Port AutoRegistration.cpp
- [x] T1.10 — Port service.cpp (rename to PulseAgent)
- [x] T1.11 — Implement UpdateChecker.cpp
- [x] T1.12 — Implement DnsCollector.cpp (ETW)
- [x] T1.13 — Adapt TcpAnalyzer for iphlpapi
- [x] T1.14 — Adapt UdpAnalyzer for iphlpapi
- [x] T1.15 — Write main.cpp
- [x] T1.16 — Write build-agent.ps1
- [x] T1.17 — Write install-agent.ps1

### Phase 2 — Setup Wizard (@pulse-wizard)
- [x] T2.1 — Create Pulse.Setup.sln (.NET 8 / WPF)
- [x] T2.2 — Implement TokenReader.cs
- [x] T2.3 — Implement ProvisionService.cs
- [x] T2.4 — Implement InstallService.cs
- [x] T2.5 — WelcomeView.xaml
- [x] T2.6 — ActivateView.xaml
- [x] T2.7 — ConsentView.xaml
- [x] T2.8 — InstallingView.xaml
- [x] T2.9 — DoneView.xaml
- [x] T2.10 — MainWindow.xaml (navigation host)
- [x] T2.11 — Silent update mode (--silent --update flag)
- [x] T2.12 — Re-registration detection

### Phase 3 — Download Infrastructure (@pulse-backend)
- [x] T3.1 — `GET /download/pulse-setup` route (serves ZIP per tenant)
- [x] T3.2 — Update onboarding email template

### Phase 4 — Dashboard (@pulse-dashboard)
- [x] T4.1 — `agent_version` column in sensor list
- [x] T4.2 — "Update Available" badge
- [x] T4.3 — "Trigger Update" button

### Phase 5 — Testing & Packaging (@pulse-agent + @pulse-wizard)
- [ ] T5.1 — Integration test: wizard → PulseAgent service starts → MQTT publishes
- [ ] T5.2 — Integration test: detection engine receives unified agent batches
- [ ] T5.3 — Integration test: update flow end-to-end
- [ ] T5.4 — Build PulseSetup.exe as self-contained single-file WPF app
- [ ] T5.5 — Code sign both binaries

---

## Critical Decisions — Never Re-Propose These
- ❌ No Npcap — dropped for v1, replaced by ETW DNS + iphlpapi
- ❌ No changes to detection engine (`telemetry_parser.py`, `rule_engine.py`, `ml_detector.py`)
- ❌ No changes to existing MQTT topic structure
- ❌ No changes to existing backend sensors module (only additions)
- ❌ Do not modify `host-sensor/`, `network-sensor/`, or `sensor-setup-wizard/` — archived
- ✅ Agent publishes on BOTH topics simultaneously: `vetraguard/telemetry/host` + `vetraguard/telemetry/network`
- ✅ Wizard is C# WPF (.NET 8), agent is C++, backend is NestJS, detection engine is Python
- ✅ MQTT runs on port 8883 with TLS (as per existing config)
- ✅ Provision token is a sidecar `pulse_token.txt` file — NOT baked into the binary

## Key File Paths
| File | Purpose |
|---|---|
| `C:\ProgramData\Pulse\agent_config.json` | Agent runtime config (written by wizard) |
| `C:\ProgramData\Pulse\logs\agent.log` | Agent log output |
| `C:\ProgramData\Pulse\agent_backup.exe` | Previous binary (rollback target) |
| `pulse_token.txt` | Sidecar provision token file (same dir as PulseSetup.exe) |

## JSON Schemas the Detection Engine Expects (Do Not Change)
```json
// vetraguard/telemetry/host
{
  "sensor_id": "pulse-agent-HOSTNAME",
  "batch_id": 42,
  "timestamp_ms": 1716000000000,
  "process_events": [],
  "file_events": [],
  "network_events": []
}

// vetraguard/telemetry/network
{
  "sensor_id": "pulse-agent-HOSTNAME",
  "batch_id": 43,
  "timestamp_ms": 1716000000000,
  "tcp_events": [],
  "udp_events": [],
  "dns_events": [],
  "http_events": []
}
```
