"""
VetraGuard Detection Engine — Threat Intelligence Enrichment (AlienVault OTX)
=============================================================================
Periodically fetches Indicators of Compromise (IOCs) from the AlienVault OTX
free-tier API and enriches incoming events with a boolean `is_known_ioc` flag
before rule engine and ML scoring.

Architecture
------------
* A background daemon thread fetches pulses every `fetch_interval_hours` (default 6h).
* IOCs are kept in two in-memory sets: `_ioc_ips` and `_ioc_domains`.
  Lookups are O(1) — no per-event I/O.
* On startup the cache is populated immediately (blocking, max 30 s) so the
  engine doesn't start with an empty IOC set.  Subsequent refreshes are
  non-blocking background fetches.
* A JSON cache file is written to disk on each successful fetch so that a
  container restart can warm the cache instantly without waiting for the API.
* Graceful degradation: if the API key is missing or the API is unreachable,
  `is_known_ioc` defaults to False and a single WARNING is logged — the engine
  continues normally.

Fields added to event (when a match is found):
    is_known_ioc  : bool  — True when source IP or queried domain is in OTX
    ioc_type      : str   — "ip" | "domain" | "hostname"
    ioc_source    : str   — "AlienVault OTX"
"""

import json
import logging
import os
import threading
import time
from datetime import datetime, timezone
from pathlib import Path
from typing import Any, Dict, Optional, Set

import requests

logger = logging.getLogger(__name__)

# ── OTX API constants ──────────────────────────────────────────────────────────
_OTX_BASE_URL       = "https://otx.alienvault.com/api/v1"
_OTX_PULSES_PATH    = "/pulses/subscribed"
_OTX_PAGE_SIZE      = 50          # max results per page
_REQUEST_TIMEOUT_S  = 15          # seconds per HTTP request
_MAX_PAGES_PER_SYNC = 100         # safety cap — ~5000 pulses per fetch
_INITIAL_FETCH_TIMEOUT_S = 30     # max seconds to wait for first fetch at startup


