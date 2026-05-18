#!/usr/bin/env python3
"""
VetraGuard - Threat Detection Engine Smoke Test
Verifies end-to-end telemetry flow: MQTT Publish -> Detection Engine -> PostgreSQL Alerts.
"""

import os
import sys
import time
import json
import psycopg2
import paho.mqtt.client as mqtt

# --- Configuration & Environment ---
DB_HOST = os.getenv("DATABASE_HOST", "pulse-db")
DB_PORT = int(os.getenv("DATABASE_PORT", "5432"))
DB_NAME = os.getenv("POSTGRES_DB", "vetraguard")
DB_USER = os.getenv("POSTGRES_USER", "postgres")
DB_PASS = os.getenv("POSTGRES_PASSWORD", "vetraguard_dev_2026")

MQTT_HOST = os.getenv("MQTT_HOST", "pulse-broker")
MQTT_PORT = int(os.getenv("MQTT_PORT", "1883"))
MQTT_USER = "engine"
MQTT_PASS = os.getenv("MQTT_PASSWORD", "vetraguard_dev_2026")

def get_db_connection():
    """Connect to PostgreSQL database."""
    print(f"[*] Connecting to database at {DB_HOST}:{DB_PORT}...")
    return psycopg2.connect(
        host=DB_HOST,
        port=DB_PORT,
        database=DB_NAME,
        user=DB_USER,
        password=DB_PASS
    )

def ensure_registered_sensor(conn, target_serial=None):
    """Ensure that a registered sensor exists in the database. If not, create one.
    If none exists, registers a test client and sensor so the test passes out-of-the-box.
    """
    cursor = conn.cursor()
    print(f"[*] Target serial passed: {target_serial}")
    print("[*] Querying database for active registered sensors...")
    
    if target_serial:
        prefixed = f"pulse-agent-{target_serial}" if not target_serial.startswith("pulse-agent-") else target_serial
        clean_serial = target_serial.replace("pulse-agent-", "")
        cursor.execute(
            """
            SELECT serial_number, id, client_id, hostname FROM sensors 
            WHERE (serial_number = %s OR serial_number = %s OR serial_number = %s OR LOWER(hostname) = LOWER(%s)) 
              AND deleted_at IS NULL LIMIT 1
            """,
            (target_serial, prefixed, clean_serial, clean_serial)
        )
    else:
        cursor.execute("SELECT serial_number, id, client_id, hostname FROM sensors WHERE deleted_at IS NULL LIMIT 1")
        
    row = cursor.fetchone()
    
    if row:
        serial_number, sensor_id, client_id, hostname = row
        print(f"[+] Found active sensor in DB: ID={sensor_id}, Serial={serial_number}, Hostname={hostname}")
        cursor.close()
        return serial_number, sensor_id, client_id
        
    print("[!] No active sensors found in the database. Registering a test client and sensor...")
    
    # 1. Get or create a client
    cursor.execute("SELECT id FROM clients WHERE name = 'Smoke Test Client' LIMIT 1")
    client_row = cursor.fetchone()
    if client_row:
        client_id = client_row[0]
    else:
        cursor.execute(
            "INSERT INTO clients (name, api_key, store_telemetry_events) VALUES (%s, %s, %s) RETURNING id",
            ('Smoke Test Client', 'smoke-test-key-2026', True)
        )
        client_id = cursor.fetchone()[0]
        print(f"[+] Created test client with ID: {client_id}")
        
    # 2. Create a sensor
    serial_number = "VG-SMOKE-TEST-01"
    cursor.execute(
        """
        INSERT INTO sensors (client_id, serial_number, hostname, ip_address, status, os_type) 
        VALUES (%s, %s, %s, %s, %s, %s) RETURNING id
        """,
        (client_id, serial_number, 'smoke-test-host', '127.0.0.1', 'online', 'windows')
    )
    sensor_id = cursor.fetchone()[0]
    conn.commit()
    cursor.close()
    
    print(f"[+] Successfully registered test sensor: ID={sensor_id}, Serial={serial_number}")
    return serial_number, sensor_id, client_id

