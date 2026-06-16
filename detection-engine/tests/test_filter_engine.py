import pytest
import sys
import os
import time
from datetime import datetime, timedelta
from unittest.mock import MagicMock, patch

# Add src directory to path
sys.path.insert(0, os.path.join(os.path.dirname(__file__), "..", "src"))

from filter_engine import FilterEngine

@pytest.fixture
def mock_db():
    db = MagicMock()
    # Default configs
    db.get_global_config_value.side_effect = lambda key, default="": "true" if "enabled" in key else default
    return db

def test_evaluate_conditions_equals():
    engine = FilterEngine(MagicMock())
    event = {"process_name": "cmd.exe", "user": "admin"}
    
    # Flat equal condition
    cond1 = {"operator": "equals", "field": "process_name", "value": "cmd.exe"}
    assert engine._evaluate_conditions(event, cond1) is True

    cond2 = {"operator": "equals", "field": "process_name", "value": "powershell.exe"}
    assert engine._evaluate_conditions(event, cond2) is False

    # Case insensitivity
    cond3 = {"operator": "equals", "field": "process_name", "value": "CMD.EXE"}
    assert engine._evaluate_conditions(event, cond3) is True

    # Missing field
    cond4 = {"operator": "equals", "field": "missing_field", "value": "val"}
    assert engine._evaluate_conditions(event, cond4) is False

def test_evaluate_conditions_operators():
    engine = FilterEngine(MagicMock())
    event = {"process_name": "cmd.exe", "src_ip": "10.0.0.1", "username": "SYSTEM"}

    # AND operator
    cond_and = {
        "operator": "and",
        "conditions": [
            {"operator": "equals", "field": "process_name", "value": "cmd.exe"},
            {"operator": "equals", "field": "src_ip", "value": "10.0.0.1"}
        ]
    }
    assert engine._evaluate_conditions(event, cond_and) is True

    # OR operator
    cond_or = {
        "operator": "or",
        "conditions": [
            {"operator": "equals", "field": "process_name", "value": "powershell.exe"},
            {"operator": "equals", "field": "src_ip", "value": "10.0.0.1"}
        ]
    }
    assert engine._evaluate_conditions(event, cond_or) is True

    # NOT operator
    cond_not = {
        "operator": "not",
        "conditions": [
            {"operator": "equals", "field": "username", "value": "admin"}
        ]
    }
    assert engine._evaluate_conditions(event, cond_not) is True

def test_evaluate_conditions_patterns():
    engine = FilterEngine(MagicMock())
    event = {
        "command_line": "powershell.exe -ExecutionPolicy Bypass -File script.ps1",
        "process_path": "C:\\Windows\\System32\\WindowsPowerShell\\v1.0\\powershell.exe"
    }

    # Wildcard operator
    cond_wildcard = {"operator": "wildcard", "field": "command_line", "value": "*Bypass*script.ps1"}
    assert engine._evaluate_conditions(event, cond_wildcard) is True

    # Regex operator
    cond_regex = {"operator": "regex", "field": "process_path", "value": "System32.*powershell\\.exe$"}
    assert engine._evaluate_conditions(event, cond_regex) is True

    # in_list operator
    cond_in = {"operator": "in_list", "field": "command_line", "value": ["powershell.exe", "cmd.exe"]}
    # command_line is exact match check in list
    assert engine._evaluate_conditions({"command_line": "cmd.exe"}, cond_in) is True

def test_lolbas_guard():
    engine = FilterEngine(MagicMock())
    
    # cmd.exe is LOLBAS. Single-field exclusion should fail guard.
    exclusion_single = {
        "conditions": {"operator": "equals", "field": "process_name", "value": "cmd.exe"}
    }
    event = {"process_name": "cmd.exe"}
    assert engine._lolbas_guard(exclusion_single, event) is False

    # cmd.exe with two fields should pass guard.
    exclusion_multi = {
        "conditions": {
            "operator": "and",
            "conditions": [
                {"operator": "equals", "field": "process_name", "value": "cmd.exe"},
                {"operator": "wildcard", "field": "command_line", "value": "*diagnostics.bat"}
            ]
        }
    }
    assert engine._lolbas_guard(exclusion_multi, event) is True

    # Non-LOLBAS executable should pass even with single field.
    event_normal = {"process_name": "chrome.exe"}
    exclusion_normal = {
        "conditions": {"operator": "equals", "field": "process_name", "value": "chrome.exe"}
    }
    assert engine._lolbas_guard(exclusion_normal, event_normal) is True

