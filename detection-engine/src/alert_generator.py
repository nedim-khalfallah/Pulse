"""
Pulse Detection Engine - Alert Generator

Generates and manages security alerts based on rule matches.
"""

import logging
import uuid
import os
import json
from datetime import datetime
from typing import Dict, List, Any, Optional
from psycopg2.extras import Json

logger = logging.getLogger(__name__)

# Human-friendly descriptions of threats classified by ML models
THREAT_DESCRIPTIONS = {
    "CredentialDumping": "Active harvesting of passwords, hashes, or security tokens from system memory (e.g., LSASS) or registry hives.",
    "LateralMovement": "Unauthorized attempts to traverse the network, query domain controllers, or execute remote commands.",
    "ProcessInjection": "Attempts to inject malicious code into a legitimate running process to evade security controls.",
    "Execution": "Execution of suspicious command-line shells, administrative utilities (LOLBins), or obfuscated script commands.",
    "DefenseEvasion": "Attempts to manipulate security controls, clear event logs, or hide administrative footprints.",
    "Persistence": "System modifications (registry edits, scheduled tasks, startup folder edits) designed to maintain access post-reboot.",
    "Exfiltration": "Detection of high-volume data transfers or DNS tunneling indicative of sensitive data loss."
}

# Actionable checklist recommendations for human analysts
THREAT_ACTIONS = {
    "CredentialDumping": [
        "Isolate the affected endpoint from the network immediately.",
        "Revoke active session tokens and force a password change for the compromised user account.",
        "Inspect the endpoint's memory dumps and Windows security event 4688 logs to identify the dumping utility."
    ],
    "LateralMovement": [
        "Audit network connections originating from the affected endpoint.",
        "Check Active Directory logs for anomalous authentication requests from this source.",
        "Block the suspicious destination IP or port at the local gateway."
    ],
    "ProcessInjection": [
        "Analyze the target process memory space for injected threads.",
        "Collect process dumps of the parent and target process.",
        "Quarantine any untrusted executables initiating the memory operations."
    ],
    "Execution": [
        "Verify the legitimacy of the executed command-line with the system administrator.",
        "Check for secondary execution events or persistent connections.",
        "Examine parent-child process mappings to trace the execution tree."
    ],
    "DefenseEvasion": [
        "Check if security services (e.g. Windows Defender, Pulse Agent) were disabled.",
        "Review backup logs for log tampering or event clearance actions.",
        "Restore modified registry objects or system files."
    ],
    "Persistence": [
        "Audit recently registered scheduled tasks, startup folders, and service changes.",
        "Remove the specific persistence mechanism (registry path, binary file, task).",
        "Investigate how the persistence agent achieved initial execution privilege."
    ],
    "Exfiltration": [
        "Block the outbound destination IP and target port at your firewall.",
        "Determine the volume and sensitivity of the data transmitted.",
        "Audit any file sharing or cloud upload utility processes running on the host."
    ]
}


