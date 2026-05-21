"""
VetraGuard Detection Engine - ML Detector Allowlist Tests
"""

import sys
import os
from unittest.mock import patch, Mock
import pytest

# Add src to path for imports
sys.path.insert(0, os.path.join(os.path.dirname(__file__), "..", "src"))

from ml_detector import MLDetector


def test_ml_detector_allowlist():
    detector = MLDetector(enabled=True)

    # 1. Benign dmclient.exe should bypass inference completely and return None
    event_benign = {
        "sensor_type": "host",
        "process_name": "dmclient.exe",
        "command_line": "C:\\Windows\\system32\\dmclient.exe utcwnf",
        "target_image": "C:\\Windows\\system32\\something.exe",
    }
    with patch("host_features_v3.build_host_feature_vector_v3") as mock_feat:
        res = detector._predict_host(event_benign)
        assert res is None
        mock_feat.assert_not_called()

    # 2. Suspicious dmclient.exe (LSASS target) should NOT bypass allowlist
    event_suspicious_lsass = {
        "sensor_type": "host",
        "process_name": "dmclient.exe",
        "command_line": "C:\\Windows\\system32\\dmclient.exe utcwnf",
        "target_image": "C:\\Windows\\system32\\lsass.exe",
    }
    with patch("host_features_v3.build_host_feature_vector_v3") as mock_feat, \
         patch("ml_detector.logger.error") as mock_log:
        mock_feat.side_effect = Exception("Passed allowlist")
        res = detector._predict_host(event_suspicious_lsass)
        assert res is None
        mock_log.assert_called_once()
        assert "Passed allowlist" in mock_log.call_args[0][0]

    # 3. Suspicious dmclient.exe (Encoded command line) should NOT bypass allowlist
    event_suspicious_enc = {
        "sensor_type": "host",
        "process_name": "dmclient.exe",
        "command_line": "dmclient.exe -encodedcommand abc",
        "target_image": "something.exe",
    }
    with patch("host_features_v3.build_host_feature_vector_v3") as mock_feat, \
         patch("ml_detector.logger.error") as mock_log:
        mock_feat.side_effect = Exception("Passed allowlist")
        res = detector._predict_host(event_suspicious_enc)
        assert res is None
        mock_log.assert_called_once()
        assert "Passed allowlist" in mock_log.call_args[0][0]

    # 4. Suspicious dmclient.exe (Network indicators in command line) should NOT bypass allowlist
    event_suspicious_net = {
        "sensor_type": "host",
        "process_name": "dmclient.exe",
        "command_line": "dmclient.exe http://malicious.domain/payload",
        "target_image": "something.exe",
    }
    with patch("host_features_v3.build_host_feature_vector_v3") as mock_feat, \
         patch("ml_detector.logger.error") as mock_log:
        mock_feat.side_effect = Exception("Passed allowlist")
        res = detector._predict_host(event_suspicious_net)
        assert res is None
        mock_log.assert_called_once()
        assert "Passed allowlist" in mock_log.call_args[0][0]

    # 5. Non-allowlisted process (e.g. unknown.exe) should NOT bypass allowlist
    event_unknown = {
        "sensor_type": "host",
        "process_name": "unknown.exe",
        "command_line": "unknown.exe benign",
        "target_image": "something.exe",
    }
    with patch("host_features_v3.build_host_feature_vector_v3") as mock_feat, \
         patch("ml_detector.logger.error") as mock_log:
        mock_feat.side_effect = Exception("Passed allowlist")
        res = detector._predict_host(event_unknown)
        assert res is None
        mock_log.assert_called_once()
        assert "Passed allowlist" in mock_log.call_args[0][0]
