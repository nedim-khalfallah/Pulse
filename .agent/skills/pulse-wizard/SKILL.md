# Pulse Setup Wizard — WPF (C#) Skill

## What This Component Is
The Pulse Setup Wizard is a WPF (C#) desktop application that runs once on the customer's machine during initial setup. It is triggered by the Inno Setup installer. Its job is to exchange the provisioning token (received by email) for full MQTT credentials, write `agent_config.json`, install the Pulse agent as a Windows Service, and confirm successful connection to the Pulse backend. It is the only thing the customer interacts with — it must be completable by a non-technical SME employee with no IT support.

## Tech Stack & Constraints
- **Language:** C# (.NET 8, WPF)
- **Platform:** Windows only (Windows 10/11, x64)
- **Packaging:** Launched automatically by Inno Setup installer — not a standalone download
- **Backend communication:** HTTPS only (calls `POST /api/agents/provision`)
- **Output:** Writes `agent_config.json` to `C:\ProgramData\MediteraSec\Pulse\`
- **Service management:** Installs and starts the C++ agent binary as a Windows Service named `PulseAgent`
- **No admin prompt during wizard steps** — admin rights are requested once by the installer (UAC elevation), not repeatedly during wizard steps

## Human-Centered Design Rules — Never Violate These
- The customer must NEVER need to open a terminal, edit a config file, or copy-paste technical strings
- The provisioning token is pre-filled — it arrives embedded in the installer, the wizard reads it programmatically, the token field is read-only and pre-populated
- Every screen has ONE primary action button (Next / Install / Done) — no ambiguous choices
- Error messages must be in plain language, never show stack traces, exception names, or HTTP codes to the user
- If something fails, show exactly what the user should do next (e.g. "Check your internet connection and try again" not "HTTP 503")
- Maximum 5 steps in the wizard — do not add screens without strong justification

## Wizard Screen Flow (Do Not Change Without Asking)
```
Screen 1 — Welcome
  "Welcome to Pulse by MediteraSec. This wizard will set up security 
   monitoring on this device. It takes about 2 minutes."
  [Next →]

Screen 2 — Consent
  "Pulse will monitor network connections and system activity on this 
   device and send alerts to your Pulse dashboard. Your data is sent 
   securely and used only for security monitoring."
  [checkbox] I understand and agree
  [Next →]

Screen 3 — Connecting (automated, no user input)
  Spinner: "Activating your Pulse agent..."
  → POST /api/agents/provision with token
  → Receive MQTT credentials
  → Write agent_config.json
  (on failure: show plain-language error + Retry button)

Screen 4 — Installing (automated, no user input)
  Spinner: "Installing Pulse on this device..."
  → Install PulseAgent Windows Service
  → Start service
  → Verify heartbeat received by backend (poll GET /api/agents/{id}/status)
  (on failure: show plain-language error + Retry button)

Screen 5 — Done
  ✅ "Pulse is now protecting this device."
  "You can view alerts and activity at pulse.mediterasec.com"
  [Open Dashboard] [Close]
```

## Provisioning Token Flow
- Token is embedded in the installer as a compile-time constant by the backend's installer generation endpoint
- Wizard reads token from embedded resource or config bundled by Inno Setup — never from user input
- Token is sent to `POST /api/agents/provision` as a Bearer token in the Authorization header
- Token is single-use with 48-hour expiry — after exchange it is discarded, never written to disk
- On success, backend returns: `{ mqtt_host, mqtt_port, mqtt_username, mqtt_password, mqtt_tls, agent_id, tenant_id }`
- Wizard writes these directly into `agent_config.json`

## API Calls Made by Wizard
```
POST https://api.mediterasec.com/api/agents/provision
Authorization: Bearer {provision_token}
Response: { agent_id, tenant_id, mqtt_host, mqtt_port, mqtt_username, mqtt_password, mqtt_tls }

GET https://api.mediterasec.com/api/agents/{agent_id}/status
→ Poll every 3 seconds, timeout after 30 seconds
→ Success when status == "online"
```

## Coding Conventions
- MVVM pattern — one ViewModel per screen
- No code-behind logic except navigation
- All HTTP calls via `HttpClient` with 15-second timeout and 2 retries
- Never display raw exception messages to the user — catch all exceptions, map to user-friendly strings
- Use `CancellationToken` for all async operations so the user can cancel
- All text must be available in both English and French (resource files, not hardcoded strings)
- The wizard binary is named `PulseWizard.exe`
- Minimum window size: 520×400px, not resizable, centered on screen
