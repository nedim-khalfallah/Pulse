"""
Simple MQTT client to capture one telemetry batch and save it to a file
"""

import json
import zlib
import paho.mqtt.client as mqtt
import sys

BROKER_HOST = "localhost"
BROKER_PORT = 1883
TOPIC = "vetraguard/telemetry/host"
CLIENT_ID = "vetraguard_capture"
OUTPUT_FILE = "telemetry_sample.json"

batch_captured = False

def on_connect(client, userdata, flags, rc):
    if rc == 0:
        print(f"Connected to MQTT broker, subscribing to {TOPIC}...")
        client.subscribe(TOPIC, qos=1)
        print("Waiting for telemetry batch...")
    else:
        print(f"Connection failed with code {rc}")
        sys.exit(1)

def on_message(client, userdata, msg):
    global batch_captured
    if batch_captured:
        return
    
    print(f"\nReceived message on topic: {msg.topic}")
    print(f"Payload size: {len(msg.payload)} bytes")
    
    payload = msg.payload
    
    # Try to decompress
    try:
        decompressed = zlib.decompress(payload)
        print(f"Decompressed: {len(payload)} bytes -> {len(decompressed)} bytes")
        payload = decompressed
        compressed = True
    except zlib.error:
        print("Payload is not compressed")
        compressed = False
    
    # Decode and parse JSON
    try:
        payload_str = payload.decode('utf-8')
        data = json.loads(payload_str)
        
        # Pretty print to console
        print("\n" + "="*80)
        print("TELEMETRY BATCH CAPTURED")
        print("="*80)
        print(json.dumps(data, indent=2))
        print("="*80)
        
        # Save to file
        with open(OUTPUT_FILE, 'w') as f:
            json.dump(data, f, indent=2)
        
        print(f"\n✓ Telemetry batch saved to {OUTPUT_FILE}")
        
        # Print statistics
        print(f"\nStatistics:")
        print(f"  - Sensor ID: {data.get('sensor_id')}")
        print(f"  - Batch ID: {data.get('batch_id')}")
        print(f"  - Process Events: {len(data.get('process_events', []))}")
        print(f"  - File Events: {len(data.get('file_events', []))}")
        print(f"  - Network Events: {len(data.get('network_events', []))}")
        print(f"  - Total Events: {len(data.get('process_events', [])) + len(data.get('file_events', [])) + len(data.get('network_events', []))}")
        print(f"  - Compressed: {compressed}")
        
        batch_captured = True
        client.disconnect()
        
    except Exception as e:
        print(f"Error processing message: {e}")
        import traceback
        traceback.print_exc()

def main():
    print("VetraGuard Telemetry Capture Tool")
    print("-" * 40)
    
    client = mqtt.Client(mqtt.CallbackAPIVersion.VERSION1, CLIENT_ID)
    client.on_connect = on_connect
    client.on_message = on_message
    
    try:
        client.connect(BROKER_HOST, BROKER_PORT, keepalive=60)
        client.loop_forever()
    except KeyboardInterrupt:
        print("\nCancelled by user")
    except Exception as e:
        print(f"Error: {e}")
        sys.exit(1)

if __name__ == "__main__":
    main()