class ThreatIntelEnricher:
    """
    AlienVault OTX threat intelligence enricher.

    Usage
    -----
        enricher = ThreatIntelEnricher(config)
        enricher.start_background_fetch()   # called once at engine startup
        ...
        event = enricher.enrich(event)
        # event now has: is_known_ioc=True, ioc_type="ip", ioc_source="AlienVault OTX"
    """

    def __init__(self, config: dict):
        """
        Args:
            config: The `threat_intel` block from engine_config.yaml.
                    Keys used:
                      api_key              — OTX API key (overridden by OTX_API_KEY env var)
                      fetch_interval_hours — hours between syncs (default 6)
                      cache_file           — path for the on-disk IOC cache
        """
        # API key: prefer env var so the value is never stored in YAML
        self._api_key: Optional[str] = (
            os.getenv("OTX_API_KEY") or config.get("api_key", "")
        ).strip()

        self._fetch_interval_s: float = (
            float(config.get("fetch_interval_hours", 6)) * 3600
        )
        self._cache_file = Path(config.get("cache_file", "/tmp/otx_ioc_cache.json"))

        # In-memory IOC sets — protected by a read-write lock pattern (threading.Lock)
        self._lock: threading.Lock = threading.Lock()
        self._ioc_ips:     Set[str] = set()
        self._ioc_domains: Set[str] = set()
        self._ioc_hashes:  Set[str] = set()
        self._last_fetch:  Optional[datetime] = None
        self._total_iocs:  int = 0

        self._enabled: bool = bool(self._api_key)
        self._thread: Optional[threading.Thread] = None

        if not self._enabled:
            logger.warning(
                "[threat-intel] OTX API key not set (OTX_API_KEY env var or config). "
                "Threat intelligence enrichment disabled — is_known_ioc will always be False."
            )

    # ── Lifecycle ──────────────────────────────────────────────────────────────

    def start_background_fetch(self):
        """
        Start the IOC background refresh thread and block briefly for
        the initial fetch so the engine starts with a populated cache.
        """
        if not self._enabled:
            return

        # Try to warm cache from disk first (instant)
        self._load_cache_from_disk()

        # If disk cache was cold, do a blocking initial fetch (max 30 s)
        if not self._ioc_ips and not self._ioc_domains:
            logger.info("[threat-intel] Performing initial OTX fetch (blocking, max 30 s)...")
            fetch_done = threading.Event()

            def _initial():
                self._fetch_and_update()
                fetch_done.set()

            t = threading.Thread(target=_initial, daemon=True)
            t.start()
            fetch_done.wait(timeout=_INITIAL_FETCH_TIMEOUT_S)

        # Launch perpetual background refresh thread
        self._thread = threading.Thread(
            target=self._background_loop, daemon=True, name="otx-refresh"
        )
        self._thread.start()
        logger.info(
            f"[threat-intel] Background fetch thread started "
            f"(interval={self._fetch_interval_s / 3600:.1f}h, "
            f"initial IOCs: {self._total_iocs})"
        )

    # ── Public API ─────────────────────────────────────────────────────────────

    def enrich(self, event: Dict[str, Any]) -> Dict[str, Any]:
        """
        Add threat intel fields to an event in-place and return it.

        Checks:
          1. source IP (src_ip / source_ip) against IOC IP set
          2. queried domain (query_name for DNS events) against IOC domain set
          3. file/process hashes (process_hash, md5, sha256) against IOC hash set

        Fields added only when a match is found:
            is_known_ioc, ioc_type, ioc_source
            is_known_ioc_hash, ioc_hash_type, ioc_hash_source
        """
        if not self._enabled:
            return event

        # Check source IP
        src_ip = event.get("src_ip") or event.get("source_ip", "")
        if src_ip and self._match_ip(str(src_ip)):
            event["is_known_ioc"] = True
            event["ioc_type"]     = "ip"
            event["ioc_source"]   = "AlienVault OTX"
            return event

        # Check DNS query domain
        domain = event.get("query_name") or event.get("host", "")
        if domain and self._match_domain(str(domain)):
            event["is_known_ioc"] = True
            event["ioc_type"]     = "domain"
            event["ioc_source"]   = "AlienVault OTX"
            return event

        # Check file/process hash
        process_hash = event.get("process_hash") or event.get("md5") or event.get("sha256")
        if process_hash:
            hash_str = str(process_hash).strip().lower()
            if self._match_hash(hash_str):
                event["is_known_ioc_hash"] = True
                if len(hash_str) == 32:
                    event["ioc_hash_type"] = "md5"
                elif len(hash_str) == 64:
                    event["ioc_hash_type"] = "sha256"
                else:
                    event["ioc_hash_type"] = "unknown"
                event["ioc_hash_source"] = "AlienVault OTX"
            else:
                event.setdefault("is_known_ioc_hash", False)
        else:
            event.setdefault("is_known_ioc_hash", False)

        # No match — ensure field is present but False
        event.setdefault("is_known_ioc", False)
        return event

    @property
    def ioc_count(self) -> int:
        return self._total_iocs

    @property
    def last_fetch(self) -> Optional[datetime]:
        return self._last_fetch

    # ── Matching ───────────────────────────────────────────────────────────────

    def _match_ip(self, ip: str) -> bool:
        with self._lock:
            return ip in self._ioc_ips

    def _match_domain(self, domain: str) -> bool:
        domain = domain.rstrip(".").lower()
        with self._lock:
            if domain in self._ioc_domains:
                return True
            # Check parent domain (e.g. sub.evil.com → evil.com)
            parts = domain.split(".")
            if len(parts) > 2:
                parent = ".".join(parts[-2:])
                return parent in self._ioc_domains
        return False

    def _match_hash(self, hash_str: str) -> bool:
        with self._lock:
            return hash_str in self._ioc_hashes

    # ── Background refresh loop ────────────────────────────────────────────────

    def _background_loop(self):
        """Sleep for the configured interval then re-fetch. Runs forever."""
        while True:
            time.sleep(self._fetch_interval_s)
            try:
                self._fetch_and_update()
            except Exception as exc:
                logger.warning(f"[threat-intel] Background fetch error: {exc}")

    # ── OTX API fetch ──────────────────────────────────────────────────────────

    def _fetch_and_update(self):
        """Fetch pulses from OTX, parse IOCs, update in-memory sets."""
        new_ips:     Set[str] = set()
        new_domains: Set[str] = set()
        new_hashes:  Set[str] = set()

        headers = {"X-OTX-API-KEY": self._api_key, "Accept": "application/json"}
        page     = 1
        fetched  = 0

        try:
            while page <= _MAX_PAGES_PER_SYNC:
                url = (
                    f"{_OTX_BASE_URL}{_OTX_PULSES_PATH}"
                    f"?limit={_OTX_PAGE_SIZE}&page={page}"
                )
                resp = requests.get(url, headers=headers, timeout=_REQUEST_TIMEOUT_S)

                if resp.status_code == 401:
                    logger.error(
                        "[threat-intel] OTX authentication failed — check OTX_API_KEY."
                    )
                    return
                if resp.status_code == 429:
                    logger.warning("[threat-intel] OTX rate limited — will retry next cycle.")
                    return
                resp.raise_for_status()

                data    = resp.json()
                results = data.get("results", [])
                if not results:
                    break  # No more pages

                for pulse in results:
                    self._parse_pulse_indicators(pulse, new_ips, new_domains, new_hashes)
                    fetched += 1

                # Pagination: OTX uses 'next' URL or count-based
                if not data.get("next"):
                    break
                page += 1

        except requests.exceptions.ConnectionError:
            logger.warning("[threat-intel] OTX API unreachable — using cached IOCs.")
            return
        except requests.exceptions.Timeout:
            logger.warning("[threat-intel] OTX API request timed out — using cached IOCs.")
            return
        except Exception as exc:
            logger.warning(f"[threat-intel] OTX fetch failed: {exc}")
            return

        # Atomically swap in the new sets
        with self._lock:
            self._ioc_ips     = new_ips
            self._ioc_domains = new_domains
            self._ioc_hashes  = new_hashes
            self._total_iocs  = len(new_ips) + len(new_domains) + len(new_hashes)
            self._last_fetch  = datetime.now(tz=timezone.utc)

        logger.info(
            f"[threat-intel] OTX sync complete — "
            f"pulses={fetched}, IPs={len(new_ips)}, domains={len(new_domains)}, hashes={len(new_hashes)}, "
            f"total IOCs={self._total_iocs}"
        )

        # Persist to disk cache
        self._save_cache_to_disk(new_ips, new_domains, new_hashes)

    @staticmethod
    def _parse_pulse_indicators(
        pulse: dict,
        ips: Set[str],
        domains: Set[str],
        hashes: Set[str],
    ):
        """Extract IP, domain, and hash indicators from a single OTX pulse."""
        for indicator in pulse.get("indicators", []):
            itype = indicator.get("type", "")
            value = indicator.get("indicator", "").strip()
            if not value:
                continue
            if itype in ("IPv4", "IPv6"):
                ips.add(value)
            elif itype in ("domain", "hostname", "URL"):
                # For URLs strip the scheme/path — keep just the hostname
                if itype == "URL":
                    try:
                        from urllib.parse import urlparse
                        value = urlparse(value).hostname or value
                    except Exception:
                        pass
                domains.add(value.lower().rstrip("."))
            elif itype in ("FileHash-MD5", "FileHash-SHA256"):
                hashes.add(value.lower())

    # ── Disk cache ─────────────────────────────────────────────────────────────

    def _save_cache_to_disk(self, ips: Set[str], domains: Set[str], hashes: Set[str]):
        try:
            self._cache_file.parent.mkdir(parents=True, exist_ok=True)
            payload = {
                "fetched_at": datetime.now(tz=timezone.utc).isoformat(),
                "ips":        sorted(ips),
                "domains":    sorted(domains),
                "hashes":     sorted(hashes),
            }
            tmp = self._cache_file.with_suffix(".tmp")
            tmp.write_text(json.dumps(payload))
            tmp.replace(self._cache_file)
            logger.debug(f"[threat-intel] IOC cache written to {self._cache_file}")
        except Exception as exc:
            logger.warning(f"[threat-intel] Failed to write IOC cache: {exc}")

    def _load_cache_from_disk(self):
        if not self._cache_file.exists():
            return
        try:
            data    = json.loads(self._cache_file.read_text())
            ips     = set(data.get("ips", []))
            domains = set(data.get("domains", []))
            hashes  = set(data.get("hashes", []))
            with self._lock:
                self._ioc_ips     = ips
                self._ioc_domains = domains
                self._ioc_hashes  = hashes
                self._total_iocs  = len(ips) + len(domains) + len(hashes)
                fetched_at = data.get("fetched_at")
                if fetched_at:
                    self._last_fetch = datetime.fromisoformat(fetched_at)
            logger.info(
                f"[threat-intel] Loaded IOC cache from disk — "
                f"IPs={len(ips)}, domains={len(domains)}, hashes={len(hashes)}, "
                f"fetched_at={data.get('fetched_at', 'unknown')}"
            )
        except Exception as exc:
            logger.warning(f"[threat-intel] Failed to load IOC cache: {exc}")

    def __repr__(self) -> str:
        return (
            f"<ThreatIntelEnricher enabled={self._enabled} "
            f"iocs={self._total_iocs} "
            f"last_fetch={self._last_fetch}>"
        )
