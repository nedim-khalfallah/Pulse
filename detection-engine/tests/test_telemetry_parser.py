"""
VetraGuard Detection Engine - Telemetry Parser Tests

Unit tests for TelemetryParser class.
"""

import sys
import os

# Add src to path for imports
sys.path.insert(0, os.path.join(os.path.dirname(__file__), "..", "src"))

import pytest
from telemetry_parser import TelemetryParser


class TestTelemetryParserHostEvents:
    """Tests for host sensor telemetry parsing."""

    def setup_method(self):
        self.parser = TelemetryParser()

    def test_parse_host_process_events(self):
        """Test parsing host sensor process events."""
        payload = {
            "sensor_id": "host-sensor-001",
            "batch_id": 1,
            "timestamp_ms": 1705700000000,
            "process_events": [
                {
                    "event_type": "process_created",
                    "timestamp_ms": 1705700000000,
                    "process_id": 1234,
                    "parent_process_id": 456,
                    "process_name": "powershell.exe",
                    "command_line": "powershell.exe -enc SGVsbG8=",
                    "user": "DOMAIN\\user",
                }
            ],
            "file_events": [],
            "network_events": [],
        }

        events = self.parser.parse_batch("vetraguard/telemetry/host", payload)

        assert len(events) == 1
        event = events[0]
        assert event["sensor_id"] == "host-sensor-001"
        assert event["sensor_type"] == "host"
        assert event["event_type"] == "process_created"
        assert event["process_name"] == "powershell.exe"
        assert event["process_id"] == 1234
        assert event["command_line"] == "powershell.exe -enc SGVsbG8="

    def test_parse_host_file_events(self):
        """Test parsing host sensor file events."""
        payload = {
            "sensor_id": "host-sensor-001",
            "batch_id": 2,
            "timestamp_ms": 1705700000000,
            "process_events": [],
            "file_events": [
                {
                    "event_type": "file_modified",
                    "timestamp_ms": 1705700000000,
                    "file_path": "C:\\Windows\\System32\\test.dll",
                    "operation": "modify",
                    "process_name": "notepad.exe",
                    "user": "SYSTEM",
                }
            ],
            "network_events": [],
        }

        events = self.parser.parse_batch("vetraguard/telemetry/host", payload)

        assert len(events) == 1
        event = events[0]
        assert event["sensor_type"] == "host"
        assert event["event_type"] == "file_modified"
        assert event["file_path"] == "C:\\Windows\\System32\\test.dll"

    def test_parse_host_network_events(self):
        """Test parsing host sensor network connection events."""
        payload = {
            "sensor_id": "host-sensor-001",
            "batch_id": 3,
            "timestamp_ms": 1705700000000,
            "process_events": [],
            "file_events": [],
            "network_events": [
                {
                    "event_type": "connection_established",
                    "timestamp_ms": 1705700000000,
                    "source_ip": "192.168.1.10",
                    "destination_ip": "10.0.0.5",
                    "source_port": 50123,
                    "destination_port": 4444,
                    "protocol": "TCP",
                }
            ],
        }

        events = self.parser.parse_batch("vetraguard/telemetry/host", payload)

        assert len(events) == 1
        event = events[0]
        assert event["sensor_type"] == "host"
        assert event["event_type"] == "connection_established"
        assert event["destination_port"] == 4444

    def test_parse_multiple_host_events(self):
        """Test parsing batch with multiple events."""
        payload = {
            "sensor_id": "host-sensor-001",
            "batch_id": 4,
            "timestamp_ms": 1705700000000,
            "process_events": [
                {"event_type": "process_created", "timestamp_ms": 1705700000000, "process_name": "cmd.exe"},
                {"event_type": "process_terminated", "timestamp_ms": 1705700001000, "process_name": "calc.exe"},
            ],
            "file_events": [
                {"event_type": "file_created", "timestamp_ms": 1705700000000, "file_path": "C:\\temp\\test.txt"},
            ],
            "network_events": [],
        }

        events = self.parser.parse_batch("vetraguard/telemetry/host", payload)

        assert len(events) == 3


