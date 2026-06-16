import pytest
import sys
import os
import queue
import time
import sqlite3
from datetime import datetime, timedelta
from unittest.mock import MagicMock, patch

# Add src directory to path
sys.path.insert(0, os.path.join(os.path.dirname(__file__), "..", "src"))

from exclusion_enricher import ExclusionEnricher

@pytest.fixture
def mock_db():
    db = MagicMock()
    # Mock pool and connection
    mock_conn = MagicMock()
    db._pool.getconn.return_value = mock_conn
    
    # Mock connection context manager
    db.connection.return_value.__enter__.return_value = mock_conn
    
    # Mock cursor context manager on mock_conn
    mock_cursor = MagicMock()
    mock_conn.cursor.return_value.__enter__.return_value = mock_cursor
    
    return db

def test_hash_validation(mock_db):
    enricher = ExclusionEnricher(mock_db, {"exclusion_enricher": {"vt_api_key": ""}})
    
    # Valid hash
    enricher.enqueue_hash("a" * 64, "clean.exe", "Microsoft", True)
    assert enricher._hash_queue.qsize() == 1
    
    # Invalid hash (wrong length)
    enricher.enqueue_hash("abc", "clean.exe", "Microsoft", True)
    assert enricher._hash_queue.qsize() == 1 # still 1 (not added)

    # Invalid hash (non-hex)
    enricher.enqueue_hash("z" * 64, "clean.exe", "Microsoft", True)
    assert enricher._hash_queue.qsize() == 1 # still 1 (not added)

def test_seen_hashes_deduplication(mock_db):
    enricher = ExclusionEnricher(mock_db, {"exclusion_enricher": {"vt_api_key": ""}})
    
    h = "b" * 64
    enricher.enqueue_hash(h, "clean.exe", "Microsoft", True)
    assert enricher._hash_queue.qsize() == 1
    
    # Enqueue same hash again
    enricher.enqueue_hash(h, "clean.exe", "Microsoft", True)
    assert enricher._hash_queue.qsize() == 1 # deduped

def test_anti_poisoning_gate_3_signature(mock_db):
    enricher = ExclusionEnricher(mock_db, {"exclusion_enricher": {"vt_api_key": ""}})
    
    # Gate 3: Signature valid must be True
    # If signature is invalid, it should be marked as reviewed and skipped
    h = "c" * 64
    
    with patch.object(enricher, "_check_circl") as mock_circl:
        enricher._worker_step(h, "malicious.exe", "Microsoft", False) # signature invalid
        assert mock_circl.call_count == 0

def test_anti_poisoning_gate_4_publisher(mock_db):
    enricher = ExclusionEnricher(mock_db, {"exclusion_enricher": {"vt_api_key": ""}})
    
    # Gate 4: Publisher must be in trusted list or empty string
    h = "d" * 64
    
    with patch.object(enricher, "_check_circl") as mock_circl:
        enricher._worker_step(h, "hacked.exe", "Shady Software Corp", True) # untrusted publisher
        assert mock_circl.call_count == 0

def test_passes_anti_poisoning_vt():
    enricher = ExclusionEnricher(MagicMock(), {"exclusion_enricher": {"vt_api_key": "dummy_key"}})
    
    # Case 1: Fresh submission (<90 days old)
    vt_result_fresh = {
        "first_submission_date": int(time.time()) - (10 * 86400), # 10 days ago
        "last_analysis_stats": {"malicious": 0, "harmless": 20},
        "known_distributors": ["Microsoft"]
    }
    assert enricher._passes_anti_poisoning(vt_result_fresh, {"publisher": "Microsoft", "signature_valid": True}) is False

    # Case 2: Harmless count < 10
    vt_result_few_harmless = {
        "first_submission_date": int(time.time()) - (100 * 86400), # 100 days ago
        "last_analysis_stats": {"malicious": 0, "harmless": 5},
        "known_distributors": ["Microsoft"]
    }
    assert enricher._passes_anti_poisoning(vt_result_few_harmless, {"publisher": "Microsoft", "signature_valid": True}) is False

    # Case 3: Has malicious hit
    vt_result_malicious = {
        "first_submission_date": int(time.time()) - (100 * 86400),
        "last_analysis_stats": {"malicious": 1, "harmless": 50},
        "known_distributors": ["Microsoft"]
    }
    assert enricher._passes_anti_poisoning(vt_result_malicious, {"publisher": "Microsoft", "signature_valid": True}) is False

    # Case 4: Valid trusted result
    vt_result_valid = {
        "first_submission_date": int(time.time()) - (100 * 86400),
        "last_analysis_stats": {"malicious": 0, "harmless": 50},
        "known_distributors": ["Microsoft Corporation"]
    }
    assert enricher._passes_anti_poisoning(vt_result_valid, {"publisher": "Microsoft", "signature_valid": True}) is True

