import sys
sys.path.insert(0, 'src')

from database import Database
from datetime import datetime

db_config = {
    "host": "localhost",
    "port": 5432,
    "database": "vetraguard",
    "user": "postgres",
    "password": "vetraguard_dev_2026"
}
database = Database(db_config)

alert = {
    "sensor_id": "VG-HS-test-Nediem",
    "rule_name": "Test Webhook Alert",
    "severity": "critical",
    "description": "Critical test alert to trigger webhook",
    "status": "new",
    "detection_source": "ml",
    "timestamp": datetime.now().isoformat()
}

inserted_id = database.insert_alert(alert)
print(f"Inserted ID: {inserted_id}")
