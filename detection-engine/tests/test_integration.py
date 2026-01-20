"""
VetraGuard Detection Engine - Integration Tests

Integration tests that test the full pipeline with MQTT.
"""

import sys
import os
import json
import time
import zlib
import threading
from unittest.mock import Mock, patch

# Add src to path for imports
sys.path.insert(0, os.path.join(os.path.dirname(__file__), "..", "src"))

import pytest

# Import after path setup
from telemetry_parser import TelemetryParser
from rule_engine import RuleEngine
from alert_generator import AlertGenerator


class TestFullPipeline:
    """Integration tests for the full detection pipeline."""

    def setup_method(self):
        self.telemetry_parser = TelemetryParser()
        self.rule_engine = RuleEngine(
            os.path.join(os.path.dirname(__file__), "..", "config", "rules")
        )
        self.alert_generator = AlertGenerator(database=None)

    def test_host_sensor_suspicious_process_alert(self):
        """Test full pipeline for suspicious process detection."""
        # Simulate host sensor payload
        payload = {
            "sensor_id": "test-host-sensor",
            "batch_id": 1,
            "timestamp_ms": int(time.time() * 1000),
            "process_events": [
                {
                    "event_type": "process_created",
                    "timestamp_ms": int(time.time() * 1000),
                    "process_id": 1234,
                    "parent_process_id": 456,
                    "process_name": "powershell.exe",
                    "command_line": "powershell.exe -enc SGVsbG8=",
                    "user": "DOMAIN\\admin",
                }
            ],
            "file_events": [],
            "network_events": [],
        }

        # Parse telemetry
        events = self.telemetry_parser.parse_batch("vetraguard/telemetry/host", payload)
        assert len(events) == 1

        # Evaluate against rules
        for event in events:
            matches = self.rule_engine.evaluate(event)

            # Should match HOST-001
            assert len(matches) > 0
            rule_ids = [m["rule"]["id"] for m in matches]
            assert "HOST-001" in rule_ids

            # Generate alert
            for match in matches:
                alert = self.alert_generator.generate_alert(match)
                assert alert is not None
                assert "rule_name" in alert
                assert "severity" in alert
                assert alert["severity"] == "high"

    def test_host_sensor_file_modification_alert(self):
        """Test full pipeline for critical file modification detection."""
        payload = {
            "sensor_id": "test-host-sensor",
            "batch_id": 2,
            "timestamp_ms": int(time.time() * 1000),
            "process_events": [],
            "file_events": [
                {
                    "event_type": "file_modified",
                    "timestamp_ms": int(time.time() * 1000),
                    "file_path": "C:\\Windows\\System32\\important.dll",
                    "process_name": "suspicious.exe",
                }
            ],
            "network_events": [],
        }

        events = self.telemetry_parser.parse_batch("vetraguard/telemetry/host", payload)
        assert len(events) == 1

        for event in events:
            matches = self.rule_engine.evaluate(event)
            rule_ids = [m["rule"]["id"] for m in matches]
            assert "HOST-002" in rule_ids

    def test_host_sensor_c2_connection_alert(self):
        """Test full pipeline for C2 connection detection."""
        payload = {
            "sensor_id": "test-host-sensor",
            "batch_id": 3,
            "timestamp_ms": int(time.time() * 1000),
            "process_events": [],
            "file_events": [],
            "network_events": [
                {
                    "event_type": "connection_established",
                    "timestamp_ms": int(time.time() * 1000),
                    "source_ip": "192.168.1.100",
                    "destination_ip": "10.0.0.5",
                    "source_port": 51234,
                    "destination_port": 4444,
                    "protocol": "TCP",
                }
            ],
        }

        events = self.telemetry_parser.parse_batch("vetraguard/telemetry/host", payload)
        assert len(events) == 1

        for event in events:
            matches = self.rule_engine.evaluate(event)
            rule_ids = [m["rule"]["id"] for m in matches]
            assert "HOST-003" in rule_ids

    def test_benign_events_no_alerts(self):
        """Test that benign events don't generate alerts."""
        payload = {
            "sensor_id": "test-host-sensor",
            "batch_id": 4,
            "timestamp_ms": int(time.time() * 1000),
            "process_events": [
                {
                    "event_type": "process_created",
                    "timestamp_ms": int(time.time() * 1000),
                    "process_id": 5678,
                    "process_name": "notepad.exe",
                    "command_line": "notepad.exe readme.txt",
                    "user": "DOMAIN\\user",
                }
            ],
            "file_events": [
                {
                    "event_type": "file_created",
                    "timestamp_ms": int(time.time() * 1000),
                    "file_path": "C:\\Users\\user\\Documents\\notes.txt",
                    "process_name": "notepad.exe",
                }
            ],
            "network_events": [
                {
                    "event_type": "connection_established",
                    "timestamp_ms": int(time.time() * 1000),
                    "destination_ip": "142.250.185.78",
                    "destination_port": 443,  # Normal HTTPS port
                    "protocol": "TCP",
                }
            ],
        }

        events = self.telemetry_parser.parse_batch("vetraguard/telemetry/host", payload)
        assert len(events) == 3

        total_matches = 0
        for event in events:
            matches = self.rule_engine.evaluate(event)
            total_matches += len(matches)

        # Should not trigger any alerts
        assert total_matches == 0

    def test_compressed_payload_handling(self):
        """Test handling of compressed payloads."""
        payload = {
            "sensor_id": "test-host-sensor",
            "batch_id": 5,
            "timestamp_ms": int(time.time() * 1000),
            "process_events": [
                {
                    "event_type": "process_created",
                    "timestamp_ms": int(time.time() * 1000),
                    "process_name": "test.exe",
                }
            ],
            "file_events": [],
            "network_events": [],
        }

        # Simulate what the MQTT subscriber does with compressed data
        json_str = json.dumps(payload)
        compressed = zlib.compress(json_str.encode("utf-8"))
        decompressed = zlib.decompress(compressed)
        restored_payload = json.loads(decompressed.decode("utf-8"))

        # Parse the restored payload
        events = self.telemetry_parser.parse_batch("vetraguard/telemetry/host", restored_payload)
        assert len(events) == 1
        assert events[0]["process_name"] == "test.exe"