class TestTelemetryParserNetworkEvents:
    """Tests for network sensor telemetry parsing."""

    def setup_method(self):
        self.parser = TelemetryParser()

    def test_parse_network_tcp_events(self):
        """Test parsing network sensor TCP events."""
        payload = {
            "sensor_id": "network-sensor-001",
            "batch_id": 1,
            "timestamp_ms": 1705700000000,
            "tcp_events": [
                {
                    "event_type": "connection_established",
                    "timestamp_ms": 1705700000000,
                    "src_ip": "192.168.1.10",
                    "dst_ip": "10.0.0.5",
                    "src_port": 50123,
                    "dst_port": 443,
                    "tcp_flags": "SYN,ACK",
                    "connection_state": "ESTABLISHED",
                }
            ],
            "udp_events": [],
            "http_events": [],
            "dns_events": [],
        }

        events = self.parser.parse_batch("vetraguard/telemetry/network", payload)

        assert len(events) == 1
        event = events[0]
        assert event["sensor_type"] == "network"
        assert event["protocol"] == "TCP"
        assert event["tcp_flags"] == "SYN,ACK"

    def test_parse_network_dns_events(self):
        """Test parsing network sensor DNS events."""
        payload = {
            "sensor_id": "network-sensor-001",
            "batch_id": 2,
            "timestamp_ms": 1705700000000,
            "tcp_events": [],
            "udp_events": [],
            "http_events": [],
            "dns_events": [
                {
                    "event_type": "dns_query",
                    "timestamp_ms": 1705700000000,
                    "src_ip": "192.168.1.10",
                    "dst_ip": "8.8.8.8",
                    "query_name": "malware.evil.com",
                    "query_type": "A",
                    "is_suspicious": True,
                }
            ],
        }

        events = self.parser.parse_batch("vetraguard/telemetry/network", payload)

        assert len(events) == 1
        event = events[0]
        assert event["sensor_type"] == "network"
        assert event["query_name"] == "malware.evil.com"
        assert event["domain"] == "malware.evil.com"
        assert event["is_suspicious"] is True

    def test_parse_network_dns_events_whitelist_and_keywords(self):
        """Test whitelisting and robust keyword boundaries for DNS events."""
        payload = {
            "sensor_id": "network-sensor-001",
            "batch_id": 3,
            "timestamp_ms": 1705700000000,
            "tcp_events": [],
            "udp_events": [],
            "http_events": [],
            "dns_events": [
                {
                    "event_type": "dns_query",
                    "query_name": "beacons.gcp.gvt2.com",
                    "is_suspicious": False,
                },
                {
                    "event_type": "dns_query",
                    "query_name": "integration.com",
                    "is_suspicious": False,
                },
                {
                    "event_type": "dns_query",
                    "query_name": "beacons.evil.com",
                    "is_suspicious": False,
                },
                {
                    "event_type": "dns_query",
                    "query_name": "rat-c2.net",
                    "is_suspicious": False,
                }
            ],
        }

        events = self.parser.parse_batch("vetraguard/telemetry/network", payload)

        assert len(events) == 4
        # beacons.gcp.gvt2.com should be safe (whitelisted suffix)
        assert events[0]["is_suspicious"] is False
        
        # integration.com should be safe (rat substring check bypass)
        assert events[1]["is_suspicious"] is False
        
        # beacons.evil.com should be suspicious (beacon keyword)
        assert events[2]["is_suspicious"] is True
        
        # rat-c2.net should be suspicious (rat and c2 keyword)
        assert events[3]["is_suspicious"] is True


    def test_parse_network_http_events(self):
        """Test parsing network sensor HTTP events."""
        payload = {
            "sensor_id": "network-sensor-001",
            "batch_id": 3,
            "timestamp_ms": 1705700000000,
            "tcp_events": [],
            "udp_events": [],
            "http_events": [
                {
                    "event_type": "http_request",
                    "timestamp_ms": 1705700000000,
                    "src_ip": "192.168.1.10",
                    "dst_ip": "10.0.0.5",
                    "method": "POST",
                    "uri": "/api/exfiltrate",
                    "host": "evil.com",
                    "user_agent": "Mozilla/5.0",
                }
            ],
            "dns_events": [],
        }

        events = self.parser.parse_batch("vetraguard/telemetry/network", payload)

        assert len(events) == 1
        event = events[0]
        assert event["method"] == "POST"
        assert event["uri"] == "/api/exfiltrate"


class TestTelemetryParserEdgeCases:
    """Edge case tests for TelemetryParser."""

    def setup_method(self):
        self.parser = TelemetryParser()

    def test_parse_empty_batch(self):
        """Test parsing batch with no events."""
        payload = {
            "sensor_id": "host-sensor-001",
            "batch_id": 1,
            "timestamp_ms": 1705700000000,
            "process_events": [],
            "file_events": [],
            "network_events": [],
        }

        events = self.parser.parse_batch("vetraguard/telemetry/host", payload)
        assert len(events) == 0

    def test_parse_unknown_topic(self):
        """Test parsing batch from unknown topic."""
        payload = {"sensor_id": "unknown-001", "batch_id": 1}

        events = self.parser.parse_batch("vetraguard/telemetry/unknown", payload)
        assert len(events) == 0

    def test_parse_missing_optional_fields(self):
        """Test parsing events with missing optional fields."""
        payload = {
            "sensor_id": "host-sensor-001",
            "batch_id": 1,
            "timestamp_ms": 1705700000000,
            "process_events": [
                {"event_type": "process_created", "timestamp_ms": 1705700000000}
                # Missing process_name, command_line, etc.
            ],
            "file_events": [],
            "network_events": [],
        }

        events = self.parser.parse_batch("vetraguard/telemetry/host", payload)
        assert len(events) == 1
        # Should handle missing fields gracefully
        assert events[0].get("process_name") is None


if __name__ == "__main__":
    pytest.main([__file__, "-v"])