class AlertGenerator:
    """Generates structured security alerts from rule matches."""

    def __init__(self, database=None, config=None):
        """
        Initialize alert generator.

        Args:
            database: Database connection for storing alerts (optional)
            config: Configuration dictionary (optional)
        """
        self.database = database
        self.config = config or {}
        self.recent_alerts = {}  # For classic deduplication
        self.active_incidents = {}  # For process tree deduplication (key -> (db_id, timestamp, alert_dict))
        
        # Load deduplication window and escalation gating from config
        alerts_config = self.config.get("alerts", {})
        self.dedup_window = alerts_config.get("deduplication_window", 120)
        
        escalation_config = alerts_config.get("escalation", {})
        self.require_rule_match = escalation_config.get("require_rule_match", True)
        self.ml_only_min_confidence = escalation_config.get("ml_only_min_confidence", 0.85)
        self.hybrid_min_confidence = escalation_config.get("hybrid_min_confidence", 0.55)

    def generate_alert(self, match: Dict[str, Any], detection_source: str = "rule",
                       ml_prediction: Optional[Dict[str, Any]] = None,
                       learning_mode: bool = False) -> Optional[Dict[str, Any]]:
        """
        Generate an alert from a rule match.

        Args:
            match: Rule match containing rule and event data

        Returns:
            Structured alert dictionary or None if suppressed
        """
        rule = match["rule"]
        event = match["event"]

        alert_id = str(uuid.uuid4())
        
        # Determine timestamp: event timestamp or fallback to now
        event_ts = event.get("timestamp")
        if event_ts:
            if isinstance(event_ts, datetime):
                timestamp = event_ts.isoformat()
            elif isinstance(event_ts, (int, float)):
                try:
                    if event_ts > 1e11:
                        timestamp = datetime.fromtimestamp(event_ts / 1000.0).isoformat()
                    else:
                        timestamp = datetime.fromtimestamp(event_ts).isoformat()
                except Exception:
                    timestamp = datetime.now().isoformat()
            else:
                timestamp = str(event_ts)
        else:
            timestamp = datetime.now().isoformat()

        alert = {
            "alert_id": alert_id,
            "timestamp": timestamp,
            "severity": rule.get("severity", "medium"),
            "rule_id": rule.get("id"),
            "signature_id": rule.get("db_id"),
            "rule_name": rule.get("name"),
            "description": self._generate_description(
                rule, event,
                detection_source=detection_source,
                ml_prediction=ml_prediction,
            ),
            "sensor_id": event.get("sensor_id"),
            "sensor_type": event.get("sensor_type"),
            "event_type": event.get("event_type"),
            "source_ip": event.get("src_ip") or event.get("source_ip"),
            "destination_ip": event.get("dst_ip") or event.get("destination_ip"),
            "raw_event": event.get("raw_event", event),
            "recommended_actions": rule.get("recommended_actions", []),
            "status": "new",
            "tags": list(rule.get("tags", [])),
            "detection_source": detection_source,
            # Geo-IP enrichment fields
            "source_country": event.get("source_country"),
            "source_country_code": event.get("source_country_code"),
            "source_asn": event.get("source_asn"),
            "source_asn_org": event.get("source_asn_org"),
            "destination_country": event.get("destination_country"),
            "destination_country_code": event.get("destination_country_code"),
            "destination_asn": event.get("destination_asn"),
            "destination_asn_org": event.get("destination_asn_org"),
            # Threat intel enrichment fields
            "is_known_ioc": event.get("is_known_ioc", False),
            "ioc_type": event.get("ioc_type"),
            "ioc_source": event.get("ioc_source"),
            "is_known_ioc_hash": event.get("is_known_ioc_hash", False),
            "ioc_hash_type": event.get("ioc_hash_type"),
            "ioc_hash_source": event.get("ioc_hash_source"),
        }

        # Check for shadow filter candidate
        shadow_candidate = event.get("_shadow_filter_candidate")
        if shadow_candidate:
            expires = event.get("_shadow_filter_expires")
            expires_str = expires.isoformat() if hasattr(expires, "isoformat") else str(expires) if expires else None
            alert["exclusion_shadow_candidate"] = {
                "name": shadow_candidate,
                "expires": expires_str
            }
            if "shadow-candidate" not in alert["tags"]:
                alert["tags"].append("shadow-candidate")

        # Attach ML enrichment when available
        if ml_prediction:
            alert["ml_class"] = ml_prediction.get("ml_class")
            alert["ml_confidence"] = ml_prediction.get("ml_confidence")
            alert["ml_probabilities"] = ml_prediction.get("ml_probabilities", {})
            alert["ml_attack_confidence"] = ml_prediction.get("ml_attack_confidence")
            alert["feature_vector"] = ml_prediction.get("feature_vector")
            alert["ml_explanation"] = ml_prediction.get("ml_explanation")

        # Add rule-specific fields
        if "mitre_attack" in rule:
            alert["mitre_attack"] = rule["mitre_attack"]

        # Calculate confidence
        confidence = 75
        rule_name_lower = str(rule.get("name", "")).lower()
        rule_id_lower = str(rule.get("id", "")).lower()
        rule_desc_lower = str(rule.get("description", "")).lower()
        tags_lower = [str(t).lower() for t in rule.get("tags", [])]
        event_type = str(event.get("event_type", "")).lower()

        # Check Honey/Decoy
        if (any(x in rule_name_lower or x in rule_id_lower or x in rule_desc_lower for x in ["honey", "decoy"]) or
            any("honey" in t or "decoy" in t for t in tags_lower) or
            event_type in ["honey", "decoy", "honeytoken", "honey_token"]):
            confidence = 100
        # Check Canary
        elif (any(x in rule_name_lower or x in rule_id_lower or x in rule_desc_lower for x in ["canary"]) or
              any("canary" in t for t in tags_lower) or
              event_type == "canary"):
            confidence = 98
        # Check Tamper
        elif (any(x in rule_name_lower or x in rule_id_lower or x in rule_desc_lower for x in ["tamper"]) or
              any("tamper" in t for t in tags_lower) or
              event_type == "tamper"):
            confidence = 95
        # Derived from ml_prediction if present
        elif ml_prediction:
            confidence = int(ml_prediction.get("ml_confidence", 0.75) * 100)

        alert["confidence"] = confidence

        # Stub check for EDR auto-containment actions
        if confidence >= 92:
            logger.info(f"[EDR AUTO-CONTAINMENT] PENDING IMPLEMENTATION - no action taken (Confidence {confidence}% >= 92%)")
        else:
            logger.info(f"[EDR MANUAL APPROVAL] Confidence {confidence}% < 92%. Routing to Guarded Manual Approval.")

        if confidence < 50:
            alert["status"] = "suppressed"

        # ── 1. Contextual Suppression ──
        if self._is_contextually_suppressed(alert):
            return None

        # ── 2. Confidence × Rule Escalation Gating (Hybrid Downgrade Check) ──
        if detection_source == "hybrid" and ml_prediction:
            confidence = ml_prediction.get("ml_confidence", 0.0)
            if confidence < self.hybrid_min_confidence:
                # Downgrade to rule-only alert to preserve signature logic untouched
                logger.info(f"Hybrid alert downgraded to rule-only (confidence {confidence:.2f} < {self.hybrid_min_confidence})")
                self._write_to_suppressed_audit_log(alert, "escalation_gating_hybrid_downgrade")
                alert["detection_source"] = "rule"
                alert.pop("ml_class", None)
                alert.pop("ml_confidence", None)
                alert.pop("ml_probabilities", None)
                alert.pop("ml_attack_confidence", None)
                alert["description"] = self._generate_description(rule, event, detection_source="rule")

        # ── 3. Learning Mode Suppression ──
        if learning_mode:
            alert["status"] = "suppressed"
            alert.setdefault("context", {})["learning_mode"] = True

        # ── 3. Deduplication ──
        if self._is_duplicate(alert):
            logger.debug(f"Duplicate alert suppressed: {alert['rule_name']}")
            return None

        # Store in database if available
        db_id = None
        if self.database:
            db_id = self._store_alert(alert)

        # Track for deduplication
        self._track_alert(alert, db_id)

        logger.info(
            f"Generated alert: {alert['rule_name']} (severity: {alert['severity']})"
        )

        return alert

    # ── Expected country set ─────────────────────────────────────────────────────
    _EXPECTED_COUNTRIES: frozenset = frozenset({
        "GB", "US", "DE", "NL", "IE", "FR", "AU", "CA", "SE", "NO", "DK", "FI"
    })

    def _is_foreign_country(self, event: dict) -> bool:
        """True if source or destination country is geographically unexpected."""
        expected_countries = self._EXPECTED_COUNTRIES
        client_id = event.get("client_id")
        if not client_id and self.database and event.get("sensor_id"):
            try:
                _, client_id, _, _ = self.database._get_sensor_info(event.get("sensor_id"))
            except Exception:
                pass
        
        if client_id and self.database:
            try:
                client_settings = self.database.get_client_settings(client_id)
                if client_settings and "expected_countries" in client_settings:
                    custom_countries = client_settings["expected_countries"]
                    if isinstance(custom_countries, list) and len(custom_countries) > 0:
                        expected_countries = set(c.upper() for c in custom_countries)
            except Exception as e:
                logger.debug(f"Failed to get expected countries settings for client {client_id}: {e}")

        dst = str(event.get("destination_country_code") or "").upper()
        src = str(event.get("source_country_code") or "").upper()
        if dst and dst not in expected_countries:
            return True
        if src and src not in expected_countries:
            return True
        return False

    def _second_ml_fired_recently(self, event: dict, window_minutes: int = 5) -> bool:
        """
        True if another ML alert for the same process+sensor fired in the window.
        Used as secondary corroboration to escalate needs_review → new.
        """
        if not self.database:
            return False
        try:
            sensor_serial = event.get("sensor_id")
            process_name  = (
                event.get("process_name")
                or str(event.get("Image", "")).rsplit("\\", 1)[-1]
            ).strip()
            if not process_name:
                return False
            sensor_id, _, _, _ = self.database._get_sensor_info(sensor_serial)
            if sensor_id is None:
                return False
            with self.database.connection() as conn:
                with conn.cursor() as cursor:
                    cursor.execute("""
                        SELECT COUNT(*) FROM alerts
                        WHERE sensor_id = %s
                          AND context->>'detection_source' = 'ml'
                          AND context->'raw_event'->>'process_name' = %s
                          AND detected_at > NOW() - (%s * INTERVAL '1 minute')
                    """, (sensor_id, process_name, window_minutes))
                    return cursor.fetchone()[0] > 0
        except Exception as e:
            logger.debug(f"_second_ml_fired_recently: {e}")
            return False

    def _compute_alert_status(
        self, attack_conf: float, ml_class: str, event: dict, sensor_type: str
    ) -> str:
        """
        Three-tier alert status based on ML confidence and secondary evidence.

        Tier 1 — new          : conf ≥ 0.80 + corroboration (IoC, foreign IP, repeated hit)
        Tier 2 — needs_review : conf 0.55–0.79 OR high conf with no corroboration
        Tier 3 — suppressed   : conf < 0.55 (stored in DB for audit; hidden in UI)
        """
        # High-fidelity event types bypass confidence check entirely
        HIGH_FIDELITY = {"RansomwareCanary", "HoneyToken", "Tamper", "DNSTunneling"}
        if ml_class in HIGH_FIDELITY:
            return "new"

        if attack_conf < 0.55:
            return "suppressed"

        secondary = (
            bool(event.get("is_known_ioc"))
            or bool(event.get("is_known_ioc_hash"))
            or self._is_foreign_country(event)
            or self._second_ml_fired_recently(event)
        )

        if attack_conf >= 0.80 and secondary:
            return "new"
        return "needs_review"   # covers: [0.80+ no corroboration] and [0.55–0.79]

    def generate_ml_alert(self, ml_prediction: Dict[str, Any], event: Dict[str, Any],
                          learning_mode: bool = False) -> Optional[Dict[str, Any]]:
        """
        Generate an alert purely from ML model output (no rule match).

        Args:
            ml_prediction: Output from MLDetector.predict()
            event: Source telemetry event

        Returns:
            Structured alert dict or None if deduplicated or gated
        """
        ml_class = ml_prediction.get("ml_class", "Unknown")
        confidence = ml_prediction.get("ml_confidence", 0.0)
        attack_conf = ml_prediction.get("ml_attack_confidence", confidence)
        sensor_type = event.get("sensor_type", "unknown")
        probs = ml_prediction.get("ml_probabilities", {})

        # Map ML class to severity
        severity = self._ml_class_to_severity(ml_class)

        alert_id = str(uuid.uuid4())
        
        # Determine timestamp: event timestamp or fallback to now
        event_ts = event.get("timestamp")
        if event_ts:
            if isinstance(event_ts, datetime):
                timestamp = event_ts.isoformat()
            elif isinstance(event_ts, (int, float)):
                try:
                    if event_ts > 1e11:
                        timestamp = datetime.fromtimestamp(event_ts / 1000.0).isoformat()
                    else:
                        timestamp = datetime.fromtimestamp(event_ts).isoformat()
                except Exception:
                    timestamp = datetime.now().isoformat()
            else:
                timestamp = str(event_ts)
        else:
            timestamp = datetime.now().isoformat()

        alert = {
            "alert_id": alert_id,
            "timestamp": timestamp,
            "severity": severity,
            "rule_id": f"ml-{ml_class.lower().replace(' ', '-')}",
            "rule_name": f"[ML] {ml_class} Detected",
            "description": self._generate_ml_description(
                ml_class, confidence, attack_conf, event, probs
            ),
            "sensor_id": event.get("sensor_id"),
            "sensor_type": sensor_type,
            "event_type": event.get("event_type"),
            "source_ip": event.get("src_ip") or event.get("source_ip"),
            "destination_ip": event.get("dst_ip") or event.get("destination_ip"),
            "raw_event": event.get("raw_event", event),
            "recommended_actions": THREAT_ACTIONS.get(ml_class, []),
            "status": self._compute_alert_status(attack_conf, ml_class, event, sensor_type),
            "tags": ["ml-detection", sensor_type, ml_class.lower()],
            "detection_source": "ml",
            "ml_class": ml_class,
            "ml_confidence": confidence,
            "ml_probabilities": ml_prediction.get("ml_probabilities", {}),
            "ml_attack_confidence": ml_prediction.get("ml_attack_confidence"),
            "feature_vector": ml_prediction.get("feature_vector"),
            "ml_explanation": ml_prediction.get("ml_explanation"),
            # Geo-IP enrichment fields
            "source_country": event.get("source_country"),
            "source_country_code": event.get("source_country_code"),
            "source_asn": event.get("source_asn"),
            "source_asn_org": event.get("source_asn_org"),
            "destination_country": event.get("destination_country"),
            "destination_country_code": event.get("destination_country_code"),
            "destination_asn": event.get("destination_asn"),
            "destination_asn_org": event.get("destination_asn_org"),
            # Threat intel enrichment fields
            "is_known_ioc": event.get("is_known_ioc", False),
            "ioc_type": event.get("ioc_type"),
            "ioc_source": event.get("ioc_source"),
            "is_known_ioc_hash": event.get("is_known_ioc_hash", False),
            "ioc_hash_type": event.get("ioc_hash_type"),
            "ioc_hash_source": event.get("ioc_hash_source"),
        }

        # Check for shadow filter candidate
        shadow_candidate = event.get("_shadow_filter_candidate")
        if shadow_candidate:
            expires = event.get("_shadow_filter_expires")
            expires_str = expires.isoformat() if hasattr(expires, "isoformat") else str(expires) if expires else None
            alert["exclusion_shadow_candidate"] = {
                "name": shadow_candidate,
                "expires": expires_str
            }
            if "shadow-candidate" not in alert["tags"]:
                alert["tags"].append("shadow-candidate")

        # Calculate confidence
        ml_confidence = ml_prediction.get("ml_confidence", 0.0)
        confidence_score = int(ml_confidence * 100)
        ml_class_lower = ml_class.lower()
        tags_lower = [str(t).lower() for t in alert.get("tags", [])]
        event_type = str(event.get("event_type", "")).lower()

        # Check Honey/Decoy
        if (any(x in ml_class_lower for x in ["honey", "decoy"]) or
            any("honey" in t or "decoy" in t for t in tags_lower) or
            event_type in ["honey", "decoy", "honeytoken", "honey_token"]):
            confidence_score = 100
        # Check Canary
        elif ("canary" in ml_class_lower or
              any("canary" in t for t in tags_lower) or
              event_type == "canary"):
            confidence_score = 98
        # Check Tamper
        elif ("tamper" in ml_class_lower or
              any("tamper" in t for t in tags_lower) or
              event_type == "tamper"):
            confidence_score = 95

        alert["confidence"] = confidence_score

        # Stub check for EDR auto-containment actions
        if confidence_score >= 92:
            logger.info(f"[EDR AUTO-CONTAINMENT] PENDING IMPLEMENTATION - no action taken (Confidence {confidence_score}% >= 92%)")
        else:
            logger.info(f"[EDR MANUAL APPROVAL] Confidence {confidence_score}% < 92%. Routing to Guarded Manual Approval.")

        # ── 1. Contextual Suppression ──
        if self._is_contextually_suppressed(alert):
            return None

        # ── 2. Learning Mode Suppression ──
        if learning_mode:
            alert["status"] = "suppressed"
            alert.setdefault("context", {})["learning_mode"] = True

        # ── 3. Deduplication ──
        if self._is_duplicate(alert):
            logger.debug(f"Duplicate ML alert suppressed: {ml_class}")
            return None

        # Store in database
        db_id = None
        if self.database:
            db_id = self._store_alert(alert)

        self._track_alert(alert, db_id)

        logger.info(f"Generated ML alert: {ml_class} (confidence: {confidence:.1%}, severity: {severity})")
        return alert

    @staticmethod
    def _ml_class_to_severity(ml_class: str) -> str:
        """Map ML threat class names to alert severity levels."""
        critical_classes = {"DDoS", "Heartbleed", "Infiltration", "CredentialDumping", "ProcessInjection"}
        high_classes = {"Botnet", "BruteForce", "SQLInjection", "LateralMovement", "CommandExecution"}
        medium_classes = {"DoS", "WebAttack", "LOLBinExecution", "Persistence"}

        if ml_class in critical_classes:
            return "critical"
        elif ml_class in high_classes:
            return "high"
        elif ml_class in medium_classes:
            return "medium"
        else:
            return "low"

    def _generate_ml_description(
        self, ml_class: str, confidence: float, attack_conf: float,
        event: Dict[str, Any], probs: Dict[str, float]
    ) -> str:
        """Construct a high-quality human-centered analyst report for pure ML alerts."""
        user = event.get("user") or event.get("username") or "System/Network"
        proc = event.get("process_name") or event.get("process_image") or "N/A"
        cmd = event.get("command_line") or event.get("CommandLine") or "N/A"
        sensor_type = event.get("sensor_type", "unknown").upper()
        sensor_id = event.get("sensor_id", "unknown")
        
        description_text = THREAT_DESCRIPTIONS.get(
            ml_class, "Anomalous activities resembling structured cyber attacks."
        )
        
        lines = [
            f"### 🛡️ Pulse AI Analyst Report: **{ml_class} Detected**",
            f"Our machine learning pipeline has flagged anomalous system activities on the **{sensor_type}** sensor (`{sensor_id}`).",
            "",
            f"**Analyst Context**: {description_text}",
            "",
            "---",
            "",
            "#### 📊 Detection Intelligence",
            f"* **Model Confidence**: `{confidence:.1%}`",
            f"* **Threat Risk Score**: `{attack_conf:.1%}`",
            "",
            "#### 🔍 Evidence & Technical Artifacts",
            f"* **Active Identity**: `{user}`",
        ]
        
        if proc != "N/A":
            lines.append(f"* **Initiating Process**: `{proc}`")
        if cmd != "N/A":
            lines.append(f"* **Command Invocation**:")
            lines.append(f"  ```bash\n  {cmd}\n  ```")
            
        src_ip = event.get("src_ip") or event.get("source_ip")
        dst_ip = event.get("dst_ip") or event.get("destination_ip")
        if src_ip or dst_ip:
            lines.append(f"* **Network Vector**: `{src_ip or '?'}` ➔ `{dst_ip or '?'}`")
            
        if probs:
            lines.append("")
            lines.append("#### 🧠 Model Classification Breakdown")
            for cls, p in sorted(probs.items(), key=lambda x: -x[1])[:3]:
                lines.append(f"* **{cls}**: `{p:.1%}`")
                
        actions = THREAT_ACTIONS.get(ml_class, ["Isolate the endpoint and escalate to SOC tier 2 immediately."])
        lines.append("")
        lines.append("#### 📋 Recommended Action Plan")
        for i, act in enumerate(actions, 1):
            lines.append(f"{i}. {act}")
            
        return "\n".join(lines)

    def _generate_hybrid_description(
        self, rule: Dict[str, Any], event: Dict[str, Any],
        ml_prediction: Dict[str, Any]
    ) -> str:
        """Construct a combined signature + AI alert escalation report."""
        ml_class = ml_prediction.get("ml_class", "Unknown")
        confidence = ml_prediction.get("ml_confidence", 0.0)
        attack_conf = ml_prediction.get("ml_attack_confidence", confidence)
        probs = ml_prediction.get("ml_probabilities", {})
        
        # Rule description expansion
        template = rule.get("description", rule.get("name", "Unknown rule triggered"))
        rule_desc = template
        for key, value in event.items():
            if isinstance(value, (str, int, float)):
                rule_desc = rule_desc.replace(f"{{{key}}}", str(value))
                
        user = event.get("user") or event.get("username") or "System/Network"
        proc = event.get("process_name") or event.get("process_image") or "N/A"
        cmd = event.get("command_line") or event.get("CommandLine") or "N/A"
        sensor_type = event.get("sensor_type", "unknown").upper()
        sensor_id = event.get("sensor_id", "unknown")
        
        description_text = THREAT_DESCRIPTIONS.get(
            ml_class, "Anomalous activities resembling structured cyber attacks."
        )
        
        lines = [
            f"### 🛡️ Pulse AI Analyst Report: **Hybrid Alert Escalation**",
            f"**CRITICAL ALERT**: Both a signature rule AND our machine learning models have fired on this event.",
            "",
            f"* **Signature Rule Matched**: **{rule.get('name')}** (`{rule.get('id')}`)",
            f"* **Signature Details**: {rule_desc}",
            "",
            f"**AI Analyst Interpretation**: {description_text}",
            "",
            "---",
            "",
            "#### 📊 Detection Intelligence",
            f"* **Model Confidence**: `{confidence:.1%}`",
            f"* **Threat Risk Score**: `{attack_conf:.1%}`",
            "",
            "#### 🔍 Evidence & Technical Artifacts",
            f"* **Active Identity**: `{user}`",
        ]
        
        if proc != "N/A":
            lines.append(f"* **Initiating Process**: `{proc}`")
        if cmd != "N/A":
            lines.append(f"* **Command Invocation**:")
            lines.append(f"  ```bash\n  {cmd}\n  ```")
            
        src_ip = event.get("src_ip") or event.get("source_ip")
        dst_ip = event.get("dst_ip") or event.get("destination_ip")
        if src_ip or dst_ip:
            lines.append(f"* **Network Vector**: `{src_ip or '?'}` ➔ `{dst_ip or '?'}`")
            
        if probs:
            lines.append("")
            lines.append("#### 🧠 Model Classification Breakdown")
            for cls, p in sorted(probs.items(), key=lambda x: -x[1])[:3]:
                lines.append(f"* **{cls}**: `{p:.1%}`")
                
        # Recommended actions combining rule and ML actions
        rule_actions = rule.get("recommended_actions", [])
        ml_actions = THREAT_ACTIONS.get(ml_class, [])
        combined_actions = list(dict.fromkeys(rule_actions + ml_actions))
        if not combined_actions:
            combined_actions = ["Isolate the endpoint and escalate to SOC tier 2 immediately."]
            
        lines.append("")
        lines.append("#### 📋 Recommended Action Plan")
        for i, act in enumerate(combined_actions, 1):
            lines.append(f"{i}. {act}")
            
        return "\n".join(lines)

    def _generate_rule_description(self, rule: Dict[str, Any], event: Dict[str, Any]) -> str:
        """Construct a high-quality human-centered analyst report for pure signature rule matches."""
        # Expand rule template
        template = rule.get("description", rule.get("name", "Unknown rule triggered"))
        rule_desc = template
        for key, value in event.items():
            if isinstance(value, (str, int, float)):
                rule_desc = rule_desc.replace(f"{{{key}}}", str(value))
                
        user = event.get("user") or event.get("username") or "System/Network"
        proc = event.get("process_name") or event.get("process_image") or "N/A"
        cmd = event.get("command_line") or event.get("CommandLine") or "N/A"
        sensor_type = event.get("sensor_type", "unknown").upper()
        sensor_id = event.get("sensor_id", "unknown")
        
        lines = [
            f"### 🛡️ Pulse Analyst Report: **Signature Match**",
            f"A signature rule has matched telemetry on the **{sensor_type}** sensor (`{sensor_id}`).",
            "",
            f"* **Signature Rule**: **{rule.get('name')}** (`{rule.get('id')}`)",
            f"* **Incident Details**: {rule_desc}",
            "",
            "---",
            "",
            "#### 🔍 Evidence & Technical Artifacts",
            f"* **Active Identity**: `{user}`",
        ]
        
        if proc != "N/A":
            lines.append(f"* **Initiating Process**: `{proc}`")
        if cmd != "N/A":
            lines.append(f"* **Command Invocation**:")
            lines.append(f"  ```bash\n  {cmd}\n  ```")
            
        src_ip = event.get("src_ip") or event.get("source_ip")
        dst_ip = event.get("dst_ip") or event.get("destination_ip")
        if src_ip or dst_ip:
            lines.append(f"* **Network Vector**: `{src_ip or '?'}` ➔ `{dst_ip or '?'}`")
            
        rule_actions = rule.get("recommended_actions", [])
        if rule_actions:
            lines.append("")
            lines.append("#### 📋 Recommended Action Plan")
            for i, act in enumerate(rule_actions, 1):
                lines.append(f"{i}. {act}")
                
        return "\n".join(lines)

    def _generate_description(
        self, rule: Dict[str, Any], event: Dict[str, Any],
        detection_source: str = "rule",
        ml_prediction: Optional[Dict[str, Any]] = None,
    ) -> str:
        """Route to appropriate description builder depending on detection source."""
        if detection_source == "hybrid" and ml_prediction:
            return self._generate_hybrid_description(rule, event, ml_prediction)
        
        # Rule-only description
        return self._generate_rule_description(rule, event)

    def _get_dedup_key(self, alert: Dict[str, Any]) -> str:
        """Extract ParentProcessId + SessionId + RootThreatClass for deduplication."""
        event = alert.get("raw_event", alert)
        sensor_id = alert.get("sensor_id") or event.get("sensor_id") or "unknown"
        
        # Get parent process ID
        parent_process_id = event.get("parent_process_id") or "0"
        
        # Get session ID
        session_id = event.get("session_id") or "0"
        
        # Get root threat class
        threat_class = alert.get("ml_class")
        if not threat_class:
            tags = alert.get("tags", [])
            for tag in ["execution", "persistence", "lateral_movement", "credential_theft", "credential_access", "privilege_escalation"]:
                if tag in tags:
                    threat_class = tag.title()
                    break
        if not threat_class:
            threat_class = "Unknown"
            
        return f"{sensor_id}:{parent_process_id}:{session_id}:{threat_class}"

    def _is_duplicate(self, alert: Dict[str, Any]) -> bool:
        """Check if alert is a duplicate within the deduplication window."""
        current_time = datetime.now().timestamp()
        
        # 0. 24-Hour Deduplication for ML Alerts
        if alert.get("detection_source") == "ml" or str(alert.get("rule_name")).startswith("[ML]"):
            raw_event = alert.get("raw_event", {})
            process_name = None
            if raw_event:
                process_name = raw_event.get("process_name") or raw_event.get("Image", "").replace("/", "\\").split("\\")[-1] or raw_event.get("executable_path", "").replace("/", "\\").split("\\")[-1]
            if not process_name:
                process_name = alert.get("process_name")
            
            if process_name and self.database:
                try:
                    sensor_serial = alert.get("sensor_id")
                    sensor_id, _, _, _ = self.database._get_sensor_info(sensor_serial)
                    if sensor_id is not None:
                        with self.database.connection() as conn:
                            with conn.cursor() as cursor:
                                cursor.execute(
                                    """
                                    SELECT id, context FROM alerts
                                    WHERE title = %s AND sensor_id = %s
                                      AND (context->'raw_event'->>'process_name' = %s 
                                           OR context->'raw_event'->>'Image' LIKE %s)
                                      AND detected_at > NOW() - INTERVAL '24 hours'
                                      AND current_state = 'new'
                                    LIMIT 1
                                    """,
                                    (alert.get("rule_name"), sensor_id, process_name, f"%\\\\{process_name}")
                                )
                                row = cursor.fetchone()
                                if row:
                                    parent_alert_id = row[0]
                                    context = row[1] or {}
                                    
                                    # Update hit count in context
                                    if not isinstance(context, dict):
                                        context = {}
                                    hit_count = int(context.get("hit_count") or 1) + 1
                                    context["hit_count"] = hit_count
                                    
                                    # Append supporting evidence
                                    evidence = context.get("supporting_evidence", [])
                                    evidence.append({
                                        "timestamp": alert.get("timestamp"),
                                        "rule_name": alert.get("rule_name"),
                                        "ml_class": alert.get("ml_class"),
                                        "ml_confidence": alert.get("ml_confidence"),
                                        "description": alert.get("description"),
                                        "raw_event": raw_event
                                    })
                                    context["supporting_evidence"] = evidence
                                    
                                    cursor.execute(
                                        "UPDATE alerts SET context = %s WHERE id = %s",
                                        (Json(context), parent_alert_id)
                                    )
                                    conn.commit()
                                    
                                    logger.info(f"Deduplicated ML alert {alert.get('rule_name')} (process: {process_name}) into existing alert {parent_alert_id} (hit_count: {hit_count})")
                                    self._write_to_suppressed_audit_log(alert, "ml_24h_deduplication")
                                    return True
                except Exception as e:
                    logger.error(f"Error in 24-hour ML alert deduplication: {e}")

        # 1. Try Process Tree Deduplication
        dedup_key = self._get_dedup_key(alert)
        if dedup_key in self.active_incidents:
            parent_alert_id, last_time, parent_alert = self.active_incidents[dedup_key]
            if (current_time - last_time) < self.dedup_window:
                # Collapse child process alert into parent's context
                if parent_alert_id:
                    self._update_alert_evidence(parent_alert_id, alert)
                self._write_to_suppressed_audit_log(alert, "process_tree_deduplication")
                return True
                
        # 2. Fallback to classic rule/IP-based deduplication
        fallback_key = f"{alert['rule_id']}:{alert.get('source_ip')}:{alert.get('destination_ip')}"
        if fallback_key in self.recent_alerts:
            last_time = self.recent_alerts[fallback_key]
            if (current_time - last_time) < self.dedup_window:
                self._write_to_suppressed_audit_log(alert, "rule_ip_deduplication")
                return True
                
        return False

    def _track_alert(self, alert: Dict[str, Any], db_id: Optional[Any] = None):
        """Track alert for deduplication."""
        current_time = datetime.now().timestamp()
        
        # Track for process tree deduplication
        dedup_key = self._get_dedup_key(alert)
        self.active_incidents[dedup_key] = (db_id, current_time, alert)
        
        # Track for classic deduplication
        fallback_key = f"{alert['rule_id']}:{alert.get('source_ip')}:{alert.get('destination_ip')}"
        self.recent_alerts[fallback_key] = current_time

        # Clean up old entries to prevent memory leak
        to_remove_recent = [k for k, t in self.recent_alerts.items() if (current_time - t) > self.dedup_window * 2]
        for k in to_remove_recent:
            del self.recent_alerts[k]
            
        to_remove_incidents = [k for k, (_, t, _) in self.active_incidents.items() if (current_time - t) > self.dedup_window * 2]
        for k in to_remove_incidents:
            del self.active_incidents[k]

    def _is_contextually_suppressed(self, alert: Dict[str, Any]) -> bool:
        """Check for contextual suppression rules."""
        event = alert.get("raw_event", alert)
        
        # 1. Suppress LateralMovement alerts where the parent is powershell.exe and command line references PSReadLine or profile.ps1
        threat_class = alert.get("ml_class")
        tags_lower = [t.lower() for t in alert.get("tags", [])]
        
        # Get parent process name
        parent_process = str(event.get("parent_image") or event.get("parent_process_name") or "").lower()
        parent_basename = parent_process.split("/")[-1].split("\\")[-1]
        
        cmdline = str(event.get("cmdline") or event.get("command_line") or event.get("CommandLine") or "").lower()
        
        if threat_class == "LateralMovement" or "lateralmovement" in tags_lower:
            if parent_basename == "powershell.exe" and ("psreadline" in cmdline or "profile.ps1" in cmdline):
                logger.info(f"Contextual suppression matched (LateralMovement powershell noise): {cmdline}")
                self._write_to_suppressed_audit_log(alert, "contextual_suppression_lateral_movement_powershell")
                return True
                
        # 2. Suppress Persistence alerts where target registry object is under HKCU\Software\Microsoft\Windows\CurrentVersion\Explorer and event type is RegQueryValue
        if threat_class == "Persistence" or "persistence" in tags_lower:
            target_object = str(event.get("target_object") or event.get("TargetObject") or "").lower()
            event_type = str(event.get("event_type") or event.get("type") or "").lower()
            
            is_reg_query = "regqueryvalue" in event_type or "query" in event_type
            
            if "hkcu\\software\\microsoft\\windows\\currentversion\\explorer" in target_object and is_reg_query:
                logger.info(f"Contextual suppression matched (Persistence registry read): {target_object}")
                self._write_to_suppressed_audit_log(alert, "contextual_suppression_persistence_registry_read")
                return True
                
        return False

    def _update_alert_evidence(self, alert_id: str, child_alert: Dict[str, Any]):
        """Collapse child process alert into parent incident's JSONB context in PostgreSQL."""
        if not self.database or not self.database.conn:
            return
        try:
            with self.database.connection() as conn:
                with conn.cursor() as cursor:
                    cursor.execute("SELECT context FROM alerts WHERE id = %s", (alert_id,))
                    row = cursor.fetchone()
                    if row:
                        context = row[0]
                        if not isinstance(context, dict):
                            context = {}
                        
                        # Append supporting evidence
                        evidence = context.get("supporting_evidence", [])
                        evidence.append({
                            "timestamp": child_alert.get("timestamp"),
                            "rule_name": child_alert.get("rule_name"),
                            "ml_class": child_alert.get("ml_class"),
                            "ml_confidence": child_alert.get("ml_confidence"),
                            "description": child_alert.get("description"),
                            "raw_event": child_alert.get("raw_event", {})
                        })
                        context["supporting_evidence"] = evidence
                        
                        cursor.execute(
                            "UPDATE alerts SET context = %s WHERE id = %s",
                            (Json(context), alert_id)
                        )
                        conn.commit()
                        logger.info(f"Collapsed alert {child_alert.get('rule_name')} as supporting evidence for incident {alert_id}")
        except Exception as e:
            logger.error(f"Failed to update alert evidence in DB: {e}")

    def _write_to_suppressed_audit_log(self, alert: Dict[str, Any], reason: str):
        """Append suppressed/deduplicated alert details to a separate negative-training audit log."""
        log_file = self.config.get("alerts", {}).get("suppressed_log_path", "suppressed_alerts_audit.jsonl")
        
        # Ensure parent directory exists
        try:
            dir_name = os.path.dirname(log_file)
            if dir_name and not os.path.exists(dir_name):
                os.makedirs(dir_name, exist_ok=True)
        except Exception as e:
            logger.error(f"Failed to create directory for suppressed audit log: {e}")
            # Fall back to local file path
            log_file = "suppressed_alerts_audit.jsonl"

        try:
            log_entry = {
                "suppression_reason": reason,
                "suppressed_at": datetime.now().isoformat(),
                "alert": alert
            }
            with open(log_file, "a") as f:
                f.write(json.dumps(log_entry) + "\n")
        except Exception as e:
            logger.error(f"Failed to write to suppressed audit log: {e}")

    def _store_alert(self, alert: Dict[str, Any]) -> Optional[Any]:
        """Store alert in database and return generated DB ID."""
        try:
            if self.database:
                return self.database.insert_alert(alert)
        except Exception as e:
            logger.error(f"Failed to store alert in database: {e}")
        return None
