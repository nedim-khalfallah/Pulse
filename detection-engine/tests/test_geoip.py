import pytest
import sys
import os
from unittest.mock import MagicMock

# Add src directory to path
sys.path.insert(0, os.path.join(os.path.dirname(__file__), "..", "src"))

import geoip
from geoip import GeoIPEnricher, _is_private

def test_is_private():
    """Verify private/reserved IP identification, including new fc00::/7 ULA range."""
    assert _is_private("10.0.0.1") is True
    assert _is_private("192.168.1.100") is True
    assert _is_private("127.0.0.1") is True
    assert _is_private("::1") is True
    assert _is_private("8.8.8.8") is False
    assert _is_private("fc00::1") is True  # ULA
    assert _is_private("fdff:ffff:ffff::1") is True  # ULA

def test_geoip_enrichment_destination():
    """Verify that destination IP is enriched and mapped correctly alongside source IP."""
    # Mock global readers in geoip module
    mock_country_reader = MagicMock()
    mock_asn_reader = MagicMock()
    
    geoip._COUNTRY_READER = mock_country_reader
    geoip._ASN_READER = mock_asn_reader
    
    # Configure mock responses
    # Source IP (8.8.8.8)
    mock_country_8 = MagicMock()
    mock_country_8.country.name = "United States"
    mock_country_8.country.iso_code = "US"
    mock_country_reader.country.side_effect = lambda ip: mock_country_8 if ip == "8.8.8.8" else MagicMock()
    
    mock_asn_8 = MagicMock()
    mock_asn_8.autonomous_system_number = 15169
    mock_asn_8.autonomous_system_organization = "GOOGLE"
    mock_asn_reader.asn.side_effect = lambda ip: mock_asn_8 if ip == "8.8.8.8" else MagicMock()
    
    # Instantiating the enricher (bypass _open_databases so it keeps our mocked global readers)
    enricher = GeoIPEnricher("/dummy/country.mmdb", "/dummy/asn.mmdb")
    enricher._enabled = True  # Enable it manually for the test
    
    event = {
        "sensor_type": "network",
        "src_ip": "8.8.8.8",
        "dst_ip": "8.8.8.8"
    }
    
    enriched = enricher.enrich(event)
    
    # Source fields
    assert enriched["source_country"] == "United States"
    assert enriched["source_country_code"] == "US"
    assert enriched["source_asn"] == 15169
    assert enriched["source_asn_org"] == "GOOGLE"
    
    # Destination fields
    assert enriched["destination_country"] == "United States"
    assert enriched["destination_country_code"] == "US"
    assert enriched["destination_asn"] == 15169
    assert enriched["destination_asn_org"] == "GOOGLE"

def test_geoip_lru_cache():
    """Verify that repeated lookups hit the cache and do not query the MMDB readers repeatedly."""
    mock_country_reader = MagicMock()
    mock_asn_reader = MagicMock()
    
    geoip._COUNTRY_READER = mock_country_reader
    geoip._ASN_READER = mock_asn_reader
    
    # Reset cache before test
    geoip._lookup.cache_clear()
    
    # Call lookup multiple times
    for _ in range(5):
        geoip._lookup("8.8.4.4")
        
    # Should only call country_reader and asn_reader once
    assert mock_country_reader.country.call_count == 1
    assert mock_asn_reader.asn.call_count == 1
