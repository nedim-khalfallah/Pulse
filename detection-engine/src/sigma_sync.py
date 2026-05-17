"""
VetraGuard Detection Engine — Sigma Rule Synchronisation
=========================================================
Periodically fetches detection rules from the SigmaHQ/sigma GitHub repository,
converts them from the Sigma taxonomy to Pulse's YAML rule schema, and inserts
them into PostgreSQL with `review_status = 'pending'`.

A Super Admin must approve each rule via the review queue in the Super Admin
Dashboard before it becomes active in the rule engine.

Sigma → Pulse Field Mapping
----------------------------
Sigma field       → Pulse field
─────────────────────────────────────────────────────────────────
title             → signature_name
id (UUID)         → sigma_id          (used for dedup on re-sync)
level             → severity          (informational→low, medium→medium, high→high, critical→critical)
logsource.category→ category
detection         → rule_definition   (converted to Pulse condition YAML)
tags (attack.*)   → mitre_attack_ids
description       → description
─────────────────────────────────────────────────────────────────

Design notes
------------
* Deduplication: if a rule's sigma_id already exists in the DB, it is skipped.
* Only 'network' and 'process_creation' (windows + linux) rule directories are
  synced by default, controlled by `rule_paths` in config.
* Uses the GitHub Contents API (unauthenticated: 60 req/hr, with GITHUB_TOKEN:
  5000 req/hr).  `max_rules_per_sync` caps the batch size as a safety limit.
* On conversion failures (unsupported Sigma detection grammar), the rule is
  skipped and a WARNING is logged — other rules continue.
* Runs once at engine startup and then every `sync_interval_hours`.
"""

import logging
import os
import re
import threading
import time
from typing import Any, Dict, List, Optional, Tuple

import requests
import yaml

logger = logging.getLogger(__name__)

_GITHUB_API_BASE  = "https://api.github.com"
_RAW_BASE         = "https://raw.githubusercontent.com"
_REQUEST_TIMEOUT  = 15   # seconds

# Sigma level → Pulse severity
_LEVEL_MAP = {
    "informational": "low",
    "low":           "low",
    "medium":        "medium",
    "high":          "high",
    "critical":      "critical",
}

# Default Sigma rule directories to sync (relative to repo root)
_DEFAULT_RULE_PATHS = [
    "rules/windows/process_creation",
    "rules/linux/process_creation",
    "rules/network",
    "rules/web",
]


