import pytest
import sys
import os
import tempfile
import json
from unittest.mock import MagicMock, patch

# Add src directory to path
sys.path.insert(0, os.path.join(os.path.dirname(__file__), "..", "src"))

from threat_intel import ThreatIntelEnricher
from alert_generator import AlertGenerator

def test_threat_intel_hash_parsing():
    """Verify that OTX pulses containing FileHash-MD5 and FileHash-SHA256 indicators are parsed correctly."""
    pulse = {
        "indicators": [
            {"type": "IPv4", "indicator": "1.1.1.1"},
            {"type": "FileHash-MD5", "indicator": "44D88612FEA8A8F36DE82E1278ABB02F"},
            {"type": "FileHash-SHA256", "indicator": "248d6a61d20638b8be6ba6ba6ba6ba6ba6ba6ba6ba6ba6ba6ba6ba6ba6ba6ba6"},
            {"type": "domain", "indicator": "evil.com"}
        ]
    }
    
    ips = set()
    domains = set()
    hashes = set()
    
    ThreatIntelEnricher._parse_pulse_indicators(pulse, ips, domains, hashes)
    
    assert "1.1.1.1" in ips
    assert "evil.com" in domains
    assert "44d88612fea8a8f36de82e1278abb02f" in hashes  # lowercased
    assert "248d6a61d20638b8be6ba6ba6ba6ba6ba6ba6ba6ba6ba6ba6ba6ba6ba6ba6ba6" in hashes  # lowercased

def test_threat_intel_hash_matching_and_enrichment():
    """Verify that host event enrichment extracts process hashes and maps threat intel fields when matching."""
    config = {
        "api_key": "dummy_key",
        "cache_file": "/dummy/path.json"
    }
    
    enricher = ThreatIntelEnricher(config)
    enricher._enabled = True
    enricher._ioc_hashes = {
        "44d88612fea8a8f36de82e1278abb02f",
        "248d6a61d20638b8be6ba6ba6ba6ba6ba6ba6ba6ba6ba6ba6ba6ba6ba6ba6ba6"
    }
    
    # 1. Matching MD5 hash
    event1 = {
        "sensor_type": "host",
        "event_type": "process_created",
        "md5": "44D88612FEA8A8F36DE82E1278ABB02F"
    }
    enriched1 = enricher.enrich(event1)
    assert enriched1["is_known_ioc_hash"] is True
    assert enriched1["ioc_hash_type"] == "md5"
    assert enriched1["ioc_hash_source"] == "AlienVault OTX"
    
    # 2. Matching SHA256 hash
    event2 = {
        "sensor_type": "host",
        "event_type": "process_created",
        "sha256": "248D6A61D20638B8BE6BA6BA6BA6BA6BA6BA6BA6BA6BA6BA6BA6BA6BA6BA6BA6"
    }
    enriched2 = enricher.enrich(event2)
    assert enriched2["is_known_ioc_hash"] is True
    assert enriched2["ioc_hash_type"] == "sha256"
    assert enriched2["ioc_hash_source"] == "AlienVault OTX"
    
    # 3. Non-matching hash
    event3 = {
        "sensor_type": "host",
        "event_type": "process_created",
        "process_hash": "00000000000000000000000000000000"
    }
    enriched3 = enricher.enrich(event3)
    assert enriched3["is_known_ioc_hash"] is False

def test_threat_intel_disk_cache(tmp_path):
    """Verify that file hashes are correctly serialized and deserialized via the disk cache."""
    cache_file = tmp_path / "otx_cache.json"
    config = {
        "api_key": "dummy_key",
        "cache_file": str(cache_file)
    }
    
    enricher = ThreatIntelEnricher(config)
    
    ips = {"1.1.1.1", "2.2.2.2"}
    domains = {"evil.com", "malware.org"}
    hashes = {"44d88612fea8a8f36de82e1278abb02f", "248d6a61d20638b8be6ba6ba6ba6ba6ba6ba6ba6ba6ba6ba6ba6ba6ba6ba6ba6"}
    
    enricher._save_cache_to_disk(ips, domains, hashes)
    assert cache_file.exists()
    
    # Load back with a new enricher instance
    enricher2 = ThreatIntelEnricher(config)
    enricher2._load_cache_from_disk()
    
    assert enricher2._ioc_ips == ips
    assert enricher2._ioc_domains == domains
    assert enricher2._ioc_hashes == hashes
    assert enricher2.ioc_count == len(ips) + len(domains) + len(hashes)

def test_alert_generator_hash_field_propagation():
    """Verify that alert generator correctly propagates is_known_ioc_hash and related fields."""
    generator = AlertGenerator(database=None)
    
    match = {
        "rule": {"id": "R01", "name": "Test Hash Match Rule", "severity": "high", "db_id": 12},
        "event": {
            "sensor_id": "s1",
            "sensor_type": "host",
            "event_type": "process_created",
            "process_name": "mimikatz.exe",
            "is_known_ioc_hash": True,
            "ioc_hash_type": "md5",
            "ioc_hash_source": "AlienVault OTX"
        }
    }
    
    alert = generator.generate_alert(match)
    assert alert is not None
    assert alert["is_known_ioc_hash"] is True
    assert alert["ioc_hash_type"] == "md5"
    assert alert["ioc_hash_source"] == "AlienVault OTX"
