"""
VetraGuard — ExclusionEnricher
==============================
Background service that auto-populates global client_exclusions from
public hash databases. Implements 4-layer anti-poisoning to prevent
attackers from abusing the auto-whitelist.

Anti-poisoning gates (ALL must pass for VT-sourced exclusions):
  Gate 1: CIRCL NSRL confirmation preferred (published software packages only)
  Gate 2: VT first_submission_date > 90 days ago
  Gate 3: process_signature_valid = true (agent must report this)
  Gate 4: known_distributors in TRUSTED_PUBLISHERS

CIRCL-sourced exclusions pass with Gate 3 + 4 only (NSRL is already curated).
All auto-enriched exclusions start in shadow mode per global_config shadow days.
"""

import json
import logging
import queue
import re
import sqlite3
import threading
import time
from datetime import datetime, timezone, timedelta
from pathlib import Path
from typing import Dict, List, Optional, Set, Tuple
import requests
from psycopg2.extras import Json

logger = logging.getLogger(__name__)

TRUSTED_PUBLISHERS = frozenset({
    "Microsoft Corporation", "Microsoft Windows",
    "Google LLC", "Google Inc.",
    "Mozilla Corporation",
    "Adobe Inc.", "Adobe Systems",
    "Apple Inc.",
    "Slack Technologies",
    "Zoom Video Communications",
    "Cisco Systems",
    "Dropbox Inc.",
    "Spotify AB",
    "JetBrains s.r.o.",
    "Canonical Ltd.",
})

CIRCL_BASE_URL = "https://hashlookup.circl.lu"
VT_BASE_URL = "https://www.virustotal.com/api/v3"
VT_MIN_AGE_DAYS = 90
VT_MIN_HARMLESS = 10


