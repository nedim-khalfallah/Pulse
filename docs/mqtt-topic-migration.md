# MQTT Topic Namespace Migration — Multi-Tenant Isolation Hardening

This document details the transition from a shared/global MQTT topic structure to a tenant-scoped isolated namespace. This design implements strict data isolation between SaaS tenants, preventing unauthorized telemetry interception or cross-agent command spoofing.

---

## 1. Legacy vs. Tenant-Scoped Topic Schemes

Previously, MQTT topics were organized globally, making multi-tenant ACL scoping complex and introducing risks of cross-tenant data leaks. The following tables outline how these topics have been migration-scoped.

### Telemetry Topics (Agent ➔ Broker ➔ Detection Engine)

| Telemetry Source | Legacy Topic | Migrated Topic |
| :--- | :--- | :--- |
| **Host Telemetry** | `pulse/telemetry/host` | `pulse/tenant/<tenant_id>/telemetry/host` |
| **Network Telemetry** | `pulse/telemetry/network` | `pulse/tenant/<tenant_id>/telemetry/network` |

* **Migration Impact**: The Python detection engine now subscribes to wildcard topics: `pulse/tenant/+/telemetry/#`. When processing incoming events, the engine parses the `tenant_id` directly from the topic structure to associate threats with specific client billing instances.

### Agent Control & Health (Agent ⬌ Broker ⬌ Backend API)

| Event Type | Legacy Topic | Migrated Topic |
| :--- | :--- | :--- |
| **Heartbeat** | `pulse/agents/<agent_id>/heartbeat` | `pulse/tenant/<tenant_id>/agents/<agent_id>/heartbeat` |
| **Control Commands** | `pulse/agents/<agent_id>/commands` | `pulse/tenant/<tenant_id>/agents/<agent_id>/commands` |
| **Alert Delivery** | `pulse/agents/<agent_id>/alerts` | `pulse/tenant/<tenant_id>/agents/<agent_id>/alerts` |
| **Audit Sync** | N/A | `pulse/tenant/<tenant_id>/agents/<agent_id>/audit` |

* **Migration Impact**: Heartbeats and control directives are separated at the tenant boundary. The NestJS backend subscribes to `pulse/tenant/+/agents/+/heartbeat` and validates that the `tenant_id` match-claims align with the database registration.

---

## 2. Broker ACL Configuration (Mosquitto)

Mosquitto enforces this isolation at the broker layer using standard ACL file rules. Below is a sample configuration representing the template deployed to the `pulse-broker` container.

### Agent Account ACL Template
Each provisioned agent receives a unique MQTT username of the format `agent_<short_uuid>`. Its permissions are strictly restricted to its own tenant namespace.
```text
# Allow the agent to publish telemetry to its tenant channel
pattern write pulse/tenant/%u/telemetry/host
pattern write pulse/tenant/%u/telemetry/network

# Allow the agent to publish heartbeat checks
pattern write pulse/tenant/%u/agents/%c/heartbeat

# Allow the agent to publish local audit trails
pattern write pulse/tenant/%u/agents/%c/audit

# Allow the agent to subscribe to and receive commands and local alert indicators
pattern read pulse/tenant/%u/agents/%c/commands
pattern read pulse/tenant/%u/agents/%c/alerts
```
* `%u` is automatically substituted with the agent's MQTT username (mapped directly to the tenant's clientId in our dynamic ACL controller).
* `%c` is substituted with the client/agent UUID.

### Backend/Engine Account ACL
The internal NestJS backend and Python detection services run with elevated system credentials, permitting wildcard operations.
```text
# Full read access to telemetry and heartbeats
topic read pulse/tenant/+/telemetry/#
topic read pulse/tenant/+/agents/+/heartbeat
topic read pulse/tenant/+/agents/+/audit

# Full write access to commands and alert notifications
topic write pulse/tenant/+/agents/+/commands
topic write pulse/tenant/+/agents/+/alerts
```

---

## 3. Security Validation & Backend Checks
To prevent agent impersonation where an attacker compromises a credential set and attempts to spoof heartbeats for a different tenant:
1. **Heartbeat Guard Check**: The backend `recordHeartbeat()` method retrieves the sensor's registered database record.
2. **Tenant ID Verification**:
   ```typescript
   if (tenantId && String(sensor.clientId) !== String(tenantId)) {
       this.logger.warn(`Heartbeat tenant mismatch for serial ${serialNumber}`);
       return; // Reject the heartbeat
   }
   ```
3. **Audit Trails**: Mismatch attempts write a local warning log and trigger system indicators in the Super Admin dashboard.