class TestNetworkSensorPipeline:
    """Integration tests for network sensor telemetry."""

    def setup_method(self):
        self.telemetry_parser = TelemetryParser()
        self.rule_engine = RuleEngine(
            os.path.join(os.path.dirname(__file__), "..", "config", "rules")
        )

    def test_network_tcp_events(self):
        """Test parsing and evaluation of network TCP events."""
        payload = {
            "sensor_id": "test-network-sensor",
            "batch_id": 1,
            "timestamp_ms": int(time.time() * 1000),
            "tcp_events": [
                {
                    "event_type": "port_scan_detected",
                    "timestamp_ms": int(time.time() * 1000),
                    "src_ip": "10.0.0.50",
                    "dst_ip": "192.168.1.100",
                    "src_port": 45000,
                    "dst_port": 22,
                    "tcp_flags": "SYN",
                    "connection_state": "SYN_SENT",
                }
            ],
            "udp_events": [],
            "http_events": [],
            "dns_events": [],
        }

        events = self.telemetry_parser.parse_batch("vetraguard/telemetry/network", payload)
        assert len(events) == 1
        assert events[0]["sensor_type"] == "network"
        assert events[0]["event_type"] == "port_scan_detected"

    def test_network_dns_events(self):
        """Test parsing of network DNS events."""
        payload = {
            "sensor_id": "test-network-sensor",
            "batch_id": 2,
            "timestamp_ms": int(time.time() * 1000),
            "tcp_events": [],
            "udp_events": [],
            "http_events": [],
            "dns_events": [
                {
                    "event_type": "dns_query",
                    "timestamp_ms": int(time.time() * 1000),
                    "src_ip": "192.168.1.100",
                    "dst_ip": "8.8.8.8",
                    "query_name": "suspicious-domain.com",
                    "query_type": "A",
                    "is_suspicious": True,
                }
            ],
        }

        events = self.telemetry_parser.parse_batch("vetraguard/telemetry/network", payload)
        assert len(events) == 1
        assert events[0]["query_name"] == "suspicious-domain.com"
        assert events[0]["is_suspicious"] is True


if __name__ == "__main__":
    pytest.main([__file__, "-v"])
