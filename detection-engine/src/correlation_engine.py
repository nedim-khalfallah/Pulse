"""
Event Correlation Engine for VetraGuard Detection Engine.

This module detects multi-step attacks by tracking event sequences
across time windows and identifying attack patterns.

Correlation Rules:
- Attack chains (e.g., recon → exploit → exfil)
- Repeated failed actions (brute-force)
- Lateral movement patterns
- Privilege escalation sequences
"""

import logging
from datetime import datetime, timedelta
from typing import Dict, List, Any, Optional
from collections import defaultdict
from dataclasses import dataclass, field
import threading

logger = logging.getLogger(__name__)


@dataclass
class CorrelatedEvent:
    """Represents an event in correlation tracking."""
    event_id: str
    event_type: str
    sensor_id: str
    timestamp: datetime
    severity: str
    data: Dict[str, Any]
    matched_rule: Optional[str] = None


@dataclass
class CorrelationMatch:
    """Represents a matched correlation pattern."""
    correlation_id: str
    pattern_name: str
    events: List[CorrelatedEvent]
    severity: str
    description: str
    mitre_attack: Dict[str, str]
    timestamp: datetime = field(default_factory=datetime.now)


# Pre-defined correlation patterns for multi-step attacks
CORRELATION_PATTERNS = [
    {
        "id": "CORR-001",
        "name": "Reconnaissance to Exploitation Chain",
        "description": "Detected reconnaissance followed by exploitation attempt",
        "severity": "critical",
        "time_window_minutes": 30,
        "sequence": [
            {"event_type": "port_scan_detected", "min_count": 1},
            {"event_type": "connection_established", "min_count": 1},
            {"event_type": "suspicious_traffic", "min_count": 1},
        ],
        "mitre_attack": {
            "tactic": "Initial Access",
            "technique": "T1190 - Exploit Public-Facing Application"
        },
    },
    {
        "id": "CORR-002",
        "name": "Credential Theft Chain",
        "description": "Detected credential dumping followed by lateral movement",
        "severity": "critical",
        "time_window_minutes": 60,
        "sequence": [
            {"event_type": "process_created", "tags": ["lsass"], "min_count": 1},
            {"event_type": "connection_established", "min_count": 1},
        ],
        "mitre_attack": {
            "tactic": "Lateral Movement",
            "technique": "T1021 - Remote Services"
        },
    },
    {
        "id": "CORR-003",
        "name": "Brute Force Attack",
        "description": "Multiple failed authentication attempts from same source",
        "severity": "high",
        "time_window_minutes": 5,
        "sequence": [
            {"event_type": "authentication_failure", "min_count": 10, "group_by": "source_ip"},
        ],
        "mitre_attack": {
            "tactic": "Credential Access",
            "technique": "T1110 - Brute Force"
        },
    },
    {
        "id": "CORR-004",
        "name": "Privilege Escalation Chain",
        "description": "User escalated privileges after suspicious activity",
        "severity": "critical",
        "time_window_minutes": 15,
        "sequence": [
            {"event_type": "process_created", "min_count": 1},
            {"event_type": "process_created", "min_count": 1},
        ],
        "mitre_attack": {
            "tactic": "Privilege Escalation",
            "technique": "T1068 - Exploitation for Privilege Escalation"
        },
    },
    {
        "id": "CORR-005",
        "name": "Data Exfiltration Chain",
        "description": "Data staging followed by large outbound transfer",
        "severity": "critical",
        "time_window_minutes": 120,
        "sequence": [
            {"event_type": "file_created", "min_count": 1},
            {"event_type": "http_upload", "min_count": 1},
        ],
        "mitre_attack": {
            "tactic": "Exfiltration",
            "technique": "T1048 - Exfiltration Over Alternative Protocol"
        },
    },
    {
        "id": "CORR-006",
        "name": "Ransomware Preparation",
        "description": "Shadow copy deletion followed by mass file encryption",
        "severity": "critical",
        "time_window_minutes": 30,
        "sequence": [
            {"event_type": "process_created", "cmdline": "vssadmin", "min_count": 1},
            {"event_type": "file_modified", "min_count": 1},
        ],
        "mitre_attack": {
            "tactic": "Impact",
            "technique": "T1486 - Data Encrypted for Impact"
        },
    },
    {
        "id": "CORR-007",
        "name": "Ransomware Pre-Attack Pattern",
        "description": "Shadow copy deletion command followed by rapid file creations",
        "severity": "critical",
        "time_window_minutes": 10,
        "sequence": [
            {"event_type": "process_create", "process_name": "vssadmin.exe", "cmdline_pattern": r"delete\s+shadows", "min_count": 1},
            {"event_type": "file_create", "min_count": 50},
        ],
        "mitre_attack": {
            "tactic": "Impact",
            "technique": "T1486 - Data Encrypted for Impact"
        },
    },
    {
        "id": "CORR-008",
        "name": "Credential Harvest Chain",
        "description": "LSASS process access followed by an external network connection and credential dump creation",
        "severity": "critical",
        "time_window_minutes": 15,
        "sequence": [
            {"event_type": "process_access", "target_process": "lsass.exe", "granted_access": "0x1010", "min_count": 1},
            {"event_type": "network_connection", "dst_rfc1918": False, "min_count": 1},
            {"event_type": "file_create", "file_ext": ".dmp", "min_count": 1},
        ],
        "mitre_attack": {
            "tactic": "Credential Access",
            "technique": "T1003 - OS Credential Dumping"
        },
    },
    {
        "id": "CORR-009",
        "name": "Lateral Movement via Admin Tools",
        "description": "Creation of remote administration process followed by internal RFC1918 network connection",
        "severity": "high",
        "time_window_minutes": 5,
        "sequence": [
            {"event_type": "process_create", "process_name_any": ["psexec.exe", "wmic.exe", "net.exe", "winrs.exe", "sc.exe"], "min_count": 1},
            {"event_type": "network_connection", "dst_rfc1918": True, "min_count": 1},
        ],
        "mitre_attack": {
            "tactic": "Lateral Movement",
            "technique": "T1021 - Remote Services"
        },
    },
]


