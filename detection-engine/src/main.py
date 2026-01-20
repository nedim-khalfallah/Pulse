"""
VetraGuard Detection Engine - Main Application

Entry point for the detection engine.
"""

import logging
import os
import signal
import sys
import time
import yaml
from pathlib import Path

from mqtt_subscriber import MQTTSubscriber
from telemetry_parser import TelemetryParser
from rule_engine import RuleEngine
from alert_generator import AlertGenerator
from database import Database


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

    def _load_config(self, config_path: str) -> dict:
        """Load configuration from YAML file."""
        try:
            with open(config_path, "r") as f:
                config = yaml.safe_load(f)
                logger.info(f"Loaded configuration from {config_path}")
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
        except Exception as e:
            logger.warning(f"Database initialization failed: {e}")
            logger.warning("Continuing without database storage")

        # Initialize rule engine
        rules_dir = self.config.get("rules", {}).get("directory", "config/rules")
        self.rule_engine = RuleEngine(rules_dir)

        # Initialize alert generator
        self.alert_generator = AlertGenerator(database=self.database)

        # Initialize telemetry parser
        self.telemetry_parser = TelemetryParser()

        # Initialize MQTT subscriber
        mqtt_config = self.config.get("mqtt", {})
        self.mqtt_subscriber = MQTTSubscriber(mqtt_config, self._handle_message)

        logger.info("Detection engine initialized successfully")

    def _handle_message(self, topic: str, payload: dict):
        """
        Handle incoming MQTT message.

        Args:
            topic: MQTT topic
            payload: Message payload
        """
        try:
            # Parse telemetry batch
            events = self.telemetry_parser.parse_batch(topic, payload)

            # Evaluate each event against rules
            for event in events:
                matches = self.rule_engine.evaluate(event)

                # Generate alerts for matches
                for match in matches:
                    alert = self.alert_generator.generate_alert(match)
                    if alert:
                        self._process_alert(alert)

        except Exception as e:
            logger.error(f"Error handling message: {e}")

    def _process_alert(self, alert: dict):
        """
        Process a generated alert.

        Args:
            alert: Alert dictionary
        """
        # Log alert
        logger.warning(
            f"ALERT: [{alert['severity'].upper()}] {alert['rule_name']} - {alert['description']}"
        )

        # Send notifications based on configuration
        # (Future: email, syslog, webhook notifications)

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

        # Main loop
        try:
            while self.running:
                time.sleep(1)
        except KeyboardInterrupt:
            logger.info("Received interrupt signal")

        return True

    def stop(self):
        """Stop the detection engine."""
        logger.info("Stopping detection engine...")
        self.running = False

        if self.mqtt_subscriber:
            self.mqtt_subscriber.disconnect()

        if self.database:
            self.database.close()

        logger.info("Detection engine stopped")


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
