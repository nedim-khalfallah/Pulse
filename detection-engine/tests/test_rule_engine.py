"""
VetraGuard Detection Engine - Rule Engine Tests

Unit tests for RuleEngine class.
"""

import sys
import os

# Add src to path for imports
sys.path.insert(0, os.path.join(os.path.dirname(__file__), "..", "src"))

import pytest
from rule_engine import RuleEngine


class TestRuleEngineOperators:
    """Tests for rule engine condition operators."""

    def setup_method(self):
        # Create rule engine with test rules directory
        self.rule_engine = RuleEngine(
            os.path.join(os.path.dirname(__file__), "..", "config", "rules")
        )

    def test_equals_operator(self):
        """Test equals operator matching."""
        event = {
            "sensor_type": "host",
            "event_type": "process_created",
            "process_name": "powershell.exe",
        }
        rule = {
            "event_type": "process_created",
            "conditions": [{"field": "process_name", "operator": "equals", "value": "powershell.exe"}],
        }

        result = self.rule_engine._match_rule(rule, event)
        assert result is True

    def test_equals_operator_no_match(self):
        """Test equals operator not matching."""
        event = {
            "sensor_type": "host",
            "event_type": "process_created",
            "process_name": "notepad.exe",
        }
        rule = {
            "event_type": "process_created",
            "conditions": [{"field": "process_name", "operator": "equals", "value": "powershell.exe"}],
        }

        result = self.rule_engine._match_rule(rule, event)
        assert result is False

    def test_contains_operator(self):
        """Test contains operator matching."""
        event = {
            "event_type": "process_created",
            "command_line": "powershell.exe -enc SGVsbG8=",
        }
        rule = {
            "event_type": "process_created",
            "conditions": [{"field": "command_line", "operator": "contains", "value": "-enc"}],
        }

        result = self.rule_engine._match_rule(rule, event)
        assert result is True

    def test_not_contains_operator(self):
        """Test not_contains operator matching."""
        event = {
            "event_type": "process_created",
            "command_line": "powershell.exe -nop -exec bypass",
        }
        rule = {
            "event_type": "process_created",
            "conditions": [{"field": "command_line", "operator": "not_contains", "value": "-enc"}],
        }

        result = self.rule_engine._match_rule(rule, event)
        assert result is True

    def test_in_operator_string(self):
        """Test 'in' operator with string value in list."""
        event = {
            "event_type": "process_created",
            "process_name": "cmd.exe",
        }
        rule = {
            "event_type": "process_created",
            "conditions": [
                {"field": "process_name", "operator": "in", "value": ["powershell.exe", "cmd.exe", "wscript.exe"]}
            ],
        }

        result = self.rule_engine._match_rule(rule, event)
        assert result is True

    def test_in_operator_integer(self):
        """Test 'in' operator with integer value in list."""
        event = {
            "event_type": "connection_established",
            "destination_port": 4444,
        }
        rule = {
            "event_type": "connection_established",
            "conditions": [{"field": "destination_port", "operator": "in", "value": [4444, 5555, 8888]}],
        }

        result = self.rule_engine._match_rule(rule, event)
        assert result is True

    def test_regex_operator(self):
        """Test regex operator matching."""
        event = {
            "event_type": "dns_query",
            "query_name": "abc123.malware.com",
        }
        rule = {
            "event_type": "dns_query",
            "conditions": [{"field": "query_name", "operator": "regex", "value": r"[a-z0-9]+\.malware\.com"}],
        }

        result = self.rule_engine._match_rule(rule, event)
        assert result is True

    def test_greater_than_operator(self):
        """Test greater than operator."""
        event = {
            "event_type": "data_transfer",
            "bytes_transferred": 10000000,
        }
        rule = {
            "event_type": "data_transfer",
            "conditions": [{"field": "bytes_transferred", "operator": ">", "value": 1000000}],
        }

        result = self.rule_engine._match_rule(rule, event)
        assert result is True

    def test_exists_operator(self):
        """Test exists operator."""
        event = {
            "event_type": "process_created",
            "suspicious_flag": True,
        }
        rule = {
            "event_type": "process_created",
            "conditions": [{"field": "suspicious_flag", "operator": "exists", "value": None}],
        }

        result = self.rule_engine._match_rule(rule, event)
        assert result is True


