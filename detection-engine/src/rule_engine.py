"""
VetraGuard Detection Engine - Rule Engine

Evaluates telemetry events against detection rules.
Rules are loaded from:
  1. Local YAML files  (config/rules/*.yaml) — always active
  2. Database rows in detection_signatures WHERE review_status = 'approved'
     (Sigma-synced rules that have been reviewed by a Super Admin)
"""

import logging
import os
import yaml
from typing import Dict, List, Any, Optional


logger = logging.getLogger(__name__)


class RuleEngine:
    """Rule-based threat detection engine."""

    def __init__(self, rules_directory: str, database=None):
        """
        Initialize rule engine.

        Args:
            rules_directory: Directory containing YAML rule files
            database:        Optional Database instance; when provided, approved
                             DB rules are loaded alongside file-based rules.
        """
        self.rules_directory = rules_directory
        self._database = database
        self.rules: List[Dict[str, Any]] = []
        self.load_rules()

    def load_rules(self):
        """Load all rules from YAML files and (if available) the database."""
        self.rules = []

        # 1. File-based rules (always loaded)
        if not os.path.exists(self.rules_directory):
            logger.warning(f"Rules directory does not exist: {self.rules_directory}")
        else:
            for filename in os.listdir(self.rules_directory):
                if filename.endswith(".yaml") or filename.endswith(".yml"):
                    filepath = os.path.join(self.rules_directory, filename)
                    try:
                        with open(filepath, "r") as f:
                            rules = yaml.safe_load(f)
                            if isinstance(rules, list):
                                self.rules.extend(rules)
                                logger.info(f"Loaded {len(rules)} rules from {filename}")
                    except Exception as e:
                        logger.error(f"Failed to load rules from {filename}: {e}")

        file_count = len(self.rules)

        # 2. Database rules (approved Sigma rules only)
        db_count = self._load_rules_from_db()

        logger.info(
            f"Total rules loaded: {len(self.rules)} "
            f"(file={file_count}, db_approved={db_count})"
        )

    def _load_rules_from_db(self) -> int:
        """
        Load approved detection_signatures rows from the database as rule dicts.
        Only rows with review_status = 'approved' and is_enabled = true are loaded.
        Returns the number of rules loaded.
        """
        if not self._database or not self._database.conn:
            return 0

        loaded = 0
        try:
            cur = self._database.conn.cursor()
            cur.execute(
                """
                SELECT rule_definition
                FROM detection_signatures
                WHERE review_status = 'approved'
                  AND is_enabled = true
                """
            )
            rows = cur.fetchall()
            cur.close()

            for (rule_definition,) in rows:
                try:
                    parsed = yaml.safe_load(rule_definition)
                    if isinstance(parsed, dict):
                        self.rules.append(parsed)
                        loaded += 1
                    elif isinstance(parsed, list):
                        self.rules.extend(parsed)
                        loaded += len(parsed)
                except Exception as exc:
                    logger.debug(f"Failed to parse DB rule definition: {exc}")

        except Exception as exc:
            logger.warning(f"Failed to load DB rules: {exc}")

        return loaded

    def reload_all(self):
        """Re-load all rules (called by SigmaSync after a sync completes)."""
        logger.info("[rule-engine] Reloading rules (triggered by Sigma sync)...")
        self.load_rules()

    def evaluate(self, event: Dict[str, Any]) -> List[Dict[str, Any]]:
        """
        Evaluate an event against all rules.

        Args:
            event: Telemetry event to evaluate

        Returns:
            List of matched rules with match details
        """
        matches = []

        for rule in self.rules:
            if self._match_rule(rule, event):
                matches.append(
                    {
                        "rule": rule,
                        "event": event,
                        "timestamp": event.get("timestamp"),
                    }
                )

        return matches

    def _match_rule(self, rule: Dict[str, Any], event: Dict[str, Any]) -> bool:
        """
        Check if an event matches a rule.

        Args:
            rule: Detection rule
            event: Telemetry event

        Returns:
            True if event matches rule, False otherwise
        """
        # Check event type
        if "event_type" in rule:
            if event.get("event_type") != rule["event_type"]:
                return False

        # Check sensor type
        if "sensor_type" in rule:
            if event.get("sensor_type") != rule["sensor_type"]:
                return False

        # Evaluate conditions
        conditions = rule.get("conditions", [])
        for condition in conditions:
            if not self._evaluate_condition(condition, event):
                return False

        return True

    def _evaluate_condition(
        self, condition: Dict[str, Any], event: Dict[str, Any]
    ) -> bool:
        """
        Evaluate a single condition against an event.

        Args:
            condition: Condition to evaluate
            event: Event data

        Returns:
            True if condition matches, False otherwise
        """
        field = condition.get("field")
        operator = condition.get("operator")
        value = condition.get("value")

        if not field or not operator:
            return False

        event_value = event.get(field)

        # Operator: exists
        if operator == "exists":
            return event_value is not None

        # Operator: equals
        if operator == "equals" or operator == "==":
            return event_value == value

        # Operator: not equals
        if operator == "not_equals" or operator == "!=":
            return event_value != value

        # Operator: contains
        if operator == "contains":
            if isinstance(event_value, str):
                return value.lower() in event_value.lower()
            return False

        # Operator: not_contains
        if operator == "not_contains":
            if isinstance(event_value, str):
                return value.lower() not in event_value.lower()
            return True

        # Operator: regex
        if operator == "regex":
            import re

            if isinstance(event_value, str):
                return re.search(value, event_value) is not None
            return False

        # Operator: greater than
        if operator == ">" or operator == "gt":
            try:
                return float(event_value) > float(value)
            except (TypeError, ValueError):
                return False

        # Operator: less than
        if operator == "<" or operator == "lt":
            try:
                return float(event_value) < float(value)
            except (TypeError, ValueError):
                return False

        # Operator: in (list)
        if operator == "in":
            if isinstance(value, list):
                return event_value in value
            return False

        logger.warning(f"Unknown operator: {operator}")
        return False

    def get_rule_by_id(self, rule_id: str) -> Optional[Dict[str, Any]]:
        """Get a rule by its ID."""
        for rule in self.rules:
            if rule.get("id") == rule_id:
                return rule
        return None
