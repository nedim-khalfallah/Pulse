VetraGuard – Admin Dashboard Pages (Iteration 1)
1. Authentication Pages
1.1 Login Page

Purpose: Secure access for Admin users

Contains:

Username / Email

Password

Login button

Error message area (invalid credentials, account disabled)

System behavior:

Validates credentials

Creates authenticated session

Redirects to Dashboard Home

2. Dashboard Home (Overview Page)

Purpose: High-level situational awareness

Displays:

Summary metrics:

Total alerts (last 24h)

Critical alerts

Active sensors

Alert trend overview (time-based)

System status indicators:

Detection engine status

Database connectivity

Recent alerts preview (read-only)

System behavior:

Auto-refreshes summary data

Links to Alerts and Sensors pages

3. Alerts Management Page

Purpose: Core operational page for Admin

Displays:

Alerts table:

Alert ID

Severity

Timestamp

Sensor ID

Status (New / Acknowledged / Dismissed)

Filtering options:

By severity

By time range

By status

Actions:

View alert details

Acknowledge alert

Dismiss alert

System behavior:

Fetches alert data from backend

Updates alert state upon action

Logs admin actions (audit trail)

4. Alert Details Page

Purpose: Detailed inspection of a single alert

Displays:

Alert metadata:

Alert ID

Detection signature name

Severity

Timestamp

Related telemetry summary:

Process information

Host information

Network metadata (if available)

Detection explanation:

Which signature was triggered

Matching conditions

Actions:

Acknowledge alert

Dismiss alert

Return to alerts list

5. Sensors Status Page

Purpose: Monitor sensor availability and health

Displays:

List of registered sensors:

Sensor ID

Hostname

Type (Host / Network)

Status (Online / Offline)

Last heartbeat timestamp

Actions:

View sensor details

System behavior:

Uses heartbeat timestamps

Highlights inactive sensors

6. Sensor Details Page

Purpose: Inspect a specific sensor

Displays:

Sensor metadata:

Sensor ID

Host OS

Sensor version

Activity information:

Last telemetry batch received

Average batch size

Status history:

Connection up/down events

Read-only for Admin

7. System Logs Page

Purpose: Operational visibility

Displays:

Log entries:

Timestamp

Component (Ingestion, Detection, Alerting)

Log level

Message

Filtering:

By log level

By component

By time range

System behavior:

Read-only access

Supports pagination

8. Profile Page

Purpose: Admin self-management

Displays:

Account information:

Username

Role (Admin)

Last login

Actions:

Change password

Logout

9. Session / Error Pages
9.1 Unauthorized Page

Displayed when access is denied

9.2 Session Expired Page

Prompts re-authentication