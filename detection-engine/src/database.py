"""
VetraGuard Detection Engine - Database Interface

Manages PostgreSQL database connections and alert storage.
"""

import logging
import psycopg2
from psycopg2.pool import ThreadedConnectionPool
from psycopg2.extras import Json
from typing import Dict, Any, List, Optional, Tuple
import contextlib
import time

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
        self._pool: Optional[ThreadedConnectionPool] = None
        
        # Caching for performance (avoid repeated DB queries)
        self.sensor_client_cache: Dict[str, tuple] = {}  # serial_number -> (sensor_id, client_id, ip_address)
        self.client_settings_cache: Dict[int, dict] = {}  # client_id -> settings dict
        self.cache_ttl = config.get("sensor_cache_ttl", 3600)  # 1 hour default
        self._sensor_cache_timestamps: Dict[str, float] = {}
        self._client_settings_cache_timestamps: Dict[int, float] = {}
        
        # FilterEngine caches (global_config values)
        self._global_config_cache: Dict[str, str] = {}
        self._global_config_cache_ts: Dict[str, float] = {}
        self._global_config_cache_ttl: float = 60.0  # seconds
        
        self.connect()

    def connect(self):
        """Connect to PostgreSQL database by initializing the connection pool."""
        try:
            self._pool = ThreadedConnectionPool(
                minconn=2,
                maxconn=10,
                host=self.config.get("host", "localhost"),
                port=self.config.get("port", 5432),
                database=self.config.get("database", "pulse"),
                user=self.config.get("user", "postgres"),
                password=self.config.get("password", ""),
            )
            logger.info("Connected to PostgreSQL database (connection pool initialized)")
            logger.info("Database schema managed by backend migrations")
        except Exception as e:
            logger.error(f"Failed to initialize database connection pool: {e}")
            self._pool = None

    @property
    def conn(self):
        """Compatibility property to check if pool is active."""
        return self._pool

    @contextlib.contextmanager
    def connection(self):
        """Context manager to get a connection from the pool."""
        if not self.ensure_connection():
            raise psycopg2.OperationalError("Database connection pool is not active")
        conn = self._pool.getconn()
        try:
            yield conn
        except Exception as e:
            try:
                conn.rollback()
            except Exception as rollback_err:
                logger.error(f"Failed to rollback transaction: {rollback_err}")
            raise e
        finally:
            self._pool.putconn(conn)

    def ensure_connection(self) -> bool:
        """Ensure database connection pool is active; try to re-initialize if not."""
        if self._pool:
            conn = None
            try:
                conn = self._pool.getconn()
                with conn.cursor() as cursor:
                    cursor.execute("SELECT 1")
                self._pool.putconn(conn)
                return True
            except Exception as e:
                logger.warning(f"Database connection pool health check failed: {e}")
                if conn:
                    try:
                        self._pool.putconn(conn, close=True)
                    except Exception:
                        pass
                try:
                    self._pool.closeall()
                except Exception:
                    pass
                self._pool = None

        logger.info("Database connection pool not active. Attempting to reconnect...")
        self.connect()
        return self._pool is not None

    def _normalize_serial(self, sensor_serial: str) -> tuple:
        """
        Normalize sensor serial number.
        Returns:
            Tuple of (raw, prefixed, clean)
        """
        prefixed = f"pulse-agent-{sensor_serial}" if not sensor_serial.startswith("pulse-agent-") else sensor_serial
        clean_serial = sensor_serial.replace("pulse-agent-", "")
        return (sensor_serial, prefixed, clean_serial)
    
    def _get_sensor_info(self, sensor_serial: str) -> tuple:
        """
        Get sensor and client information by serial number or hostname fallback, with caching and TTL.
        
        Args:
            sensor_serial: Sensor serial number or identifier
            
        Returns:
            Tuple of (sensor_id, client_id, ip_address, endpoint_profile) or (None, None, None, 'standard') if not found
        """
        # Check cache and TTL first
        if sensor_serial in self.sensor_client_cache:
            cached_time = self._sensor_cache_timestamps.get(sensor_serial, 0)
            if time.time() - cached_time < self.cache_ttl:
                return self.sensor_client_cache[sensor_serial]
        
        try:
            _, prefixed, clean_serial = self._normalize_serial(sensor_serial)
            with self.connection() as conn:
                with conn.cursor() as cursor:
                    # Tolerant match: exact serial_number, prefixed serial_number, clean serial_number, or hostname fallback
                    cursor.execute(
                        """
                        SELECT id, client_id, ip_address, COALESCE(endpoint_profile, 'standard') FROM sensors 
                        WHERE (serial_number = %s OR serial_number = %s OR serial_number = %s OR LOWER(hostname) = LOWER(%s)) 
                          AND deleted_at IS NULL LIMIT 1
                        """,
                        (sensor_serial, prefixed, clean_serial, clean_serial)
                    )
                    result = cursor.fetchone()
                    conn.commit()
            
            if result:
                sensor_id, client_id, ip_address, endpoint_profile = result
                # Cache the result
                self.sensor_client_cache[sensor_serial] = (sensor_id, client_id, ip_address, endpoint_profile)
                self._sensor_cache_timestamps[sensor_serial] = time.time()
                logger.debug(f"Cached sensor mapping: {sensor_serial} -> sensor_id={sensor_id}, client_id={client_id}, ip_address={ip_address}, endpoint_profile={endpoint_profile}")
                return (sensor_id, client_id, ip_address, endpoint_profile)
            else:
                logger.warning(f"Sensor not found in database: {sensor_serial}")
                return (None, None, None, 'standard')
                
        except Exception as e:
            logger.error(f"Failed to lookup sensor {sensor_serial}: {e}")
            return (None, None, None, 'standard')
    
    def _get_client_settings(self, client_id: int) -> dict:
        """
        Get client telemetry settings, with caching and TTL.
        
        Args:
            client_id: Client ID
            
        Returns:
            Dictionary with client settings
        """
        # Check cache and TTL first
        if client_id in self.client_settings_cache:
            cached_time = self._client_settings_cache_timestamps.get(client_id, 0)
            if time.time() - cached_time < self.cache_ttl:
                return self.client_settings_cache[client_id]
        
        try:
            with self.connection() as conn:
                with conn.cursor() as cursor:
                    cursor.execute(
                        "SELECT store_telemetry_events, telemetry_retention_days, settings FROM clients WHERE id = %s LIMIT 1",
                        (client_id,)
                    )
                    result = cursor.fetchone()
                    conn.commit()
            
            if result:
                settings_json = result[2] if result[2] is not None else {}
                if isinstance(settings_json, str):
                    try:
                        import json
                        settings_json = json.loads(settings_json)
                    except Exception:
                        settings_json = {}

                settings = {
                    "store_telemetry_events": result[0] if result[0] is not None else False,
                    "telemetry_retention_days": result[1] if result[1] is not None else 30,
                    "expected_countries": settings_json.get("expected_countries", None)
                }
                # Cache the result
                self.client_settings_cache[client_id] = settings
                self._client_settings_cache_timestamps[client_id] = time.time()
                return settings
            else:
                return {"store_telemetry_events": False, "telemetry_retention_days": 30, "expected_countries": None}
                
        except Exception as e:
            logger.error(f"Failed to get client settings for client_id={client_id}: {e}")
            return {"store_telemetry_events": False, "telemetry_retention_days": 30, "expected_countries": None}

    def get_client_settings(self, client_id: int) -> dict:
        """
        Public wrapper to retrieve dynamically cached client settings.
        """
        return self._get_client_settings(client_id)

    def get_ml_thresholds(self, pipeline: str, client_id: int) -> dict:
        """
        Return per-client ML threshold overrides merged with system defaults.
        Results are TTL-cached for 60 seconds to avoid per-event DB round trips.
        Falls back to empty dict (caller merges with file-based defaults).
        """
        cache_key = f"ml_thresholds_{pipeline}_{client_id}"
        now = time.time()
        if cache_key in self.client_settings_cache:
            if now - self._client_settings_cache_timestamps.get(cache_key, 0) < 60:
                return self.client_settings_cache[cache_key]
        try:
            with self.connection() as conn:
                with conn.cursor() as cursor:
                    # Client-specific override first
                    cursor.execute("""
                        SELECT value FROM global_config
                        WHERE key = %s AND client_id = %s LIMIT 1
                    """, (f"ml_{pipeline}_thresholds", client_id))
                    row = cursor.fetchone()
                    if not row:
                        # Fall back to system-wide default
                        cursor.execute("""
                            SELECT value FROM global_config
                            WHERE key = %s AND client_id IS NULL LIMIT 1
                        """, (f"ml_{pipeline}_thresholds",))
                        row = cursor.fetchone()
                    result = row[0] if row else {}
                    self.client_settings_cache[cache_key] = result
                    self._client_settings_cache_timestamps[cache_key] = now
                    return result
        except Exception as e:
            logger.error(f"get_ml_thresholds failed: {e}")
            return {}

    def get_client_webhook_url(self, client_id: int) -> Optional[str]:
        """
        Get the configured webhook URL for a client, cached for 5 minutes (300 seconds).
        """
        cache_key = f"webhook_url_{client_id}"
        now = time.time()
        if cache_key in self.client_settings_cache:
            if now - self._client_settings_cache_timestamps.get(cache_key, 0) < 300:
                return self.client_settings_cache[cache_key]
        try:
            with self.connection() as conn:
                with conn.cursor() as cursor:
                    # Client-specific webhook URL override
                    cursor.execute("""
                        SELECT value FROM global_config
                        WHERE key = 'webhook_url' AND client_id = %s LIMIT 1
                    """, (client_id,))
                    row = cursor.fetchone()
                    if not row:
                        # System-wide webhook URL default
                        cursor.execute("""
                            SELECT value FROM global_config
                            WHERE key = 'webhook_url' AND client_id IS NULL LIMIT 1
                        """)
                        row = cursor.fetchone()
                    
                    result = None
                    if row:
                        val = row[0]
                        if isinstance(val, str):
                            result = val
                        elif isinstance(val, dict) and "url" in val:
                            result = val["url"]
                        else:
                            result = str(val) if val else None
                            
                    self.client_settings_cache[cache_key] = result
                    self._client_settings_cache_timestamps[cache_key] = now
                    return result
        except Exception as e:
            logger.error(f"get_client_webhook_url failed: {e}")
            return None

    def insert_alert(self, alert: Dict[str, Any]):
        """
        Insert an alert into the database using backend schema.

        Args:
            alert: Alert dictionary from detection engine
        """
        try:
            # Get sensor_id, client_id, and sensor_ip from sensor serial number
            sensor_serial = alert.get("sensor_id")
            sensor_id, client_id, sensor_ip, _ = self._get_sensor_info(sensor_serial)
            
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
                "mitre_attack": (lambda m: dict(
                    m,
                    technique_id=m.get("technique", "").split(" - ", 1)[0].strip() if " - " in m.get("technique", "") else
                                 m.get("technique", "").split(" ", 1)[0].strip() if (m.get("technique") and m.get("technique", "").split(" ", 1)[0].startswith("T")) else
                                 m.get("technique_ids")[0] if (isinstance(m.get("technique_ids"), list) and m.get("technique_ids")) else m.get("technique_id"),
                    technique=m.get("technique", "").split(" - ", 1)[1].strip() if " - " in m.get("technique", "") else
                              m.get("technique", "").split(" ", 1)[1].strip() if (m.get("technique") and m.get("technique", "").split(" ", 1)[0].startswith("T") and len(m.get("technique", "").split(" ", 1)) > 1) else
                              m.get("technique")
                ) if isinstance(m, dict) else {})(alert.get("mitre_attack") or {}),
                # ML enrichment fields
                "detection_source": alert.get("detection_source", "rule"),
                "ml_class": alert.get("ml_class"),
                "ml_confidence": alert.get("ml_confidence"),
                "ml_probabilities": alert.get("ml_probabilities", {}),
                "ml_explanation": alert.get("ml_explanation"),
                "feature_vector": alert.get("feature_vector"),
                # Geo-IP enrichment fields
                "source_country": alert.get("source_country"),
                "source_country_code": alert.get("source_country_code"),
                "source_asn": alert.get("source_asn"),
                "source_asn_org": alert.get("source_asn_org"),
                "destination_country": alert.get("destination_country"),
                "destination_country_code": alert.get("destination_country_code"),
                "destination_asn": alert.get("destination_asn"),
                "destination_asn_org": alert.get("destination_asn_org"),
                # Threat intel enrichment fields
                "is_known_ioc": alert.get("is_known_ioc", False),
                "ioc_type": alert.get("ioc_type"),
                "ioc_source": alert.get("ioc_source"),
                "is_known_ioc_hash": alert.get("is_known_ioc_hash", False),
                "ioc_hash_type": alert.get("ioc_hash_type"),
                "ioc_hash_source": alert.get("ioc_hash_source"),
                # Confidence score
                "confidence": alert.get("confidence", 75),
            }

            # Merge any pre-existing context fields (e.g. learning_mode, replayed)
            if isinstance(alert.get("context"), dict):
                context.update(alert["context"])

            # Map exclusion_shadow_candidate if present
            if alert.get("exclusion_shadow_candidate"):
                context["exclusion_shadow_candidate"] = alert["exclusion_shadow_candidate"]

            signature_id = alert.get("signature_id")

            with self.connection() as conn:
                with conn.cursor() as cursor:
                    cursor.execute(
                        """
                        INSERT INTO alerts (
                            client_id, sensor_id, signature_id, severity, current_state,
                            title, description, context, detected_at, exclusion_shadow_candidate
                        ) VALUES (
                            %(client_id)s, %(sensor_id)s, %(signature_id)s, %(severity)s, %(current_state)s,
                            %(title)s, %(description)s, %(context)s, %(detected_at)s, %(exclusion_shadow_candidate)s
                        ) RETURNING id
                    """,
                        {
                            "client_id": client_id,
                            "sensor_id": sensor_id,
                            "signature_id": signature_id,
                            "severity": alert.get("severity", "medium"),
                            "current_state": alert.get("status", "new"),
                            "title": alert.get("rule_name", "Unknown Alert"),
                            "description": alert.get("description"),
                            "context": Json(context),
                            "detected_at": alert.get("timestamp"),
                            "exclusion_shadow_candidate": Json(alert.get("exclusion_shadow_candidate")) if alert.get("exclusion_shadow_candidate") else None
                        },
                    )
                    fetch_res = cursor.fetchone()
                    inserted_id = fetch_res[0] if fetch_res else None
                    conn.commit()
            
            if inserted_id:
                logger.info(f"Successfully inserted alert: {alert.get('rule_name')}")
                
                # Trigger Webhook notification if condition met
                status = alert.get("status", "new")
                severity = alert.get("severity", "medium").lower()
                if status == "new" and severity in ("critical", "high"):
                    webhook_url = self.get_client_webhook_url(client_id)
                    if webhook_url:
                        try:
                            alert_copy = dict(alert)
                            alert_copy["id"] = inserted_id
                            
                            from notification_dispatcher import WebhookNotifier
                            WebhookNotifier.notify(alert_copy, webhook_url)
                        except Exception as werr:
                            logger.error(f"Failed to dispatch webhook: {werr}")

            return inserted_id

        except Exception as e:
            logger.error(f"Failed to insert alert: {e}")
            return None

    def get_recent_alerts(self, limit: int = 100) -> list:
        """Get recent alerts from database using backend schema."""
        try:
            with self.connection() as conn:
                with conn.cursor() as cursor:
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
                    conn.commit()
            return alerts

        except Exception as e:
            logger.error(f"Failed to get recent alerts: {e}")
            return []

    def update_sensor_heartbeat(self, sensor_serial: str, ip_address: str = None, payload: dict = None):
        """
        Update sensor heartbeat and last seen time in the database.
        This ensures the backend's HeartbeatMonitorService sees the sensor as 'active'.
        """
        try:
            _, prefixed, clean_serial = self._normalize_serial(sensor_serial)
            
            with self.connection() as conn:
                with conn.cursor() as cursor:
                    # Resolve sensor ID and client subscription status
                    cursor.execute(
                        """
                        SELECT s.id, s.hostname, c.is_active, c.subscription_status 
                        FROM sensors s
                        LEFT JOIN clients c ON s.client_id = c.id
                        WHERE (s.serial_number = %s OR s.serial_number = %s OR s.serial_number = %s OR LOWER(s.hostname) = LOWER(%s)) 
                          AND s.deleted_at IS NULL
                        """,
                        (sensor_serial, prefixed, clean_serial, clean_serial)
                    )
                    row = cursor.fetchone()
                    
                    if row:
                        sensor_id = row[0]
                        is_active = row[2]
                        sub_status = row[3]

                        target_status = 'active'
                        if is_active is False or sub_status == 'suspended':
                            target_status = 'suspended'
                        elif sub_status == 'cancelled':
                            target_status = 'decommissioned'
                        
                        # Update sensors table
                        if ip_address:
                            cursor.execute(
                                "UPDATE sensors SET last_heartbeat_at = NOW(), last_seen_at = NOW(), status = %s, ip_address = %s WHERE id = %s",
                                (target_status, ip_address, sensor_id)
                            )
                        else:
                            cursor.execute(
                                "UPDATE sensors SET last_heartbeat_at = NOW(), last_seen_at = NOW(), status = %s WHERE id = %s",
                                (target_status, sensor_id)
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
                            
                            # Update posture, OS, and health in metadata
                            posture_data = payload.get("posture")
                            health_data = payload.get("health")
                            if posture_data or os_version or health_data:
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
                                    if health_data:
                                        existing_meta["health_data"] = health_data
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
                                    if health_data:
                                        new_meta["health_data"] = health_data
                                    cursor.execute(
                                        "INSERT INTO sensor_metadata (sensor_id, metadata, created_at, updated_at) VALUES (%s, %s, NOW(), NOW())",
                                        (sensor_id, json.dumps(new_meta))
                                    )
                                
                        logger.debug(f"Updated heartbeat for sensor {sensor_serial}")
                    else:
                        logger.debug(f"Heartbeat update: No active sensor found with serial {sensor_serial}")
                    
                    conn.commit()
        except Exception as e:
            logger.error(f"Failed to update heartbeat for sensor {sensor_serial}: {e}")

    def mark_sensor_offline(self, sensor_serial: str):
        """
        Explicitly mark a sensor as offline in the database.
        Usually called when an MQTT LWT (Last Will) message is received.
        """
        try:
            _, prefixed, clean_serial = self._normalize_serial(sensor_serial)
            with self.connection() as conn:
                with conn.cursor() as cursor:
                    cursor.execute(
                        """
                        UPDATE sensors SET status = 'inactive', last_seen_at = NOW() 
                        WHERE (serial_number = %s OR serial_number = %s OR serial_number = %s OR LOWER(hostname) = LOWER(%s)) AND deleted_at IS NULL
                        """,
                        (sensor_serial, prefixed, clean_serial, clean_serial)
                    )
                    
                    if cursor.rowcount > 0:
                        logger.info(f"Sensor {sensor_serial} marked as OFFLINE")
                    
                    conn.commit()
        except Exception as e:
            logger.error(f"Failed to mark sensor {sensor_serial} as offline: {e}")

    def insert_telemetry_event(self, sensor_serial: str, batch_id: int, event: dict):
        """
        Insert a raw telemetry event into the telemetry_events database table.
        """
        try:
            from datetime import datetime, timezone

            # Resolve sensor_id, client_id, and sensor_ip from serial number
            sensor_id, client_id, sensor_ip, _ = self._get_sensor_info(sensor_serial)
            if sensor_id is None:
                logger.warning(f"Telemetry event dropped: sensor {sensor_serial} not found in database.")
                return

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

            with self.connection() as conn:
                with conn.cursor() as cursor:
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
                    conn.commit()
            logger.debug(f"Successfully inserted telemetry event {event_type} for sensor {sensor_id}")
        except Exception as e:
            logger.error(f"Failed to insert telemetry event: {e}")

    def get_client_id_for_sensor(self, sensor_serial: str) -> Optional[int]:
        """Get the client_id associated with a sensor serial number."""
        try:
            _, client_id, _, _ = self._get_sensor_info(sensor_serial)
            return client_id
        except Exception as e:
            logger.error(f"Error getting client ID for sensor {sensor_serial}: {e}")
            return None

    def is_sensor_in_learning_mode(self, sensor_serial: str) -> bool:
        """Check if a sensor is currently in learning mode."""
        try:
            sensor_id, _, _, _ = self._get_sensor_info(sensor_serial)
            if not sensor_id:
                return False
            
            with self.connection() as conn:
                with conn.cursor() as cursor:
                    cursor.execute("SELECT status FROM sensors WHERE id = %s", (sensor_id,))
                    row = cursor.fetchone()
                    conn.commit()
            
            if row and row[0] == 'learning':
                return True
            return False
        except Exception as e:
            logger.error(f"Error checking learning mode for sensor {sensor_serial}: {e}")
            return False

    def get_client_exclusions(self, client_id: Optional[int]) -> List[dict]:
        """Fetch active client-specific and global exclusions."""
        try:
            with self.connection() as conn:
                with conn.cursor() as cursor:
                    cursor.execute(
                        """
                        SELECT id, name, source, conditions, shadow_until, rule_id, ml_class, auto_approved, client_id, sensor_id, expires_at
                        FROM client_exclusions
                        WHERE is_enabled = true
                          AND (client_id = %s OR client_id IS NULL)
                        ORDER BY (client_id IS NULL) ASC, id ASC
                        """,
                        (client_id,)
                    )
                    rows = cursor.fetchall()
                    conn.commit()
            
            exclusions = []
            for row in rows:
                exclusions.append({
                    "id": row[0],
                    "name": row[1],
                    "source": row[2],
                    "conditions": row[3],
                    "shadow_until": row[4],
                    "rule_id": row[5],
                    "ml_class": row[6],
                    "auto_approved": row[7],
                    "client_id": row[8],
                    "sensor_id": row[9],
                    "expires_at": row[10],
                })
            return exclusions
        except Exception as e:
            logger.error(f"Failed to fetch exclusions for client_id {client_id}: {e}")
            return []

    def get_global_config_value(self, key: str, default: str = "") -> str:
        """Get a value from the global_config table with caching."""
        now = time.time()
        if key in self._global_config_cache:
            ts = self._global_config_cache_ts.get(key, 0.0)
            if now - ts < self._global_config_cache_ttl:
                return self._global_config_cache[key]
        
        try:
            with self.connection() as conn:
                with conn.cursor() as cursor:
                    # Using #>> '{}' operator to extract JSON value as plain text
                    cursor.execute("SELECT value #>> '{}' FROM global_config WHERE key = %s LIMIT 1", (key,))
                    row = cursor.fetchone()
                    conn.commit()
            
            if row and row[0] is not None:
                val = str(row[0])
            else:
                val = default
            
            # Cache the result
            self._global_config_cache[key] = val
            self._global_config_cache_ts[key] = now
            return val
        except Exception as e:
            logger.warning(f"Failed to fetch global config key '{key}': {e}. Using default: '{default}'")
            return default

    def batch_update_exclusion_hits(self, hits: Dict[int, int]) -> None:
        """Batch update hit counts and last hit times for exclusions."""
        if not hits:
            return
        
        try:
            data = [(delta, excl_id) for excl_id, delta in hits.items()]
            with self.connection() as conn:
                with conn.cursor() as cursor:
                    cursor.executemany(
                        """
                        UPDATE client_exclusions
                        SET hit_count = hit_count + %s,
                            last_hit_at = NOW()
                        WHERE id = %s
                        """,
                        data
                    )
                conn.commit()
            logger.debug(f"Successfully updated hit counts for {len(hits)} exclusions")
        except Exception as e:
            logger.error(f"Failed to batch update exclusion hit counts: {e}")

    def insert_suppressed_event(self, exclusion_id: int, client_id: Optional[int], sensor_serial: str, event_type: str, event_payload: dict) -> None:
        """Insert a suppressed event into suppressed_events audit table."""
        try:
            # Resolve sensor_serial string to database sensor integer ID
            db_sensor_id = None
            if sensor_serial:
                db_sensor_id, _, _, _ = self._get_sensor_info(sensor_serial)
            
            with self.connection() as conn:
                with conn.cursor() as cursor:
                    cursor.execute(
                        """
                        INSERT INTO suppressed_events (exclusion_id, client_id, sensor_id, event_type, event_payload)
                        VALUES (%s, %s, %s, %s, %s)
                        """,
                        (exclusion_id, client_id, db_sensor_id, event_type, Json(event_payload))
                    )
                conn.commit()
            logger.debug(f"Successfully logged suppressed event for exclusion {exclusion_id}")
        except Exception as e:
            logger.error(f"Failed to insert suppressed event: {e}")

    def get_suppressed_events_for_exclusion(self, exclusion_id: int) -> list:
        """Fetch all suppressed events for a specific exclusion from the DB."""
        try:
            with self.connection() as conn:
                with conn.cursor() as cursor:
                    cursor.execute(
                        """
                        SELECT 
                            se.exclusion_id,
                            s.serial_number AS sensor_id,
                            se.event_type,
                            se.event_payload->>'process_name' AS process_name,
                            se.event_payload->>'src_ip' AS src_ip,
                            se.suppressed_at
                        FROM suppressed_events se
                        LEFT JOIN sensors s ON se.sensor_id = s.id
                        WHERE se.exclusion_id = %s
                        ORDER BY se.suppressed_at DESC
                        """,
                        (exclusion_id,)
                    )
                    rows = cursor.fetchall()
                    conn.commit()
            
            results = []
            for row in rows:
                exclusion_id_val, sensor_id_val, event_type, process_name, src_ip, suppressed_at = row
                results.append({
                    "exclusion_id": exclusion_id_val,
                    "sensor_id": sensor_id_val,
                    "event_type": event_type,
                    "process_name": process_name,
                    "src_ip": src_ip,
                    "timestamp": suppressed_at.isoformat() if hasattr(suppressed_at, "isoformat") else str(suppressed_at)
                })
            return results
        except Exception as e:
            logger.error(f"Failed to fetch suppressed events for exclusion {exclusion_id}: {e}")
            return []

    def delete_expired_suppressed_events(self, days: int = 90) -> None:
        """Delete suppressed events older than the retention period."""
        try:
            with self.connection() as conn:
                with conn.cursor() as cursor:
                    cursor.execute(
                        "DELETE FROM suppressed_events WHERE suppressed_at < NOW() - INTERVAL %s",
                        (f"{days} days",)
                    )
                conn.commit()
            logger.info(f"Deleted suppressed events older than {days} days")
        except Exception as e:
            logger.error(f"Failed to delete expired suppressed events: {e}")

    def close(self):
        """Close database connection pool."""
        if self._pool:
            try:
                self._pool.closeall()
                logger.info("Database connection pool closed")
            except Exception as e:
                logger.error(f"Failed to close database connection pool: {e}")
            self._pool = None