class TestRuleEngineMatching:
    """Tests for full rule matching."""

    def setup_method(self):
        self.rule_engine = RuleEngine(
            os.path.join(os.path.dirname(__file__), "..", "config", "rules")
        )

    def test_suspicious_process_rule(self):
        """Test HOST-001 suspicious process execution rule."""
        event = {
            "sensor_type": "host",
            "event_type": "process_created",
            "process_name": "powershell.exe",
            "command_line": "powershell.exe -enc SGVsbG8gV29ybGQ=",
            "user": "DOMAIN\\admin",
        }

        matches = self.rule_engine.evaluate(event)

        # Should match HOST-001 (Suspicious Process Execution)
        matching_rule_ids = [m["rule"]["id"] for m in matches]
        assert "HOST-001" in matching_rule_ids

    def test_critical_file_modification_rule(self):
        """Test HOST-002 critical file modification rule."""
        event = {
            "sensor_type": "host",
            "event_type": "file_modified",
            "file_path": "C:\\Windows\\System32\\important.dll",
            "process_name": "unknown.exe",
        }

        matches = self.rule_engine.evaluate(event)

        # Should match HOST-002 (Critical File Modification)
        matching_rule_ids = [m["rule"]["id"] for m in matches]
        assert "HOST-002" in matching_rule_ids

    def test_unauthorized_network_connection_rule(self):
        """Test HOST-003 unauthorized network connection rule."""
        event = {
            "sensor_type": "host",
            "event_type": "connection_established",
            "destination_ip": "10.0.0.5",
            "destination_port": 4444,  # Common C2 port
            "process_name": "suspicious.exe",
        }

        matches = self.rule_engine.evaluate(event)

        # Should match HOST-003 (Unauthorized Network Connection)
        matching_rule_ids = [m["rule"]["id"] for m in matches]
        assert "HOST-003" in matching_rule_ids

    def test_no_match_benign_event(self):
        """Test that benign events don't trigger alerts."""
        event = {
            "sensor_type": "host",
            "event_type": "process_created",
            "process_name": "notepad.exe",
            "command_line": "notepad.exe C:\\Users\\user\\notes.txt",
            "user": "DOMAIN\\user",
        }

        matches = self.rule_engine.evaluate(event)

        # Should not match any high-severity rules
        assert len(matches) == 0

    def test_sensor_type_filtering(self):
        """Test that rules are filtered by sensor type."""
        event = {
            "sensor_type": "network",  # Not host
            "event_type": "process_created",
            "process_name": "powershell.exe",
            "command_line": "powershell.exe -enc SGVsbG8=",
        }

        matches = self.rule_engine.evaluate(event)

        # HOST-001 should not match because sensor_type is network
        matching_rule_ids = [m["rule"]["id"] for m in matches]
        assert "HOST-001" not in matching_rule_ids


class TestRuleEngineLoading:
    """Tests for rule loading functionality."""

    def test_load_rules_from_directory(self):
        """Test that rules are loaded from the config directory."""
        rule_engine = RuleEngine(
            os.path.join(os.path.dirname(__file__), "..", "config", "rules")
        )

        # Should have loaded rules from host_rules.yaml and network_rules.yaml
        assert len(rule_engine.rules) > 0

    def test_get_rule_by_id(self):
        """Test getting a rule by its ID."""
        rule_engine = RuleEngine(
            os.path.join(os.path.dirname(__file__), "..", "config", "rules")
        )

        rule = rule_engine.get_rule_by_id("HOST-001")
        assert rule is not None
        assert rule["name"] == "Suspicious Process Execution"


if __name__ == "__main__":
    pytest.main([__file__, "-v"])
