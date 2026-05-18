"""
VetraGuard Detection Engine - MQTT Subscriber

Subscribes to MQTT topics and receives telemetry from sensors.
"""

import json
import logging
import zlib
from typing import Callable, Optional
import paho.mqtt.client as mqtt


logger = logging.getLogger(__name__)


class MQTTSubscriber:
    """MQTT client that subscribes to sensor telemetry topics."""

    def __init__(self, config: dict, message_callback: Callable):
        """
        Initialize MQTT subscriber.

        Args:
            config: MQTT configuration dictionary
            message_callback: Callback function for received messages
        """
        self.config = config
        self.message_callback = message_callback
        self.client: Optional[mqtt.Client] = None
        self.connected = False

    def on_connect(self, client, userdata, flags, rc):
        """Callback when connected to MQTT broker."""
        if rc == 0:
            logger.info("Connected to MQTT broker")
            self.connected = True

            # Subscribe to all configured topics
            for topic in self.config.get("topics", []):
                client.subscribe(topic, qos=self.config.get("qos", 1))
                logger.info(f"Subscribed to topic: {topic}")
        else:
            logger.error(f"Failed to connect to MQTT broker. Return code: {rc}")
            self.connected = False

    def on_disconnect(self, client, userdata, rc):
        """Callback when disconnected from MQTT broker."""
        logger.warning(f"Disconnected from MQTT broker. Return code: {rc}")
        self.connected = False

    def on_message(self, client, userdata, msg):
        """Callback when message is received."""
        try:
            logger.debug(f"Received message on topic: {msg.topic}")

            payload = None
            
            # Try to interpret as uncompressed JSON first
            try:
                payload_str = msg.payload.decode("utf-8")
                payload = json.loads(payload_str)
            except (UnicodeDecodeError, json.JSONDecodeError):
                # Likely compressed data or invalid JSON
                pass

            # If not yet parsed, try decompressing
            if payload is None:
                try:
                    decompressed = zlib.decompress(msg.payload)
                    payload = json.loads(decompressed.decode("utf-8"))
                except zlib.error:
                     # Attempt to check if it is the legacy JSON wrapper format
                     try:
                        temp_payload = json.loads(msg.payload.decode("utf-8"))
                        if temp_payload.get("is_compressed", False):
                            compressed_data = bytes(temp_payload.get("compressed_data", []))
                            decompressed = zlib.decompress(compressed_data)
                            payload = json.loads(decompressed.decode("utf-8"))
                     except Exception:
                        pass

            if payload is None:
                logger.error("Failed to decode payload (neither valid JSON nor valid zlib)")
                return

            # Call the message callback
            self.message_callback(msg.topic, payload)

        except Exception as e:
            logger.error(f"Error processing MQTT message: {e}")

    def connect(self):
        """Connect to MQTT broker."""
        try:
            self.client = mqtt.Client(
                client_id=self.config.get("client_id", "vetraguard_detection")
            )

            # Set callbacks
            self.client.on_connect = self.on_connect
            self.client.on_disconnect = self.on_disconnect
            self.client.on_message = self.on_message

            # Set credentials if configured (required for non-anonymous brokers)
            username = self.config.get("username")
            password = self.config.get("password")
            if username:
                logger.info(f"Setting MQTT credentials for user: {username}")
                self.client.username_pw_set(username, password)

            # Connect to broker
            broker_host = self.config.get("broker_host", "localhost")
            broker_port = self.config.get("broker_port", 1883)
            keepalive = self.config.get("keepalive", 60)

            logger.info(f"Connecting to MQTT broker at {broker_host}:{broker_port}")
            self.client.connect(broker_host, broker_port, keepalive)

            # Start the network loop in a background thread
            self.client.loop_start()

            return True

        except Exception as e:
            logger.error(f"Failed to connect to MQTT broker: {e}")
            return False

    def disconnect(self):
        """Disconnect from MQTT broker."""
        if self.client:
            self.client.loop_stop()
            self.client.disconnect()
            logger.info("Disconnected from MQTT broker")

    def is_connected(self) -> bool:
        """Check if connected to MQTT broker."""
        return self.connected
