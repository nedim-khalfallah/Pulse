import pytest
import os
import sys
from datetime import datetime
import tempfile
import json

# Add src directory to path
sys.path.insert(0, os.path.join(os.path.dirname(__file__), "..", "src"))

from alert_generator import AlertGenerator
from host_features_v3 import build_host_feature_vector_v3, V3_HOST_FEATURE_NAMES

def test_sensor_id_in_dedup_key():
    """Verify that sensor_id is prepended to the deduplication key to prevent cross-tenant suppression."""
    generator = AlertGenerator(database=None)
    
    alert1 = {
        "sensor_id": "sensor-A",
        "ml_class": "Execution",
        "tags": ["execution"],
        "raw_event": {
            "parent_process_id": "1234",
            "session_id": "1",
        }
    }
    
    alert2 = {
        "sensor_id": "sensor-B",
        "ml_class": "Execution",
        "tags": ["execution"],
        "raw_event": {
            "parent_process_id": "1234",
            "session_id": "1",
        }
    }
    
    key1 = generator._get_dedup_key(alert1)
    key2 = generator._get_dedup_key(alert2)
    
    assert key1.startswith("sensor-A:"), "Key should start with sensor_id"
    assert key2.startswith("sensor-B:"), "Key should start with sensor_id"
    assert key1 != key2, "Deduplication keys for different sensors must be different"

def test_alert_timestamp_parsing():
    """Verify that the alert timestamp is parsed from the event data if available."""
    generator = AlertGenerator(database=None)
    
    # ISO string
    match_iso = {
        "rule": {"id": "R01", "name": "Test Rule", "severity": "low"},
        "event": {"sensor_id": "s1", "timestamp": "2026-05-27T10:00:00Z"}
    }
    alert_iso = generator.generate_alert(match_iso)
    assert alert_iso["timestamp"] == "2026-05-27T10:00:00Z"
    
    # Milliseconds epoch
    generator2 = AlertGenerator(database=None)
    match_epoch_ms = {
        "rule": {"id": "R02", "name": "Test Rule 2", "severity": "low"},
        "event": {"sensor_id": "s1", "timestamp": 1779890000000}
    }
    alert_epoch_ms = generator2.generate_alert(match_epoch_ms)
    assert alert_epoch_ms is not None
    assert alert_epoch_ms["timestamp"] == datetime.fromtimestamp(1779890000.0).isoformat()
    
    # Datetime object
    generator3 = AlertGenerator(database=None)
    dt = datetime(2026, 5, 27, 12, 34, 56)
    match_dt = {
        "rule": {"id": "R03", "name": "Test Rule 3", "severity": "low"},
        "event": {"sensor_id": "s1", "timestamp": dt}
    }
    alert_dt = generator3.generate_alert(match_dt)
    assert alert_dt["timestamp"] == dt.isoformat()

def test_config_driven_suppressed_audit_log(tmp_path):
    """Verify that suppressed alerts are logged to the config-driven path, including parent directories."""
    log_dir = tmp_path / "subdir" / "nested"
    log_file = log_dir / "audit.jsonl"
    
    config = {
        "alerts": {
            "suppressed_log_path": str(log_file)
        }
    }
    
    generator = AlertGenerator(database=None, config=config)
    
    # Generate duplicate alerts to trigger suppression log
    match = {
        "rule": {"id": "R01", "name": "Test Rule", "severity": "low"},
        "event": {"sensor_id": "s1", "parent_process_id": "999", "session_id": "1", "timestamp": "2026-05-27T10:00:00"}
    }
    
    # First alert should not be suppressed
    alert1 = generator.generate_alert(match)
    assert alert1 is not None
    
    # Second alert (duplicate) should be suppressed and written to audit log
    alert2 = generator.generate_alert(match)
    assert alert2 is None
    
    # Check that directory and file were created and contain the record
    assert log_file.exists()
    with open(log_file, "r") as f:
        lines = f.readlines()
        assert len(lines) == 1
        entry = json.loads(lines[0])
        assert entry["suppression_reason"] == "process_tree_deduplication"
        assert entry["alert"]["rule_id"] == "R01"

def test_ga_all_access_bitmask():
    """Verify that host feature extractor sets ga_all_access correctly for modern PROCESS_ALL_ACCESS (0x1FFFFF)."""
    # 0x1FFFFF should trigger ga_all_access = 1
    event1 = {
        "event_id": 10,
        "process_name": "notepad.exe",
        "target_image": "lsass.exe",
        "granted_access": "0x1FFFFF",
    }
    vec1 = build_host_feature_vector_v3(event1)
    
    # Find index of ga_all_access in features list
    idx = V3_HOST_FEATURE_NAMES.index("ga_all_access")
    assert vec1[idx] == 1.0, "ga_all_access should be 1 for 0x1FFFFF"
    
    # 0x1F1FFF should NOT trigger ga_all_access = 1 now
    event2 = {
        "event_id": 10,
        "process_name": "notepad.exe",
        "target_image": "lsass.exe",
        "granted_access": "0x1F1FFF",
    }
    vec2 = build_host_feature_vector_v3(event2)
    assert vec2[idx] == 0.0, "ga_all_access should be 0 for 0x1F1FFF (old invalid mask)"
    
    # Decimal representation of 0x1FFFFF (2097151) should work
    event3 = {
        "event_id": 10,
        "process_name": "notepad.exe",
        "target_image": "lsass.exe",
        "granted_access": "2097151",
    }
    vec3 = build_host_feature_vector_v3(event3)
    assert vec3[idx] == 1.0, "ga_all_access should be 1 for decimal 2097151"