class CorrelationEngine:
    """
    Event correlation engine for detecting multi-step attacks.
    
    Maintains a sliding window of events per sensor and checks
    for correlation patterns that indicate attack chains.
    """

    def __init__(self, retention_minutes: int = 120):
        """
        Initialize the correlation engine.
        
        Args:
            retention_minutes: How long to keep events for correlation
        """
        self.retention_minutes = retention_minutes
        self.patterns = CORRELATION_PATTERNS
        
        # Event storage: f"{sensor_id}:{actor_id}" -> list of CorrelatedEvent
        self._events: Dict[str, List[CorrelatedEvent]] = defaultdict(list)
        
        # Lock for thread-safe operations
        self._lock = threading.Lock()
        
        # Track generated correlation IDs to avoid duplicates
        self._recent_correlations: Dict[str, datetime] = {}
        
        # Start background cleanup thread
        self._cleanup_timer = None
        self._start_cleanup_timer()
        
        logger.info(f"Correlation engine initialized with {len(self.patterns)} patterns")

    def _start_cleanup_timer(self):
        """Start a background timer for cleaning up old events."""
        self._cleanup_timer = threading.Timer(60.0, self._run_background_cleanup)
        self._cleanup_timer.daemon = True
        self._cleanup_timer.start()

    def _run_background_cleanup(self):
        """Run cleanup and reschedule the timer."""
        try:
            with self._lock:
                self._cleanup_old_events()
        except Exception as e:
            logger.error(f"Error during background correlation cleanup: {e}")
        finally:
            self._start_cleanup_timer()

    def stop(self):
        """Stop the background cleanup timer."""
        if self._cleanup_timer:
            self._cleanup_timer.cancel()

    def add_event(self, event: Dict[str, Any], matched_rule: Optional[str] = None) -> List[CorrelationMatch]:
        """
        Add an event to the correlation engine and check for pattern matches.
        
        Args:
            event: The event data
            matched_rule: ID of the rule that matched (if any)
            
        Returns:
            List of correlation matches found
        """
        # Parse event into CorrelatedEvent
        correlated_event = CorrelatedEvent(
            event_id=event.get("event_id", str(hash(str(event)))),
            event_type=event.get("event_type", "unknown"),
            sensor_id=str(event.get("sensor_id", "unknown")),
            timestamp=self._parse_timestamp(event.get("timestamp")),
            severity=event.get("severity", "medium"),
            data=event,
            matched_rule=matched_rule,
        )
        
        # Extract actor_id
        actor_id = event.get("source_ip") or event.get("src_ip") or event.get("user") or "unknown"
        storage_key = f"{correlated_event.sensor_id}:{actor_id}"
        
        with self._lock:
            # Add to event storage
            self._events[storage_key].append(correlated_event)
            
            # Check for correlation matches
            matches = self._check_patterns(correlated_event, storage_key)
            
            return matches

    def _parse_timestamp(self, ts: Any) -> datetime:
        """Parse timestamp from various formats."""
        if isinstance(ts, datetime):
            return ts.replace(tzinfo=None)
        if isinstance(ts, (int, float)):
            try:
                # Check if it's in milliseconds (usually > 1e11) or seconds
                if ts > 1e11:
                    return datetime.fromtimestamp(ts / 1000.0)
                else:
                    return datetime.fromtimestamp(ts)
            except Exception:
                pass
        if isinstance(ts, str):
            try:
                dt = datetime.fromisoformat(ts.replace("Z", "+00:00"))
                return dt.replace(tzinfo=None)
            except ValueError:
                pass
        return datetime.now()

    def _cleanup_old_events(self):
        """Remove events older than retention window."""
        cutoff = datetime.now() - timedelta(minutes=self.retention_minutes)
        
        for key in list(self._events.keys()):
            self._events[key] = [
                e for e in self._events[key]
                if e.timestamp > cutoff
            ]
            # Remove empty lists
            if not self._events[key]:
                del self._events[key]
        
        # Clean old correlation IDs using their pattern's specific time window
        now = datetime.now()
        cleaned_recent = {}
        for k, v in self._recent_correlations.items():
            pattern_id = k.split(":")[0]
            pattern = next((p for p in self.patterns if p["id"] == pattern_id), None)
            window_mins = pattern["time_window_minutes"] if pattern else 5
            if now - v < timedelta(minutes=window_mins):
                cleaned_recent[k] = v
        self._recent_correlations = cleaned_recent

    def _check_patterns(self, new_event: CorrelatedEvent, storage_key: str) -> List[CorrelationMatch]:
        """Check if new event completes any correlation patterns."""
        matches = []
        
        for pattern in self.patterns:
            match = self._check_single_pattern(pattern, new_event, storage_key)
            if match:
                # Check for duplicate
                corr_key = f"{pattern['id']}:{storage_key}"
                if corr_key not in self._recent_correlations:
                    matches.append(match)
                    self._recent_correlations[corr_key] = datetime.now()
                    logger.info(f"Correlation match: {pattern['name']} on sensor:actor {storage_key}")
        
        return matches

    def _check_single_pattern(self, pattern: Dict, new_event: CorrelatedEvent, storage_key: str) -> Optional[CorrelationMatch]:
        """Check if a single pattern is satisfied."""
        sensor_events = self._events.get(storage_key, [])
        if not sensor_events:
            return None
        
        time_window = timedelta(minutes=pattern.get("time_window_minutes", 30))
        cutoff = datetime.now() - time_window
        
        # Filter events within time window and sort chronologically
        recent_events = sorted(
            [e for e in sensor_events if e.timestamp > cutoff],
            key=lambda x: x.timestamp
        )
        
        # Check if sequence is satisfied with chronological ordering
        sequence = pattern.get("sequence", [])
        matched_events = []
        last_step_timestamp = None
        
        for step in sequence:
            step_type = step.get("event_type")
            min_count = step.get("min_count", 1)
            required_tags = step.get("tags", [])
            required_cmdline = step.get("cmdline")
            
            # Find matching events for this step
            step_matches = []
            
            # Map event types to be compatible (e.g. process_create / process_created)
            event_type_aliases = {
                "process_create": "process_created",
                "process_created": "process_create",
                "file_create": "file_created",
                "file_created": "file_create",
                "network_connection": "connection_established",
                "network_connect": "connection_established",
                "connection_established": "network_connection",
            }
            
            for event in recent_events:
                # If we have a last_step_timestamp, this event must be strictly after it
                if last_step_timestamp and event.timestamp <= last_step_timestamp:
                    continue
                
                is_type_match = (
                    event.event_type == step_type or
                    event_type_aliases.get(event.event_type) == step_type or
                    event_type_aliases.get(step_type) == event.event_type
                )
                
                if is_type_match:
                    # Check tags if required
                    if required_tags:
                        event_tags = event.data.get("tags", [])
                        if not any(tag in event_tags for tag in required_tags):
                            continue
                    
                    # Check cmdline if required (case-insensitive substring match)
                    if required_cmdline:
                        event_cmdline = str(event.data.get("command_line") or event.data.get("cmdline") or "").lower()
                        if required_cmdline.lower() not in event_cmdline:
                            continue
                    
                    # Check cmdline_pattern if required (regex match)
                    required_cmdline_pattern = step.get("cmdline_pattern")
                    if required_cmdline_pattern:
                        import re
                        event_cmdline = str(event.data.get("command_line") or event.data.get("cmdline") or "")
                        if not re.search(required_cmdline_pattern, event_cmdline, re.IGNORECASE):
                            continue

                    # Check process_name if required
                    required_process_name = step.get("process_name")
                    if required_process_name:
                        event_proc = str(event.data.get("process_name") or event.data.get("raw_event", {}).get("process_name") or "").lower()
                        if required_process_name.lower() != event_proc:
                            continue

                    # Check process_name_any if required
                    required_process_name_any = step.get("process_name_any")
                    if required_process_name_any:
                        event_proc = str(event.data.get("process_name") or event.data.get("raw_event", {}).get("process_name") or "").lower()
                        allowed = [p.lower() for p in required_process_name_any]
                        if event_proc not in allowed:
                            continue

                    # Check target_process if required
                    required_target_process = step.get("target_process")
                    if required_target_process:
                        event_target = str(event.data.get("target_process") or event.data.get("raw_event", {}).get("target_process") or "").lower()
                        if required_target_process.lower() != event_target:
                            continue

                    # Check granted_access if required
                    required_granted_access = step.get("granted_access")
                    if required_granted_access:
                        event_access = str(event.data.get("granted_access") or event.data.get("raw_event", {}).get("granted_access") or "").lower()
                        if required_granted_access.lower() != event_access:
                            continue

                    # Check file_ext if required
                    required_file_ext = step.get("file_ext")
                    if required_file_ext:
                        event_file = str(event.data.get("file_path") or event.data.get("target_file") or event.data.get("raw_event", {}).get("file_path") or "").lower()
                        ext = event_file.rsplit(".", 1)[-1] if "." in event_file else ""
                        if required_file_ext.lower().replace(".", "") != ext:
                            continue

                    # Check dst_rfc1918 if required
                    required_dst_rfc1918 = step.get("dst_rfc1918")
                    if required_dst_rfc1918 is not None:
                        import ipaddress
                        dst_ip = event.data.get("destination_ip") or event.data.get("dst_ip") or event.data.get("raw_event", {}).get("destination_ip") or event.data.get("raw_event", {}).get("dst_ip")
                        try:
                            is_private = ipaddress.ip_address(dst_ip).is_private if dst_ip else False
                        except Exception:
                            is_private = False
                        if required_dst_rfc1918 != is_private:
                            continue

                    step_matches.append(event)
            
            # Group events by group_by field if specified
            group_by_field = step.get("group_by")
            if group_by_field:
                groups = defaultdict(list)
                for event in step_matches:
                    val = None
                    # Support alias names for IP fields
                    if group_by_field == "source_ip":
                        val = event.data.get("source_ip") or event.data.get("src_ip") or event.data.get("raw_event", {}).get("source_ip") or event.data.get("raw_event", {}).get("src_ip")
                    elif group_by_field == "destination_ip":
                        val = event.data.get("destination_ip") or event.data.get("dst_ip") or event.data.get("raw_event", {}).get("destination_ip") or event.data.get("raw_event", {}).get("dst_ip")
                    else:
                        val = event.data.get(group_by_field) or event.data.get("raw_event", {}).get(group_by_field)
                    
                    val = str(val or "unknown")
                    groups[val].append(event)
                
                # Find group with enough matches
                best_group = []
                for val, group_events in groups.items():
                    if len(group_events) >= min_count:
                        if len(group_events) > len(best_group):
                            best_group = group_events
                
                if len(best_group) >= min_count:
                    step_matches = best_group
                else:
                    step_matches = []
            
            if len(step_matches) >= min_count:
                selected = step_matches[:min_count]
                matched_events.extend(selected)
                # Update last_step_timestamp to be the maximum timestamp of the selected events for this step
                last_step_timestamp = max(e.timestamp for e in selected)
            else:
                # Sequence not satisfied
                return None
        
        if matched_events:
            return CorrelationMatch(
                correlation_id=f"{pattern['id']}-{new_event.sensor_id}-{datetime.now().strftime('%Y%m%d%H%M%S')}",
                pattern_name=pattern["name"],
                events=matched_events,
                severity=pattern.get("severity", "high"),
                description=pattern.get("description", ""),
                mitre_attack=pattern.get("mitre_attack", {}),
            )
        
        return None

    def get_event_count(self, sensor_id: Optional[str] = None) -> int:
        """Get count of events in correlation storage."""
        with self._lock:
            if sensor_id:
                return sum(len(events) for key, events in self._events.items() if key.startswith(f"{sensor_id}:"))
            return sum(len(events) for events in self._events.values())

    def get_active_sensors(self) -> List[str]:
        """Get list of sensors with events in correlation storage."""
        with self._lock:
            sensors = set()
            for key in self._events.keys():
                if ":" in key:
                    sensors.add(key.split(":")[0])
                else:
                    sensors.add(key)
            return list(sensors)
