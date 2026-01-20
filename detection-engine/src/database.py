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
        self.connect()

    def connect(self):
        """Connect to PostgreSQL database."""
        try:
            self.conn = psycopg2.connect(
                host=self.config.get("host", "localhost"),
                port=self.config.get("port", 5432),
                database=self.config.get("database", "vetraguard"),
                user=self.config.get("user", "postgres"),
                password=self.config.get("password", ""),
            )
            logger.info("Connected to PostgreSQL database")
            self._initialize_schema()
        except Exception as e:
            logger.error(f"Failed to connect to database: {e}")
            self.conn = None

    def _initialize_schema(self):
        """Create database tables if they don't exist."""
        if not self.conn:
            return

        try:
            cursor = self.conn.cursor()

            # Create alerts table
            cursor.execute("""
                CREATE TABLE IF NOT EXISTS alerts (
                    id UUID PRIMARY KEY,
                    timestamp TIMESTAMPTZ NOT NULL,
                    severity VARCHAR(20) NOT NULL,
                    rule_id VARCHAR(50) NOT NULL,
                    rule_name VARCHAR(255) NOT NULL,
                    description TEXT,
                    sensor_id VARCHAR(100),
                    sensor_type VARCHAR(50),
                    event_type VARCHAR(100),
                    source_ip INET,
                    destination_ip INET,
                    raw_event JSONB,
                    recommended_actions JSONB,
                    status VARCHAR(20) DEFAULT 'new',
                    tags JSONB,
                    mitre_attack JSONB,
                    created_at TIMESTAMPTZ DEFAULT NOW()
                );
            """)

            # Create index on timestamp for faster queries
            cursor.execute("""
                CREATE INDEX IF NOT EXISTS idx_alerts_timestamp 
                ON alerts(timestamp DESC);
            """)

            # Create index on severity
            cursor.execute("""
                CREATE INDEX IF NOT EXISTS idx_alerts_severity 
                ON alerts(severity);
            """)

            # Create index on status
            cursor.execute("""
                CREATE INDEX IF NOT EXISTS idx_alerts_status 
                ON alerts(status);
            """)

            self.conn.commit()
            cursor.close()
            logger.info("Database schema initialized")

        except Exception as e:
            logger.error(f"Failed to initialize database schema: {e}")

    def insert_alert(self, alert: Dict[str, Any]):
        """
        Insert an alert into the database.

        Args:
            alert: Alert dictionary
        """
        if not self.conn:
            logger.warning("No database connection, cannot insert alert")
            return

        try:
            cursor = self.conn.cursor()

            cursor.execute(
                """
                INSERT INTO alerts (
                    id, timestamp, severity, rule_id, rule_name, description,
                    sensor_id, sensor_type, event_type, source_ip, destination_ip,
                    raw_event, recommended_actions, status, tags, mitre_attack
                ) VALUES (
                    %(alert_id)s, %(timestamp)s, %(severity)s, %(rule_id)s, %(rule_name)s,
                    %(description)s, %(sensor_id)s, %(sensor_type)s, %(event_type)s,
                    %(source_ip)s, %(destination_ip)s, %(raw_event)s,
                    %(recommended_actions)s, %(status)s, %(tags)s, %(mitre_attack)s
                )
            """,
                {
                    "alert_id": alert.get("alert_id"),
                    "timestamp": alert.get("timestamp"),
                    "severity": alert.get("severity"),
                    "rule_id": alert.get("rule_id"),
                    "rule_name": alert.get("rule_name"),
                    "description": alert.get("description"),
                    "sensor_id": alert.get("sensor_id"),
                    "sensor_type": alert.get("sensor_type"),
                    "event_type": alert.get("event_type"),
                    "source_ip": alert.get("source_ip"),
                    "destination_ip": alert.get("destination_ip"),
                    "raw_event": Json(alert.get("raw_event", {})),
                    "recommended_actions": Json(alert.get("recommended_actions", [])),
                    "status": alert.get("status"),
                    "tags": Json(alert.get("tags", [])),
                    "mitre_attack": Json(alert.get("mitre_attack", {})),
                },
            )

            self.conn.commit()
            cursor.close()

        except Exception as e:
            logger.error(f"Failed to insert alert: {e}")
            self.conn.rollback()

    def get_recent_alerts(self, limit: int = 100) -> list:
        """Get recent alerts from database."""
        if not self.conn:
            return []

        try:
            cursor = self.conn.cursor()
            cursor.execute(
                """
                SELECT id, timestamp, severity, rule_name, description, status
                FROM alerts
                ORDER BY timestamp DESC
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

    def close(self):
        """Close database connection."""
        if self.conn:
            self.conn.close()
            logger.info("Database connection closed")
