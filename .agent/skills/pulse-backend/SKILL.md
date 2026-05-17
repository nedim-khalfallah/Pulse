# Pulse Backend — NestJS Skill

## What This Component Is
The Pulse backend is a NestJS application that serves as the central hub for the Pulse platform. It handles agent provisioning, MQTT broker management, telemetry ingestion routing, alert delivery to the dashboard, and the REST API consumed by both the dashboard frontend and the WPF wizard. The Python detection engine runs separately and communicates with the backend via the existing MQTT topic structure.

## Tech Stack & Constraints
- **Framework:** NestJS (TypeScript)
- **MQTT Broker:** Mosquitto running on port 443 (TLS) — NOT port 8883
- **Database:** Use whatever is already in the existing backend — do not introduce new databases without asking
- **Detection engine:** Python — separate process, do not touch it, do not refactor it
- **Transport for agents:** MQTT only — agents do not call REST endpoints after provisioning (except update-check)
- **Transport for dashboard:** REST API over HTTPS
- **Transport for wizard:** REST API over HTTPS (provisioning endpoint only)

## The Three New Things — Phase 0 (Everything Else Already Exists)
Only three additions are needed. Do not refactor existing endpoints or modules unless explicitly asked:

### 1. POST /api/agents/provision
```typescript
// Request: Authorization: Bearer {provision_token}
// Response:
{
  agent_id: string,      // UUID, generated server-side
  tenant_id: string,
  mqtt_host: string,     // "mqtt.mediterasec.com"
  mqtt_port: number,     // 443
  mqtt_username: string, // generated per-agent MQTT credential
  mqtt_password: string, // generated per-agent MQTT credential
  mqtt_tls: boolean      // always true
}
```
- Validate token against `provision_tokens` table
- Check token is not expired (48h TTL) and not already used
- Mark token as used immediately on first successful exchange (single-use)
- Create agent record in database
- Generate unique MQTT credentials for this agent (register in Mosquitto ACL)
- Return MQTT config

### 2. GET /api/agents/update-check
```typescript
// Query params: ?agent_id=uuid&current_version=1.0.0
// Response:
{
  update_available: boolean,
  latest_version: string,
  download_url: string,    // signed URL, expires in 1 hour
  checksum: string         // sha256:...
}
```
- Compare `current_version` against `latest_version` in a config table
- If update available, generate a signed download URL (do not expose direct S3/storage URL)
- Agent calls this endpoint on startup and every 24 hours

### 3. Database Schema Additions
```sql
-- New table: provision_tokens
CREATE TABLE provision_tokens (
  id UUID PRIMARY KEY,
  token VARCHAR(64) UNIQUE NOT NULL,
  tenant_id UUID NOT NULL REFERENCES tenants(id),
  created_at TIMESTAMP NOT NULL DEFAULT NOW(),
  expires_at TIMESTAMP NOT NULL,  -- created_at + 48 hours
  used_at TIMESTAMP,              -- NULL = not yet used
  used_by_agent_id UUID           -- NULL = not yet used
);

-- New column on existing agents table:
ALTER TABLE agents ADD COLUMN agent_version VARCHAR(20);
```

## MQTT Topic Subscriptions (Backend Already Handles These — Do Not Change)
```
vetraguard/telemetry/host         → routed to Python detection engine
vetraguard/telemetry/network      → routed to Python detection engine
```

## New MQTT Topics Backend Must Handle
```
vetraguard/agents/+/heartbeat     → UPDATE agents SET last_seen=NOW(), agent_version=payload.version
vetraguard/agents/+/health        → UPDATE agent_health table, flag degraded collectors
vetraguard/agents/+/status        → UPDATE agents SET online=false (LWT disconnect event)
```

## Provision Token Generation (for when a new customer subscribes)
- A separate admin endpoint or subscription webhook generates a token
- Token format: cryptographically random 48-character alphanumeric string
- Stored hashed in the database (bcrypt or SHA256) — never stored plaintext
- The plaintext token is embedded into the installer binary by the installer generation service
- The email to the customer contains a download link to the pre-configured installer, NOT the token directly

## Coding Conventions
- One NestJS module per domain (AgentsModule, ProvisionModule, UpdateModule)
- All endpoints use class-validator DTOs
- All database queries via TypeORM (or whatever ORM is already in use — do not switch)
- Return standardized error responses: `{ statusCode, message, error }`
- Never return raw database errors or stack traces to the client
- All new endpoints must have Swagger decorators (`@ApiOperation`, `@ApiResponse`)
- Provision endpoint rate-limited to 5 requests per IP per hour to prevent token brute-force

## What NOT to Change
- ❌ Do not modify existing telemetry parsing or MQTT routing
- ❌ Do not touch the Python detection engine connection
- ❌ Do not change existing alert endpoints consumed by the dashboard
- ❌ Do not switch MQTT broker or change existing topic structure
