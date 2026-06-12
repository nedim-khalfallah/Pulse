"""
VetraGuard Detection Engine - Rule Engine

Evaluates telemetry events against detection rules.
Rules are loaded from:
  1. Local YAML files  (config/rules/*.yaml) — always active
  2. Database rows in detection_signatures WHERE review_status = 'approved'
     (Sigma-synced rules that have been reviewed by a Super Admin)
"""

import fnmatch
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
                                valid_rules_in_file = 0
                                for r in rules:
                                    if isinstance(r, dict) and "id" in r and "conditions" in r and isinstance(r["conditions"], list):
                                        self._precompile_regex_in_conditions(r["conditions"])
                                        self.rules.append(r)
                                        valid_rules_in_file += 1
                                    else:
                                        rule_name = r.get("name") or r.get("id") if isinstance(r, dict) else "unknown"
                                        logger.warning(f"Skipping file-based rule with invalid structure in {filename}: {rule_name}")
                                logger.info(f"Loaded {valid_rules_in_file} valid rules from {filename}")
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
            with self._database.connection() as conn:
                with conn.cursor() as cur:
                    cur.execute(
                        """
                        SELECT id, rule_definition
                        FROM detection_signatures
                        WHERE review_status = 'approved'
                          AND is_enabled = true
                        """
                    )
                    rows = cur.fetchall()
                    conn.commit()

            for db_id, rule_definition in rows:
                try:
                    parsed = yaml.safe_load(rule_definition)
                    if isinstance(parsed, dict):
                        if "id" in parsed and "conditions" in parsed and isinstance(parsed["conditions"], list):
                            parsed["db_id"] = db_id
                            self._precompile_regex_in_conditions(parsed["conditions"])
                            self.rules.append(parsed)
                            loaded += 1
                        else:
                            logger.warning(f"Skipping DB rule with invalid structure: {parsed.get('name') or parsed.get('id') or 'unknown'}")
                    elif isinstance(parsed, list):
                        for item in parsed:
                            if isinstance(item, dict) and "id" in item and "conditions" in item and isinstance(item["conditions"], list):
                                item["db_id"] = db_id
                                self._precompile_regex_in_conditions(item["conditions"])
                                self.rules.append(item)
                                loaded += 1
                            else:
                                rule_name = item.get("name") or item.get("id") if isinstance(item, dict) else "unknown"
                                logger.warning(f"Skipping DB list rule with invalid structure: {rule_name}")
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
        if "group_operator" in condition:
            op = condition["group_operator"].lower()
            sub_conds = condition.get("conditions", [])
            if op == "and":
                return all(self._evaluate_condition(c, event) for c in sub_conds)
            elif op == "or":
                return any(self._evaluate_condition(c, event) for c in sub_conds)
            elif op == "not":
                if len(sub_conds) == 1:
                    return not self._evaluate_condition(sub_conds[0], event)
                return not all(self._evaluate_condition(c, event) for c in sub_conds)
            logger.warning(f"Unknown group operator: {op}")
            return False

        field = condition.get("field")
        operator = condition.get("operator")
        value = condition.get("value")

        if not field or not operator:
            return False

        event_value = event.get(field)

        # Operator: exists
        if operator == "exists":
            return event_value is not None

        # Check if both can be numeric
        is_num = False
        if event_value is not None and value is not None:
            if not isinstance(event_value, bool) and not isinstance(value, bool):
                try:
                    ev_float = float(event_value)
                    val_float = float(value)
                    is_num = True
                except (ValueError, TypeError):
                    pass

        # Operator: equals
        if operator == "equals" or operator == "==":
            if is_num:
                return ev_float == val_float
            if event_value is None or value is None:
                return event_value == value
            return str(event_value).lower() == str(value).lower()

        # Operator: not equals
        if operator == "not_equals" or operator == "!=":
            if is_num:
                return ev_float != val_float
            if event_value is None or value is None:
                return event_value != value
            return str(event_value).lower() != str(value).lower()

        # Operator: wildcard
        if operator == "wildcard":
            if event_value is not None and value is not None:
                return fnmatch.fnmatchcase(str(event_value).lower(), str(value).lower())
            return False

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

        # Operator: ends_with
        if operator == "ends_with":
            if isinstance(event_value, str) and isinstance(value, str):
                return event_value.lower().endswith(value.lower())
            return False

        # Operator: starts_with
        if operator == "starts_with":
            if isinstance(event_value, str) and isinstance(value, str):
                return event_value.lower().startswith(value.lower())
            return False

        # Operator: regex
        if operator == "regex":
            if isinstance(event_value, str):
                compiled = condition.get("_compiled_pattern")
                if compiled:
                    return compiled.search(event_value) is not None
                import re
                try:
                    return re.search(value, event_value, re.IGNORECASE) is not None
                except re.error:
                    return False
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

    def _precompile_regex_in_conditions(self, conditions: List[Dict[str, Any]]):
        """Recursively scan conditions to pre-compile regex operators."""
        import re
        if not isinstance(conditions, list):
            return
        for cond in conditions:
            if not isinstance(cond, dict):
                continue
            if "group_operator" in cond:
                sub_conds = cond.get("conditions", [])
                self._precompile_regex_in_conditions(sub_conds)
            else:
                operator = cond.get("operator")
                value = cond.get("value")
                if operator == "regex" and isinstance(value, str):
                    try:
                        cond["_compiled_pattern"] = re.compile(value, re.IGNORECASE)
                    except re.error as e:
                        logger.error(f"Failed to compile regex '{value}': {e}")

    def get_rule_by_id(self, rule_id: str) -> Optional[Dict[str, Any]]:
        """Get a rule by its ID."""
        for rule in self.rules:
            if rule.get("id") == rule_id:
                return rule
        return None
