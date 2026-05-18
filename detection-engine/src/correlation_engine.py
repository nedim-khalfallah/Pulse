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
            {"event_type": "port_scan", "min_count": 1},
            {"event_type": "service_enumeration", "min_count": 1},
            {"event_type": "exploit_attempt", "min_count": 1},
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
            {"event_type": "credential_access", "tags": ["mimikatz", "lsass"]},
            {"event_type": "lateral_movement", "min_count": 1},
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
            {"event_type": "auth_failure", "min_count": 10, "group_by": "source_ip"},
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
            {"event_type": "suspicious_execution", "min_count": 1},
            {"event_type": "privilege_escalation", "min_count": 1},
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
            {"event_type": "file_archive", "min_count": 1},
            {"event_type": "large_outbound_transfer", "min_count": 1},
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
            {"event_type": "shadow_copy_deletion", "min_count": 1},
            {"event_type": "mass_file_modification", "min_count": 1},
        ],
        "mitre_attack": {
            "tactic": "Impact",
            "technique": "T1486 - Data Encrypted for Impact"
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
        
        # Event storage: sensor_id -> list of CorrelatedEvent
        self._events: Dict[str, List[CorrelatedEvent]] = defaultdict(list)
        
        # Lock for thread-safe operations
        self._lock = threading.Lock()
        
        # Track generated correlation IDs to avoid duplicates
        self._recent_correlations: Dict[str, datetime] = {}
        
        logger.info(f"Correlation engine initialized with {len(self.patterns)} patterns")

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
        
        with self._lock:
            # Add to event storage
            self._events[correlated_event.sensor_id].append(correlated_event)
            
            # Clean old events
            self._cleanup_old_events()
            
            # Check for correlation matches
            matches = self._check_patterns(correlated_event)
            
            return matches

    def _parse_timestamp(self, ts: Any) -> datetime:
        """Parse timestamp from various formats."""
        if isinstance(ts, datetime):
            return ts.replace(tzinfo=None)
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
        
        for sensor_id in list(self._events.keys()):
            self._events[sensor_id] = [
                e for e in self._events[sensor_id]
                if e.timestamp > cutoff
            ]
            # Remove empty lists
            if not self._events[sensor_id]:
                del self._events[sensor_id]
        
        # Clean old correlation IDs
        corr_cutoff = datetime.now() - timedelta(minutes=5)
        self._recent_correlations = {
            k: v for k, v in self._recent_correlations.items()
            if v > corr_cutoff
        }

    def _check_patterns(self, new_event: CorrelatedEvent) -> List[CorrelationMatch]:
        """Check if new event completes any correlation patterns."""
        matches = []
        
        for pattern in self.patterns:
            match = self._check_single_pattern(pattern, new_event)
            if match:
                # Check for duplicate
                corr_key = f"{pattern['id']}:{new_event.sensor_id}"
                if corr_key not in self._recent_correlations:
                    matches.append(match)
                    self._recent_correlations[corr_key] = datetime.now()
                    logger.info(f"Correlation match: {pattern['name']} on sensor {new_event.sensor_id}")
        
        return matches

    def _check_single_pattern(self, pattern: Dict, new_event: CorrelatedEvent) -> Optional[CorrelationMatch]:
        """Check if a single pattern is satisfied."""
        sensor_events = self._events.get(new_event.sensor_id, [])
        if not sensor_events:
            return None
        
        time_window = timedelta(minutes=pattern.get("time_window_minutes", 30))
        cutoff = datetime.now() - time_window
        
        # Filter events within time window
        recent_events = [e for e in sensor_events if e.timestamp > cutoff]
        
        # Check if sequence is satisfied
        sequence = pattern.get("sequence", [])
        matched_events = []
        
        for step in sequence:
            step_type = step.get("event_type")
            min_count = step.get("min_count", 1)
            required_tags = step.get("tags", [])
            
            # Find matching events for this step
            step_matches = []
            for event in recent_events:
                if event.event_type == step_type:
                    # Check tags if required
                    if required_tags:
                        event_tags = event.data.get("tags", [])
                        if any(tag in event_tags for tag in required_tags):
                            step_matches.append(event)
                    else:
                        step_matches.append(event)
            
            if len(step_matches) >= min_count:
                matched_events.extend(step_matches[:min_count])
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
                return len(self._events.get(sensor_id, []))
            return sum(len(events) for events in self._events.values())

    def get_active_sensors(self) -> List[str]:
        """Get list of sensors with events in correlation storage."""
        with self._lock:
            return list(self._events.keys())
