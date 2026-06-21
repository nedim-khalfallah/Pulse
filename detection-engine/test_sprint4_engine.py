import sys
import os
import time
import json
import logging
from datetime import datetime, timedelta
from http.server import BaseHTTPRequestHandler, HTTPServer
import threading
import psycopg2

logging.basicConfig(level=logging.INFO, format='%(asctime)s - %(levelname)s - %(message)s')
logger = logging.getLogger("test_sprint4")

sys.path.insert(0, 'src')

# Mock HTTP Server to receive Webhooks
received_webhooks = []

class WebhookHandler(BaseHTTPRequestHandler):
    def do_POST(self):
        content_length = int(self.headers['Content-Length'])
        post_data = self.rfile.read(content_length)
        payload = json.loads(post_data.decode('utf-8'))
        received_webhooks.append(payload)
        logger.info(f"Mock HTTP Server received webhook request! Rule: {payload.get('rule_name')}")
        self.send_response(200)
        self.end_headers()
        self.wfile.write(b"OK")
    def log_message(self, format, *args):
        pass  # suppress standard log output

def start_http_server():
    server_address = ('', 9898)
    httpd = HTTPServer(server_address, WebhookHandler)
    logger.info("Starting mock HTTP server on port 9898...")
    httpd.serve_forever()

# Start mock HTTP Server in background thread
http_thread = threading.Thread(target=start_http_server)
http_thread.daemon = True
http_thread.start()
time.sleep(1)

# DB setup: configure mock webhook url for client_id=9 in global_config
try:
    conn = psycopg2.connect(
        host="localhost",
        port=5432,
        database="vetraguard",
        user="postgres",
        password="vetraguard_dev_2026"
    )
    cursor = conn.cursor()
    
    # 1. Update/Insert webhook_url in global_config for client_id=9
    cursor.execute("""
        INSERT INTO global_config (key, value, client_id)
        VALUES ('webhook_url', '"http://localhost:9898/webhook"', 9)
        ON CONFLICT (key, COALESCE(client_id, -1)) DO UPDATE SET value = '"http://localhost:9898/webhook"';
    """)
    conn.commit()
    logger.info("Successfully configured client 9 webhook URL in database.")
except Exception as e:
    logger.error(f"Failed to set webhook URL in database: {e}")
    sys.exit(1)

from database import Database
from correlation_engine import CorrelationEngine, CorrelatedEvent
from notification_dispatcher import WebhookNotifier

db_config = {
    "host": "localhost",
    "port": 5432,
    "database": "vetraguard",
    "user": "postgres",
    "password": "vetraguard_dev_2026"
}
database = Database(db_config)

print("\n=== Test 1: Webhook Dispatch Trigger in Database.insert_alert ===")
test_alert = {
    "sensor_id": "VG-HS-test-Nediem",
    "rule_name": "Test Webhook Alert",
    "severity": "critical",
    "description": "Critical test alert to trigger webhook",
    "status": "new",
    "detection_source": "ml",
    "timestamp": datetime.now().isoformat()
}

alert_id = database.insert_alert(test_alert)
print(f"Alert inserted, returned ID: {alert_id}")

# Wait for background thread to deliver the webhook
print("Waiting for webhook delivery...")
time.sleep(3)

if len(received_webhooks) > 0:
    webhook_data = received_webhooks[0]
    print("SUCCESS: Webhook received!")
    print(f"  Delivered Alert ID: {webhook_data.get('id')}")
    print(f"  Delivered Rule Name: {webhook_data.get('rule_name')}")
    print(f"  Delivered Severity: {webhook_data.get('severity')}")
    assert webhook_data.get("id") == alert_id
    assert webhook_data.get("severity") == "critical"
else:
    print("FAIL: No webhook received!")
    sys.exit(1)

print("\n=== Test 2: Correlation Rules (CORR-009) ===")
engine = CorrelationEngine()

# Rule CORR-009 matches process_create from admin tools list followed by network_connection private IP
psexec_event = {
    "event_id": "test-psexec-id",
    "event_type": "process_create",
    "sensor_id": "VG-HS-test-Nediem",
    "timestamp": (datetime.now() - timedelta(seconds=10)).isoformat(),
    "process_name": "psexec.exe",
    "command_line": "psexec.exe \\\\target cmd.exe",
    "source_ip": "10.0.0.5"
}

net_event = {
    "event_id": "test-net-id",
    "event_type": "network_connection",
    "sensor_id": "VG-HS-test-Nediem",
    "timestamp": datetime.now().isoformat(),
    "destination_ip": "192.168.1.15", # RFC1918 private
    "source_ip": "10.0.0.5"
}

print("Adding Event 1 (process_create: psexec.exe)...")
matches1 = engine.add_event(psexec_event)
print(f"Matches after Event 1: {len(matches1)}")

print("Adding Event 2 (network_connection: 192.168.1.15)...")
matches2 = engine.add_event(net_event)
print(f"Matches after Event 2: {len(matches2)}")

if len(matches2) == 1:
    match = matches2[0]
    print("SUCCESS: Correlation pattern matched!")
    print(f"  Matched Rule ID: {match.correlation_id}")
    print(f"  Pattern Name: {match.pattern_name}")
    print(f"  Severity: {match.severity}")
    assert "CORR-009" in match.correlation_id
    assert match.severity == "high"
else:
    print("FAIL: Correlation did not match!")
    sys.exit(1)

print("\n=== Test 3: Correlation Rules (CORR-008 - Credential Dump) ===")
# CORR-008: process_access lsass.exe -> network_connection external IP -> file_create .dmp
access_event = {
    "event_id": "test-access-id",
    "event_type": "process_access",
    "sensor_id": "VG-HS-test-Nediem",
    "timestamp": (datetime.now() - timedelta(seconds=20)).isoformat(),
    "target_process": "lsass.exe",
    "granted_access": "0x1010",
    "source_ip": "10.0.0.6"
}

net_ext_event = {
    "event_id": "test-net-ext-id",
    "event_type": "network_connection",
    "sensor_id": "VG-HS-test-Nediem",
    "timestamp": (datetime.now() - timedelta(seconds=10)).isoformat(),
    "destination_ip": "8.8.8.8", # external (not RFC1918)
    "source_ip": "10.0.0.6"
}

file_dump_event = {
    "event_id": "test-file-dump-id",
    "event_type": "file_create",
    "sensor_id": "VG-HS-test-Nediem",
    "timestamp": datetime.now().isoformat(),
    "file_path": "C:\\Windows\\Temp\\lsass.dmp",
    "source_ip": "10.0.0.6"
}

print("Adding Event 1 (process_access target=lsass.exe)...")
engine.add_event(access_event)
print("Adding Event 2 (network_connection to 8.8.8.8)...")
engine.add_event(net_ext_event)
print("Adding Event 3 (file_create target=lsass.dmp)...")
matches3 = engine.add_event(file_dump_event)

if len(matches3) == 1:
    match = matches3[0]
    print("SUCCESS: Correlation pattern matched!")
    print(f"  Matched Rule ID: {match.correlation_id}")
    print(f"  Pattern Name: {match.pattern_name}")
    print(f"  Severity: {match.severity}")
    assert "CORR-008" in match.correlation_id
    assert match.severity == "critical"
else:
    print("FAIL: Correlation did not match!")
    sys.exit(1)

print("\nALL SPRINT 4 INTEGRATION TESTS PASSED SUCCESSFULLY!")
