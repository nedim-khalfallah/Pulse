"""
VetraGuard — FilterEngine
=========================
Pre-detection filter that drops known-benign events before they reach
the rule engine or ML detector. Reads exclusions from the database with
a 60-second per-client TTL cache. Persists cache to disk for warm startup.

Safety properties:
- LOLBAS processes can never be excluded by a single-field condition
- Fails open (passes events through) if DB is unreachable and cache is stale
- Respects shadow_until: matching events are tagged but NOT dropped during shadow
- Respects global kill switch: auto-enriched rules skipped when disabled
"""

import fnmatch
import json
import logging
import re
import threading
import time
from datetime import datetime, timezone
from pathlib import Path
from typing import Dict, List, Optional, Set, Tuple

logger = logging.getLogger(__name__)

NEVER_EXCLUDE_PROCESSES = frozenset({
    # LOLBas — must always have >=2 conditions to be excluded
    "powershell.exe", "pwsh.exe", "cmd.exe",
    "wscript.exe", "cscript.exe", "mshta.exe",
    "rundll32.exe", "regsvr32.exe",
    "certutil.exe", "bitsadmin.exe",
    "msiexec.exe", "wmic.exe",
    "schtasks.exe", "at.exe",
    "net.exe", "net1.exe", "sc.exe",
    "reg.exe", "bcdedit.exe",
    "vssadmin.exe", "nltest.exe",
})

CACHE_TTL_SECONDS = 60
CACHE_MAX_AGE_FAIL = 300   # fail-open if cache is older than 5 min during DB outage
BATCH_HIT_FLUSH_SEC = 60    # flush hit_count increments to DB every 60 s


class DateTimeEncoder(json.JSONEncoder):
    """JSON Encoder that handles datetime objects by converting them to ISO strings."""
    def default(self, obj):
        if isinstance(obj, datetime):
            return obj.isoformat()
        return super().default(obj)


def datetime_parser(dct: dict) -> dict:
    """JSON object hook to parse shadow_until ISO strings back to datetime objects."""
    for k, v in dct.items():
        if k == "shadow_until" and isinstance(v, str):
            try:
                # Handle ISO format parsing
                dct[k] = datetime.fromisoformat(v)
            except Exception:
                pass
    return dct