def test_should_filter_shadow_mode(mock_db):
    engine = FilterEngine(mock_db)
    
    # Set exclusion in shadow mode (future shadow_until)
    future_date = datetime.now() + timedelta(days=2)
    exclusions = [{
        "id": 1,
        "name": "Shadow Exclusion Rule",
        "source": "manual",
        "conditions": {"operator": "equals", "field": "process_name", "value": "updater.exe"},
        "shadow_until": future_date.isoformat(),
        "auto_approved": True,
        "rule_id": None,
        "ml_class": None
    }]
    
    mock_db.get_client_exclusions.return_value = exclusions
    
    event = {"process_name": "updater.exe"}
    
    # should NOT filter event, but should flag as shadow hit
    drop, name, in_shadow = engine.should_filter(event, client_id=1)
    assert drop is False
    assert name == "Shadow Exclusion Rule"
    assert in_shadow is True

def test_should_filter_enforced(mock_db):
    engine = FilterEngine(mock_db)
    
    # Set exclusion with expired shadow mode (past shadow_until)
    past_date = datetime.now() - timedelta(days=1)
    exclusions = [{
        "id": 2,
        "name": "Enforced Exclusion Rule",
        "source": "manual",
        "conditions": {"operator": "equals", "field": "process_name", "value": "diagnostic.exe"},
        "shadow_until": past_date.isoformat(),
        "auto_approved": True,
        "rule_id": None,
        "ml_class": None
    }]
    
    mock_db.get_client_exclusions.return_value = exclusions
    
    event = {"process_name": "diagnostic.exe"}
    
    # should filter event
    with patch("filter_engine.FilterEngine._audit_filtered") as mock_audit:
        drop, name, in_shadow = engine.should_filter(event, client_id=1)
        assert drop is True
        assert name == "Enforced Exclusion Rule"
        assert in_shadow is False
        assert mock_audit.call_count == 1

def test_should_filter_kill_switch(mock_db):
    engine = FilterEngine(mock_db)
    
    # Disable auto-enriched policies
    mock_db.get_global_config_value.side_effect = lambda key, default="": "false" if key == "filter_engine.auto_enriched_enabled" else default
    
    exclusions = [{
        "id": 3,
        "name": "VT Auto exclusion",
        "source": "api_virustotal",
        "conditions": {"operator": "equals", "field": "process_name", "value": "cleaner.exe"},
        "shadow_until": None,
        "auto_approved": True,
        "rule_id": None,
        "ml_class": None
    }]
    
    mock_db.get_client_exclusions.return_value = exclusions
    event = {"process_name": "cleaner.exe"}
    
    # Auto-enriched rules should be skipped since kill switch is active (enabled=false)
    drop, name, in_shadow = engine.should_filter(event, client_id=1)
    assert drop is False
    assert name is None

def test_database_exception_resilience(mock_db):
    engine = FilterEngine(mock_db)
    
    # Populates cache once
    exclusions = [{
        "id": 4,
        "name": "Cached Rule",
        "source": "manual",
        "conditions": {"operator": "equals", "field": "process_name", "value": "agent.exe"},
        "shadow_until": None,
        "auto_approved": True,
        "rule_id": None,
        "ml_class": None
    }]
    mock_db.get_client_exclusions.return_value = exclusions
    
    event = {"process_name": "agent.exe"}
    
    # Warm up cache
    engine.should_filter(event, client_id=1)
    
    # Trigger database error and set TTL to expired
    mock_db.get_client_exclusions.side_effect = Exception("DB Connection Timeout")
    engine._cache_timestamps[1] = 0 # Force stale cache
    
    # If cache is less than 5 minutes old (e.g. MONOTONIC current - timestamp <= 300), we fallback to stale cache
    # Set cache timestamp to time.monotonic() - 100 seconds ago (expired but < 300)
    engine._cache_timestamps[1] = time.monotonic() - 100
    
    drop, name, in_shadow = engine.should_filter(event, client_id=1)
    assert drop is True
    assert name == "Cached Rule"
    
    # Set cache timestamp to > 5 minutes ago (very stale)
    engine._cache_timestamps[1] = time.monotonic() - 400
    
    drop, name, in_shadow = engine.should_filter(event, client_id=1)
    assert drop is False # Fail-open, cache too old to trust

