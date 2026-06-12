import pytest
import sys
import os
import numpy as np

# Add src to path for imports
sys.path.insert(0, os.path.join(os.path.dirname(__file__), "..", "src"))

from telemetry_parser import TelemetryParser
from network_features_v3 import build_network_feature_vector_v3, V3_NETWORK_FEATURE_NAMES
from ml_detector import MLDetector

def test_telemetry_parser_flow_metrics():
    """Verify that TelemetryParser extracts TCP connection-level flow features."""
    parser = TelemetryParser()
    payload = {
        "sensor_id": "test-net-sensor",
        "batch_id": 1,
        "timestamp_ms": 1705700000000,
        "tcp_events": [
            {
                "timestamp_ms": 1705700000000,
                "src_ip": "192.168.1.50",
                "dst_ip": "10.0.0.99",
                "src_port": 54321,
                "dst_port": 80,
                "state": "ESTABLISHED",
                "duration": 5.4,
                "src_bytes": 1500,
                "dst_bytes": 3200,
                "src_pkts": 12,
                "dst_pkts": 18,
                "pkt_len_mean": 130.5,
                "pkt_len_std": 25.0,
                "iat_mean": 150.0,
                "iat_std": 10.0
            }
        ]
    }
    
    events = parser.parse_batch("vetraguard/telemetry/network", payload)
    assert len(events) == 1
    event = events[0]
    
    assert event["duration"] == 5.4
    assert event["src_bytes"] == 1500
    assert event["dst_bytes"] == 3200
    assert event["src_pkts"] == 12
    assert event["dst_pkts"] == 18
    assert event["pkt_len_mean"] == 130.5
    assert event["pkt_len_std"] == 25.0
    assert event["iat_mean"] == 150.0
    assert event["iat_std"] == 10.0

def test_network_feature_vector_extraction():
    """Verify that build_network_feature_vector_v3 constructs a valid 22-column float32 array."""
    event = {
        "duration": 2.0,
        "src_bytes": 1000.0,
        "dst_bytes": 2000.0,
        "src_pkts": 10.0,
        "dst_pkts": 20.0,
        "pkt_len_mean": 100.0,
        "pkt_len_std": 10.0,
        "iat_mean": 50.0,
        "iat_std": 5.0,
        "protocol": "TCP",
        "tcp_flags": "SYN"
    }
    
    vec = build_network_feature_vector_v3(event)
    assert isinstance(vec, np.ndarray)
    assert vec.shape == (22,)
    assert vec.dtype == np.float32
    
    # Check specific derived and basic values
    # rate = src_pkts / duration = 10 / 2 = 5.0
    idx_rate = V3_NETWORK_FEATURE_NAMES.index("rate")
    assert vec[idx_rate] == 5.0
    
    # duration = 2.0
    idx_dur = V3_NETWORK_FEATURE_NAMES.index("duration")
    assert vec[idx_dur] == 2.0

def test_network_ml_inference_flow():
    """Verify that MLDetector can load the models and evaluate network flow features without error."""
    detector = MLDetector(enabled=True)
    detector.load()
    
    # Ensure network models are actually loaded from disk
    assert detector.is_network_loaded is True
    
    # Event with valid non-zero flow statistics
    event = {
        "sensor_type": "network",
        "event_type": "connection_established",
        "timestamp_ms": 1705700000000,
        "src_ip": "192.168.1.50",
        "dst_ip": "10.0.0.99",
        "src_port": 54321,
        "dst_port": 80,
        "protocol": "TCP",
        "tcp_flags": "SYN",
        "duration": 5.4,
        "src_bytes": 1500,
        "dst_bytes": 3200,
        "src_pkts": 12,
        "dst_pkts": 18,
        "pkt_len_mean": 130.5,
        "pkt_len_std": 25.0,
        "iat_mean": 150.0,
        "iat_std": 10.0
    }
    
    # Run prediction — it might classify as benign (return None) or return a prediction dict.
    # The key test is that it does not crash or log a warnings-skipped error.
    res = detector.predict(event)
    # The call should complete without raising exceptions.
