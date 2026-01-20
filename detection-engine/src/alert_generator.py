"""
VetraGuard Detection Engine - Alert Generator

Generates and manages security alerts based on rule matches.
"""

import logging
import uuid
from datetime import datetime
from typing import Dict, List, Any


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

    def generate_alert(self, match: Dict[str, Any]) -> Dict[str, Any]:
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
            "description": self._generate_description(rule, event),
            "sensor_id": event.get("sensor_id"),
            "sensor_type": event.get("sensor_type"),
            "event_type": event.get("event_type"),
            "source_ip": event.get("src_ip") or event.get("source_ip"),
            "destination_ip": event.get("dst_ip") or event.get("destination_ip"),
            "raw_event": event.get("raw_event", event),
            "recommended_actions": rule.get("recommended_actions", []),
            "status": "new",
            "tags": rule.get("tags", []),
        }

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

    def _generate_description(
        self, rule: Dict[str, Any], event: Dict[str, Any]
    ) -> str:
        """Generate human-readable alert description."""
        template = rule.get("description", "")

        # Simple template variable replacement
        description = template
        for key, value in event.items():
            if isinstance(value, (str, int, float)):
                description = description.replace(f"{{{key}}}", str(value))

        return description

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