def test_should_filter_scoping(mock_db):
    engine = FilterEngine(mock_db)
    
    exclusions = [
        {
            "id": 5,
            "name": "Global Rule",
            "source": "manual",
            "conditions": {"operator": "equals", "field": "process_name", "value": "global.exe"},
            "shadow_until": None,
            "auto_approved": True,
            "rule_id": None,
            "ml_class": None,
            "client_id": None,
            "sensor_id": None
        },
        {
            "id": 6,
            "name": "Client 1 Specific Rule",
            "source": "manual",
            "conditions": {"operator": "equals", "field": "process_name", "value": "client.exe"},
            "shadow_until": None,
            "auto_approved": True,
            "rule_id": None,
            "ml_class": None,
            "client_id": 1,
            "sensor_id": None
        },
        {
            "id": 7,
            "name": "Sensor 10 Specific Rule",
            "source": "manual",
            "conditions": {"operator": "equals", "field": "process_name", "value": "sensor.exe"},
            "shadow_until": None,
            "auto_approved": True,
            "rule_id": None,
            "ml_class": None,
            "client_id": 1,
            "sensor_id": 10
        }
    ]
    mock_db.get_client_exclusions.return_value = exclusions
    
    # 1. Global rule should match any client
    event_global = {"process_name": "global.exe", "sensor_id": 10}
    drop, name, _ = engine.should_filter(event_global, client_id=1)
    assert drop is True
    assert name == "Global Rule"
    
    # Reset timestamps
    engine._cache_timestamps[2] = 0
    drop, name, _ = engine.should_filter(event_global, client_id=2)
    assert drop is True
    assert name == "Global Rule"

    # 2. Client 1 specific rule should match client 1 but NOT client 2
    event_client = {"process_name": "client.exe", "sensor_id": 10}
    engine._cache_timestamps[1] = 0
    drop, name, _ = engine.should_filter(event_client, client_id=1)
    assert drop is True
    assert name == "Client 1 Specific Rule"
    
    mock_db.get_client_exclusions.return_value = [exclusions[1]] # only client 1 rule
    engine._cache_timestamps[2] = 0
    drop, name, _ = engine.should_filter(event_client, client_id=2)
    assert drop is False
    
    # Restore exclusions list
    mock_db.get_client_exclusions.return_value = exclusions
    engine._cache_timestamps[1] = 0

    # 3. Sensor 10 specific rule should match sensor 10 but NOT sensor 11
    event_sensor_10 = {"process_name": "sensor.exe", "sensor_id": 10}
    drop, name, _ = engine.should_filter(event_sensor_10, client_id=1)
    assert drop is True
    assert name == "Sensor 10 Specific Rule"
    
    event_sensor_11 = {"process_name": "sensor.exe", "sensor_id": 11}
    engine._cache_timestamps[1] = 0
    drop, name, _ = engine.should_filter(event_sensor_11, client_id=1)
    assert drop is False

def test_should_filter_expired(mock_db):
    engine = FilterEngine(mock_db)
    
    # 1. Past expires_at
    past_date = datetime.now() - timedelta(days=1)
    exclusions = [{
        "id": 8,
        "name": "Expired Rule",
        "source": "manual",
        "conditions": {"operator": "equals", "field": "process_name", "value": "expired.exe"},
        "shadow_until": None,
        "auto_approved": True,
        "rule_id": None,
        "ml_class": None,
        "expires_at": past_date.isoformat()
    }]
    mock_db.get_client_exclusions.return_value = exclusions
    
    event = {"process_name": "expired.exe"}
    drop, name, _ = engine.should_filter(event, client_id=1)
    assert drop is False
    assert name is None

    # 2. Future expires_at
    future_date = datetime.now() + timedelta(days=1)
    exclusions[0]["expires_at"] = future_date.isoformat()
    engine._cache_timestamps[1] = 0 # Force cache refresh
    drop, name, _ = engine.should_filter(event, client_id=1)
    assert drop is True
    assert name == "Expired Rule"

    

