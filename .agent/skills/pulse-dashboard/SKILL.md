# Pulse Dashboard — Frontend Skill

## What This Component Is
The Pulse dashboard is the web interface where SME customers monitor their security. It displays real-time alerts, agent status, network activity, and threat details. It is the primary product interface — the thing customers see every day. It must be understandable by a non-technical SME employee with no security background. Every design and implementation decision must prioritize clarity over technical depth.

## Tech Stack & Constraints
- **Framework:** Use whatever is already in the existing dashboard codebase — do not introduce new frameworks without asking
- **API:** Consumes the Pulse NestJS backend REST API over HTTPS
- **Real-time updates:** WebSocket or Server-Sent Events from backend for live alert delivery
- **Authentication:** Existing auth system — do not change login/session handling
- **Language support:** English and French (i18n already in place or to be added)

## Human-Centered Design Rules — Never Violate These
- Every alert must be explained in plain language — no raw log data, no technical jargon visible by default
- Technical details (raw payload, MITRE ATT&CK tag, source IP) are available but hidden behind a "Details" toggle — not shown by default
- Color coding: 🔴 Critical, 🟠 High, 🟡 Medium, 🟢 Low — consistent everywhere
- Never show an alert without a suggested action ("What should I do?") written in plain language
- Empty states must be friendly: "No alerts in the last 24 hours — your network looks clean" not a blank table

## The Three New Dashboard Features — Phase 4

### 1. Agent Status Panel
A panel (sidebar or dedicated page section) showing all registered agents for the tenant:

```
┌─────────────────────────────────────────────┐
│ 🟢 DESKTOP-OFFICE-01        v1.0.2          │
│    Last seen: 2 minutes ago                  │
│    All collectors running normally           │
├─────────────────────────────────────────────┤
│ 🔴 SERVER-MAIN              v1.0.1          │
│    Last seen: 47 minutes ago — OFFLINE      │
│    ⚠ Update available: v1.0.2               │
└─────────────────────────────────────────────┘
```

Fields to display per agent:
- Online/Offline indicator (green/red dot)
- Device name (hostname from heartbeat)
- Agent version
- Last seen timestamp (human-readable: "2 minutes ago", not ISO timestamp)
- Collector health (show warning icon if any collector is `degraded` or `failed`)
- Update available badge (if `agent_version` < `latest_version`)

### 2. Agent Version Badge + Update Button
- Show "Update Available" badge in amber next to agent version when outdated
- "Update" button sends command via backend to `vetraguard/agents/{agent_id}/commands`
- Button changes to "Updating..." spinner while update is in progress
- On completion (new version appears in heartbeat), button disappears and version number updates
- "Update All" button at panel level to push update to all outdated agents at once

### 3. Telemetry Health Warning
- If any agent's health payload reports a collector as `degraded` or `failed`, show a banner:
  "⚠ Pulse is running on DESKTOP-OFFICE-01 but one monitoring component is not working correctly. 
   Some threats may not be detected. Contact support if this persists."
- Do NOT show which specific collector failed (too technical) — just the plain-language warning
- Banner is dismissible but reappears if collector stays degraded for >1 hour

## Data Sources for New Features
```
GET /api/agents                          → list all agents with status, version, last_seen
GET /api/agents/{id}/health              → collector health status
POST /api/agents/{id}/update             → trigger update command
WebSocket: agent_status_changed event    → real-time online/offline updates
WebSocket: agent_version_changed event   → real-time version update after auto-update completes
```

## Coding Conventions
- Components must be self-contained — one file per component where possible
- All timestamps displayed in local timezone, human-readable format ("2 minutes ago", "Today at 14:32")
- All API calls must handle loading, success, and error states explicitly — no silent failures
- Error states shown as friendly messages, never raw API error strings
- All new UI text must be added to both English and French translation files
- Do not add new dependencies without asking — use what is already in the project

## What NOT to Change
- ❌ Do not modify existing alert display components
- ❌ Do not change routing or authentication
- ❌ Do not redesign existing dashboard layout — add to it, don't replace it
- ❌ Do not change how existing alerts are fetched or displayed