class ExclusionEnricher:
    """Auto-enrichment whitelist lookup service with anti-poisoning gates."""

    def __init__(self, database, config: dict, replay_callback=None):
        """
        Initialize the ExclusionEnricher.

        Args:
            database: Database interface object
            config: Configuration dictionary
            replay_callback: Callback function to replay events on compromise
        """
        self._database = database
        self._config = config
        self._replay_callback = replay_callback

        enricher_cfg = config.get("exclusion_enricher", {})
        self._vt_api_key = enricher_cfg.get("vt_api_key", "")
        self._circl_enabled = enricher_cfg.get("circl_enabled", True)
        self._vt_enabled = enricher_cfg.get("vt_enabled", False)
        
        self._max_queue_size = enricher_cfg.get("max_queue_size", 10000)
        self._revalidate_interval_hours = enricher_cfg.get("revalidate_interval_hours", 6)
        self._cross_client_check_interval_hours = enricher_cfg.get("cross_client_check_interval_hours", 24)

        self._hash_queue: queue.Queue = queue.Queue(maxsize=self._max_queue_size)
        self._seen_hashes: Set[str] = set()

        self._vt_last_request: float = 0.0
        self._vt_lock = threading.Lock()
        self._stop_event = threading.Event()

        # Database and threads
        self._init_sqlite()
        self._load_seen_hashes()

        self._worker_thread: Optional[threading.Thread] = None
        self._revalidate_thread: Optional[threading.Thread] = None
        self._cross_client_thread: Optional[threading.Thread] = None

    def _get_trusted_publishers(self) -> frozenset:
        """Fetch trusted publishers from global config with fallback to hardcoded list."""
        try:
            import json
            config_val = self._database.get_global_config_value("filter_engine.trusted_publishers", None)
            if config_val:
                publishers = json.loads(config_val)
                if isinstance(publishers, list):
                    return frozenset(publishers)
        except Exception as e:
            logger.warning(f"Failed to load trusted publishers from global_config: {e}")
        return TRUSTED_PUBLISHERS

    def _init_sqlite(self):
        """Initialize SQLite database for tracking seen hashes."""
        try:
            db_path = Path("/app/data/enriched_hashes.db")
            db_path.parent.mkdir(parents=True, exist_ok=True)
            conn = sqlite3.connect(str(db_path))
            try:
                with conn:
                    conn.execute(
                        """
                        CREATE TABLE IF NOT EXISTS enriched_hashes (
                            sha256 TEXT PRIMARY KEY,
                            result TEXT,
                            checked_at TEXT,
                            source TEXT
                        )
                        """
                    )
            finally:
                conn.close()
        except Exception as e:
            logger.error(f"Failed to initialize SQLite seen hashes database: {e}")

    def _load_seen_hashes(self):
        """Load already processed hashes from SQLite to prevent repeat lookups."""
        try:
            db_path = Path("/app/data/enriched_hashes.db")
            if not db_path.exists():
                return
            conn = sqlite3.connect(str(db_path))
            try:
                cursor = conn.cursor()
                cursor.execute("SELECT sha256 FROM enriched_hashes")
                rows = cursor.fetchall()
                for r in rows:
                    self._seen_hashes.add(r[0])
                logger.info(f"Loaded {len(self._seen_hashes)} seen hashes from local SQLite DB.")
            finally:
                conn.close()
        except Exception as e:
            logger.error(f"Failed to load seen hashes: {e}")

    def _save_to_sqlite(self, sha256: str, result: str, source: str):
        """Record hash processing status to local SQLite."""
        try:
            db_path = Path("/app/data/enriched_hashes.db")
            conn = sqlite3.connect(str(db_path))
            try:
                with conn:
                    conn.execute(
                        """
                        INSERT OR REPLACE INTO enriched_hashes (sha256, result, checked_at, source)
                        VALUES (?, ?, ?, ?)
                        """,
                        (sha256, result, datetime.now(timezone.utc).isoformat(), source)
                    )
                self._seen_hashes.add(sha256)
            finally:
                conn.close()
        except Exception as e:
            logger.error(f"Failed to record hash status in SQLite: {e}")

    def start(self):
        """Start the background daemon threads."""
        self._stop_event.clear()
        
        self._worker_thread = threading.Thread(target=self._worker, daemon=True)
        self._worker_thread.start()

        self._revalidate_thread = threading.Thread(target=self._revalidate_scheduler_loop, daemon=True)
        self._revalidate_thread.start()

        self._cross_client_thread = threading.Thread(target=self._cross_client_scheduler_loop, daemon=True)
        self._cross_client_thread.start()

        logger.info("ExclusionEnricher background jobs started.")

    def stop(self):
        """Stop background threads."""
        self._stop_event.set()
        logger.info("Stopping ExclusionEnricher background threads...")

    def enqueue_hash(self, sha256: str, process_name: str, publisher: str, signature_valid: bool):
        """
        Enqueue a process hash for lookup and enrichment.
        """
        # Validate sha256 hex string
        if not sha256 or not isinstance(sha256, str) or not re.match(r"^[a-fA-F0-9]{64}$", sha256):
            return

        if sha256 in self._seen_hashes:
            return

        try:
            item = (sha256, process_name, publisher, signature_valid)
            self._hash_queue.put_nowait(item)
            self._seen_hashes.add(sha256)
            logger.debug(f"Enqueued hash for enrichment: {sha256[:10]}... ({process_name})")
        except queue.Full:
            logger.warning("ExclusionEnricher hash queue is full, dropping lookup request.")

    def _worker(self):
        """Drains hash queue and processes lookups."""
        while not self._stop_event.is_set():
            try:
                item = self._hash_queue.get(timeout=5.0)
            except queue.Empty:
                continue

            try:
                sha256, process_name, publisher, signature_valid = item
                self._worker_step(sha256, process_name, publisher, signature_valid)
            except Exception as e:
                logger.error(f"Error in worker step: {e}")
            finally:
                self._hash_queue.task_done()

    def _worker_step(self, sha256: str, process_name: str, publisher: str, signature_valid: bool):
        # Immediately add to seen hashes to avoid redundant requests while processing
        self._seen_hashes.add(sha256)

        # Gate 3: Signature validation (the agent must verify the digital signature)
        if not signature_valid:
            logger.debug(f"Gate 3 failed for {sha256[:10]}...: signature is invalid or unsigned.")
            self._save_to_sqlite(sha256, "failed_gate_3_signature", "none")
            return

        # Gate 4: Trusted publisher check (if signed, must be a known trusted certificate)
        if not publisher or publisher not in self._get_trusted_publishers():
            logger.debug(f"Gate 4 failed for {sha256[:10]}...: untrusted publisher '{publisher}'.")
            self._save_to_sqlite(sha256, "failed_gate_4_publisher", "none")
            return

        # 1. CIRCL Lookup (Preferred NSRL source)
        circl_result = None
        if self._circl_enabled:
            circl_result = self._check_circl(sha256)

        if circl_result:
            is_malicious = circl_result.get("KnownMalicious", False)
            if is_malicious:
                logger.warning(f"CIRCL lookup marked hash {sha256} as malicious. Skipping.")
                self._save_to_sqlite(sha256, "circl_known_malicious", "api_circl")
            else:
                # Safe. Insert as CIRCL exclusion.
                shadow_days = int(self._database.get_global_config_value("filter_engine.shadow_days.api_circl", "7"))
                self._insert_exclusion(
                    sha256=sha256,
                    process_name=process_name,
                    publisher=publisher or "NSRL/CIRCL Database",
                    source="api_circl",
                    shadow_days=shadow_days,
                    auto_approved=True
                )
                self._save_to_sqlite(sha256, "approved_circl", "api_circl")
            return

        # 2. VirusTotal Fallback (Opt-in, rate-limited)
        if self._vt_enabled and self._vt_api_key:
            # Enforce rate limit (max 4 requests per min -> 15 sec delay)
            with self._vt_lock:
                now = time.monotonic()
                elapsed = now - self._vt_last_request
                if elapsed < 15.0:
                    time.sleep(15.0 - elapsed)
                self._vt_last_request = time.monotonic()

            vt_result = self._check_virustotal(sha256)
            if vt_result:
                passes = self._passes_anti_poisoning(vt_result, publisher)
                if passes:
                    # VT-sourced exclusions require Super Admin review (auto_approved = false)
                    shadow_days = int(self._database.get_global_config_value("filter_engine.shadow_days.api_virustotal", "14"))
                    self._insert_exclusion(
                        sha256=sha256,
                        process_name=process_name,
                        publisher=publisher or "VirusTotal Checked",
                        source="api_virustotal",
                        shadow_days=shadow_days,
                        auto_approved=False
                    )
                    self._save_to_sqlite(sha256, "pending_review_vt", "api_virustotal")
                else:
                    self._save_to_sqlite(sha256, "failed_vt_gates", "api_virustotal")
            else:
                self._save_to_sqlite(sha256, "vt_miss", "api_virustotal")
        else:
            self._save_to_sqlite(sha256, "circl_miss_vt_disabled", "none")

    def _check_circl(self, sha256: str) -> Optional[dict]:
        """Query the CIRCL Hash Lookup API."""
        try:
            url = f"{CIRCL_BASE_URL}/lookup/sha256/{sha256}"
            response = requests.get(url, timeout=10)
            if response.status_code == 200:
                # Return parsed JSON containing NSRL fields
                return response.json()
            elif response.status_code == 404:
                return None
            else:
                logger.debug(f"CIRCL HTTP status {response.status_code} for hash {sha256}")
                return None
        except Exception as e:
            logger.warning(f"Error querying CIRCL for hash {sha256}: {e}")
            return None

    def _check_virustotal(self, sha256: str) -> Optional[dict]:
        """Query VirusTotal API v3."""
        try:
            url = f"{VT_BASE_URL}/files/{sha256}"
            headers = {"x-apikey": self._vt_api_key}
            response = requests.get(url, headers=headers, timeout=15)
            
            if response.status_code == 200:
                data = response.json()
                return data.get("data", {}).get("attributes", {})
            elif response.status_code == 404:
                return None
            elif response.status_code == 429:
                logger.warning("VirusTotal API rate limit hit. Sleeping for 60s.")
                time.sleep(60.0)
                return None
            else:
                logger.debug(f"VirusTotal HTTP status {response.status_code} for hash {sha256}")
                return None
        except Exception as e:
            logger.warning(f"Error querying VirusTotal for hash {sha256}: {e}")
            return None

    def _passes_anti_poisoning(self, vt_result: dict, event_publisher) -> bool:
        """
        Verify VirusTotal file report against anti-poisoning gates.
        """
        try:
            if isinstance(event_publisher, dict):
                event_publisher = event_publisher.get("publisher", "")

            # Gate 2: Age check (first submission date must be at least 90 days ago)
            first_sub = vt_result.get("first_submission_date")
            if not first_sub:
                logger.debug("VT result missing first_submission_date. Gate 2 failed.")
                return False
            
            age_days = (time.time() - first_sub) / 86400.0
            if age_days < VT_MIN_AGE_DAYS:
                logger.debug(f"VT file is too new ({age_days:.1f} days < {VT_MIN_AGE_DAYS} days). Gate 2 failed.")
                return False

            # Malicious / Harmless analysis stats checks
            stats = vt_result.get("last_analysis_stats", {})
            malicious = stats.get("malicious", 0)
            harmless = stats.get("harmless", 0)
            
            if malicious >= 1:
                logger.debug(f"VT file detected as malicious by {malicious} engines. Gate failed.")
                return False
                
            total_clean = harmless + stats.get("undetected", 0)
            if total_clean < VT_MIN_HARMLESS:
                logger.debug(f"VT file has insufficient clean/undetected engines ({total_clean} < {VT_MIN_HARMLESS}). Gate failed.")
                return False

            # Gate 4: Trusted publisher check
            sig_info = vt_result.get("signature_info", {})
            vt_publisher = sig_info.get("publisher", "")
            vt_distributors = vt_result.get("known_distributors", [])
            
            # Combine all possible publisher names to check
            publishers_to_check = set()
            if vt_publisher:
                publishers_to_check.add(vt_publisher)
            if event_publisher:
                publishers_to_check.add(event_publisher)
            for dist in vt_distributors:
                if isinstance(dist, str):
                    publishers_to_check.add(dist)
            
            # Check if at least one publisher matches trusted publishers config
            has_trusted = False
            for pub in publishers_to_check:
                if any(trusted.lower() in pub.lower() for trusted in self._get_trusted_publishers()):
                    has_trusted = True
                    break
                    
            if not has_trusted:
                logger.debug(f"No trusted publisher match found in {publishers_to_check}. Gate 4 failed.")
                return False
                
            return True
        except Exception as e:
            logger.error(f"Error checking anti-poisoning gates: {e}")
            return False

    def _insert_exclusion(self, sha256: str, process_name: str, publisher: str, source: str, shadow_days: int, auto_approved: bool = False):
        """Insert a new global exclusion into the database."""
        try:
            conditions = {
                "operator": "equals",
                "field": "process_hash",
                "value": sha256
            }
            
            source_label = "CIRCL" if source == "api_circl" else "VirusTotal"
            name = f"Auto [{source_label}]: {process_name} by {publisher}"
            
            # Safe naive datetime comparison
            now = datetime.now()
            shadow_until = now + timedelta(days=shadow_days) if shadow_days > 0 else None
            
            revalidate_days = 30 if "virustotal" in source else 90
            revalidate_after = now + timedelta(days=revalidate_days)
            
            # In learning mode sensor scenarios, note it in the description
            # (main.py will pass information if necessary, or we query if client has learning sensors)
            description = f"Automatically enriched from {source_label} lookup."
            
            with self._database.connection() as conn:
                with conn.cursor() as cursor:
                    cursor.execute(
                        """
                        INSERT INTO client_exclusions (
                            client_id, name, source, conditions, shadow_until,
                            auto_approved, revalidate_after, is_enabled, description
                        ) VALUES (
                            NULL, %s, %s, %s, %s, %s, %s, true, %s
                        )
                        """,
                        (name, source, Json(conditions), shadow_until, auto_approved, revalidate_after, description)
                    )
                conn.commit()
            logger.info(f"Successfully inserted auto-enriched exclusion: '{name}' (shadow_until={shadow_until}, auto_approved={auto_approved})")
        except Exception as e:
            logger.error(f"Failed to insert auto-enriched exclusion: {e}")

    def _revalidate_scheduler_loop(self):
        """Background loop running re-validation."""
        # Wait 60 seconds before first run to allow DB initialization
        time.sleep(60.0)
        last_run = 0.0
        while not self._stop_event.is_set():
            now = time.monotonic()
            if now - last_run > self._revalidate_interval_hours * 3600:
                try:
                    self._disable_expired_rules()
                    self._archive_stale_rules()
                    if hasattr(self._database, "delete_expired_suppressed_events"):
                        self._database.delete_expired_suppressed_events(90)
                    self._revalidate_due()
                except Exception as e:
                    logger.error(f"Error in revalidation scheduler: {e}")
                last_run = now
            # Small sleeps to stay responsive to shutdown
            time.sleep(10.0)

    def _cross_client_scheduler_loop(self):
        """Background loop running cross-client promotion check."""
        # Wait 120 seconds before first run
        time.sleep(120.0)
        last_run = 0.0
        while not self._stop_event.is_set():
            now = time.monotonic()
            if now - last_run > self._cross_client_check_interval_hours * 3600:
                try:
                    self._cross_client_promote()
                except Exception as e:
                    logger.error(f"Error in cross-client promotion scheduler: {e}")
                last_run = now
            time.sleep(10.0)

    def _revalidate_due(self):
        """Re-validate auto-enriched exclusions that are due for recheck."""
        logger.info("Starting scheduled exclusion re-validation job...")
        try:
            with self._database.connection() as conn:
                with conn.cursor() as cursor:
                    cursor.execute(
                        """
                        SELECT id, name, conditions, source
                        FROM client_exclusions
                        WHERE revalidate_after <= NOW()
                          AND is_enabled = true
                          AND source IN ('api_circl', 'api_virustotal')
                        """
                    )
                    due_rows = cursor.fetchall()
                    conn.commit()
            
            for row_id, name, conditions, source in due_rows:
                sha256 = None
                if isinstance(conditions, dict) and conditions.get("field") == "process_hash":
                    sha256 = conditions.get("value")
                
                if not sha256:
                    continue
                
                logger.info(f"Re-validating exclusion {row_id} ('{name}') for hash {sha256}...")
                
                success = False
                if source == "api_circl":
                    circl_result = self._check_circl(sha256)
                    if not circl_result or circl_result.get("KnownMalicious", False):
                        logger.warning(f"Re-validation failed for CIRCL exclusion {row_id} (hash {sha256}). Disabling.")
                        self._disable_exclusion(row_id, "CIRCL re-validation failed or hash removed from NSRL.")
                    else:
                        success = True
                
                elif source == "api_virustotal":
                    vt_result = self._check_virustotal(sha256)
                    if vt_result:
                        stats = vt_result.get("last_analysis_stats", {})
                        malicious = stats.get("malicious", 0)
                        if malicious >= 1:
                            logger.warning(
                                f"Re-validation failed for VT exclusion {row_id} (hash {sha256}). "
                                f"VT reports {malicious} malicious detections! Disabling and triggering alert/replay."
                            )
                            self._disable_exclusion(row_id, f"VT re-validation failed. Malicious detections: {malicious}")
                            
                            # Fire critical system alert
                            alert_title = "Compromised Hash Detected in Previously Whitelisted Exclusion"
                            alert_desc = (
                                f"Exclusion '{name}' (ID: {row_id}, hash: {sha256}) was disabled because "
                                f"VirusTotal re-validation reported {malicious} malicious engines detecting it. "
                                f"This indicates a potential whitelisting of malware or a poisoned hash."
                            )
                            self._fire_system_alert(
                                title=alert_title,
                                description=alert_desc,
                                context={
                                    "exclusion_id": row_id,
                                    "exclusion_name": name,
                                    "sha256": sha256,
                                    "vt_malicious_count": malicious,
                                    "timestamp": datetime.now(timezone.utc).isoformat()
                                }
                            )
                            
                            # Trigger event replay
                            self._replay_compromised_events(row_id)
                        else:
                            success = True
                            self._clear_api_miss_notes(row_id)
                    else:
                        self._handle_vt_api_miss(row_id, name, sha256)
                
                if success:
                    # Update revalidate_after timestamp (if still enabled)
                    revalidate_days = 30 if source == "api_virustotal" else 90
                    with self._database.connection() as conn:
                        with conn.cursor() as cursor:
                            cursor.execute(
                                """
                                UPDATE client_exclusions
                                SET revalidate_after = NOW() + INTERVAL '%s days',
                                    last_reviewed_at = NOW()
                                WHERE id = %s AND is_enabled = true
                                """,
                                (revalidate_days, row_id)
                            )
                        conn.commit()
                    
        except Exception as e:
            logger.error(f"Error executing re-validation: {e}")

    def _disable_exclusion(self, exclusion_id: int, notes: str):
        """Disable a compromised exclusion in the database."""
        try:
            with self._database.connection() as conn:
                with conn.cursor() as cursor:
                    cursor.execute(
                        """
                        UPDATE client_exclusions
                        SET is_enabled = false,
                            review_notes = COALESCE(review_notes || E'\n' || %s, %s),
                            updated_at = NOW()
                        WHERE id = %s
                        """,
                        (notes, notes, exclusion_id)
                    )
                conn.commit()
            logger.info(f"Disabled exclusion ID {exclusion_id}.")
        except Exception as e:
            logger.error(f"Failed to disable exclusion {exclusion_id}: {e}")

    def _handle_vt_api_miss(self, row_id: int, name: str, sha256: str):
        """Handle VirusTotal API miss with a 3-strike policy using review_notes."""
        try:
            with self._database.connection() as conn:
                with conn.cursor() as cursor:
                    cursor.execute(
                        "SELECT review_notes FROM client_exclusions WHERE id = %s",
                        (row_id,)
                    )
                    row = cursor.fetchone()
                    notes = row[0] if row and row[0] else ""
            
            # Check for current API miss state in notes
            if "API miss (1/3)" in notes:
                new_notes = notes.replace("API miss (1/3)", "API miss (2/3)")
                with self._database.connection() as conn:
                    with conn.cursor() as cursor:
                        cursor.execute(
                            """
                            UPDATE client_exclusions
                            SET review_notes = %s,
                                revalidate_after = NOW() + INTERVAL '1 day',
                                updated_at = NOW()
                            WHERE id = %s
                            """,
                            (new_notes, row_id)
                        )
                        conn.commit()
                logger.warning(f"VT API miss (2/3) for exclusion {row_id} ('{name}'). Scheduled retry in 24h.")
            elif "API miss (2/3)" in notes:
                new_notes = notes.replace("API miss (2/3)", "API miss (3/3). Disabled due to 3 consecutive API misses.")
                self._disable_exclusion(row_id, new_notes)
                # Fire warning alert
                alert_title = "Exclusion Disabled: VirusTotal Re-validation API Misses"
                alert_desc = (
                    f"Exclusion '{name}' (ID: {row_id}, hash: {sha256}) was disabled because "
                    f"VirusTotal re-validation failed with 3 consecutive API misses (network error or rate limiting)."
                )
                self._fire_system_alert(
                    title=alert_title,
                    description=alert_desc,
                    context={
                        "exclusion_id": row_id,
                        "exclusion_name": name,
                        "sha256": sha256,
                        "reason": "3 consecutive API misses",
                        "timestamp": datetime.now(timezone.utc).isoformat()
                    }
                )
                self._replay_compromised_events(row_id)
            else:
                prefix = "\n" if notes else ""
                new_notes = notes + prefix + "[VT Re-validation] API miss (1/3)."
                with self._database.connection() as conn:
                    with conn.cursor() as cursor:
                        cursor.execute(
                            """
                            UPDATE client_exclusions
                            SET review_notes = %s,
                                revalidate_after = NOW() + INTERVAL '1 day',
                                updated_at = NOW()
                            WHERE id = %s
                            """,
                            (new_notes, row_id)
                        )
                        conn.commit()
                logger.warning(f"VT API miss (1/3) for exclusion {row_id} ('{name}'). Scheduled retry in 24h.")
        except Exception as e:
            logger.error(f"Error handling VT API miss for exclusion {row_id}: {e}")

    def _clear_api_miss_notes(self, row_id: int):
        """Clear any VT API miss entries from review_notes upon successful validation."""
        try:
            with self._database.connection() as conn:
                with conn.cursor() as cursor:
                    cursor.execute(
                        "SELECT review_notes FROM client_exclusions WHERE id = %s",
                        (row_id,)
                    )
                    row = cursor.fetchone()
                    notes = row[0] if row and row[0] else ""
                    if notes:
                        lines = notes.split("\n")
                        filtered_lines = [l for l in lines if "[VT Re-validation] API miss" not in l and "API miss (" not in l]
                        new_notes = "\n".join(filtered_lines).strip()
                        if new_notes != notes:
                            cursor.execute(
                                "UPDATE client_exclusions SET review_notes = %s WHERE id = %s",
                                (new_notes if new_notes else None, row_id)
                            )
                            conn.commit()
        except Exception as e:
            logger.error(f"Error clearing API miss notes for exclusion {row_id}: {e}")

    def _disable_expired_rules(self):
        """Disable expired exclusions in the database."""
        try:
            with self._database.connection() as conn:
                with conn.cursor() as cursor:
                    # Query expired rules first to log them
                    cursor.execute(
                        """
                        SELECT id, name
                        FROM client_exclusions
                        WHERE expires_at < NOW()
                          AND is_enabled = true
                        """
                    )
                    expired = cursor.fetchall()
                    if expired:
                        for row_id, name in expired:
                            logger.info(f"Auto-archiving expired exclusion ID {row_id} ('{name}')")
                        
                        cursor.execute(
                            """
                            UPDATE client_exclusions
                            SET is_enabled = false,
                                review_notes = COALESCE(review_notes || E'\n' || 'Disabled: rule expired.', 'Disabled: rule expired.'),
                                updated_at = NOW()
                            WHERE expires_at < NOW()
                              AND is_enabled = true
                            """
                        )
                    conn.commit()
        except Exception as e:
            logger.error(f"Error disabling expired exclusions: {e}")

    def _archive_stale_rules(self):
        """Disable stale exclusions that have not been matched for a configurable period."""
        try:
            days_str = self._database.get_global_config_value("filter_engine.stale_rule_days", "90")
            try:
                days = int(days_str)
            except (ValueError, TypeError):
                days = 90

            with self._database.connection() as conn:
                with conn.cursor() as cursor:
                    # Query first to log
                    cursor.execute(
                        """
                        SELECT id, name
                        FROM client_exclusions
                        WHERE is_enabled = true
                          AND source != 'manual'
                          AND (last_hit_at < NOW() - INTERVAL '%s days'
                               OR (last_hit_at IS NULL AND created_at < NOW() - INTERVAL '%s days'))
                        """,
                        (days, days)
                    )
                    stale = cursor.fetchall()
                    if stale:
                        for row_id, name in stale:
                            logger.info(f"Auto-archiving stale exclusion ID {row_id} ('{name}') due to no hits for {days} days")
                        
                        cursor.execute(
                            """
                            UPDATE client_exclusions
                            SET is_enabled = false,
                                review_notes = COALESCE(review_notes || E'\n' || 'Auto-archived: no hits for ' || %s || ' days.', 'Auto-archived: no hits for ' || %s || ' days.'),
                                updated_at = NOW()
                            WHERE is_enabled = true
                              AND source != 'manual'
                              AND (last_hit_at < NOW() - INTERVAL '%s days'
                                   OR (last_hit_at IS NULL AND created_at < NOW() - INTERVAL '%s days'))
                            """,
                            (str(days), str(days), days, days)
                        )
                    conn.commit()
        except Exception as e:
            logger.error(f"Error executing stale rules archiving: {e}")

    def _fire_system_alert(self, title: str, description: str, context: dict):
        """Create a superadmin critical system alert."""
        try:
            with self._database.connection() as conn:
                with conn.cursor() as cursor:
                    cursor.execute(
                        """
                        INSERT INTO alerts (
                            client_id, sensor_id, severity, current_state,
                            title, description, context, detected_at
                        ) VALUES (
                            NULL, NULL, 'critical', 'new', %s, %s, %s, NOW()
                        )
                        """,
                        (title, description, Json(context))
                    )
                conn.commit()
            logger.info(f"Fired critical system alert: '{title}'")
        except Exception as e:
            logger.error(f"Failed to fire system alert: {e}")

    def _replay_compromised_events(self, exclusion_id: int):
        """Query suppressed_events table and replay matching events."""
        if not self._replay_callback:
            logger.warning("No replay callback registered. Skipping event replay.")
            return

        logger.info(f"Replaying suppressed events for compromised exclusion ID {exclusion_id}...")
        
        replayed_count = 0
        try:
            entries = self._database.get_suppressed_events_for_exclusion(exclusion_id)
            for entry in entries:
                try:
                    self._replay_telemetry_event(entry)
                    replayed_count += 1
                except Exception as replay_err:
                    logger.debug(f"Failed to replay event entry: {replay_err}")
            logger.info(f"Completed replay loop. Triggered replay for {replayed_count} events.")
        except Exception as e:
            logger.error(f"Failed to fetch and replay suppressed events: {e}")

    def _replay_telemetry_event(self, audit_entry: dict):
        """Query the full telemetry event payload from database and replay it."""
        try:
            sensor_id = audit_entry.get("sensor_id")
            event_type = audit_entry.get("event_type")
            process_name = audit_entry.get("process_name")
            
            with self._database.connection() as conn:
                with conn.cursor() as cursor:
                    # Get internal database sensor_id
                    cursor.execute("SELECT id FROM sensors WHERE serial_number = %s OR hostname = %s", (sensor_id, sensor_id))
                    row = cursor.fetchone()
                    if not row:
                        return
                    db_sensor_id = row[0]
                    
                    # Fetch matching event
                    cursor.execute(
                        """
                        SELECT payload, event_timestamp
                        FROM telemetry_events
                        WHERE sensor_id = %s
                          AND event_type = %s
                          AND (payload->>'process_name' = %s OR payload->>'process_path' LIKE %s)
                        ORDER BY event_timestamp DESC
                        LIMIT 10
                        """,
                        (db_sensor_id, event_type, process_name, f"%{process_name}%")
                    )
                    event_rows = cursor.fetchall()
                    conn.commit()
            
            for payload, timestamp in event_rows:
                event = payload.copy()
                event["sensor_id"] = sensor_id
                event["event_type"] = event_type
                if timestamp:
                    # Convert psycopg2 parsed datetime to ISO string
                    event["timestamp"] = timestamp.isoformat() if hasattr(timestamp, "isoformat") else str(timestamp)
                
                # Send to main replay callback
                self._replay_callback(event)
                
        except Exception as e:
            logger.error(f"Failed to fetch and replay telemetry event: {e}")

    def _cross_client_promote(self):
        """Promote manual client-specific rules to global candidates if they meet the threshold."""
        logger.info("Checking for cross-client promotion candidates...")
        try:
            threshold_str = self._database.get_global_config_value("filter_engine.cross_client_threshold", "5")
            threshold = int(threshold_str)
            
            with self._database.connection() as conn:
                with conn.cursor() as cursor:
                    cursor.execute(
                        """
                        SELECT conditions, COUNT(DISTINCT client_id) as client_count
                        FROM client_exclusions
                        WHERE source = 'manual'
                          AND client_id IS NOT NULL
                          AND is_enabled = true
                        GROUP BY conditions
                        HAVING COUNT(DISTINCT client_id) >= %s
                        """,
                        (threshold,)
                    )
                    candidates = cursor.fetchall()
                    conn.commit()
            
            for conditions, client_count in candidates:
                # Check if it already exists globally
                with self._database.connection() as conn:
                    with conn.cursor() as cursor:
                        cursor.execute(
                            "SELECT id, name FROM client_exclusions WHERE client_id IS NULL AND conditions = %s LIMIT 1",
                            (Json(conditions),)
                        )
                        exists = cursor.fetchone()
                        conn.commit()
                
                if not exists:
                    pname = "unknown"
                    if isinstance(conditions, dict):
                        if conditions.get("field") == "process_name":
                            pname = conditions.get("value")
                        elif conditions.get("operator") in ("and", "or"):
                            for sub in conditions.get("conditions", []):
                                if sub.get("field") == "process_name":
                                    pname = sub.get("value")
                                    break
                    
                    name = f"Cross-Client Promotion Candidate: {pname}"
                    description = f"Automatically promoted candidate from {client_count} client manual exclusions."
                    
                    with self._database.connection() as conn:
                        with conn.cursor() as cursor:
                            cursor.execute(
                                """
                                INSERT INTO client_exclusions (
                                    client_id, name, source, conditions, shadow_until,
                                    auto_approved, is_enabled, description
                                ) VALUES (
                                    NULL, %s, 'cross_client', %s, NULL,
                                    false, false, %s
                                )
                                """,
                                (name, Json(conditions), description)
                            )
                        conn.commit()
                    logger.info(f"Inserted cross-client promotion candidate '{name}' from {client_count} client matches.")
        except Exception as e:
            logger.error(f"Error checking cross-client promotions: {e}")
