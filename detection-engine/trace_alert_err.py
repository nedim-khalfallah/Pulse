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

sensor_serial = alert.get("sensor_id")
sensor_id, client_id, sensor_ip, _ = database._get_sensor_info(sensor_serial)

source_ip = alert.get("source_ip")
if not source_ip or source_ip == "N/A":
    source_ip = sensor_ip or "N/A"

destination_ip = alert.get("destination_ip") or "N/A"

context = {
    "rule_id": alert.get("rule_id"),
    "event_type": alert.get("event_type"),
    "sensor_type": alert.get("sensor_type"),
    "source_ip": source_ip,
    "destination_ip": destination_ip,
    "raw_event": alert.get("raw_event", {}),
    "recommended_actions": alert.get("recommended_actions", []),
    "tags": alert.get("tags", []),
    "mitre_attack": (lambda m: (
        dict(
            m,
            technique_id=m.get("technique", "").split(" - ", 1)[0].strip() if " - " in m.get("technique", "") else
                         m.get("technique", "").split(" ", 1)[0].strip() if (m.get("technique") and m.get("technique", "").split(" ", 1)[0].startswith("T")) else
                         m.get("technique_ids")[0] if (isinstance(m.get("technique_ids"), list) and m.get("technique_ids")) else m.get("technique_id"),
            technique=m.get("technique", "").split(" - ", 1)[1].strip() if " - " in m.get("technique", "") else
                      m.get("technique", "").split(" ", 1)[1].strip() if (m.get("technique") and m.get("technique", "").split(" ", 1)[0].startswith("T") and len(m.get("technique", "").split(" ", 1)) > 1) else
                      m.get("technique")
        ) if isinstance(m, dict) else {}
    )(alert.get("mitre_attack") or {})),
    "detection_source": alert.get("detection_source", "rule"),
    "ml_class": alert.get("ml_class"),
    "ml_confidence": alert.get("ml_confidence"),
    "ml_probabilities": alert.get("ml_probabilities", {}),
    "source_country": alert.get("source_country"),
    "source_country_code": alert.get("source_country_code"),
    "source_asn": alert.get("source_asn"),
    "source_asn_org": alert.get("source_asn_org"),
    "destination_country": alert.get("destination_country"),
    "destination_country_code": alert.get("destination_country_code"),
    "destination_asn": alert.get("destination_asn"),
    "destination_asn_org": alert.get("destination_asn_org"),
    "is_known_ioc": alert.get("is_known_ioc", False),
    "ioc_type": alert.get("ioc_type"),
    "ioc_source": alert.get("ioc_source"),
    "is_known_ioc_hash": alert.get("is_known_ioc_hash", False),
    "ioc_hash_type": alert.get("ioc_hash_type"),
    "ioc_hash_source": alert.get("ioc_hash_source"),
    "confidence": alert.get("confidence", 75),
}

if isinstance(alert.get("context"), dict):
    context.update(alert["context"])

if alert.get("exclusion_shadow_candidate"):
    context["exclusion_shadow_candidate"] = alert["exclusion_shadow_candidate"]

for k, v in context.items():
    print(f"Key: {k}, Type: {type(v)}, Value: {v}")
