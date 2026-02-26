"""
MQTT Monitor for VetraGuard Host Sensor
Subscribes to the MQTT broker and displays telemetry data in a readable format.
"""

import json
import zlib
import paho.mqtt.client as mqtt
from datetime import datetime
import sys

# MQTT Configuration (matching sensor_config.json)
BROKER_HOST = "localhost"
BROKER_PORT = 1883
TOPIC = "vetraguard/telemetry/host"
CLIENT_ID = "vetraguard_test_monitor"

# Colors for console output
class Colors:
    HEADER = '\033[95m'
    OKBLUE = '\033[94m'
    OKCYAN = '\033[96m'
    OKGREEN = '\033[92m'
    WARNING = '\033[93m'
    FAIL = '\033[91m'
    ENDC = '\033[0m'
    BOLD = '\033[1m'
    UNDERLINE = '\033[4m'

def print_separator():
    print(Colors.OKCYAN + "=" * 80 + Colors.ENDC)

def print_header(text):
    print(Colors.HEADER + Colors.BOLD + text + Colors.ENDC)

def format_timestamp(timestamp_ms):
    """Convert Unix milliseconds to readable datetime."""
    return datetime.fromtimestamp(timestamp_ms / 1000.0).strftime('%Y-%m-%d %H:%M:%S.%f')[:-3]

def print_telemetry_batch(payload):
    """Parse and display telemetry batch in a readable format."""
    try:
        data = json.loads(payload)
        
        print_separator()
        print_header(f"📊 TELEMETRY BATCH RECEIVED")
        print(f"{Colors.OKBLUE}Sensor ID:{Colors.ENDC} {data.get('sensor_id', 'N/A')}")
        print(f"{Colors.OKBLUE}Batch ID:{Colors.ENDC} {data.get('batch_id', 'N/A')}")
        print(f"{Colors.OKBLUE}Timestamp:{Colors.ENDC} {format_timestamp(data.get('timestamp_ms', 0))}")
        print()
        
        # Process Events
        process_events = data.get('process_events', [])
        if process_events:
            print_header(f"🔄 PROCESS EVENTS ({len(process_events)})")
            for idx, event in enumerate(process_events, 1):
                print(f"\n{Colors.OKGREEN}[{idx}] {event.get('event_type', 'unknown').upper()}{Colors.ENDC}")
                print(f"  Timestamp: {format_timestamp(event.get('timestamp_ms', 0))}")
                print(f"  Process ID: {event.get('process_id')}")
                print(f"  Parent PID: {event.get('parent_process_id')}")
                print(f"  Process: {event.get('process_name')}")
                print(f"  Command: {event.get('command_line')}")
                print(f"  User: {event.get('user')}")
                print(f"  Session: {event.get('session_id')}")
        
        # File Events
        file_events = data.get('file_events', [])
        if file_events:
            print()
            print_header(f"📁 FILE EVENTS ({len(file_events)})")
            for idx, event in enumerate(file_events, 1):
                print(f"\n{Colors.WARNING}[{idx}] {event.get('event_type', 'unknown').upper()}{Colors.ENDC}")
                print(f"  Timestamp: {format_timestamp(event.get('timestamp_ms', 0))}")
                print(f"  File: {event.get('file_path')}")
                print(f"  Process ID: {event.get('process_id')}")
                print(f"  Process: {event.get('process_name')}")
        
        # Network Events
        network_events = data.get('network_events', [])
        if network_events:
            print()
            print_header(f"🌐 NETWORK EVENTS ({len(network_events)})")
            for idx, event in enumerate(network_events, 1):
                print(f"\n{Colors.OKCYAN}[{idx}] {event.get('event_type', 'unknown').upper()}{Colors.ENDC}")
                print(f"  Timestamp: {format_timestamp(event.get('timestamp_ms', 0))}")
                print(f"  Process ID: {event.get('process_id')}")
                print(f"  Process: {event.get('process_name')}")
                print(f"  Protocol: {event.get('protocol')}")
                print(f"  Source: {event.get('source_ip')}:{event.get('source_port')}")
                print(f"  Destination: {event.get('destination_ip')}:{event.get('destination_port')}")
                print(f"  State: {event.get('state')}")
        
        # Summary
        total_events = len(process_events) + len(file_events) + len(network_events)
        print()
        print(f"{Colors.BOLD}Total Events in Batch: {total_events}{Colors.ENDC}")
        print_separator()
        print()
        
    except json.JSONDecodeError as e:
        print(f"{Colors.FAIL}❌ JSON Decode Error: {e}{Colors.ENDC}")
        print(f"Raw payload: {payload[:200]}..." if len(payload) > 200 else f"Raw payload: {payload}")
    except Exception as e:
        print(f"{Colors.FAIL}❌ Error processing telemetry: {e}{Colors.ENDC}")

