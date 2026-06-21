"""
VetraGuard Detection Engine - Telemetry Parser

Parses and validates telemetry data from sensors.
"""

import logging
from datetime import datetime
from typing import Dict, List, Any


logger = logging.getLogger(__name__)


class TelemetryParser:
    """Parses telemetry batches from sensors."""

    def parse_batch(self, topic: str, payload: Dict[str, Any]) -> List[Dict[str, Any]]:
        """
        Parse a telemetry batch and extract individual events.

        Args:
            topic: MQTT topic the message was received on
            payload: Telemetry batch payload

        Returns:
            List of individual telemetry events
        """
        events = []

        try:
            sensor_id = payload.get("sensor_id", "unknown")
            batch_id = payload.get("batch_id", 0)
            batch_timestamp = payload.get("timestamp_ms", 0)

            # Determine sensor type from topic
            if "/host" in topic:
                events.extend(self._parse_host_events(sensor_id, payload))
            elif "/network" in topic:
                events.extend(self._parse_network_events(sensor_id, payload))
            else:
                logger.warning(f"Unknown topic: {topic}")

            logger.info(
                f"Parsed {len(events)} events from batch {batch_id} (sensor: {sensor_id})"
            )

        except Exception as e:
            logger.error(f"Error parsing telemetry batch: {e}")

        return events

    def _parse_host_events(
        self, sensor_id: str, payload: Dict[str, Any]
    ) -> List[Dict[str, Any]]:
        """Parse host sensor events."""
        events = []

        # Process events
        for process_event in payload.get("process_events", []):
            exec_path = process_event.get("executable_path")
            proc_name = process_event.get("process_name")
            if not proc_name and exec_path:
                proc_name = exec_path.split('\\')[-1].split('/')[-1]

            raw_type = process_event.get("event_type") or process_event.get("type")
            mapped_type = {
                "process_create": "process_created",
                "process_terminate": "process_terminated"
            }.get(raw_type, raw_type or "process_created")

            events.append(
                {
                    "sensor_id": sensor_id,
                    "sensor_type": "host",
                    "event_type": mapped_type,
                    "timestamp": process_event.get("timestamp_ms") or process_event.get("timestamp"),
                    "process_name": proc_name,
                    "process_id": process_event.get("process_id"),
                    "command_line": process_event.get("command_line"),
                    "parent_process_id": process_event.get("parent_process_id"),
                    "user": process_event.get("user") or process_event.get("username"),
                    "process_hash": process_event.get("process_hash"),
                    "process_signature_valid": process_event.get("process_signature_valid"),
                    "process_publisher": process_event.get("process_publisher"),
                    "details": process_event.get("details", ""),
                    "raw_event": process_event,
                }
            )

        for file_event in payload.get("file_events", []):
            raw_type = file_event.get("event_type") or file_event.get("type")
            mapped_type = {
                "file_create": "file_created",
                "file_modify": "file_modified",
                "file_delete": "file_deleted"
            }.get(raw_type, raw_type or "file_modified")

            events.append(
                {
                    "sensor_id": sensor_id,
                    "sensor_type": "host",
                    "event_type": mapped_type,
                    "timestamp": file_event.get("timestamp_ms") or file_event.get("timestamp"),
                    "file_path": file_event.get("file_path"),
                    "operation": file_event.get("operation") or file_event.get("type"),
                    "process_name": file_event.get("process_name"),
                    "user": file_event.get("user") or file_event.get("username"),
                    "details": file_event.get("details", ""),
                    "raw_event": file_event,
                }
            )

        for network_event in payload.get("network_events", []):
            raw_type = network_event.get("event_type") or network_event.get("type")
            mapped_type = {
                "network_connect": "connection_established",
                "network_disconnect": "connection_terminated"
            }.get(raw_type, raw_type or "connection_established")

            events.append(
                {
                    "sensor_id": sensor_id,
                    "sensor_type": "host",
                    "event_type": mapped_type,
                    "timestamp": network_event.get("timestamp_ms") or network_event.get("timestamp"),
                    "source_ip": network_event.get("source_ip") or network_event.get("local_address"),
                    "destination_ip": network_event.get("destination_ip") or network_event.get("remote_address"),
                    "source_port": network_event.get("source_port") or network_event.get("local_port"),
                    "destination_port": network_event.get("destination_port") or network_event.get("remote_port"),
                    "protocol": network_event.get("protocol"),
                    "details": network_event.get("details", ""),
                    "raw_event": network_event,
                }
            )

        return events

    def _parse_network_events(
        self, sensor_id: str, payload: Dict[str, Any]
    ) -> List[Dict[str, Any]]:
        """Parse network sensor events with intelligent event_type enrichment.

        If the sensor does not set event_type explicitly, heuristics derived
        from payload fields are used to produce the specific event_type that
        network detection rules expect (port_scan_detected, syn_flood_detected,
        authentication_failure, suspicious_traffic, protocol_violation,
        http_upload, http_tunnel). Flow stats are also forwarded so the ML
        feature extractor (network_features_v3.py) can build a valid vector.
        """
        events = []

        # ── TCP events ────────────────────────────────────────────────────────
        for tcp_event in payload.get("tcp_events", []):
            raw_type = tcp_event.get("event_type")
            dst_port = tcp_event.get("dst_port") or 0

            if not raw_type:
                if tcp_event.get("is_scan") or tcp_event.get("scan_type"):
                    raw_type = "port_scan_detected"
                elif tcp_event.get("is_flood") or tcp_event.get("flood_type"):
                    raw_type = "syn_flood_detected"
                elif dst_port == 3389 and tcp_event.get("auth_failure"):
                    raw_type = "authentication_failure"
                else:
                    raw_type = "connection_established"

            details = tcp_event.get("details", "")

            # Sanitize pre-filled details: if the connection has uninitialized IPs
            # (0.0.0.0), strip mining-related keywords so signature rules don't
            # fire on placeholder/listening telemetry instead of real outbound traffic.
            _MINING_KEYWORDS = ("stratum", "mining", "cryptonight", "pool", "mining pool")
            dst_ip_raw = tcp_event.get("dst_ip", "") or ""
            src_ip_raw = tcp_event.get("src_ip", "") or ""
            _uninitialized = dst_ip_raw in ("0.0.0.0", "", "::") or src_ip_raw in ("0.0.0.0", "", "::")
            if details and _uninitialized and any(kw in details.lower() for kw in _MINING_KEYWORDS):
                details = ""

            if not details:
                tags_str = str(tcp_event.get("tags", [])).upper()
                raw_str  = str(tcp_event).lower()
                if "TOR" in tags_str:
                    details = "TOR exit node"
                elif any(kw in raw_str for kw in ("beacon", "cobaltstrike", "malleable")):
                    details = "beacon"
                elif any(kw in raw_str for kw in ("stratum", "mining", "cryptonight", "pool")):
                    dst_ip = tcp_event.get("dst_ip", "")
                    is_valid_dest = dst_ip and dst_ip not in ("0.0.0.0", "", "::")
                    is_src_valid  = src_ip_raw and src_ip_raw not in ("0.0.0.0", "", "::")
                    is_generic_pool = "pool" in raw_str and any(g in raw_str for g in ("connection_pool", "threadpool", "pool_id", "dhcp_pool", "storage_pool", "host_pool", "client_pool"))
                    if is_valid_dest and is_src_valid and not is_generic_pool:
                        details = "mining pool"

            events.append({
                "sensor_id":        sensor_id,
                "sensor_type":      "network",
                "event_type":       raw_type,
                "timestamp":        tcp_event.get("timestamp_ms"),
                "src_ip":           tcp_event.get("src_ip"),
                "dst_ip":           tcp_event.get("dst_ip"),
                "src_port":         tcp_event.get("src_port"),
                "dst_port":         dst_port,
                "protocol":         "TCP",
                "tcp_flags":        tcp_event.get("tcp_flags"),
                "connection_state": tcp_event.get("connection_state") or tcp_event.get("state"),
                # Flow stats for ML feature extractor
                "duration":         tcp_event.get("duration"),
                "src_bytes":        tcp_event.get("src_bytes"),
                "dst_bytes":        tcp_event.get("dst_bytes"),
                "src_pkts":         tcp_event.get("src_pkts"),
                "dst_pkts":         tcp_event.get("dst_pkts"),
                "pkt_len_mean":     tcp_event.get("pkt_len_mean"),
                "pkt_len_std":      tcp_event.get("pkt_len_std"),
                "iat_mean":         tcp_event.get("iat_mean"),
                "iat_std":          tcp_event.get("iat_std"),
                "details":          details,
                "process_name":     tcp_event.get("process_name"),
                "process_id":       tcp_event.get("process_id"),
                "raw_event":        tcp_event,
            })

        # ── UDP events ────────────────────────────────────────────────────────
        _AMP_PORTS = {53, 123, 1900, 19, 17, 520, 1434, 5353, 111, 161, 137}

        for udp_event in payload.get("udp_events", []):
            raw_type = udp_event.get("event_type")
            dst_port = udp_event.get("dst_port") or udp_event.get("remote_port") or 0

            if not raw_type:
                if udp_event.get("is_amplification") or (
                    dst_port in _AMP_PORTS
                    and (udp_event.get("pkt_size") or 0) > 512
                ):
                    raw_type = "suspicious_traffic"
                else:
                    raw_type = "udp_flow"

            details = udp_event.get("details", "")
            if not details and raw_type == "suspicious_traffic":
                details = "amplification"

            events.append({
                "sensor_id":    sensor_id,
                "sensor_type":  "network",
                "event_type":   raw_type,
                "timestamp":    udp_event.get("timestamp_ms"),
                "src_ip":       udp_event.get("src_ip") or udp_event.get("local_ip"),
                "dst_ip":       udp_event.get("dst_ip") or udp_event.get("remote_ip"),
                "src_port":     udp_event.get("src_port") or udp_event.get("local_port"),
                "dst_port":     dst_port,
                "protocol":     "UDP",
                "src_bytes":    udp_event.get("src_bytes"),
                "dst_bytes":    udp_event.get("dst_bytes"),
                "src_pkts":     udp_event.get("src_pkts"),
                "dst_pkts":     udp_event.get("dst_pkts"),
                "pkt_len_mean": udp_event.get("pkt_len_mean"),
                "pkt_len_std":  udp_event.get("pkt_len_std"),
                "details":      details,
                "process_name": udp_event.get("process_name"),
                "process_id":   udp_event.get("process_id"),
                "raw_event":    udp_event,
            })

        # ── HTTP events ───────────────────────────────────────────────────────
        _SQLI  = ("select ", "union ", "insert ", "drop ", "' or ", "1=1",
                  "sleep(", "benchmark(", "xp_cmd", "exec(")
        _XSS   = ("<script", "javascript:", "onerror=", "onload=",
                  "alert(", "document.cookie")
        _CLOUD = ("dropbox.com", "drive.google", "onedrive", "mega.nz",
                  "sendspace", "wetransfer", "box.com")

        for http_event in payload.get("http_events", []):
            raw_type = http_event.get("event_type")
            method   = (http_event.get("method") or "").upper()
            uri      = (http_event.get("uri") or "").lower()
            host     = (http_event.get("host") or "").lower()
            body_sz  = http_event.get("body_size") or http_event.get("src_bytes") or 0
            combined = uri + " " + host

            if not raw_type:
                if method == "CONNECT" or http_event.get("is_tunnel"):
                    raw_type = "http_tunnel"
                elif http_event.get("is_upload") or (
                    method in ("PUT", "POST")
                    and body_sz > 500_000
                    and any(d in host for d in _CLOUD)
                ):
                    raw_type = "http_upload"
                elif any(p in combined for p in _SQLI):
                    raw_type = "protocol_violation"
                elif any(p in combined for p in _XSS):
                    raw_type = "protocol_violation"
                else:
                    raw_type = "http_request"

            details = http_event.get("details", "")
            if not details:
                if any(p in combined for p in _SQLI):
                    details = "SQL injection"
                elif any(p in combined for p in _XSS):
                    details = "XSS"
                elif raw_type == "http_tunnel":
                    details = "tunnel"
                elif raw_type == "http_upload" and any(d in host for d in _CLOUD):
                    details = host

            events.append({
                "sensor_id":   sensor_id,
                "sensor_type": "network",
                "event_type":  raw_type,
                "timestamp":   http_event.get("timestamp_ms"),
                "src_ip":      http_event.get("src_ip"),
                "dst_ip":      http_event.get("dst_ip"),
                "method":      method,
                "uri":         http_event.get("uri"),
                "host":        http_event.get("host"),
                "user_agent":  http_event.get("user_agent"),
                "protocol":    "TCP",
                "tcp_flags":   "ACK",
                "src_bytes":   body_sz,
                "dst_bytes":   http_event.get("dst_bytes"),
                "src_pkts":    http_event.get("src_pkts"),
                "dst_pkts":    http_event.get("dst_pkts"),
                "details":     details,
                "raw_event":   http_event,
            })

        # ── DNS events ────────────────────────────────────────────────────────
        _C2_KW = ("malware", "c2", "botnet", "rat", "backdoor", "trojan",
                  "cobalt", "beacon", "empire", "metasploit")

        for dns_event in payload.get("dns_events", []):
            raw_type = dns_event.get("event_type") or "dns_query"
            query    = (dns_event.get("query_name") or "").lower()
            details  = dns_event.get("details", "")
            is_susp  = dns_event.get("is_suspicious", False)

            if not is_susp:
                # Long subdomain chains → DNS tunneling
                if query.count(".") > 4 and len(query) > 60:
                    is_susp = True
                    details = details or "tunneling"
                else:
                    # Exclude known legitimate domains/suffixes to prevent false positives
                    _SAFE_SUFFIXES = (
                        ".google.com", ".gvt1.com", ".gvt2.com", ".googleapis.com", 
                        ".gstatic.com", ".microsoft.com", ".live.com", ".windows.com", 
                        ".azure.com", ".office.com", ".github.com", ".githubusercontent.com",
                        ".gravatar.com", ".local", ".internal", ".pulse.local"
                    )
                    is_safe = query.endswith(_SAFE_SUFFIXES) or any(query == s.lstrip('.') for s in _SAFE_SUFFIXES)
                    
                    if not is_safe:
                        import re
                        tokens = set(re.split(r'[^a-zA-Z0-9]', query))
                        suspicious_match = False
                        for kw in _C2_KW:
                            if kw in ("rat", "c2"):
                                if kw in tokens:
                                    suspicious_match = True
                                    break
                            elif kw == "beacon":
                                if "beacon" in tokens or "beacons" in tokens:
                                    suspicious_match = True
                                    break
                            else:
                                if any(kw in token for token in tokens):
                                    suspicious_match = True
                                    break
                                    
                        if suspicious_match:
                            is_susp = True
                            details = details or "malware"

            events.append({
                "sensor_id":    sensor_id,
                "sensor_type":  "network",
                "event_type":   raw_type,
                "timestamp":    dns_event.get("timestamp_ms"),
                "src_ip":       dns_event.get("src_ip"),
                "dst_ip":       dns_event.get("dst_ip"),
                "query_name":   dns_event.get("query_name"),
                "domain":       dns_event.get("query_name"),
                "query_type":   dns_event.get("query_type"),
                "is_suspicious": is_susp,
                "protocol":     "UDP",
                "dst_port":     53,
                # DNS events have no meaningful flow statistics — set to None so
                # the ML safety gate correctly rejects them rather than treating
                # the query string length as a byte count.
                "src_bytes":    None,
                "dst_bytes":    None,
                "src_pkts":     None,
                "dst_pkts":     None,
                "details":      details,
                "raw_event":    dns_event,
            })

        return events