class FilterEngine:
    """Pre-detection telemetry event filter."""

    def __init__(self, database):
        """
        Initialize the FilterEngine.

        Args:
            database: Database interface object
        """
        self._database = database
        self._cache: Dict[Optional[int], List[dict]] = {}  # client_id -> list of exclusions
        self._cache_timestamps: Dict[Optional[int], float] = {}  # client_id -> time.monotonic()
        self._hit_buffer: Dict[int, int] = {}  # exclusion_id -> hit count delta
        self._lock = threading.RLock()
        self._disk_cache_path = Path("/app/data/filter_cache.json")
        self._enriched_enabled = True

        self._stop_event = threading.Event()
        self._flush_thread = threading.Thread(target=self._flush_hit_counts, daemon=True)
        self._flush_thread.start()

    def warm_from_disk(self):
        """Warm up the cache from disk at startup."""
        try:
            if not self._disk_cache_path.exists():
                logger.debug(f"No disk cache found at {self._disk_cache_path}")
                return

            with open(self._disk_cache_path, "r") as f:
                data = json.load(f, object_hook=datetime_parser)

            with self._lock:
                for key, excls in data.items():
                    cid = None if key == "null" else int(key)
                    
                    # Pre-compile regex patterns for warmed cache
                    for excl in excls:
                        self._precompile_regex(excl.get("conditions", {}))
                    
                    self._cache[cid] = excls
                    # Set timestamp to near-stale so it fallback-reads but refreshes quickly
                    self._cache_timestamps[cid] = time.monotonic() - CACHE_TTL_SECONDS + 10

            logger.info(f"Successfully warmed FilterEngine cache from disk ({len(data)} clients)")
        except Exception as e:
            logger.warning(f"Failed to load disk cache: {e}")

    def _save_cache_to_disk(self):
        """Save the current cache state to disk."""
        try:
            self._disk_cache_path.parent.mkdir(parents=True, exist_ok=True)
            
            serializable_cache = {}
            with self._lock:
                for cid, excls in self._cache.items():
                    key = "null" if cid is None else str(cid)
                    serializable_cache[key] = excls
            
            with open(self._disk_cache_path, "w") as f:
                json.dump(serializable_cache, f, cls=DateTimeEncoder, indent=2)
        except Exception as e:
            logger.warning(f"Failed to persist filter cache to disk: {e}")

    def _refresh_if_stale(self, client_id: Optional[int]):
        """Refresh exclusions from DB if TTL has expired, under lock."""
        now = time.monotonic()
        if now - self._cache_timestamps.get(client_id, 0.0) > CACHE_TTL_SECONDS:
            with self._lock:
                # Double-checked lock pattern
                if now - self._cache_timestamps.get(client_id, 0.0) > CACHE_TTL_SECONDS:
                    # Query DB for exclusions
                    exclusions = self._database.get_client_exclusions(client_id)
                    
                    # Refresh global config kill switch
                    enriched_enabled_val = self._database.get_global_config_value(
                        "filter_engine.auto_enriched_enabled", "true"
                    )
                    self._enriched_enabled = (enriched_enabled_val.lower() == "true")

                    # Precompile regexes
                    for excl in exclusions:
                        self._precompile_regex(excl.get("conditions", {}))

                    self._cache[client_id] = exclusions
                    self._cache_timestamps[client_id] = now
                    
                    # Persist changes
                    self._save_cache_to_disk()

    def _precompile_regex(self, cond: dict):
        """Recursively scan conditions to precompile regex operators."""
        if not isinstance(cond, dict):
            return
        group_op = cond.get("operator") or cond.get("group_operator")
        if group_op and isinstance(group_op, str) and group_op.lower() in ("and", "or", "not"):
            sub_conds = cond.get("conditions", [])
            if isinstance(sub_conds, list):
                for sub in sub_conds:
                    self._precompile_regex(sub)
        else:
            operator = cond.get("operator")
            value = cond.get("value")
            if operator == "regex" and isinstance(value, str):
                try:
                    cond["_compiled_pattern"] = re.compile(value, re.IGNORECASE)
                except re.error as e:
                    logger.error(f"Failed to precompile regex '{value}': {e}")

    def _auto_enriched_enabled(self) -> bool:
        """Check if auto-enriched exclusions are enabled."""
        return self._enriched_enabled

    def _get_condition_fields(self, cond: dict, fields_set: Set[str]) -> None:
        """Recursively collect all fields referenced in the conditions."""
        if not isinstance(cond, dict):
            return
        
        group_op = cond.get("operator") or cond.get("group_operator")
        if group_op and isinstance(group_op, str) and group_op.lower() in ("and", "or", "not"):
            sub_conds = cond.get("conditions", [])
            if isinstance(sub_conds, list):
                for sub in sub_conds:
                    self._get_condition_fields(sub, fields_set)
        else:
            field = cond.get("field")
            if field:
                fields_set.add(field)

    def _get_never_exclude_processes(self) -> frozenset:
        """Fetch never-exclude (LOLBAS) processes from global config with fallback to hardcoded list."""
        try:
            config_val = self._database.get_global_config_value("filter_engine.lolbas_processes", None)
            if config_val:
                import json
                processes = json.loads(config_val)
                if isinstance(processes, list):
                    return frozenset(processes)
        except Exception as e:
            logger.warning(f"Failed to load LOLBAS processes from global_config: {e}")
        return NEVER_EXCLUDE_PROCESSES

    def _lolbas_guard(self, exclusion: dict, event: dict) -> bool:
        """
        Enforce LOLBAS rule: processes in NEVER_EXCLUDE_PROCESSES cannot
        be excluded by a single-field condition (requires at least 2 distinct fields).
        """
        process_name = str(event.get("process_name") or "").lower()
        never_exclude = self._get_never_exclude_processes()
        if process_name not in never_exclude:
            return True

        fields_set: Set[str] = set()
        self._get_condition_fields(exclusion.get("conditions", {}), fields_set)
        
        if len(fields_set) < 2:
            logger.warning(
                f"LOLBAS guard blocked exclusion {exclusion.get('id')} ('{exclusion.get('name')}') "
                f"for process '{process_name}' due to referencing only {len(fields_set)} unique fields."
            )
            return False
        
        return True

    def _evaluate_conditions(self, event: dict, cond: dict) -> bool:
        """
        Recursively evaluate condition group or leaf condition against event.
        """
        if not isinstance(cond, dict):
            return False

        # Support group operator
        group_op = cond.get("operator") or cond.get("group_operator")
        if group_op and isinstance(group_op, str) and group_op.lower() in ("and", "or", "not"):
            op = group_op.lower()
            sub_conds = cond.get("conditions", [])
            if not isinstance(sub_conds, list):
                return False
            if op == "and":
                if not sub_conds:
                    return False
                return all(self._evaluate_conditions(event, c) for c in sub_conds)
            elif op == "or":
                if not sub_conds:
                    return False
                return any(self._evaluate_conditions(event, c) for c in sub_conds)
            elif op == "not":
                if not sub_conds:
                    return True
                if len(sub_conds) == 1:
                    return not self._evaluate_conditions(event, sub_conds[0])
                return not all(self._evaluate_conditions(event, c) for c in sub_conds)

        # Single leaf condition
        field = cond.get("field")
        operator = cond.get("operator")
        value = cond.get("value")

        if not field or not operator:
            return False

        # Extract value from event, supporting aliases for standard fields if needed
        # (e.g. command_line vs cmdline, source_ip vs src_ip)
        event_value = event.get(field)
        if event_value is None:
            if field == "command_line":
                event_value = event.get("cmdline")
            elif field == "cmdline":
                event_value = event.get("command_line")
            elif field == "src_ip":
                event_value = event.get("source_ip")
            elif field == "source_ip":
                event_value = event.get("src_ip")
            elif field == "dst_ip":
                event_value = event.get("destination_ip")
            elif field == "destination_ip":
                event_value = event.get("dst_ip")
        if event_value is None and isinstance(event.get("raw_event"), dict):
            raw = event["raw_event"]
            event_value = raw.get(field)
            if event_value is None:
                if field == "command_line":
                    event_value = raw.get("cmdline") or raw.get("CommandLine")
                elif field == "cmdline":
                    event_value = raw.get("command_line") or raw.get("CommandLine")
                elif field == "src_ip":
                    event_value = raw.get("source_ip")
                elif field == "source_ip":
                    event_value = raw.get("src_ip")
                elif field == "dst_ip":
                    event_value = raw.get("destination_ip")
                elif field == "destination_ip":
                    event_value = raw.get("dst_ip")

        # Operator: exists
        operator = operator.lower()
        if operator == "exists":
            return event_value is not None

        # Check if comparison can be numeric
        is_num = False
        if event_value is not None and value is not None:
            if not isinstance(event_value, bool) and not isinstance(value, bool):
                try:
                    ev_float = float(event_value)
                    val_float = float(value)
                    is_num = True
                except (ValueError, TypeError):
                    pass

        # Operator: equals
        if operator in ("equals", "=="):
            if is_num:
                return ev_float == val_float
            if event_value is None or value is None:
                return event_value == value
            return str(event_value).lower() == str(value).lower()

        # Operator: not_equals
        if operator in ("not_equals", "!="):
            if is_num:
                return ev_float != val_float
            if event_value is None or value is None:
                return event_value != value
            return str(event_value).lower() != str(value).lower()

        # Operator: contains
        if operator == "contains":
            if isinstance(event_value, str) and isinstance(value, str):
                return value.lower() in event_value.lower()
            return False

        # Operator: not_contains
        if operator == "not_contains":
            if isinstance(event_value, str) and isinstance(value, str):
                return value.lower() not in event_value.lower()
            return True

        # Operator: starts_with
        if operator == "starts_with":
            if isinstance(event_value, str) and isinstance(value, str):
                return event_value.lower().startswith(value.lower())
            return False

        # Operator: ends_with
        if operator == "ends_with":
            if isinstance(event_value, str) and isinstance(value, str):
                return event_value.lower().endswith(value.lower())
            return False

        # Operator: wildcard
        if operator == "wildcard":
            if event_value is not None and value is not None:
                return fnmatch.fnmatchcase(str(event_value).lower(), str(value).lower())
            return False

        # Operator: regex
        if operator == "regex":
            if isinstance(event_value, str) and isinstance(value, str):
                compiled = cond.get("_compiled_pattern")
                if compiled:
                    return compiled.search(event_value) is not None
                try:
                    pattern = re.compile(value, re.IGNORECASE)
                    cond["_compiled_pattern"] = pattern
                    return pattern.search(event_value) is not None
                except re.error:
                    return False
            return False

        # Operator: in
        if operator in ("in", "in_list"):
            if isinstance(value, list):
                return event_value in value or str(event_value).lower() in [str(v).lower() for v in value]
            return False

        # Numeric inequalities
        if operator in (">", "gt"):
            try:
                return float(event_value) > float(value)
            except (TypeError, ValueError):
                return False

        if operator in ("<", "lt"):
            try:
                return float(event_value) < float(value)
            except (TypeError, ValueError):
                return False

        logger.warning(f"Unknown condition operator: {operator}")
        return False

    def should_filter(self, event: dict, client_id: Optional[int]) -> Tuple[bool, Optional[str], bool]:
        """
        Evaluate if an event matches any active exclusion filter.

        Args:
            event: The telemetry event payload dictionary
            client_id: Client ID associated with the sensor reporting the event

        Returns:
            Tuple of (drop_event, exclusion_name, in_shadow_mode)
        """
        now = time.monotonic()
        try:
            self._refresh_if_stale(client_id)
        except Exception as e:
            # Circuit breaker check: try to fall back to cached exclusions if fresh enough
            cache_ts = self._cache_timestamps.get(client_id, 0.0)
            if client_id in self._cache and (now - cache_ts) < CACHE_MAX_AGE_FAIL:
                logger.warning(
                    f"DB connection failed while refreshing exclusions for client_id {client_id}. "
                    f"Using cached exclusions (age: {now - cache_ts:.1f}s). Error: {e}"
                )
            else:
                logger.error(
                    f"DB connection failed and cache is stale or missing for client_id {client_id}. "
                    f"Failing open (passing event through). Error: {e}"
                )
                return (False, None, False)

        if client_id is not None:
            # self._cache[client_id] already contains both global and client-specific exclusions
            # from the database query (client_id = %s OR client_id IS NULL).
            merged_exclusions = self._cache.get(client_id, [])
        else:
            merged_exclusions = self._cache.get(None, [])

        enriched_enabled = self._enriched_enabled

        for excl in merged_exclusions:
            # Check if expired
            expires_at = excl.get("expires_at")
            if expires_at:
                if isinstance(expires_at, str):
                    try:
                        expires_at = datetime.fromisoformat(expires_at)
                    except Exception:
                        expires_at = None
                if expires_at:
                    now_tz = datetime.now(timezone.utc) if expires_at.tzinfo is not None else datetime.now()
                    if expires_at < now_tz:
                        continue

            # Check client_id scope limiter if specified
            excl_client_id = excl.get("client_id")
            if excl_client_id is not None and client_id is not None:
                try:
                    if int(excl_client_id) != int(client_id):
                        continue
                except (ValueError, TypeError):
                    if str(excl_client_id) != str(client_id):
                        continue

            # Check sensor_id scope limiter if specified
            excl_sensor_id = excl.get("sensor_id")
            if excl_sensor_id is not None:
                event_sensor_id = event.get("sensor_id")
                if event_sensor_id is None:
                    continue
                # Resolve serial number to database integer ID
                event_sensor_db_id = event_sensor_id
                if self._database and isinstance(event_sensor_id, str):
                    db_id, _, _, _ = self._database._get_sensor_info(event_sensor_id)
                    if db_id is not None:
                        event_sensor_db_id = db_id
                try:
                    if int(event_sensor_db_id) != int(excl_sensor_id):
                        continue
                except (ValueError, TypeError):
                    if str(event_sensor_db_id) != str(excl_sensor_id):
                        continue

            # Skip if auto-enriched and global kill switch is OFF
            source = excl.get("source")
            if not enriched_enabled and source in ("api_circl", "api_virustotal", "api_malwarebazaar"):
                continue

            # Check rule_id scope limiter if specified
            excl_rule_id = excl.get("rule_id")
            if excl_rule_id:
                event_rule_id = event.get("rule_id") or event.get("signature_id")
                if not event_rule_id or str(event_rule_id).lower() != str(excl_rule_id).lower():
                    continue

            # Check ml_class scope limiter if specified
            excl_ml_class = excl.get("ml_class")
            if excl_ml_class:
                event_ml_class = event.get("ml_class") or event.get("class")
                if not event_ml_class or str(event_ml_class).lower() != str(excl_ml_class).lower():
                    continue

            # Apply LOLBAS Guard
            if not self._lolbas_guard(excl, event):
                continue

            # Evaluate Conditions
            if self._evaluate_conditions(event, excl.get("conditions", {})):
                shadow_until = excl.get("shadow_until")
                is_shadow = False
                
                if shadow_until:
                    if isinstance(shadow_until, str):
                        try:
                            shadow_until = datetime.fromisoformat(shadow_until)
                        except Exception:
                            logger.error(f"Failed to parse shadow_until timestamp '{shadow_until}'")
                            shadow_until = None
                    
                    if shadow_until:
                        if shadow_until.tzinfo is not None:
                            is_shadow = shadow_until > datetime.now(timezone.utc)
                        else:
                            is_shadow = shadow_until > datetime.now()

                name = excl.get("name")
                excl_id = excl.get("id")

                if is_shadow:
                    event["_shadow_filter_expires"] = excl.get("shadow_until")
                    return (False, name, True)
                else:
                    # Enforced drop. Buffer the hit count.
                    if excl_id is not None:
                        with self._lock:
                            self._hit_buffer[excl_id] = self._hit_buffer.get(excl_id, 0) + 1
                    
                    self._audit_filtered(event, excl, client_id)
                    return (True, name, False)

        return (False, None, False)

    def _audit_filtered(self, event: dict, exclusion: dict, client_id: Optional[int]):
        """Log filtered event metadata to database suppressed_events table."""
        try:
            excl_id = exclusion.get("id")
            if excl_id is not None and self._database:
                self._database.insert_suppressed_event(
                    exclusion_id=excl_id,
                    client_id=client_id,
                    sensor_serial=event.get("sensor_id"),
                    event_type=event.get("event_type"),
                    event_payload=event
                )
        except Exception as e:
            logger.warning(f"Failed to write to database suppressed audit: {e}")

    def _flush_hit_counts(self):
        """Flushes buffered exclusion hits to the database periodically."""
        while not self._stop_event.is_set():
            # Sleep in 1s increments to respond quickly to shutdown
            for _ in range(BATCH_HIT_FLUSH_SEC):
                if self._stop_event.is_set():
                    break
                time.sleep(1)

            if self._stop_event.is_set():
                break

            self._perform_flush()
        
        # Flush one last time on stop
        self._perform_flush()

    def _perform_flush(self):
        """Drain hit buffer and update DB."""
        local_copy = {}
        with self._lock:
            if self._hit_buffer:
                local_copy = self._hit_buffer.copy()
                self._hit_buffer.clear()

        if local_copy:
            try:
                self._database.batch_update_exclusion_hits(local_copy)
                logger.debug(f"Flushed hit counts for {len(local_copy)} exclusions.")
            except Exception as e:
                logger.error(f"Error during hit count flush: {e}")

    def stop(self):
        """Stop background flushing thread."""
        self._stop_event.set()
        if self._flush_thread.is_alive():
            self._flush_thread.join(timeout=2.0)
