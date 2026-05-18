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
        """Parse network sensor events."""
        events = []

        # TCP events
        for tcp_event in payload.get("tcp_events", []):
            events.append(
                {
                    "sensor_id": sensor_id,
                    "sensor_type": "network",
                    "event_type": tcp_event.get("event_type") or "connection_established",
                    "timestamp": tcp_event.get("timestamp_ms"),
                    "src_ip": tcp_event.get("src_ip"),
                    "dst_ip": tcp_event.get("dst_ip"),
                    "src_port": tcp_event.get("src_port"),
                    "dst_port": tcp_event.get("dst_port"),
                    "protocol": "TCP",
                    "tcp_flags": tcp_event.get("tcp_flags"),
                    "connection_state": tcp_event.get("connection_state") or tcp_event.get("state"),
                    "details": tcp_event.get("details", ""),
                    "raw_event": tcp_event,
                }
            )

        # UDP events
        for udp_event in payload.get("udp_events", []):
            events.append(
                {
                    "sensor_id": sensor_id,
                    "sensor_type": "network",
                    "event_type": udp_event.get("event_type") or "udp_flow",
                    "timestamp": udp_event.get("timestamp_ms"),
                    "src_ip": udp_event.get("src_ip") or udp_event.get("local_ip"),
                    "dst_ip": udp_event.get("dst_ip") or udp_event.get("remote_ip"),
                    "src_port": udp_event.get("src_port") or udp_event.get("local_port"),
                    "dst_port": udp_event.get("dst_port") or udp_event.get("remote_port"),
                    "protocol": "UDP",
                    "details": udp_event.get("details", ""),
                    "raw_event": udp_event,
                }
            )

        # HTTP events
        for http_event in payload.get("http_events", []):
            events.append(
                {
                    "sensor_id": sensor_id,
                    "sensor_type": "network",
                    "event_type": http_event.get("event_type") or "http_request",
                    "timestamp": http_event.get("timestamp_ms"),
                    "src_ip": http_event.get("src_ip"),
                    "dst_ip": http_event.get("dst_ip"),
                    "method": http_event.get("method"),
                    "uri": http_event.get("uri"),
                    "host": http_event.get("host"),
                    "user_agent": http_event.get("user_agent"),
                    "details": http_event.get("details", ""),
                    "raw_event": http_event,
                }
            )

        # DNS events
        for dns_event in payload.get("dns_events", []):
            events.append(
                {
                    "sensor_id": sensor_id,
                    "sensor_type": "network",
                    "event_type": dns_event.get("event_type") or "dns_query",
                    "timestamp": dns_event.get("timestamp_ms"),
                    "src_ip": dns_event.get("src_ip"),
                    "dst_ip": dns_event.get("dst_ip"),
                    "query_name": dns_event.get("query_name"),
                    "query_type": dns_event.get("query_type"),
                    "is_suspicious": dns_event.get("is_suspicious", False),
                    "details": dns_event.get("details", ""),
                    "raw_event": dns_event,
                }
            )

        return events
