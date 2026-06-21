"""
VetraGuard Detection Engine - Main Application

Entry point for the detection engine.
"""

import json
import logging
import os
import signal
import sys
import time
import yaml
import queue
from datetime import datetime, timezone
from pathlib import Path

from mqtt_subscriber import MQTTSubscriber
from telemetry_parser import TelemetryParser
from rule_engine import RuleEngine
from alert_generator import AlertGenerator
from database import Database
from correlation_engine import CorrelationEngine
from ml_detector import MLDetector
from threat_intel import ThreatIntelEnricher
from sigma_sync import SigmaSyncService
from filter_engine import FilterEngine
from exclusion_enricher import ExclusionEnricher
from geoip import GeoIPEnricher



# Configure logging
logging.basicConfig(
    level=logging.INFO,
    format="%(asctime)s - %(name)s - %(levelname)s - %(message)s",
    handlers=[logging.StreamHandler(sys.stdout)],
)

logger = logging.getLogger(__name__)


class DetectionEngine:
    """Main detection engine application."""

    def __init__(self, config_path: str):
        """
        Initialize detection engine.

        Args:
            config_path: Path to engine configuration file
        """
        self.config = self._load_config(config_path)
        self.running = False

        # Initialize components
        self.database = None
        self.rule_engine = None
        self.alert_generator = None
        self.telemetry_parser = None
        self.mqtt_subscriber = None
        self.correlation_engine = None
        self.ml_detector = None
        self.geoip_enricher = None
        self.threat_intel_enricher = None
        self.sigma_sync = None
        self.filter_engine = None
        self.exclusion_enricher = None
        self.telemetry_queue = queue.Queue(maxsize=5000)

    def _load_config(self, config_path: str) -> dict:
        """Load configuration from YAML file, with env var overrides for secrets."""
        try:
            with open(config_path, "r") as f:
                config = yaml.safe_load(f)
                logger.info(f"Loaded configuration from {config_path}")

            # Allow environment variables to override YAML secrets.
            # This lets Docker Compose inject passwords from the root .env
            # without storing real credentials in the committed config file.
            import os
            if "database" in config:
                pg_pass = os.getenv("POSTGRES_PASSWORD")
                if pg_pass:
                    config["database"]["password"] = pg_pass
            if "mqtt" in config:
                mqtt_pass = os.getenv("MQTT_PASSWORD")
                if mqtt_pass:
                    config["mqtt"]["password"] = mqtt_pass

            # Inject VirusTotal API Key and enable VT lookups if key is present in environment
            if "exclusion_enricher" not in config:
                config["exclusion_enricher"] = {}
            vt_key = os.getenv("VIRUSTOTAL_API_KEY")
            if vt_key:
                config["exclusion_enricher"]["vt_api_key"] = vt_key
                config["exclusion_enricher"]["vt_enabled"] = True

            return config
        except Exception as e:
            logger.error(f"Failed to load configuration: {e}")
            sys.exit(1)

    def initialize(self):
        """Initialize all components."""
        logger.info("Initializing VetraGuard Detection Engine...")

        # Initialize database
        db_config = self.config.get("database", {})
        try:
            self.database = Database(db_config)
            
            # Initialize pre-detection filter engine
            try:
                self.filter_engine = FilterEngine(self.database)
                self.filter_engine.warm_from_disk()
            except Exception as e:
                logger.error(f"Failed to initialize FilterEngine: {e}")

            # Initialize exclusion enricher
            try:
                enricher_config = self.config.get("exclusion_enricher", {})
                if enricher_config.get("enabled", True):
                    self.exclusion_enricher = ExclusionEnricher(
                        self.database, self.config, replay_callback=self._replay_event
                    )
                    self.exclusion_enricher.start()
            except Exception as e:
                logger.error(f"Failed to initialize ExclusionEnricher: {e}")

        except Exception as e:
            logger.warning(f"Database initialization failed: {e}")
            logger.warning("Continuing without database storage")

        # Initialize rule engine — loads YAML file rules + approved DB (Sigma) rules
        rules_dir = self.config.get("rules", {}).get("directory", "config/rules")
        self.rule_engine = RuleEngine(rules_dir, database=self.database)

        # Initialize correlation engine (for multi-step attack detection)
        correlation_config = self.config.get("correlation", {})
        retention_minutes = correlation_config.get("retention_minutes", 120)
        self.correlation_engine = CorrelationEngine(retention_minutes=retention_minutes)

        # Initialize alert generator
        self.alert_generator = AlertGenerator(database=self.database, config=self.config)

        # Initialize telemetry parser
        self.telemetry_parser = TelemetryParser()

        # Initialize ML detector (loads models from disk)
        ml_config = self.config.get("ml", {})
        ml_enabled = ml_config.get("enabled", True)
        self.ml_detector = MLDetector(enabled=ml_enabled)
        self.ml_detector.database = self.database
        self.ml_detector.load()

        # Initialize MQTT subscriber
        mqtt_config = self.config.get("mqtt", {})
        self.mqtt_subscriber = MQTTSubscriber(mqtt_config)

        # Initialize Geo-IP enricher
        geoip_config = self.config.get("geoip", {})
        if geoip_config.get("enabled", False):
            self.geoip_enricher = GeoIPEnricher(
                country_db=geoip_config.get("country_db", "/app/geoip/GeoLite2-Country.mmdb"),
                asn_db=geoip_config.get("asn_db", "/app/geoip/GeoLite2-ASN.mmdb"),
            )
        else:
            logger.info("Geo-IP enrichment disabled in config")

        # Initialize Threat Intelligence enricher (OTX)
        ti_config = self.config.get("threat_intel", {})
        if ti_config.get("enabled", False):
            self.threat_intel_enricher = ThreatIntelEnricher(ti_config)
            self.threat_intel_enricher.start_background_fetch()
        else:
            logger.info("Threat intelligence enrichment disabled in config")

        # Initialize Sigma rule sync (starts background thread + initial sync)
        sigma_config = self.config.get("sigma_sync", {})
        if sigma_config.get("enabled", False):
            self.sigma_sync = SigmaSyncService(sigma_config, self.database)
            self.sigma_sync.start()
        else:
            logger.info("Sigma rule sync disabled in config")

        # Log loaded model inventory as structured JSON
        self._log_model_inventory()

        logger.info("Detection engine initialized successfully")

    def _log_model_inventory(self):
        """
        Log the model inventory as structured JSON records at startup.

        Each model file gets one JSON log line so that log-aggregation tools
        (e.g. Loki, CloudWatch, Datadog) can index and alert on model changes.

        Expected output:
            {"event": "model_loaded", "file": "network_clf.pkl",
             "size_bytes": 2097152, "size_human": "2.0 MB",
             "modified_at": "2025-04-20T14:32:00Z"}
        """
        ml_config   = self.config.get("ml", {})
        models_dir  = Path(ml_config.get("models_dir", "ml/models"))

        # Docker override: if /app/models exists (bind-mounted), prefer it
        docker_path = Path("/app/models")
        if docker_path.exists():
            models_dir = docker_path

        if not models_dir.exists():
            logger.warning(
                json.dumps({
                    "event":   "model_inventory_skipped",
                    "reason":  "models directory not found",
                    "path":    str(models_dir),
                })
            )
            return

        model_files = sorted(models_dir.rglob("*"))
        model_files = [f for f in model_files if f.is_file()]

        if not model_files:
            logger.warning(
                json.dumps({
                    "event":  "model_inventory_empty",
                    "path":   str(models_dir),
                    "reason": "no model files found — ML predictions will be disabled",
                })
            )
            return

        total_bytes = 0
        for model_file in model_files:
            stat        = model_file.stat()
            size_bytes  = stat.st_size
            total_bytes += size_bytes
            size_human  = self._human_size(size_bytes)
            modified_at = datetime.fromtimestamp(
                stat.st_mtime, tz=timezone.utc
            ).strftime("%Y-%m-%dT%H:%M:%SZ")

            logger.info(
                json.dumps({
                    "event":       "model_loaded",
                    "file":        model_file.name,
                    "size_bytes":  size_bytes,
                    "size_human":  size_human,
                    "modified_at": modified_at,
                    "path":        str(model_file),
                })
            )

        logger.info(
            json.dumps({
                "event":        "model_inventory_complete",
                "model_count":  len(model_files),
                "total_size":   self._human_size(total_bytes),
                "models_dir":   str(models_dir),
            })
        )

    @staticmethod
    def _human_size(size_bytes: int) -> str:
        """Convert bytes to a human-readable string."""
        for unit in ("B", "KB", "MB", "GB"):
            if size_bytes < 1024:
                return f"{size_bytes:.1f} {unit}"
            size_bytes /= 1024
        return f"{size_bytes:.1f} TB"

    def _handle_message(self, topic: str, payload: dict):
        """Process incoming MQTT message."""
        try:
            self._process_message_sync(topic, payload)
        except Exception as e:
            logger.error(f"Error processing MQTT message: {e}")

    def _process_message_sync(self, topic: str, payload: dict):
        """
        Handle incoming MQTT message synchronously.

        Args:
            topic: MQTT topic
            payload: Message payload
        """
        try:
            # Handle status/heartbeat messages separately from telemetry
            if "/agents/" in topic:
                parts = topic.split("/")
                if "agents" in parts:
                    idx = parts.index("agents")
                    if idx + 1 < len(parts):
                        sensor_id = parts[idx + 1]
                        if topic.endswith("/heartbeat"):
                            logger.info(f"💓 HEARTBEAT from {sensor_id}")
                            if self.database:
                                self.database.update_sensor_heartbeat(sensor_id, payload=payload)
                            return
                        elif topic.endswith("/status"):
                            is_online = payload.get("online", True)
                            logger.info(f"📡 STATUS from {sensor_id}: {'ONLINE' if is_online else 'OFFLINE'}")
                            if self.database:
                                if is_online:
                                    self.database.update_sensor_heartbeat(sensor_id, payload=payload)
                                else:
                                    self.database.mark_sensor_offline(sensor_id)
                            return

            # Log telemetry reception
            sensor_id = payload.get("sensor_id", "unknown")
            batch_id = payload.get("batch_id", 0)
            logger.info(f"📡 TELEMETRY RECEIVED from {sensor_id} (batch {batch_id}) on topic: {topic}")

            # Update sensor status in DB (mark as online)
            if self.database:
                self.database.update_sensor_heartbeat(sensor_id, payload=payload)

            # Parse telemetry batch
            events = self.telemetry_parser.parse_batch(topic, payload)

            benign_count = 0
            alert_count = 0
            correlation_count = 0

            # Evaluate each event against rules + ML
            for event in events:
                event["sensor_id"] = sensor_id  # Ensure sensor_id is in event for correlation

                # Fetch sensor mapping details (including endpoint profile)
                endpoint_profile = "standard"
                client_id = None
                if self.database:
                    _, client_id, sensor_ip, endpoint_profile = self.database._get_sensor_info(sensor_id)
                    event["endpoint_profile"] = endpoint_profile
                    event["client_id"] = client_id


                    # Enrich with sensor's IP address if src_ip/source_ip is missing or N/A
                    if (not event.get("src_ip") or event.get("src_ip") in ("N/A", "")) and sensor_ip:
                        event["src_ip"] = sensor_ip
                        event["source_ip"] = sensor_ip
                        if isinstance(event.get("raw_event"), dict):
                            if not event["raw_event"].get("src_ip") or event["raw_event"].get("src_ip") in ("N/A", ""):
                                event["raw_event"]["src_ip"] = sensor_ip
                            if not event["raw_event"].get("source_ip") or event["raw_event"].get("source_ip") in ("N/A", ""):
                                event["raw_event"]["source_ip"] = sensor_ip

                # Save raw telemetry event to the database
                if self.database:
                    self.database.insert_telemetry_event(sensor_id, batch_id, event)

                # ── Enrichment layer (runs before rule engine and ML) ────────
                if self.geoip_enricher:
                    event = self.geoip_enricher.enrich(event)

                if self.threat_intel_enricher:
                    event = self.threat_intel_enricher.enrich(event)

                # ── Pre-detection filtering and auto-enrichment ────────
                sensor_in_learning = False
                if self.database:
                    sensor_in_learning = self.database.is_sensor_in_learning_mode(sensor_id)


                # Enqueue process hash for auto-enrichment (non-blocking)
                if self.exclusion_enricher and event.get("process_hash"):
                    self.exclusion_enricher.enqueue_hash(
                        sha256=event["process_hash"],
                        process_name=event.get("process_name", ""),
                        publisher=event.get("process_publisher", ""),
                        signature_valid=bool(event.get("process_signature_valid", False)),
                    )

                # Pre-detection filter check
                if self.filter_engine:
                    drop, reason, in_shadow = self.filter_engine.should_filter(event, client_id)
                    if drop:
                        logger.debug(f"🟤 FILTERED [{reason}]: {event.get('event_type')}")
                        benign_count += 1
                        self._log_benign_event(event)
                        continue
                    elif in_shadow:
                        event["_shadow_filter_candidate"] = reason

                matches = self.rule_engine.evaluate(event)

                # ML prediction (runs regardless of rule result)
                ml_prediction = self.ml_detector.predict(event) if self.ml_detector else None

                matched_rule_id = None
                if matches:
                    alert_count += len(matches)
                    for match in matches:
                        # Determine detection source — hybrid if ML also fired
                        detection_source = "hybrid" if ml_prediction else "rule"
                        alert = self.alert_generator.generate_alert(
                            match, detection_source=detection_source, ml_prediction=ml_prediction,
                            learning_mode=sensor_in_learning
                        )
                        if alert:
                            self._process_alert(alert, event)
                        if not matched_rule_id:
                            matched_rule_id = match.get("rule_id")

                elif ml_prediction:
                    # ML-only detection — rule engine found nothing but ML is confident
                    alert_count += 1
                    alert = self.alert_generator.generate_ml_alert(
                        ml_prediction, event, learning_mode=sensor_in_learning
                    )
                    if alert:
                        self._process_alert(alert, event)

                else:
                    # Benign event — neither rule nor ML fired
                    benign_count += 1
                    self._log_benign_event(event)

                # ALWAYS add the event to the correlation engine exactly once!
                correlation_matches = self.correlation_engine.add_event(
                    event, matched_rule=matched_rule_id
                )
                correlation_count += len(correlation_matches)
                for corr_match in correlation_matches:
                    self._process_correlation_match(corr_match)

            # Summary log
            summary = (
                f"✅ BATCH PROCESSED: {len(events)} events | "
                f"🟢 {benign_count} benign | "
                f"🔴 {alert_count} alerts"
            )
            if correlation_count > 0:
                summary += f" | 🔗 {correlation_count} correlation matches"
            logger.info(summary)

        except Exception as e:
            logger.error(f"Error handling message: {e}")


    def _log_benign_event(self, event: dict):
        """
        Log a benign event (no rules matched).

        Args:
            event: Event dictionary
        """
        event_type = event.get("event_type", "unknown")
        sensor_type = event.get("sensor_type", "unknown")
        
        # Format event-specific details
        details = ""
        if sensor_type == "host":
            if "process_name" in event:
                details = f"Process: {event.get('process_name')}"
            elif "file_path" in event:
                details = f"File: {event.get('file_path')}"
            elif "destination_ip" in event:
                details = f"{event.get('source_ip')} → {event.get('destination_ip')}"
        elif sensor_type == "network":
            src = event.get("src_ip", event.get("source_ip", "?"))
            dst = event.get("dst_ip", event.get("destination_ip", "?"))
            details = f"{src} → {dst}"
        
        logger.info(f"  🟢 BENIGN: [{sensor_type.upper()}] {event_type} | {details}")

    def _process_alert(self, alert: dict, event: dict):
        """
        Process a generated alert.

        Args:
            alert: Alert dictionary
            event: Source event that triggered the alert
        """
        # Format severity with emoji
        severity_icons = {
            "critical": "🔴",
            "high": "🟠",
            "medium": "🟡",
            "low": "🔵",
        }
        icon = severity_icons.get(alert.get("severity", "medium").lower(), "⚠️")
        
        # Log alert with details
        logger.warning(
            f"  {icon} ALERT: [{alert['severity'].upper()}] {alert['rule_name']}\n"
            f"       Description: {alert['description']}\n"
            f"       Sensor: {alert.get('sensor_id', 'unknown')}"
        )

        # Send notifications based on configuration
        # (Future: email, syslog, webhook notifications)

    def _process_correlation_match(self, corr_match):
        """
        Process a correlation match (multi-step attack detected).

        Args:
            corr_match: CorrelationMatch object from correlation engine
        """
        severity_icons = {
            "critical": "🔴",
            "high": "🟠", 
            "medium": "🟡",
            "low": "🔵",
        }
        icon = severity_icons.get(corr_match.severity.lower(), "⚠️")
        
        # Log correlation alert with MITRE ATT&CK info
        mitre_info = ""
        if corr_match.mitre_attack:
            tactic = corr_match.mitre_attack.get("tactic", "")
            technique = corr_match.mitre_attack.get("technique", "")
            mitre_info = f"\n       MITRE ATT&CK: {tactic} / {technique}"
        
        logger.critical(
            f"  {icon} 🔗 CORRELATION ALERT: [{corr_match.severity.upper()}] {corr_match.pattern_name}\n"
            f"       ID: {corr_match.correlation_id}\n"
            f"       Description: {corr_match.description}\n"
            f"       Events in chain: {len(corr_match.events)}"
            f"{mitre_info}"
        )
        
        # Generate alert in database for correlation match
        if self.database:
            try:
                # Extract source and destination IPs from events in the chain
                src_ip = None
                dst_ip = None
                sensor_type = "network"
                event_type = "correlation"
                for e in corr_match.events:
                    if not src_ip:
                        src_ip = e.data.get("src_ip") or e.data.get("source_ip")
                    if not dst_ip:
                        dst_ip = e.data.get("dst_ip") or e.data.get("destination_ip")
                    sensor_type = e.data.get("sensor_type") or "network"
                    event_type = e.event_type

                alert_data = {
                    "rule_id": corr_match.correlation_id,
                    "rule_name": f"[CORRELATION] {corr_match.pattern_name}",
                    "severity": corr_match.severity,
                    "description": corr_match.description,
                    "event_ids": [e.event_id for e in corr_match.events],
                    "mitre_attack": corr_match.mitre_attack,
                    "correlation_id": corr_match.correlation_id,
                    "sensor_id": corr_match.events[-1].sensor_id if corr_match.events else "unknown",
                    "timestamp": corr_match.timestamp.isoformat(),
                    "status": "new",
                    "detection_source": "correlation",
                    "tags": ["correlation", corr_match.pattern_name.lower().replace(" ", "-")],
                    "source_ip": src_ip,
                    "destination_ip": dst_ip,
                    "sensor_type": sensor_type,
                    "event_type": event_type,
                    "raw_event": {
                        "events_in_chain": [
                            {
                                "event_id": e.event_id,
                                "event_type": e.event_type,
                                "timestamp": e.timestamp.isoformat(),
                                "src_ip": e.data.get("src_ip") or e.data.get("source_ip"),
                                "dst_ip": e.data.get("dst_ip") or e.data.get("destination_ip"),
                                "dst_port": e.data.get("dst_port"),
                                "process_name": e.data.get("process_name"),
                                "command_line": e.data.get("command_line") or e.data.get("cmdline")
                            } for e in corr_match.events
                        ]
                    }
                }
                self.database.insert_alert(alert_data)
            except Exception as e:
                logger.error(f"Failed to save correlation alert: {e}")

    def start(self):
        """Start the detection engine."""
        logger.info("Starting VetraGuard Detection Engine...")

        # Connect to MQTT broker
        if not self.mqtt_subscriber.connect():
            logger.error("Failed to connect to MQTT broker")
            return False

        self.running = True

        # Wait for connection
        timeout = 10
        while not self.mqtt_subscriber.is_connected() and timeout > 0:
            time.sleep(1)
            timeout -= 1

        if not self.mqtt_subscriber.is_connected():
            logger.error("MQTT connection timeout")
            return False

        logger.info("Detection engine started successfully")
        logger.info("Waiting for telemetry from sensors...")

        # Main loop processes the subscriber queue
        try:
            while self.running:
                try:
                    topic, payload = self.mqtt_subscriber.get_queue().get(timeout=0.1)
                    self._handle_message(topic, payload)
                except queue.Empty:
                    pass
                except Exception as e:
                    logger.error(f"Error processing queued message: {e}")
        except KeyboardInterrupt:
            logger.info("Received interrupt signal")

        return True

    def stop(self):
        """Stop the detection engine."""
        logger.info("Stopping detection engine...")
        self.running = False

        if self.mqtt_subscriber:
            self.mqtt_subscriber.disconnect()

        if self.geoip_enricher:
            self.geoip_enricher.close()

        # Threat intel background thread is a daemon — terminates automatically

        if self.filter_engine:
            self.filter_engine.stop()

        if self.exclusion_enricher:
            self.exclusion_enricher.stop()

        if self.database:
            self.database.close()

        logger.info("Detection engine stopped")

    def _replay_event(self, event: dict):
        """Re-evaluate an event through rule engine and ML detector during a compromise replay."""
        try:
            # Mark event context as replayed
            event["_replayed"] = True
            
            # Re-evaluate
            matches = self.rule_engine.evaluate(event)
            ml_prediction = self.ml_detector.predict(event) if self.ml_detector else None
            
            if matches:
                for match in matches:
                    alert = self.alert_generator.generate_alert(
                        match, detection_source="rule", ml_prediction=ml_prediction
                    )
                    if alert:
                        alert.setdefault("context", {})["replayed"] = True
                        alert["context"]["replay_reason"] = "compromised_exclusion"
                        self._process_alert(alert, event)
            elif ml_prediction:
                alert = self.alert_generator.generate_ml_alert(ml_prediction, event)
                if alert:
                    alert.setdefault("context", {})["replayed"] = True
                    alert["context"]["replay_reason"] = "compromised_exclusion"
                    self._process_alert(alert, event)
        except Exception as e:
            logger.error(f"Failed to replay event: {e}")


def signal_handler(sig, frame):
    """Handle shutdown signals."""
    logger.info("Shutdown signal received")
    if "engine" in globals():
        engine.stop()
    sys.exit(0)


def main():
    """Main entry point."""
    print("=" * 50)
    print("VetraGuard Detection Engine v1.0.0")
    print("=" * 50)
    print()

    # Register signal handlers
    signal.signal(signal.SIGINT, signal_handler)
    signal.signal(signal.SIGTERM, signal_handler)

    # Get config path
    config_path = os.getenv("CONFIG_PATH", "config/engine_config.yaml")

    # Initialize and start engine
    global engine
    engine = DetectionEngine(config_path)
    engine.initialize()
    engine.start()


if __name__ == "__main__":
    main()
