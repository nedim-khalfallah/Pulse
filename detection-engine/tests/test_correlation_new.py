import pytest
import os
import sys
from datetime import datetime, timedelta

# Add src directory to path
sys.path.insert(0, os.path.join(os.path.dirname(__file__), '..', 'src'))

from correlation_engine import CorrelationEngine

def test_chronological_order_enforcement():
    """Verify that events arriving out of order with timestamps that do not match the expected chronological order do not trigger correlation."""
    engine = CorrelationEngine(retention_minutes=60)
    try:
        # We will use CORR-005 (Data staging followed by large outbound transfer):
        # Step 1: file_created
        # Step 2: http_upload
        
        # Test Case 1: Out of order timestamps (Step 2 occurs BEFORE Step 1)
        now = datetime.now()
        t_early = now - timedelta(minutes=10)
        t_late = now
        
        # Event 1: http_upload (Step 2 event but with early timestamp)
        event_upload = {
            "event_id": "upload-01",
            "event_type": "http_upload",
            "sensor_id": "sensor-test",
            "source_ip": "192.168.1.5",
            "timestamp": t_early.isoformat(),
        }
        
        # Event 2: file_created (Step 1 event but with late timestamp)
        event_file = {
            "event_id": "file-01",
            "event_type": "file_created",
            "sensor_id": "sensor-test",
            "source_ip": "192.168.1.5",
            "timestamp": t_late.isoformat(),
        }
        
        # Add them to the engine
        matches1 = engine.add_event(event_upload)
        assert len(matches1) == 0, "Upload event alone should not trigger correlation"
        
        matches2 = engine.add_event(event_file)
        assert len(matches2) == 0, "Should NOT trigger correlation since file_created is LATER than http_upload (non-chronological)"
        
        # Test Case 2: In-order timestamps (Step 1 occurs BEFORE Step 2)
        # Event 3: file_created (Step 1 event at early timestamp)
        event_file_correct = {
            "event_id": "file-02",
            "event_type": "file_created",
            "sensor_id": "sensor-test",
            "source_ip": "192.168.1.5",
            "timestamp": t_early.isoformat(),
        }
        
        # Event 4: http_upload (Step 2 event at late timestamp)
        event_upload_correct = {
            "event_id": "upload-02",
            "event_type": "http_upload",
            "sensor_id": "sensor-test",
            "source_ip": "192.168.1.5",
            "timestamp": t_late.isoformat(),
        }
        
        engine.add_event(event_file_correct)
        matches3 = engine.add_event(event_upload_correct)
        assert len(matches3) > 0, "Should trigger correlation because file_created occurs BEFORE http_upload (chronological)"
        
    finally:
        engine.stop()

def test_actor_identity_isolation():
    """Verify that events from different source IPs/users do not trigger correlation chains even on the same sensor."""
    engine = CorrelationEngine(retention_minutes=60)
    try:
        # We will use CORR-005: file_created (Step 1) -> http_upload (Step 2)
        now = datetime.now()
        t1 = now - timedelta(minutes=5)
        t2 = now
        
        # Event 1: file_created by Actor A (IP: 192.168.1.10)
        event_actor_a = {
            "event_id": "file-actor-a",
            "event_type": "file_created",
            "sensor_id": "sensor-shared",
            "source_ip": "192.168.1.10",
            "timestamp": t1.isoformat(),
        }
        
        # Event 2: http_upload by Actor B (IP: 192.168.1.20)
        event_actor_b = {
            "event_id": "upload-actor-b",
            "event_type": "http_upload",
            "sensor_id": "sensor-shared",
            "source_ip": "192.168.1.20",
            "timestamp": t2.isoformat(),
        }
        
        # Add both to engine
        engine.add_event(event_actor_a)
        matches = engine.add_event(event_actor_b)
        assert len(matches) == 0, "Events from different source IPs should not cross-trigger correlation patterns (actor isolation)"
        
        # Now add Event 3: http_upload by Actor A (IP: 192.168.1.10)
        event_actor_a_upload = {
            "event_id": "upload-actor-a",
            "event_type": "http_upload",
            "sensor_id": "sensor-shared",
            "source_ip": "192.168.1.10",
            "timestamp": t2.isoformat(),
        }
        matches_actor_a = engine.add_event(event_actor_a_upload)
        assert len(matches_actor_a) > 0, "Actor A's own sequence of events should correctly trigger correlation"
        
    finally:
        engine.stop()
