"""
VetraGuard Detection Engine - Database Interface

Manages PostgreSQL database connections and alert storage.
"""

import logging
import psycopg2
from psycopg2.extras import Json
from typing import Dict, Any, Optional


logger = logging.getLogger(__name__)


class Database:
    """PostgreSQL database interface for storing alerts and telemetry."""

    def __init__(self, config: dict):
        """
        Initialize database connection.

        Args:
            config: Database configuration dictionary
        """
        self.config = config
        self.conn: Optional[psycopg2.extensions.connection] = None
        
        # Caching for performance (avoid repeated DB queries)
        self.sensor_client_cache: Dict[str, tuple] = {}  # serial_number -> (sensor_id, client_id)
        self.client_settings_cache: Dict[int, dict] = {}  # client_id -> settings dict
        self.cache_ttl = config.get("sensor_cache_ttl", 3600)  # 1 hour default
        
        self.connect()

    def connect(self):
        """Connect to PostgreSQL database."""
        try:
            self.conn = psycopg2.connect(
                host=self.config.get("host", "localhost"),
                port=self.config.get("port", 5432),
                database=self.config.get("database", "pulse"),
                user=self.config.get("user", "postgres"),
                password=self.config.get("password", ""),
            )
            logger.info("Connected to PostgreSQL database")
            # Schema is managed by backend migrations, no initialization needed
            logger.info("Database schema managed by backend migrations")
        except Exception as e:
            logger.error(f"Failed to connect to database: {e}")
            self.conn = None

    def ensure_connection(self) -> bool:
        """Ensure database connection is active; try to reconnect if not."""
        if self.conn:
            try:
                if self.conn.closed == 0:
                    return True
            except Exception:
                pass
            
            try:
                self.conn.close()
            except Exception:
                pass
            self.conn = None

        logger.info("Database connection not active. Attempting to reconnect...")
        self.connect()
        return self.conn is not None
    
    def _get_sensor_info(self, sensor_serial: str) -> tuple:
        """
        Get sensor and client information by serial number or hostname fallback, with caching.
        
        Args:
            sensor_serial: Sensor serial number or identifier
            
        Returns:
            Tuple of (sensor_id, client_id, ip_address) or (None, None, None) if not found
        """
        # Check cache first
        if sensor_serial in self.sensor_client_cache:
            return self.sensor_client_cache[sensor_serial]
        
        if not self.ensure_connection():
            logger.warning("No database connection for sensor lookup")
            return (None, None, None)
        
        try:
            cursor = self.conn.cursor()
            prefixed = f"pulse-agent-{sensor_serial}" if not sensor_serial.startswith("pulse-agent-") else sensor_serial
            clean_serial = sensor_serial.replace("pulse-agent-", "")
            # Tolerant match: exact serial_number, prefixed serial_number, clean serial_number, or hostname fallback
            cursor.execute(
                """
                SELECT id, client_id, ip_address FROM sensors 
                WHERE (serial_number = %s OR serial_number = %s OR serial_number = %s OR LOWER(hostname) = LOWER(%s)) 
                  AND deleted_at IS NULL LIMIT 1
                """,
                (sensor_serial, prefixed, clean_serial, clean_serial)
            )
            result = cursor.fetchone()
            cursor.close()
            
            if result:
                sensor_id, client_id, ip_address = result
                # Cache the result
                self.sensor_client_cache[sensor_serial] = (sensor_id, client_id, ip_address)
                logger.debug(f"Cached sensor mapping: {sensor_serial} -> sensor_id={sensor_id}, client_id={client_id}, ip_address={ip_address}")
                return (sensor_id, client_id, ip_address)
            else:
                logger.warning(f"Sensor not found in database: {sensor_serial}")
                return (None, None, None)
                
        except Exception as e:
            logger.error(f"Failed to lookup sensor {sensor_serial}: {e}")
            return (None, None, None)
    
    def _get_client_settings(self, client_id: int) -> dict:
        """
        Get client telemetry settings, with caching.
        
        Args:
            client_id: Client ID
            
        Returns:
            Dictionary with client settings
        """
        # Check cache first
        if client_id in self.client_settings_cache:
            return self.client_settings_cache[client_id]
        
        if not self.ensure_connection():
            return {"store_telemetry_events": False, "telemetry_retention_days": 30}
        
        try:
            cursor = self.conn.cursor()
            cursor.execute(
                "SELECT store_telemetry_events, telemetry_retention_days FROM clients WHERE id = %s LIMIT 1",
                (client_id,)
            )
            result = cursor.fetchone()
            cursor.close()
            
            if result:
                settings = {
                    "store_telemetry_events": result[0] if result[0] is not None else False,
                    "telemetry_retention_days": result[1] if result[1] is not None else 30
                }
                # Cache the result
                self.client_settings_cache[client_id] = settings
                return settings
            else:
                return {"store_telemetry_events": False, "telemetry_retention_days": 30}
                
        except Exception as e:
            logger.error(f"Failed to get client settings for client_id={client_id}: {e}")
            return {"store_telemetry_events": False, "telemetry_retention_days": 30}



    def insert_alert(self, alert: Dict[str, Any]):
        """
        Insert an alert into the database using backend schema.

        Args:
            alert: Alert dictionary from detection engine
        """
        if not self.ensure_connection():
            logger.warning("No database connection, cannot insert alert")
            return

        try:
            cursor = self.conn.cursor()

            # Map detection engine fields to backend schema
            # Backend schema: client_id, sensor_id, signature_id, severity, current_state,
            #                 title, description, context, detected_at
            
            # Get sensor_id, client_id, and sensor_ip from sensor serial number
            sensor_serial = alert.get("sensor_id")
            sensor_id, client_id, sensor_ip = self._get_sensor_info(sensor_serial)
            
            if sensor_id is None or client_id is None:
                logger.warning(f"Alert dropped: sensor {sensor_serial} not found in database. Please register sensor first.")
                return

            # Resolve source_ip: fallback to sensor_ip if missing, empty, or "N/A"
            source_ip = alert.get("source_ip")
            if not source_ip or source_ip == "N/A":
                source_ip = sensor_ip or "N/A"

            destination_ip = alert.get("destination_ip") or "N/A"

            # Build context JSONB with additional alert metadata
            context = {
                "rule_id": alert.get("rule_id"),
                "event_type": alert.get("event_type"),
                "sensor_type": alert.get("sensor_type"),
                "source_ip": source_ip,
                "destination_ip": destination_ip,
                "raw_event": alert.get("raw_event", {}),
                "recommended_actions": alert.get("recommended_actions", []),
                "tags": alert.get("tags", []),
                "mitre_attack": alert.get("mitre_attack", {}),
                # ML enrichment fields
                "detection_source": alert.get("detection_source", "rule"),
                "ml_class": alert.get("ml_class"),
                "ml_confidence": alert.get("ml_confidence"),
                "ml_probabilities": alert.get("ml_probabilities", {}),
                # Geo-IP enrichment fields
                "source_country": alert.get("source_country"),
                "source_country_code": alert.get("source_country_code"),
                "source_asn": alert.get("source_asn"),
                "source_asn_org": alert.get("source_asn_org"),
                # Threat intel enrichment fields
                "is_known_ioc": alert.get("is_known_ioc", False),
                "ioc_type": alert.get("ioc_type"),
                "ioc_source": alert.get("ioc_source"),
                # Confidence score
                "confidence": alert.get("confidence", 75),
            }

            cursor.execute(
                """
                INSERT INTO alerts (
                    client_id, sensor_id, severity, current_state,
                    title, description, context, detected_at
                ) VALUES (
                    %(client_id)s, %(sensor_id)s, %(severity)s, %(current_state)s,
                    %(title)s, %(description)s, %(context)s, %(detected_at)s
                ) RETURNING id
            """,
                {
                    "client_id": client_id,  # ✅ Now uses looked-up client_id
                    "sensor_id": sensor_id,
                    "severity": alert.get("severity", "medium"),
                    "current_state": alert.get("status", "new"),
                    "title": alert.get("rule_name", "Unknown Alert"),
                    "description": alert.get("description"),
                    "context": Json(context),
                    "detected_at": alert.get("timestamp"),
                },
            )

            inserted_id = cursor.fetchone()[0]
            self.conn.commit()
            cursor.close()
            logger.info(f"Successfully inserted alert: {alert.get('rule_name')}")
            return inserted_id

        except Exception as e:
            logger.error(f"Failed to insert alert: {e}")
            self.conn.rollback()
            return None

    def get_recent_alerts(self, limit: int = 100) -> list:
        """Get recent alerts from database using backend schema."""
        if not self.ensure_connection():
            return []

        try:
            cursor = self.conn.cursor()
            cursor.execute(
                """
                SELECT id, detected_at, severity, title, description, current_state
                FROM alerts
                ORDER BY detected_at DESC
                LIMIT %s
            """,
                (limit,),
            )

            alerts = cursor.fetchall()
            cursor.close()
            return alerts

        except Exception as e:
            logger.error(f"Failed to get recent alerts: {e}")
            return []

    def update_sensor_heartbeat(self, sensor_serial: str, ip_address: str = None, payload: dict = None):
        """
        Update sensor heartbeat and last seen time in the database.
        This ensures the backend's HeartbeatMonitorService sees the sensor as 'active'.
        """
        if not self.ensure_connection():
            return

        try:
            cursor = self.conn.cursor()
            prefixed = f"pulse-agent-{sensor_serial}" if not sensor_serial.startswith("pulse-agent-") else sensor_serial
            clean_serial = sensor_serial.replace("pulse-agent-", "")
            
            # Resolve sensor ID first
            cursor.execute(
                "SELECT id, hostname FROM sensors WHERE (serial_number = %s OR serial_number = %s OR serial_number = %s OR LOWER(hostname) = LOWER(%s)) AND deleted_at IS NULL",
                (sensor_serial, prefixed, clean_serial, clean_serial)
            )
            row = cursor.fetchone()
            
            if row:
                sensor_id = row[0]
                
                # Update sensors table
                if ip_address:
                    cursor.execute(
                        "UPDATE sensors SET last_heartbeat_at = NOW(), last_seen_at = NOW(), status = 'active', ip_address = %s WHERE id = %s",
                        (ip_address, sensor_id)
                    )
                else:
                    cursor.execute(
                        "UPDATE sensors SET last_heartbeat_at = NOW(), last_seen_at = NOW(), status = 'active' WHERE id = %s",
                        (sensor_id,)
                    )
                
                # Update software_version or hostname if available in payload
                if payload:
                    version = payload.get("version")
                    os_version = payload.get("os")
                    
                    if version:
                        cursor.execute(
                            "UPDATE sensors SET software_version = COALESCE(%s, software_version), agent_version = COALESCE(%s, agent_version) WHERE id = %s",
                            (version, version, sensor_id)
                        )
                    
                    # Update posture and/or OS in metadata
                    posture_data = payload.get("posture")
                    if posture_data or os_version:
                        import json
                        
                        # Fetch existing metadata
                        cursor.execute("SELECT id, metadata FROM sensor_metadata WHERE sensor_id = %s", (sensor_id,))
                        meta_row = cursor.fetchone()
                        
                        if meta_row:
                            meta_id = meta_row[0]
                            existing_meta = meta_row[1] or {}
                            if posture_data:
                                existing_meta["posture"] = posture_data
                            if os_version:
                                existing_meta["os_info"] = os_version
                            cursor.execute(
                                "UPDATE sensor_metadata SET metadata = %s, updated_at = NOW() WHERE id = %s",
                                (json.dumps(existing_meta), meta_id)
                            )
                        else:
                            new_meta = {}
                            if posture_data:
                                new_meta["posture"] = posture_data
                            if os_version:
                                new_meta["os_info"] = os_version
                            cursor.execute(
                                "INSERT INTO sensor_metadata (sensor_id, metadata, created_at, updated_at) VALUES (%s, %s, NOW(), NOW())",
                                (sensor_id, json.dumps(new_meta))
                            )
                logger.debug(f"Updated heartbeat for sensor {sensor_serial}")
            else:
                logger.debug(f"Heartbeat update: No active sensor found with serial {sensor_serial}")
                
            self.conn.commit()
            cursor.close()
        except Exception as e:
            logger.error(f"Failed to update heartbeat for sensor {sensor_serial}: {e}")
            self.conn.rollback()

    def mark_sensor_offline(self, sensor_serial: str):
        """
        Explicitly mark a sensor as offline in the database.
        Usually called when an MQTT LWT (Last Will) message is received.
        """
        if not self.ensure_connection():
            return

        try:
            cursor = self.conn.cursor()
            prefixed = f"pulse-agent-{sensor_serial}" if not sensor_serial.startswith("pulse-agent-") else sensor_serial
            clean_serial = sensor_serial.replace("pulse-agent-", "")
            cursor.execute(
                """
                UPDATE sensors SET status = 'inactive', last_seen_at = NOW() 
                WHERE (serial_number = %s OR serial_number = %s OR serial_number = %s OR LOWER(hostname) = LOWER(%s)) AND deleted_at IS NULL
                """,
                (sensor_serial, prefixed, clean_serial, clean_serial)
            )
            
            if cursor.rowcount > 0:
                logger.info(f"Sensor {sensor_serial} marked as OFFLINE")
                
            self.conn.commit()
            cursor.close()
        except Exception as e:
            logger.error(f"Failed to mark sensor {sensor_serial} as offline: {e}")
            self.conn.rollback()

    def insert_telemetry_event(self, sensor_serial: str, batch_id: int, event: dict):
        """
        Insert a raw telemetry event into the telemetry_events database table.
        """
        if not self.ensure_connection():
            return

        try:
            from datetime import datetime, timezone

            # Resolve sensor_id, client_id, and sensor_ip from serial number
            sensor_id, client_id, sensor_ip = self._get_sensor_info(sensor_serial)
            if sensor_id is None:
                logger.warning(f"Telemetry event dropped: sensor {sensor_serial} not found in database.")
                return

            cursor = self.conn.cursor()
            
            event_type = event.get("event_type", event.get("type", "unknown"))
            if not event_type:
                event_type = "unknown"

            # Sanitize payload to store clean telemetry details
            payload = event.copy()
            payload.pop("event_type", None)
            payload.pop("type", None)
            payload.pop("sensor_id", None)
            payload.pop("timestamp", None)
            payload.pop("timestamp_ms", None)

            # Resolve event timestamp
            event_timestamp = event.get("timestamp")
            if event_timestamp:
                try:
                    if isinstance(event_timestamp, (int, float)):
                        # If timestamp is ms epoch
                        event_timestamp = datetime.fromtimestamp(event_timestamp / 1000.0, tz=timezone.utc)
                    elif isinstance(event_timestamp, str):
                        # Try parsing ISO format
                        event_timestamp = datetime.fromisoformat(event_timestamp.replace('Z', '+00:00'))
                except Exception:
                    event_timestamp = datetime.now(timezone.utc)
            else:
                event_timestamp = datetime.now(timezone.utc)

            cursor.execute(
                """
                INSERT INTO telemetry_events (
                    batch_id, sensor_id, event_type, payload, event_timestamp, received_at, created_at
                ) VALUES (
                    %(batch_id)s, %(sensor_id)s, %(event_type)s, %(payload)s, %(event_timestamp)s, NOW(), NOW()
                )
                """,
                {
                    "batch_id": batch_id,
                    "sensor_id": sensor_id,
                    "event_type": event_type,
                    "payload": Json(payload),
                    "event_timestamp": event_timestamp
                }
            )
            self.conn.commit()
            cursor.close()
            logger.debug(f"Successfully inserted telemetry event {event_type} for sensor {sensor_id}")
        except Exception as e:
            logger.error(f"Failed to insert telemetry event: {e}")
            if self.conn:
                self.conn.rollback()

    def close(self):
        """Close database connection."""
        if self.conn:
            self.conn.close()
            logger.info("Database connection closed")