class SigmaSyncService:
    """
    Fetches Sigma rules from SigmaHQ/sigma and writes pending records to DB.

    Usage
    -----
        service = SigmaSyncService(config, database)
        service.start()   # initial sync + background thread
    """

    def __init__(self, config: dict, database):
        """
        Args:
            config:   The `sigma_sync` block from engine_config.yaml.
            database: The Database instance (database.py) for DB writes.
        """
        self._db = database
        self._enabled = config.get("enabled", False)

        # GitHub auth — prefer env var to avoid committing tokens
        self._github_token: Optional[str] = (
            os.getenv("GITHUB_TOKEN") or config.get("github_token", "")
        ).strip() or None

        self._repo         = config.get("github_repo", "SigmaHQ/sigma")
        self._rule_paths   = config.get("rule_paths", _DEFAULT_RULE_PATHS)
        self._max_rules    = int(config.get("max_rules_per_sync", 50))
        self._interval_s   = float(config.get("sync_interval_hours", 24)) * 3600

        self._thread: Optional[threading.Thread] = None

        if not self._enabled:
            logger.info("[sigma-sync] Sigma sync disabled in config.")
            return

        if not database or not database.conn:
            logger.warning(
                "[sigma-sync] No database connection — Sigma sync disabled."
            )
            self._enabled = False

    # ── Lifecycle ──────────────────────────────────────────────────────────────

    def start(self):
        """Perform an initial sync, then start the background refresh thread."""
        if not self._enabled:
            return

        self._thread = threading.Thread(
            target=self._background_loop, daemon=True, name="sigma-sync"
        )
        self._thread.start()
        logger.info(
            f"[sigma-sync] Background thread started "
            f"(interval={self._interval_s / 3600:.1f}h)"
        )

    # ── Background loop ────────────────────────────────────────────────────────

    def _background_loop(self):
        # Run initial sync in background to unblock main engine startup thread
        try:
            logger.info("[sigma-sync] Starting initial Sigma rule sync in background...")
            self.sync()
        except Exception as exc:
            logger.warning(f"[sigma-sync] Initial background sync error: {exc}")

        while True:
            time.sleep(self._interval_s)
            try:
                self.sync()
            except Exception as exc:
                logger.warning(f"[sigma-sync] Background sync error: {exc}")

    # ── Sync orchestration ────────────────────────────────────────────────────

    def sync(self):
        """
        Fetch Sigma rules from the configured GitHub paths, convert, and insert.
        """
        imported = 0
        skipped  = 0
        errors   = 0

        for rule_path in self._rule_paths:
            if imported >= self._max_rules:
                logger.info(
                    f"[sigma-sync] Reached max_rules_per_sync={self._max_rules} — stopping."
                )
                break
            try:
                files = self._list_yaml_files(rule_path)
            except Exception as exc:
                logger.warning(f"[sigma-sync] Failed to list {rule_path}: {exc}")
                continue

            for file_info in files:
                if imported >= self._max_rules:
                    break
                try:
                    raw_url  = file_info["download_url"]
                    sigma_rule = self._fetch_sigma_rule(raw_url)
                    if sigma_rule is None:
                        skipped += 1
                        continue

                    sigma_id = sigma_rule.get("id", "")
                    if not sigma_id:
                        skipped += 1
                        continue

                    # Dedup: skip if already in DB
                    if self._sigma_id_exists(sigma_id):
                        skipped += 1
                        continue

                    pulse_rule = self._convert_sigma_to_pulse(sigma_rule)
                    if pulse_rule is None:
                        skipped += 1
                        continue

                    self._insert_pending_rule(pulse_rule)
                    imported += 1

                except Exception as exc:
                    logger.debug(
                        f"[sigma-sync] Skipped {file_info.get('name', '?')}: {exc}"
                    )
                    errors += 1

        logger.info(
            f"[sigma-sync] Sync complete — "
            f"imported={imported}, skipped={skipped}, errors={errors}"
        )

    # ── GitHub API helpers ────────────────────────────────────────────────────

    def _headers(self) -> dict:
        h = {"Accept": "application/vnd.github+json"}
        if self._github_token:
            h["Authorization"] = f"Bearer {self._github_token}"
        return h

    def _list_yaml_files(self, path: str) -> List[dict]:
        """Return GitHub Contents API entries for all .yml files in a path."""
        url = f"{_GITHUB_API_BASE}/repos/{self._repo}/contents/{path}"
        resp = requests.get(url, headers=self._headers(), timeout=_REQUEST_TIMEOUT)
        if resp.status_code == 403:
            raise RuntimeError("GitHub rate limit reached — set GITHUB_TOKEN env var.")
        if resp.status_code == 404:
            logger.debug(f"[sigma-sync] Path not found: {path}")
            return []
        resp.raise_for_status()
        return [
            item for item in resp.json()
            if item.get("type") == "file"
            and (item.get("name", "").endswith(".yml")
                 or item.get("name", "").endswith(".yaml"))
        ]

    def _fetch_sigma_rule(self, raw_url: str) -> Optional[dict]:
        """Download and parse a Sigma YAML file. Returns None on failure."""
        resp = requests.get(raw_url, timeout=_REQUEST_TIMEOUT)
        resp.raise_for_status()
        try:
            rule = yaml.safe_load(resp.text)
            if not isinstance(rule, dict):
                return None
            return rule
        except yaml.YAMLError:
            return None

    # ── Conversion ────────────────────────────────────────────────────────────

    def _convert_sigma_to_pulse(self, sigma: dict) -> Optional[dict]:
        """
        Convert a parsed Sigma rule dict to a Pulse detection_signatures row dict.
        Returns None if the rule cannot be meaningfully converted.
        """
        title = sigma.get("title", "").strip()
        if not title:
            return None

        sigma_id    = sigma.get("id", "")
        level       = sigma.get("level", "medium").lower()
        severity    = _LEVEL_MAP.get(level, "medium")
        description = sigma.get("description", "")
        logsource   = sigma.get("logsource", {})
        category    = logsource.get("category") or logsource.get("product") or "generic"

        # Extract MITRE ATT&CK technique IDs from tags
        tags = sigma.get("tags", []) or []
        mitre_ids = [
            t.replace("attack.", "").upper()
            for t in tags
            if t.startswith("attack.t")
        ]

        # Convert the detection block to Pulse condition YAML
        detection = sigma.get("detection", {})
        conditions = self._detection_to_conditions(detection, sigma.get("logsource", {}))

        # Build the full Pulse rule YAML (stored as rule_definition text)
        pulse_rule_yaml = {
            "id": f"SIGMA-{sigma_id[:8].upper()}",
            "name": title,
            "description": description or title,
            "severity": severity,
            "sensor_type": self._infer_sensor_type(logsource),
            "event_type": self._infer_event_type(logsource),
            "conditions": conditions,
            "tags": ["sigma", category.lower()],
            "mitre_attack": {"technique_ids": mitre_ids} if mitre_ids else {},
            "recommended_actions": [
                "Investigate event context",
                "Review associated process or network activity",
            ],
        }

        return {
            "signature_name":    f"[Sigma] {title}"[:255],
            "signature_version": f"sigma-{sigma_id[:8]}",
            "severity":          severity,
            "category":          category[:100],
            "rule_definition":   yaml.dump(pulse_rule_yaml, default_flow_style=False),
            "rule_format":       "yaml",
            "description":       (description or title)[:2000],
            "mitre_attack_ids":  mitre_ids or None,
            "sigma_id":          sigma_id,
            "sigma_source":      f"SigmaHQ/sigma",
            "review_status":     "pending",
            "is_enabled":        False,   # disabled until approved
        }

    def _detection_to_conditions(
        self, detection: dict, logsource: dict
    ) -> List[Dict[str, Any]]:
        """
        Best-effort conversion of a Sigma detection block to Pulse conditions.
        Supports simple keyword/field-value selections.  Complex aggregations
        or near-temporal expressions are simplified to a single placeholder.
        """
        conditions = []

        for key, value in detection.items():
            if key in ("condition", "timeframe", "falsepositives"):
                continue

            if isinstance(value, dict):
                for field, fval in value.items():
                    if field.startswith("|"):
                        continue  # skip modifiers for now
                    if isinstance(fval, list):
                        # Multiple values → 'in' operator
                        conditions.append({
                            "field":    self._map_field(field, logsource),
                            "operator": "in",
                            "value":    fval,
                        })
                    elif isinstance(fval, str):
                        operator = "regex" if "*" in fval or "?" in fval else "contains"
                        if operator == "regex":
                            fval = fval.replace("*", ".*").replace("?", ".")
                        conditions.append({
                            "field":    self._map_field(field, logsource),
                            "operator": operator,
                            "value":    fval,
                        })
            elif isinstance(value, list):
                # Keyword list — try to match against a generic 'details' field
                conditions.append({
                    "field":    "details",
                    "operator": "in",
                    "value":    [str(v) for v in value if isinstance(v, (str, int))],
                })

        # Always return at least one condition so the rule loads
        if not conditions:
            conditions.append({
                "field":    "event_type",
                "operator": "exists",
                "value":    None,
            })

        return conditions

    # Sigma → Pulse field name translations
    _FIELD_MAP: Dict[str, str] = {
        "CommandLine":       "command_line",
        "Image":             "process_name",
        "ParentImage":       "parent_process_name",
        "User":              "user",
        "TargetFilename":    "file_path",
        "DestinationIp":     "dst_ip",
        "DestinationPort":   "dst_port",
        "SourceIp":          "src_ip",
        "SourcePort":        "src_port",
        "QueryName":         "query_name",
        "Details":           "details",
        "EventID":           "event_id",
        "Hostname":          "hostname",
    }

    def _map_field(self, sigma_field: str, logsource: dict) -> str:
        """Translate a Sigma field name to the Pulse event field name."""
        # Strip modifiers (e.g. CommandLine|contains → CommandLine)
        base = sigma_field.split("|")[0]
        return self._FIELD_MAP.get(base, base.lower())

    @staticmethod
    def _infer_sensor_type(logsource: dict) -> str:
        category = (logsource.get("category") or "").lower()
        product  = (logsource.get("product") or "").lower()
        if "network" in category or "proxy" in category or "dns" in category:
            return "network"
        if product in ("zeek", "suricata", "bro"):
            return "network"
        return "host"

    @staticmethod
    def _infer_event_type(logsource: dict) -> str:
        category = (logsource.get("category") or "").lower()
        mapping = {
            "process_creation":       "process_created",
            "process_access":         "process_access",
            "file_event":             "file_created",
            "file_access":            "file_access",
            "network_connection":     "network_connection",
            "dns_query":              "dns_query",
            "image_load":             "image_loaded",
            "driver_load":            "driver_loaded",
            "registry_event":         "registry_modified",
            "registry_add":           "registry_modified",
            "registry_set":           "registry_modified",
            "create_remote_thread":   "remote_thread_created",
        }
        return mapping.get(category, "process_created")

    # ── Database helpers ──────────────────────────────────────────────────────

    def _sigma_id_exists(self, sigma_id: str) -> bool:
        """Return True if a rule with this sigma_id is already in the DB."""
        if not self._db or not self._db.conn:
            return False
        try:
            cur = self._db.conn.cursor()
            cur.execute(
                "SELECT 1 FROM detection_signatures WHERE sigma_id = %s LIMIT 1",
                (sigma_id,)
            )
            result = cur.fetchone()
            cur.close()
            return result is not None
        except Exception as exc:
            logger.debug(f"[sigma-sync] sigma_id lookup error: {exc}")
            return False

    def _insert_pending_rule(self, rule: dict):
        """Insert a converted Sigma rule as a pending detection_signature."""
        if not self._db or not self._db.conn:
            logger.warning("[sigma-sync] No DB connection — cannot insert rule.")
            return

        try:
            cur = self._db.conn.cursor()
            cur.execute(
                """
                INSERT INTO detection_signatures (
                    signature_name, signature_version, severity, category,
                    rule_definition, rule_format, description,
                    mitre_attack_ids, is_enabled,
                    sigma_id, sigma_source, review_status
                ) VALUES (
                    %(signature_name)s, %(signature_version)s,
                    %(severity)s, %(category)s,
                    %(rule_definition)s, %(rule_format)s, %(description)s,
                    %(mitre_attack_ids)s, %(is_enabled)s,
                    %(sigma_id)s, %(sigma_source)s, %(review_status)s
                )
                ON CONFLICT (signature_name) DO NOTHING
                """,
                rule,
            )
            self._db.conn.commit()
            cur.close()
            logger.debug(
                f"[sigma-sync] Inserted pending rule: {rule['signature_name']}"
            )
        except Exception as exc:
            self._db.conn.rollback()
            logger.warning(f"[sigma-sync] Failed to insert rule: {exc}")

    def __repr__(self) -> str:
        return (
            f"<SigmaSyncService enabled={self._enabled} "
            f"repo={self._repo} paths={self._rule_paths}>"
        )