def send_telemetry_batch(serial_number):
    """Publish a real, unsimulated telemetry batch containing suspicious activities via MQTT."""
    print(f"[*] Initializing MQTT connection to {MQTT_HOST}:{MQTT_PORT}...")
    client = mqtt.Client(client_id="vetraguard_smoke_tester")
    
    try:
        if MQTT_USER and MQTT_PASS:
            client.username_pw_set(MQTT_USER, MQTT_PASS)
        client.connect(MQTT_HOST, MQTT_PORT, 60)
    except Exception as e:
        print(f"[ERROR] Failed to connect to MQTT broker: {e}")
        return False

    # Construct host telemetry payload
    # Event 1: powershell.exe running with -enc (triggers rule HOST-001)
    # Event 2: outbound socket connection to C2 port 4444 (triggers rule HOST-003)
    batch_timestamp = int(time.time() * 1000)
    payload = {
        "sensor_id": serial_number,
        "batch_id": int(time.time()),
        "timestamp_ms": batch_timestamp,
        "process_events": [
            {
                "event_type": "process_created",
                "timestamp_ms": batch_timestamp,
                "process_name": "powershell.exe",
                "process_id": 9876,
                "command_line": "powershell.exe -enc ZQBjAGgAbwAgACIAVmV0cmFHdWFyZCBTbW9rZSBUZXN0Ig==",
                "parent_process_id": 1234,
                "user": "Administrator",
                "details": "Triggering Suspicious Process Execution HOST-001"
            }
        ],
        "network_events": [
            {
                "event_type": "connection_established",
                "timestamp_ms": batch_timestamp + 100,
                "source_ip": "192.168.1.50",
                "destination_ip": "8.8.8.8",
                "source_port": 50123,
                "destination_port": 4444,
                "protocol": "TCP",
                "details": "Triggering Unauthorized Network Connection HOST-003"
            }
        ]
    }
    
    topic = "vetraguard/telemetry/host"
    print(f"[*] Publishing telemetry batch to MQTT topic: {topic}...")
    
    # Start background loop to process network events and handle QoS 1 PUBACK packets
    client.loop_start()
    
    try:
        # Publish batch
        info = client.publish(topic, json.dumps(payload), qos=1)
        # Apply a safe 5-second timeout so it never hangs indefinitely
        info.wait_for_publish(timeout=5.0)
        print("[+] Telemetry batch successfully published!")
        success = True
    except Exception as e:
        print(f"[!] QoS 1 publish confirmation failed or timed out: {e}")
        print("[*] Retrying with best-effort QoS 0 (unacknowledged)...")
        client.publish(topic, json.dumps(payload), qos=0)
        time.sleep(1.0)
        success = True
    finally:
        # Gracefully stop the background network loop
        client.loop_stop()
        client.disconnect()
        
    return success

def verify_generated_alerts(conn, sensor_id):
    """Queries the database to verify if alerts were generated by the rule engine."""
    print("[*] Waiting for threat detection engine to process telemetry (polling up to 30 seconds)...")
    
    max_attempts = 15
    attempt = 0
    alerts = []
    
    while attempt < max_attempts:
        time.sleep(2.0)
        attempt += 1
        
        cursor = conn.cursor()
        cursor.execute(
            """
            SELECT id, title, severity, description, current_state, detected_at 
            FROM alerts 
            WHERE sensor_id = %s AND detected_at >= NOW() - INTERVAL '2 minutes'
            ORDER BY detected_at DESC
            """,
            (sensor_id,)
        )
        alerts = cursor.fetchall()
        cursor.close()
        
        if alerts:
            break
            
        print(f"    -> Polling attempt {attempt}/{max_attempts}: No alerts yet (queued behind live telemetry)...")
        
    if not alerts:
        # Diagnostic printout on failure
        cursor = conn.cursor()
        print("[*] Diagnostic: Fetching latest alerts for sensor ID...")
        cursor.execute(
            "SELECT id, title, detected_at, NOW() FROM alerts WHERE sensor_id = %s ORDER BY id DESC LIMIT 3",
            (sensor_id,)
        )
        rows = cursor.fetchall()
        for row in rows:
            print(f"    -> Alert in DB: ID={row[0]}, Title={row[1]}, DetectedAt={row[2]}, DB_Now={row[3]}")
        cursor.close()
        
    return alerts

def main():
    print("=" * 60)
    print(" VETRAGUARD END-TO-END PIPELINE VALIDATION ")
    print("=" * 60)
    
    conn = None
    try:
        # 1. Connect to database
        conn = get_db_connection()
        
        # 2. Get or create active sensor
        target_serial = sys.argv[1] if len(sys.argv) > 1 else None
        serial_number, sensor_id, client_id = ensure_registered_sensor(conn, target_serial)
        print("-" * 60)
        
        # 3. Publish suspicious telemetry batch
        success = send_telemetry_batch(serial_number)
        if not success:
            sys.exit(1)
        print("-" * 60)
        
        # 4. Verify generated database alerts
        alerts = verify_generated_alerts(conn, sensor_id)
        
        if not alerts:
            print("[X] FAILURE: No security alerts were created in the database.")
            print("[!] Please check if the detection engine container is active and running:")
            print("    docker compose logs pulse-engine")
            sys.exit(1)
            
        print(f"\n[+] SUCCESS: Found {len(alerts)} newly generated alerts in the database!")
        print("=" * 60)
        
        for idx, alert in enumerate(alerts, 1):
            alert_id, title, severity, description, state, detected_at = alert
            severity_colors = {
                "critical": "\033[91m🔴 CRITICAL\033[0m",
                "high": "\033[93m🟠 HIGH\033[0m",
                "medium": "\033[94m🟡 MEDIUM\033[0m",
                "low": "\033[96m🔵 LOW\033[0m"
            }
            color_sev = severity_colors.get(severity.lower(), severity.upper())
            
            print(f" Alert #{idx}")
            print(f"  • ID:          {alert_id}")
            print(f"  • Title:       {title}")
            print(f"  • Severity:    {color_sev}")
            print(f"  • Status:      {state.upper()}")
            print(f"  • Timestamp:   {detected_at}")
            print(f"  • Description: {description}")
            print("-" * 60)
            
        print("\n[*] Validation complete! End-to-end pipeline is 100% operational.")
        print("=" * 60)
        
    except Exception as e:
        print(f"\n[X] CRITICAL ERROR during smoke test: {e}")
        sys.exit(1)
    finally:
        if conn:
            conn.close()

if __name__ == "__main__":
    main()