def test_cross_client_promote(mock_db):
    enricher = ExclusionEnricher(mock_db, {"exclusion_enricher": {"vt_api_key": ""}})
    
    # Mock database responses for promotion candidates
    mock_db.get_global_config_value.return_value = "3" # threshold = 3
    mock_cursor = mock_db.connection().__enter__().cursor().__enter__()
    mock_cursor.fetchall.return_value = [
        # (conditions, count)
        ('{"operator": "equals", "field": "process_name", "value": "custom_agent.exe"}', 4)
    ]
    
    # Mock checks for already existing globals
    mock_cursor.fetchone.return_value = None # Does not exist yet
    
    enricher._cross_client_promote()
    
    # Check that it inserts the promotion rule candidate (enabled=false)
    assert mock_cursor.execute.call_count > 0
    # The last execute should contain 'cross_client' and FALSE is_enabled
    last_call_args = mock_cursor.execute.call_args_list[-1][0]
    assert "cross_client" in str(last_call_args)

def test_revalidate_due_compromise(mock_db):
    enricher = ExclusionEnricher(mock_db, {"exclusion_enricher": {"vt_api_key": "dummy_key"}})
    
    mock_cursor = mock_db.connection().__enter__().cursor().__enter__()
    # Mock exclusions due for revalidation
    mock_cursor.fetchall.return_value = [
        # (id, name, conditions, source)
        (101, "Test Rule", {"operator": "equals", "field": "process_hash", "value": "ffffffff"}, "api_virustotal")
    ]
    
    # Mock VT checking returning compromise (malicious hits)
    with patch.object(enricher, "_check_virustotal") as mock_vt:
        mock_vt.return_value = {
            "last_analysis_stats": {"malicious": 3} # Compromised!
        }
        
        # Verify that it disables the rule, generates a critical alert and replays suppressed events
        with patch.object(enricher, "_replay_compromised_events") as mock_replay:
            enricher._revalidate_due()
            
            # Must update client_exclusions set is_enabled = false
            update_calls = [c[0][0] for c in mock_cursor.execute.call_args_list if "UPDATE client_exclusions" in c[0][0]]
            assert len(update_calls) > 0
            
            # Must insert alert for whitelisted file turning malicious
            alert_calls = [c[0][0] for c in mock_cursor.execute.call_args_list if "INSERT INTO alerts" in c[0][0]]
            assert len(alert_calls) > 0
            
            # Must trigger event replayer
            assert mock_replay.call_count == 1

def test_anti_poisoning_gate_4_empty_publisher(mock_db):
    enricher = ExclusionEnricher(mock_db, {"exclusion_enricher": {"vt_api_key": ""}})
    
    h = "e" * 64
    with patch.object(enricher, "_check_circl") as mock_circl:
        enricher._worker_step(h, "empty.exe", "", True) # empty publisher
        assert mock_circl.call_count == 0

def test_handle_vt_api_miss_strikes(mock_db):
    enricher = ExclusionEnricher(mock_db, {"exclusion_enricher": {"vt_api_key": "dummy"}})
    mock_cursor = mock_db.connection().__enter__().cursor().__enter__()
    
    # Strike 1: empty notes -> set (1/3)
    mock_cursor.fetchone.return_value = (None,)
    enricher._handle_vt_api_miss(1, "Rule 1", "hash1")
    calls = mock_cursor.execute.call_args_list
    assert any("[VT Re-validation] API miss (1/3)." in str(c) for c in calls)
    
    # Strike 2: notes have (1/3) -> set (2/3)
    mock_cursor.execute.reset_mock()
    mock_cursor.fetchone.return_value = ("[VT Re-validation] API miss (1/3).",)
    enricher._handle_vt_api_miss(1, "Rule 1", "hash1")
    calls = mock_cursor.execute.call_args_list
    assert any("API miss (2/3)" in str(c) for c in calls)

    # Strike 3: notes have (2/3) -> disable
    mock_cursor.execute.reset_mock()
    mock_cursor.fetchone.return_value = ("[VT Re-validation] API miss (2/3).",)
    with patch.object(enricher, "_replay_compromised_events") as mock_replay, \
         patch.object(enricher, "_fire_system_alert") as mock_alert:
        enricher._handle_vt_api_miss(1, "Rule 1", "hash1")
        calls = mock_cursor.execute.call_args_list
        assert any("is_enabled = false" in str(c) for c in calls)
        assert mock_alert.call_count == 1
        assert mock_replay.call_count == 1

def test_archive_stale_rules(mock_db):
    enricher = ExclusionEnricher(mock_db, {"exclusion_enricher": {"vt_api_key": ""}})
    mock_cursor = mock_db.connection().__enter__().cursor().__enter__()
    mock_db.get_global_config_value.return_value = "90"
    
    mock_cursor.fetchall.return_value = [
        (1, "Stale Rule")
    ]
    
    enricher._archive_stale_rules()
    
    calls = mock_cursor.execute.call_args_list
    assert any("SELECT id, name" in str(c) for c in calls)
    assert any("UPDATE client_exclusions" in str(c) for c in calls)

