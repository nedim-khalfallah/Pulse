"""
VetraGuard Detection Engine - Alert Generator

Generates and manages security alerts based on rule matches.
"""

import logging
import uuid
from datetime import datetime
from typing import Dict, List, Any, Optional


logger = logging.getLogger(__name__)


class AlertGenerator:
    """Generates structured security alerts from rule matches."""

    def __init__(self, database=None):
        """
        Initialize alert generator.

        Args:
            database: Database connection for storing alerts (optional)
        """
        self.database = database
        self.recent_alerts = {}  # For deduplication
        self.dedup_window = 60  # seconds

    def generate_alert(self, match: Dict[str, Any], detection_source: str = "rule",
                       ml_prediction: Optional[Dict[str, Any]] = None) -> Dict[str, Any]:
        """
        Generate an alert from a rule match.

        Args:
            match: Rule match containing rule and event data

        Returns:
            Structured alert dictionary
        """
        rule = match["rule"]
        event = match["event"]

        alert_id = str(uuid.uuid4())
        timestamp = datetime.now().isoformat()

        alert = {
            "alert_id": alert_id,
            "timestamp": timestamp,
            "severity": rule.get("severity", "medium"),
            "rule_id": rule.get("id"),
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
            "tags": rule.get("tags", []),
            "detection_source": detection_source,
            # Geo-IP enrichment fields
            "source_country": event.get("source_country"),
            "source_country_code": event.get("source_country_code"),
            "source_asn": event.get("source_asn"),
            "source_asn_org": event.get("source_asn_org"),
            # Threat intel enrichment fields
            "is_known_ioc": event.get("is_known_ioc", False),
            "ioc_type": event.get("ioc_type"),
            "ioc_source": event.get("ioc_source"),
        }

        # Attach ML enrichment when available
        if ml_prediction:
            alert["ml_class"] = ml_prediction.get("ml_class")
            alert["ml_confidence"] = ml_prediction.get("ml_confidence")
            alert["ml_probabilities"] = ml_prediction.get("ml_probabilities", {})
            alert["ml_attack_confidence"] = ml_prediction.get("ml_attack_confidence")

        # Add rule-specific fields
        if "mitre_attack" in rule:
            alert["mitre_attack"] = rule["mitre_attack"]

        # Check for deduplication
        if self._is_duplicate(alert):
            logger.debug(f"Duplicate alert suppressed: {alert['rule_name']}")
            return None

        # Store in database if available
        if self.database:
            self._store_alert(alert)

        # Track for deduplication
        self._track_alert(alert)

        logger.info(
            f"Generated alert: {alert['rule_name']} (severity: {alert['severity']})"
        )

        return alert

    def generate_ml_alert(self, ml_prediction: Dict[str, Any], event: Dict[str, Any]) -> Optional[Dict[str, Any]]:
        """
        Generate an alert purely from ML model output (no rule match).

        Args:
            ml_prediction: Output from MLDetector.predict()
            event: Source telemetry event

        Returns:
            Structured alert dict or None if deduplicated
        """
        ml_class = ml_prediction.get("ml_class", "Unknown")
        confidence = ml_prediction.get("ml_confidence", 0.0)
        attack_conf = ml_prediction.get("ml_attack_confidence", confidence)
        sensor_type = event.get("sensor_type", "unknown")
        probs = ml_prediction.get("ml_probabilities", {})
        src_ip = event.get("src_ip") or event.get("source_ip", "")
        dst_ip = event.get("dst_ip") or event.get("destination_ip", "")

        # Map ML class to severity
        severity = self._ml_class_to_severity(ml_class)

        alert_id = str(uuid.uuid4())
        timestamp = datetime.now().isoformat()

        alert = {
            "alert_id": alert_id,
            "timestamp": timestamp,
            "severity": severity,
            "rule_id": f"ml-{ml_class.lower().replace(' ', '-')}",
            "rule_name": f"[ML] {ml_class} Detected",
            "description": (
                "\n".join([
                    f"[ML DETECTION] {ml_class} identified on {sensor_type.upper()} sensor",
                    f"[CONFIDENCE] {confidence:.1%}  |  attack score: {attack_conf:.1%}",
                ] + (
                    [f"[TOP CLASSES] " + "  |  ".join(
                        f"{cls}: {p:.1%}" for cls, p in sorted(probs.items(), key=lambda x: -x[1])
                    )] if probs else []
                ) + (
                    [f"[NETWORK] {src_ip} → {dst_ip}"] if src_ip or dst_ip else []
                ))
            ),
            "sensor_id": event.get("sensor_id"),
            "sensor_type": sensor_type,
            "event_type": event.get("event_type"),
            "source_ip": event.get("src_ip") or event.get("source_ip"),
            "destination_ip": event.get("dst_ip") or event.get("destination_ip"),
            "raw_event": event.get("raw_event", event),
            "recommended_actions": [],
            "status": "new",
            "tags": ["ml-detection", sensor_type, ml_class.lower()],
            "detection_source": "ml",
            "ml_class": ml_class,
            "ml_confidence": confidence,
            "ml_probabilities": ml_prediction.get("ml_probabilities", {}),
            "ml_attack_confidence": ml_prediction.get("ml_attack_confidence"),
            # Geo-IP enrichment fields
            "source_country": event.get("source_country"),
            "source_country_code": event.get("source_country_code"),
            "source_asn": event.get("source_asn"),
            "source_asn_org": event.get("source_asn_org"),
            # Threat intel enrichment fields
            "is_known_ioc": event.get("is_known_ioc", False),
            "ioc_type": event.get("ioc_type"),
            "ioc_source": event.get("ioc_source"),
        }

        # Deduplication
        if self._is_duplicate(alert):
            logger.debug(f"Duplicate ML alert suppressed: {ml_class}")
            return None

        # Store in database
        if self.database:
            self._store_alert(alert)

        self._track_alert(alert)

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

    def _generate_description(
        self, rule: Dict[str, Any], event: Dict[str, Any],
        detection_source: str = "rule",
        ml_prediction: Optional[Dict[str, Any]] = None,
    ) -> str:
        """
        Generate a human-readable alert description.

        For rule-only alerts: expands the rule template with event fields.
        For ML-only alerts:   describes the model output.
        For hybrid alerts:    combines both with a detailed multi-section layout.
        """
        sensor_type = event.get("sensor_type", "unknown").upper()
        src_ip = event.get("src_ip") or event.get("source_ip", "")
        dst_ip = event.get("dst_ip") or event.get("destination_ip", "")
        network_context = f"{src_ip} → {dst_ip}" if src_ip or dst_ip else ""

        # Expand rule template
        template = rule.get("description", rule.get("name", "Unknown rule triggered"))
        rule_desc = template
        for key, value in event.items():
            if isinstance(value, (str, int, float)):
                rule_desc = rule_desc.replace(f"{{{key}}}", str(value))

        if detection_source == "hybrid" and ml_prediction:
            ml_class = ml_prediction.get("ml_class", "Unknown")
            confidence = ml_prediction.get("ml_confidence", 0.0)
            attack_conf = ml_prediction.get("ml_attack_confidence", confidence)
            probs = ml_prediction.get("ml_probabilities", {})
            prob_str = "  |  ".join(
                f"{cls}: {p:.1%}" for cls, p in sorted(probs.items(), key=lambda x: -x[1])
            )
            lines = [
                f"[RULE] {rule_desc}",
                f"[ML CONFIRMATION] {ml_class} detected on {sensor_type} sensor "
                f"(confidence: {confidence:.1%}, attack score: {attack_conf:.1%})",
            ]
            if prob_str:
                lines.append(f"[TOP CLASSES] {prob_str}")
            if network_context:
                lines.append(f"[NETWORK] {network_context}")
            return "  \n".join(lines)

        # Rule-only
        if network_context:
            return f"{rule_desc}  \n[NETWORK] {network_context}"
        return rule_desc

    def _is_duplicate(self, alert: Dict[str, Any]) -> bool:
        """Check if alert is a duplicate within the deduplication window."""
        key = f"{alert['rule_id']}:{alert.get('source_ip')}:{alert.get('destination_ip')}"

        if key in self.recent_alerts:
            last_time = self.recent_alerts[key]
            current_time = datetime.now().timestamp()

            if (current_time - last_time) < self.dedup_window:
                return True

        return False

    def _track_alert(self, alert: Dict[str, Any]):
        """Track alert for deduplication."""
        key = f"{alert['rule_id']}:{alert.get('source_ip')}:{alert.get('destination_ip')}"
        self.recent_alerts[key] = datetime.now().timestamp()

        # Clean up old entries
        current_time = datetime.now().timestamp()
        to_remove = []
        for k, t in self.recent_alerts.items():
            if (current_time - t) > self.dedup_window * 2:
                to_remove.append(k)

        for k in to_remove:
            del self.recent_alerts[k]

    def _store_alert(self, alert: Dict[str, Any]):
        """Store alert in database."""
        try:
            if self.database:
                self.database.insert_alert(alert)
        except Exception as e:
            logger.error(f"Failed to store alert in database: {e}")
