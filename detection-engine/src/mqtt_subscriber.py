"""
VetraGuard Detection Engine - MQTT Subscriber

Subscribes to MQTT topics and receives telemetry from sensors.
"""

import json
import logging
import queue
import zlib
import uuid
import threading
import time
from typing import Optional
import paho.mqtt.client as mqtt


logger = logging.getLogger(__name__)


class MQTTSubscriber:
    """MQTT client that subscribes to sensor telemetry topics."""

    def __init__(self, config: dict):
        """
        Initialize MQTT subscriber.

        Args:
            config: MQTT configuration dictionary
        """
        self.config = config
        self.client: Optional[mqtt.Client] = None
        self.connected = False
        self._is_reconnecting = False
        self._queue = queue.Queue()
        self._should_reconnect = True

    def on_connect(self, client, userdata, flags, rc):
        """Callback when connected to MQTT broker."""
        if rc == 0:
            logger.info("Connected to MQTT broker")
            self.connected = True

            # Subscribe to all configured topics
            for topic in self.config.get("topics", []):
                client.subscribe(topic, qos=self.config.get("qos", 1))
                logger.info(f"Subscribed to topic: {topic}")
            
            # Publish online status
            client.publish("pulse/engine/status", '{"status":"online"}', qos=1, retain=True)
        else:
            logger.error(f"Failed to connect to MQTT broker. Return code: {rc}")
            self.connected = False

    def on_disconnect(self, client, userdata, rc):
        """Callback when disconnected from MQTT broker."""
        logger.warning(f"Disconnected from MQTT broker. Return code: {rc}")
        self.connected = False
        if self._should_reconnect and rc != 0:
            if not self._is_reconnecting:
                self._is_reconnecting = True
                threading.Thread(target=self._reconnect_loop, daemon=True).start()

    def _reconnect_loop(self):
        """Reconnect loop with exponential backoff."""
        delay = 1.0
        max_delay = 60.0
        
        logger.info("Starting MQTT automatic reconnection loop...")
        try:
            while self._should_reconnect and not self.connected:
                try:
                    logger.info(f"Attempting to reconnect to MQTT broker in {delay:.1f}s...")
                    time.sleep(delay)
                    if not self._should_reconnect or self.connected:
                        break
                    self.client.reconnect()
                    # Wait a bit to check connection status
                    time.sleep(2.0)
                except Exception as e:
                    logger.warning(f"Reconnection attempt failed: {e}")
                    
                delay = min(delay * 2.0, max_delay)
        finally:
            self._is_reconnecting = False

    def _decompress_payload(self, data: bytes) -> bytes:
        """Decompress payload with a 10MB safety cap."""
        dobj = zlib.decompressobj()
        decompressed = dobj.decompress(data, max_length=10485760)
        if dobj.unconsumed_tail:
            raise ValueError("Compressed payload size exceeded safety limit (10MB)")
        return decompressed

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
                    decompressed = self._decompress_payload(msg.payload)
                    payload = json.loads(decompressed.decode("utf-8"))
                except (zlib.error, ValueError):
                     # Attempt to check if it is the legacy JSON wrapper format
                     try:
                        temp_payload = json.loads(msg.payload.decode("utf-8"))
                        if temp_payload.get("is_compressed", False):
                            compressed_data = bytes(temp_payload.get("compressed_data", []))
                            decompressed = self._decompress_payload(compressed_data)
                            payload = json.loads(decompressed.decode("utf-8"))
                     except Exception:
                        pass

            if payload is None:
                logger.error("Failed to decode payload (neither valid JSON nor valid zlib)")
                return

            # Put message on queue
            self._queue.put_nowait((msg.topic, payload))

        except Exception as e:
            logger.error(f"Error processing MQTT message: {e}")

    def get_queue(self) -> queue.Queue:
        """Get the message queue."""
        return self._queue

    def connect(self) -> bool:
        """Connect to MQTT broker."""
        try:
            base_id = self.config.get("client_id", "vetraguard_detection")
            client_id = f"{base_id}_{uuid.uuid4().hex[:8]}"
            
            self.client = mqtt.Client(client_id=client_id)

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

            # Enable TLS if configured
            tls_enabled = self.config.get("tls", False)
            if tls_enabled:
                ca_certs = self.config.get("tls_ca_cert")
                certfile = self.config.get("tls_certfile")
                keyfile = self.config.get("tls_keyfile")
                logger.info("Enabling TLS for MQTT connection")
                self.client.tls_set(ca_certs=ca_certs, certfile=certfile, keyfile=keyfile)

            # Set Last Will and Testament
            self.client.will_set(
                topic="pulse/engine/status",
                payload='{"status":"offline"}',
                qos=1,
                retain=True
            )

            # Connect to broker
            broker_host = self.config.get("broker_host", "localhost")
            broker_port = self.config.get("broker_port")
            if broker_port is None:
                broker_port = 8883 if tls_enabled else 1883
            keepalive = self.config.get("keepalive", 60)

            logger.info(f"Connecting to MQTT broker at {broker_host}:{broker_port}")
            self.client.connect(broker_host, broker_port, keepalive)

            # Start the network loop in a background thread
            self.client.loop_start()

            self._should_reconnect = True
            return True

        except Exception as e:
            logger.error(f"Failed to connect to MQTT broker: {e}")
            return False

    def disconnect(self):
        """Disconnect from MQTT broker."""
        self._should_reconnect = False
        if self.client:
            self.client.loop_stop()
            self.client.disconnect()
            logger.info("Disconnected from MQTT broker")

    def is_connected(self) -> bool:
        """Check if connected to MQTT broker."""
        return self.connected
