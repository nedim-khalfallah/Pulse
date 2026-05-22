"""
Unit tests for AlertGenerator confidence mapping and routing.
"""

import sys
import os

sys.path.insert(0, os.path.join(os.path.dirname(__file__), "..", "src"))

import pytest
from alert_generator import AlertGenerator

class TestAlertGeneratorConfidence:
    def setup_method(self):
        self.alert_generator = AlertGenerator(database=None)

    def test_generate_alert_honey(self):
        match = {
            "rule": {
                "id": "RULE-HONEY-001",
                "name": "Access to Honey Token",
                "severity": "critical",
                "tags": ["honey"]
            },
            "event": {
                "sensor_id": "test-sensor",
                "event_type": "process_created"
            }
        }
        alert = self.alert_generator.generate_alert(match)
        assert alert is not None
        assert alert["confidence"] == 100
        assert alert["status"] == "new"

    def test_generate_alert_canary(self):
        match = {
            "rule": {
                "id": "RULE-002",
                "name": "Ransomware Canary Modification",
                "severity": "critical",
                "tags": []
            },
            "event": {
                "sensor_id": "test-sensor",
                "event_type": "canary"
            }
        }
        alert = self.alert_generator.generate_alert(match)
        assert alert is not None
        assert alert["confidence"] == 98
        assert alert["status"] == "new"

    def test_generate_alert_tamper(self):
        match = {
            "rule": {
                "id": "RULE-003",
                "name": "Service Tamper Event",
                "severity": "critical",
                "tags": ["tamper"]
            },
            "event": {
                "sensor_id": "test-sensor",
                "event_type": "process_created"
            }
        }
        alert = self.alert_generator.generate_alert(match)
        assert alert is not None
        assert alert["confidence"] == 95
        assert alert["status"] == "new"

    def test_generate_alert_default(self):
        match = {
            "rule": {
                "id": "RULE-004",
                "name": "Generic Rule Match",
                "severity": "medium",
                "tags": []
            },
            "event": {
                "sensor_id": "test-sensor",
                "event_type": "process_created"
            }
        }
        alert = self.alert_generator.generate_alert(match)
        assert alert is not None
        assert alert["confidence"] == 75
        assert alert["status"] == "new"

    def test_generate_alert_ml_override(self):
        match = {
            "rule": {
                "id": "RULE-005",
                "name": "Signature Rule",
                "severity": "medium",
                "tags": []
            },
            "event": {
                "sensor_id": "test-sensor",
                "event_type": "process_created"
            }
        }
        ml_prediction = {
            "ml_class": "Execution",
            "ml_confidence": 0.88
        }
        alert = self.alert_generator.generate_alert(match, detection_source="hybrid", ml_prediction=ml_prediction)
        assert alert is not None
        assert alert["confidence"] == 88
        assert alert["status"] == "new"

    def test_generate_alert_low_confidence_suppressed(self):
        match = {
            "rule": {
                "id": "RULE-006",
                "name": "Signature Rule",
                "severity": "medium",
                "tags": []
            },
            "event": {
                "sensor_id": "test-sensor",
                "event_type": "process_created"
            }
        }
        ml_prediction = {
            "ml_class": "Execution",
            "ml_confidence": 0.35
        }
        # In hybrid, if ml_confidence < hybrid_min_confidence (0.55), it downgrades to rule-only.
        # But let's check what happens if we use ml_prediction and ml_confidence is < 0.50.
        # Wait, if it downgrades to rule-only, confidence becomes default = 75.
        # Let's test a case where ml_prediction is used but is NOT hybrid (or hybrid_min_confidence is low).
        # We can simulate this by setting hybrid_min_confidence to 0.10.
        self.alert_generator.hybrid_min_confidence = 0.10
        alert = self.alert_generator.generate_alert(match, detection_source="hybrid", ml_prediction=ml_prediction)
        assert alert is not None
        assert alert["confidence"] == 35
        assert alert["status"] == "suppressed"

    def test_generate_ml_alert_honey(self):
        ml_prediction = {
            "ml_class": "DecoyCredentials",
            "ml_confidence": 0.60
        }
        event = {
            "sensor_id": "test-sensor",
            "event_type": "process_created"
        }
        alert = self.alert_generator.generate_ml_alert(ml_prediction, event)
        assert alert is not None
        assert alert["confidence"] == 100
        assert alert["status"] == "new"

    def test_generate_ml_alert_canary(self):
        ml_prediction = {
            "ml_class": "RansomwareCanary",
            "ml_confidence": 0.60
        }
        event = {
            "sensor_id": "test-sensor",
            "event_type": "process_created"
        }
        alert = self.alert_generator.generate_ml_alert(ml_prediction, event)
        assert alert is not None
        assert alert["confidence"] == 98
        assert alert["status"] == "new"

    def test_generate_ml_alert_tamper(self):
        ml_prediction = {
            "ml_class": "AgentTampering",
            "ml_confidence": 0.60
        }
        event = {
            "sensor_id": "test-sensor",
            "event_type": "process_created"
        }
        alert = self.alert_generator.generate_ml_alert(ml_prediction, event)
        assert alert is not None
        assert alert["confidence"] == 95
        assert alert["status"] == "new"

    def test_generate_ml_alert_default(self):
        ml_prediction = {
            "ml_class": "Execution",
            "ml_confidence": 0.90
        }
        event = {
            "sensor_id": "test-sensor",
            "event_type": "process_created"
        }
        alert = self.alert_generator.generate_ml_alert(ml_prediction, event)
        assert alert is not None
        assert alert["confidence"] == 90
        assert alert["status"] == "new"

    def test_generate_ml_alert_suppressed(self):
        ml_prediction = {
            "ml_class": "Execution",
            "ml_confidence": 0.45
        }
        event = {
            "sensor_id": "test-sensor",
            "event_type": "process_created"
        }
        alert = self.alert_generator.generate_ml_alert(ml_prediction, event)
        assert alert is not None
        assert alert["confidence"] == 45
        assert alert["status"] == "suppressed"
