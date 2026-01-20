# VetraGuard Detection Engine

Central threat detection and alert generation system for VetraGuard.

## Features

- **Real-time Threat Detection**: Analyzes telemetry from host and network sensors
- **Rule-based Detection**: Flexible YAML-based rule engine
- **Event Correlation**: Detects complex attack patterns across multiple events
- **Alert Management**: Generates, prioritizes, and stores security alerts
- **MQTT Integration**: Subscribes to sensor telemetry streams

## Architecture

```
MQTT Broker → MQTT Subscriber → Parser → Rule Engine → Alerts → Database
                                            ↓
                                    Correlation Engine
```

## Quick Start

### Prerequisites
- Python 3.11+
- PostgreSQL 14+
- MQTT broker (Mosquitto)

### Installation

1. **Install Dependencies**
```bash
cd detection-engine
pip install -r requirements.txt
```

2. **Configure Database**
```bash
# Create PostgreSQL database
createdb vetraguard

# Run migrations (if using Alembic)
alembic upgrade head
```

3. **Configure Engine**
Edit `config/engine_config.yaml`:
```yaml
mqtt:
  broker_host: localhost
  broker_port: 1883
  topics:
    - vetraguard/telemetry/host
    - vetraguard/telemetry/network

database:
  host: localhost
  port: 5432
  database: vetraguard
  user: postgres
  password: your_password
```

4. **Run Detection Engine**
```bash
python src/main.py
```

## Configuration

### Engine Config
`config/engine_config.yaml` - Main configuration

### Detection Rules
Rules are stored in `config/rules/`:
- `host_rules.yaml` - Host sensor event rules
- `network_rules.yaml` - Network sensor event rules
- `correlation_rules.yaml` - Multi-event correlation rules

### Rule Format
```yaml
- id: "NET-001"
  name: "Port Scan Detected"
  severity: "high"
  event_type: "port_scan_detected"
  conditions:
    - field: "src_ip"
      operator: "exists"
  actions:
    - type: "alert"
      priority: "high"
```

## Usage

### Running as Service (Linux)
```bash
# Using systemd
sudo cp vetraguard-detection.service /etc/systemd/system/
sudo systemctl enable vetraguard-detection
sudo systemctl start vetraguard-detection
```

### Docker
```bash
docker build -t vetraguard-detection .
docker run -d \
  -e MQTT_BROKER=mqtt.example.com \
  -e DB_HOST=postgres.example.com \
  vetraguard-detection
```

## Development

### Project Structure
```
detection-engine/
├── config/
│   ├── engine_config.yaml
│   └── rules/
│       ├── host_rules.yaml
│       ├── network_rules.yaml
│       └── correlation_rules.yaml
├── src/
│   ├── main.py
│   ├── mqtt_subscriber.py
│   ├── telemetry_parser.py
│   ├── rule_engine.py
│   ├── correlation_engine.py
│   ├── alert_generator.py
│   └── database.py
├── tests/
│   └── test_rule_engine.py
├── requirements.txt
└── README.md
```

### Running Tests
```bash
pytest tests/
```

## Alert Schema

Alerts are stored in PostgreSQL with this schema:
```sql
CREATE TABLE alerts (
    id UUID PRIMARY KEY,
    timestamp TIMESTAMPTZ NOT NULL,
    severity VARCHAR(20) NOT NULL,
    rule_id VARCHAR(50) NOT NULL,
    rule_name VARCHAR(255) NOT NULL,
    description TEXT,
    source_ip INET,
    destination_ip INET,
    sensor_id VARCHAR(100),
    raw_event JSONB,
    status VARCHAR(20) DEFAULT 'new',
    created_at TIMESTAMPTZ DEFAULT NOW()
);
```

## Logging

Logs are written to:
- Console (stdout)
- File: `logs/detection-engine.log`
- Structured JSON logs for easier parsing

## License

Copyright © 2026 VetraGuard
