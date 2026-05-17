"""
VetraGuard Detection Engine — Geo-IP Enrichment
================================================
Enriches network events with country and ASN metadata using the
MaxMind GeoLite2 free databases (GeoLite2-Country + GeoLite2-ASN).

Design notes
------------
* Both databases are loaded once at startup — no per-event disk I/O.
* Private/loopback/link-local addresses are skipped silently.
* If either .mmdb file is missing or corrupt, the enricher degrades
  gracefully: events pass through without geo-ip fields, and a single
  WARNING is logged at startup (not per-event).
* Only network events with a recognisable source IP are enriched.
  Host events are skipped (source_country/source_asn are a network-layer concept).
"""

import ipaddress
import logging
from pathlib import Path
from typing import Any, Dict, Optional

logger = logging.getLogger(__name__)

# ── Private / reserved address ranges to skip ─────────────────────────────────
_PRIVATE_NETWORKS = [
    ipaddress.ip_network("10.0.0.0/8"),
    ipaddress.ip_network("172.16.0.0/12"),
    ipaddress.ip_network("192.168.0.0/16"),
    ipaddress.ip_network("127.0.0.0/8"),
    ipaddress.ip_network("::1/128"),
    ipaddress.ip_network("fe80::/10"),
    ipaddress.ip_network("169.254.0.0/16"),  # link-local
    ipaddress.ip_network("0.0.0.0/8"),
]


def _is_private(ip_str: str) -> bool:
    """Return True if the IP is private/reserved/loopback."""
    try:
        addr = ipaddress.ip_address(ip_str)
        return any(addr in net for net in _PRIVATE_NETWORKS)
    except ValueError:
        return True  # Treat invalid IPs as private (skip)


class GeoIPEnricher:
    """
    Enriches events with Geo-IP data from MaxMind GeoLite2 databases.

    Usage
    -----
        enricher = GeoIPEnricher(country_db="/app/geoip/GeoLite2-Country.mmdb",
                                  asn_db="/app/geoip/GeoLite2-ASN.mmdb")
        event = enricher.enrich(event)
        # event now has: source_country, source_country_code, source_asn,
        #                source_asn_org, source_city (if available)
    """

    def __init__(self, country_db: str, asn_db: str):
        """
        Initialise the enricher and open the MaxMind databases.

        Args:
            country_db: Absolute path to GeoLite2-Country.mmdb
            asn_db:     Absolute path to GeoLite2-ASN.mmdb
        """
        self._country_reader = None
        self._asn_reader = None
        self._enabled = False

        self._open_databases(country_db, asn_db)

    def _open_databases(self, country_db: str, asn_db: str):
        """Open MaxMind MMDB readers. Logs a warning and disables self on failure."""
        try:
            import maxminddb  # geoip2 package provides this
        except ImportError:
            logger.warning(
                "[geoip] maxminddb not installed — install geoip2 package. "
                "Geo-IP enrichment disabled."
            )
            return

        country_path = Path(country_db)
        asn_path = Path(asn_db)

        missing = [str(p) for p in [country_path, asn_path] if not p.exists()]
        if missing:
            logger.warning(
                f"[geoip] Database file(s) not found: {missing}. "
                "Geo-IP enrichment disabled. "
                "Ensure the geoip-data volume is populated (pulse-geoipupdate sidecar)."
            )
            return

        try:
            import geoip2.database

            self._country_reader = geoip2.database.Reader(str(country_path))
            self._asn_reader = geoip2.database.Reader(str(asn_path))
            self._enabled = True
            logger.info(
                f"[geoip] Databases loaded — country={country_path.name}, "
                f"asn={asn_path.name}"
            )
        except Exception as exc:
            logger.warning(f"[geoip] Failed to open databases: {exc}. Geo-IP enrichment disabled.")

    # ── Public API ─────────────────────────────────────────────────────────────

    def enrich(self, event: Dict[str, Any]) -> Dict[str, Any]:
        """
        Add Geo-IP fields to a network event in-place and return it.

        Fields added (only when lookup succeeds):
            source_country      — e.g. "United States"
            source_country_code — ISO 3166-1 alpha-2, e.g. "US"
            source_asn          — AS number, e.g. 15169
            source_asn_org      — Organisation name, e.g. "GOOGLE"

        Host events and private IPs are returned unchanged.
        """
        if not self._enabled:
            return event

        # Only enrich network-layer events
        sensor_type = event.get("sensor_type", "")
        if sensor_type != "network":
            return event

        # Resolve source IP — network events use src_ip
        src_ip = event.get("src_ip") or event.get("source_ip")
        if not src_ip or _is_private(str(src_ip)):
            return event

        geo = self._lookup(str(src_ip))
        if geo:
            event.update(geo)

        return event

    # ── Internal lookup ────────────────────────────────────────────────────────

    def _lookup(self, ip: str) -> Optional[Dict[str, Any]]:
        """
        Perform country + ASN lookup for a single IP address.

        Returns a dict of geo fields, or None on any error.
        """
        result: Dict[str, Any] = {}

        try:
            country_resp = self._country_reader.country(ip)
            result["source_country"] = country_resp.country.name or "Unknown"
            result["source_country_code"] = country_resp.country.iso_code or "XX"
        except Exception:
            # AddressNotFoundError or similar — not in the database
            result["source_country"] = "Unknown"
            result["source_country_code"] = "XX"

        try:
            asn_resp = self._asn_reader.asn(ip)
            result["source_asn"] = asn_resp.autonomous_system_number
            result["source_asn_org"] = asn_resp.autonomous_system_organization or "Unknown"
        except Exception:
            result["source_asn"] = None
            result["source_asn_org"] = "Unknown"

        return result if result else None

    # ── Lifecycle ──────────────────────────────────────────────────────────────

    def close(self):
        """Close the MaxMind database readers."""
        try:
            if self._country_reader:
                self._country_reader.close()
            if self._asn_reader:
                self._asn_reader.close()
        except Exception:
            pass

    def __repr__(self) -> str:
        return f"<GeoIPEnricher enabled={self._enabled}>"