def on_connect(client, userdata, flags, rc):
    """Callback when connected to MQTT broker."""
    if rc == 0:
        print(f"{Colors.OKGREEN}✅ Connected to MQTT broker at {BROKER_HOST}:{BROKER_PORT}{Colors.ENDC}")
        print(f"{Colors.OKGREEN}📡 Subscribed to topic: {TOPIC}{Colors.ENDC}")
        print()
        print(f"{Colors.WARNING}Waiting for telemetry data from host sensor...{Colors.ENDC}")
        print("(Press Ctrl+C to stop)\n")
        client.subscribe(TOPIC, qos=1)
    else:
        print(f"{Colors.FAIL}❌ Connection failed with code {rc}{Colors.ENDC}")

def on_message(client, userdata, msg):
    """Callback when message is received."""
    payload = msg.payload
    
    # Try to detect if payload is compressed
    try:
        # First, try to decompress with zlib
        try:
            decompressed = zlib.decompress(payload)
            print(f"{Colors.OKCYAN}📦 Received compressed payload ({len(payload)} bytes -> {len(decompressed)} bytes decompressed){Colors.ENDC}")
            payload = decompressed
        except zlib.error:
            # Not compressed, use as-is
            print(f"{Colors.OKCYAN}📦 Received uncompressed payload ({len(payload)} bytes){Colors.ENDC}")
        
        # Decode to string
        payload_str = payload.decode('utf-8')
        print_telemetry_batch(payload_str)
        
    except UnicodeDecodeError as e:
        print(f"{Colors.FAIL}❌ Unable to decode payload: {e}{Colors.ENDC}")
        print(f"Raw bytes (first 100): {payload[:100]}")
    except Exception as e:
        print(f"{Colors.FAIL}❌ Error processing message: {e}{Colors.ENDC}")

def on_disconnect(client, userdata, rc):
    """Callback when disconnected from broker."""
    if rc != 0:
        print(f"{Colors.WARNING}⚠️  Unexpected disconnection from broker{Colors.ENDC}")

def main():
    """Main function to start MQTT monitoring."""
    print_separator()
    print_header("🔍 VetraGuard Host Sensor - MQTT Telemetry Monitor")
    print_separator()
    print()
    
    # Create MQTT client (compatible with paho-mqtt 2.x)
    client = mqtt.Client(mqtt.CallbackAPIVersion.VERSION1, CLIENT_ID)
    client.on_connect = on_connect
    client.on_message = on_message
    client.on_disconnect = on_disconnect
    
    try:
        # Connect to broker
        print(f"Connecting to MQTT broker at {BROKER_HOST}:{BROKER_PORT}...")
        client.connect(BROKER_HOST, BROKER_PORT, keepalive=60)
        
        # Start loop
        client.loop_forever()
        
    except KeyboardInterrupt:
        print(f"\n{Colors.WARNING}🛑 Monitoring stopped by user{Colors.ENDC}")
        client.disconnect()
    except Exception as e:
        print(f"{Colors.FAIL}❌ Error: {e}{Colors.ENDC}")
        sys.exit(1)

if __name__ == "__main__":
    main()
