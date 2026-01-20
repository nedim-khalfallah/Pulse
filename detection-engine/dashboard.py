"""
VetraGuard Detection Engine - Dashboard v2.0

Advanced real-time dashboard for VetraGuard Detection Engine.
Features:
- Real-time alert and event monitoring
- Live telemetry charts (Chart.js)
- Active sensor status tracking
- Detailed JSON inspection
"""

import json
import logging
import os
import signal
import sys
import time
import threading
from datetime import datetime, timedelta
from collections import deque
from pathlib import Path

import yaml
from flask import Flask, render_template_string, jsonify, Response

# Add src to path
sys.path.insert(0, os.path.join(os.path.dirname(__file__), "src"))

from mqtt_subscriber import MQTTSubscriber
from telemetry_parser import TelemetryParser
from rule_engine import RuleEngine
from alert_generator import AlertGenerator

# Configure logging
logging.basicConfig(
    level=logging.INFO,
    format="%(asctime)s - %(name)s - %(levelname)s - %(message)s",
)
logger = logging.getLogger(__name__)

app = Flask(__name__)

# State Management
MAX_HISTORY = 1000
recent_alerts = deque(maxlen=MAX_HISTORY)
recent_events = deque(maxlen=MAX_HISTORY)

stats = {
    "total_events": 0,
    "total_alerts": 0,
    "events_by_sensor": {},
    "alerts_by_severity": {"critical": 0, "high": 0, "medium": 0, "low": 0},
    "start_time": datetime.now().isoformat(),
}

# Real-time Chart Data (buckets of 10 seconds)
chart_data = {
    "labels": [],
    "events": [],
    "alerts": []
}

# Sensor Tracking
active_sensors = {}  # {sensor_id: {last_seen: timestamp, type: host/network, ip: ...}}

# Components
telemetry_parser = None
rule_engine = None
alert_generator = None
mqtt_subscriber = None

DASHBOARD_HTML = """
<!DOCTYPE html>
<html lang="en">
<head>
    <meta charset="UTF-8">
    <meta name="viewport" content="width=device-width, initial-scale=1.0">
    <title>VetraGuard Command Center</title>
    <script src="https://cdn.jsdelivr.net/npm/chart.js"></script>
    <link href="https://fonts.googleapis.com/css2?family=Inter:wght@300;400;500;600;700&display=swap" rel="stylesheet">
    <style>
        :root {
            --bg-dark: #0f172a;
            --bg-card: #1e293b;
            --text-primary: #f8fafc;
            --text-secondary: #94a3b8;
            --accent: #6366f1;
            --accent-glow: rgba(99, 102, 241, 0.5);
            --danger: #ef4444;
            --warning: #f59e0b;
            --success: #10b981;
            --border: #334155;
        }
        
        * { margin: 0; padding: 0; box-sizing: border-box; }
        
        body {
            font-family: 'Inter', sans-serif;
            background-color: var(--bg-dark);
            color: var(--text-primary);
            height: 100vh;
            overflow: hidden;
            display: grid;
            grid-template-rows: 60px 1fr;
        }
        
        /* Header */
        header {
            background-color: var(--bg-card);
            border-bottom: 1px solid var(--border);
            display: flex;
            align-items: center;
            justify-content: space-between;
            padding: 0 24px;
            box-shadow: 0 4px 12px rgba(0,0,0,0.3);
            z-index: 10;
        }
        
        .logo {
            font-size: 1.25rem;
            font-weight: 700;
            display: flex;
            align-items: center;
            gap: 12px;
            color: white;
            letter-spacing: -0.5px;
        }
        
        .logo span {
            background: linear-gradient(135deg, var(--accent), #a855f7);
            -webkit-background-clip: text;
            -webkit-text-fill-color: transparent;
        }
        
        .live-indicator {
            font-size: 0.85rem;
            font-weight: 600;
            display: flex;
            align-items: center;
            gap: 8px;
            color: var(--success);
            background: rgba(16, 185, 129, 0.1);
            padding: 4px 12px;
            border-radius: 99px;
            border: 1px solid rgba(16, 185, 129, 0.2);
        }
        
        .pulse {
            width: 8px;
            height: 8px;
            background-color: var(--success);
            border-radius: 50%;
            animation: pulse-animation 2s infinite;
        }
        
        @keyframes pulse-animation {
            0% { box-shadow: 0 0 0 0 rgba(16, 185, 129, 0.7); }
            70% { box-shadow: 0 0 0 6px rgba(16, 185, 129, 0); }
            100% { box-shadow: 0 0 0 0 rgba(16, 185, 129, 0); }
        }

        /* Layout */
        .main-content {
            display: grid;
            grid-template-columns: 280px 1fr 350px;
            height: 100%;
            overflow: hidden;
        }
        
        @media (max-width: 1400px) { .main-content { grid-template-columns: 240px 1fr 300px; } }
        
        /* Sidebar (Stats & System) */
        .sidebar {
            background-color: rgba(30, 41, 59, 0.5);
            border-right: 1px solid var(--border);
            padding: 24px;
            display: flex;
            flex-direction: column;
            gap: 24px;
            overflow-y: auto;
        }
        
        .stat-group {
            display: flex;
            flex-direction: column;
            gap: 12px;
        }
        .stat-box {
            background: var(--bg-card);
            border-radius: 12px;
            padding: 16px;
            border: 1px solid var(--border);
            transition: transform 0.2s;
        }
        .stat-box:hover { transform: translateY(-2px); border-color: var(--accent); }
        
        .stat-label { font-size: 0.8rem; color: var(--text-secondary); text-transform: uppercase; letter-spacing: 0.5px; }
        .stat-value { font-size: 1.8rem; font-weight: 700; margin-top: 4px; color: white; }
        
        .severity-breakdown {
            display: flex;
            gap: 8px;
            margin-top: 8px;
        }
        .sev-item { flex: 1; height: 6px; border-radius: 3px; background: #334155; position: relative; }
        .sev-item.critical { background: var(--danger); }
        .sev-item.high { background: var(--warning); }
        
        /* Center Stage (Charts & Events) */
        .center-stage {
            padding: 24px;
            display: grid;
            grid-template-rows: 300px 1fr;
            gap: 24px;
            overflow-y: auto;
        }
        
        .chart-container {
            background: var(--bg-card);
            border-radius: 16px;
            padding: 20px;
            border: 1px solid var(--border);
            position: relative;
        }
        
        .section-header {
            font-size: 1rem;
            font-weight: 600;
            margin-bottom: 16px;
            display: flex;
            justify-content: space-between;
        }
        
        .table-container {
            background: var(--bg-card);
            border-radius: 16px;
            border: 1px solid var(--border);
            overflow: hidden;
            display: flex;
            flex-direction: column;
        }
        
        .table-scroll {
            overflow-y: auto;
            flex: 1;
        }
        
        table { width: 100%; border-collapse: collapse; font-size: 0.9rem; }
        th { 
            background: rgba(15, 23, 42, 0.8);
            padding: 12px 16px;
            text-align: left;
            font-weight: 600;
            color: var(--text-secondary);
            position: sticky;
            top: 0;
            backdrop-filter: blur(4px);
        }
        td { padding: 12px 16px; border-bottom: 1px solid var(--border); color: var(--text-secondary); }
        tr:hover td { background: rgba(255,255,255,0.02); color: white; cursor: pointer; }
        
        .badge {
            padding: 4px 8px;
            border-radius: 6px;
            font-size: 0.75rem;
            font-weight: 600;
            text-transform: uppercase;
        }
        .badge-critical { background: rgba(239, 68, 68, 0.15); color: var(--danger); border: 1px solid rgba(239, 68, 68, 0.3); }
        .badge-high { background: rgba(245, 158, 11, 0.15); color: var(--warning); border: 1px solid rgba(245, 158, 11, 0.3); }
        .badge-medium { background: rgba(234, 179, 8, 0.15); color: #facc15; border: 1px solid rgba(234, 179, 8, 0.3); }
        .badge-low { background: rgba(16, 185, 129, 0.15); color: var(--success); border: 1px solid rgba(16, 185, 129, 0.3); }
        
        /* Right Panel (Sensors & Alerts Feed) */
        .right-panel {
            background-color: rgba(30, 41, 59, 0.3);
            border-left: 1px solid var(--border);
            padding: 24px;
            display: flex;
            flex-direction: column;
            gap: 24px;
            overflow-y: auto;
        }
        
        .sensor-list { display: flex; flex-direction: column; gap: 12px; }
        .sensor-card {
            background: var(--bg-card);
            border-radius: 10px;
            padding: 12px;
            border: 1px solid var(--border);
            display: flex;
            align-items: center;
            gap: 12px;
        }
        .sensor-icon {
            width: 36px;
            height: 36px;
            background: rgba(99, 102, 241, 0.1);
            border-radius: 8px;
            display: flex;
            align-items: center;
            justify-content: center;
            font-size: 1.2rem;
        }
        .sensor-info { flex: 1; min-width: 0; }
        .sensor-name { font-weight: 600; font-size: 0.9rem; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
        .sensor-meta { font-size: 0.75rem; color: var(--text-secondary); }
        .sensor-status { width: 8px; height: 8px; border-radius: 50%; background: var(--success); }
        .sensor-status.inactive { background: #64748b; }

        /* Modal */
        .modal {
            display: none;
            position: fixed;
            top: 0; left: 0; width: 100%; height: 100%;
            background: rgba(0,0,0,0.7);
            backdrop-filter: blur(4px);
            z-index: 100;
            align-items: center;
            justify-content: center;
        }
        .modal.active { display: flex; }
        .modal-content {
            background: var(--bg-card);
            width: 800px;
            max-width: 90%;
            max-height: 80vh;
            border-radius: 16px;
            border: 1px solid var(--border);
            display: flex;
            flex-direction: column;
            box-shadow: 0 25px 50px -12px rgba(0,0,0,0.5);
        }
        .modal-header {
            padding: 20px;
            border-bottom: 1px solid var(--border);
            display: flex;
            justify-content: space-between;
            align-items: center;
        }
        .modal-body {
            padding: 20px;
            overflow-y: auto;
        }
        .modal-close {
            background: none; border: none; color: var(--text-secondary); cursor: pointer; font-size: 1.5rem;
        }
        pre {
            background: #0f172a;
            padding: 16px;
            border-radius: 8px;
            overflow-x: auto;
            color: #e2e8f0;
            font-family: 'Fira Code', monospace;
            font-size: 0.85rem;
        }
    </style>
</head>
<body>
    <header>
        <div class="logo">
            <span>🛡️</span> VetraGuard
        </div>
        <div class="live-indicator">
            <div class="pulse"></div>
            SYSTEM LIVE
        </div>
    </header>
    
    <div class="main-content">
        <!-- Sidebar -->
        <div class="sidebar">
            <div class="stat-group">
                <div class="stat-box">
                    <div class="stat-label">Total Events</div>
                    <div class="stat-value" id="total-events">0</div>
                </div>
                <div class="stat-box">
                    <div class="stat-label">Total Alerts</div>
                    <div class="stat-value" id="total-alerts" style="color: var(--warning)">0</div>
                    <div class="severity-breakdown">
                        <div class="sev-item critical" id="bar-critical" style="flex:0"></div>
                        <div class="sev-item high" id="bar-high" style="flex:0"></div>
                        <div class="sev-item" id="bar-other" style="flex:0; background: var(--success)"></div>
                    </div>
                </div>
            </div>
            
            <div class="section-header">
                <span>Active Sensors</span>
            </div>
            <div class="sensor-list" id="sensor-list">
                <div style="text-align:center; padding: 20px; color: var(--text-secondary); font-size: 0.9rem;">
                    No sensors connected
                </div>
            </div>
        </div>
        
        <!-- Center Stage -->
        <div class="center-stage">
            <div class="chart-container">
                <div class="section-header">Live Traffic Analysis</div>
                <canvas id="trafficChart"></canvas>
            </div>
            
            <div class="table-container">
                <div class="section-header" style="padding: 16px 16px 0;">Recent Alerts</div>
                <div class="table-scroll">
                    <table>
                        <thead>
                            <tr>
                                <th>Time</th>
                                <th>Severity</th>
                                <th>Rule Name</th>
                                <th>Sensor</th>
                                <th>Actions</th>
                            </tr>
                        </thead>
                        <tbody id="alerts-table">
                            <!-- Populated by JS -->
                        </tbody>
                    </table>
                </div>
            </div>
        </div>
        
        <!-- Right Panel -->
        <div class="right-panel">
            <div class="section-header">Recent Telemetry</div>
            <div class="table-container" style="flex:1">
                <div class="table-scroll">
                    <table style="font-size: 0.8rem;">
                        <thead>
                            <tr>
                                <th>Event</th>
                                <th>Source</th>
                            </tr>
                        </thead>
                        <tbody id="events-table">
                            <!-- Populated by JS -->
                        </tbody>
                    </table>
                </div>
            </div>
        </div>
    </div>
    
    <!-- Details Modal -->
    <div class="modal" id="details-modal">
        <div class="modal-content">
            <div class="modal-header">
                <h3 id="modal-title">Event Details</h3>
                <button class="modal-close" onclick="closeModal()">&times;</button>
            </div>
            <div class="modal-body">
                <pre id="json-viewer"></pre>
            </div>
        </div>
    </div>

    <script>
        // --- Chart Config ---
        const ctx = document.getElementById('trafficChart').getContext('2d');
        const trafficChart = new Chart(ctx, {
            type: 'line',
            data: {
                labels: [],
                datasets: [{
                    label: 'Events / 10s',
                    borderColor: '#6366f1',
                    backgroundColor: 'rgba(99, 102, 241, 0.1)',
                    borderWidth: 2,
                    data: [],
                    fill: true,
                    tension: 0.4
                }, {
                    label: 'Alerts / 10s',
                    borderColor: '#ef4444',
                    backgroundColor: 'rgba(239, 68, 68, 0.1)',
                    borderWidth: 2,
                    data: [],
                    fill: true,
                    tension: 0.4
                }]
            },
            options: {
                responsive: true,
                maintainAspectRatio: false,
                plugins: { legend: { display: true, labels: { color: '#94a3b8' } } },
                scales: {
                    x: { grid: { color: '#334155' }, ticks: { color: '#94a3b8' } },
                    y: { grid: { color: '#334155' }, ticks: { color: '#94a3b8' }, beginAtZero: true }
                },
                animation: { duration: 0 }
            }
        });

        // --- Data Fetching ---
        function updateDashboard() {
            fetch('/api/data')
                .then(r => r.json())
                .then(data => {
                    // Stats
                    document.getElementById('total-events').textContent = data.stats.total_events.toLocaleString();
                    document.getElementById('total-alerts').textContent = data.stats.total_alerts.toLocaleString();
                    
                    // Simple bars for severity
                    const s = data.stats.alerts_by_severity;
                    const total = data.stats.total_alerts || 1;
                    document.getElementById('bar-critical').style.flex = s.critical;
                    document.getElementById('bar-high').style.flex = s.high;
                    document.getElementById('bar-other').style.flex = (s.medium + s.low);

                    // Chart
                    trafficChart.data.labels = data.chart.labels;
                    trafficChart.data.datasets[0].data = data.chart.events;
                    trafficChart.data.datasets[1].data = data.chart.alerts;
                    trafficChart.update();

                    // Sensors
                    const sensorList = document.getElementById('sensor-list');
                    if (Object.keys(data.sensors).length > 0) {
                        sensorList.innerHTML = Object.entries(data.sensors).map(([id, info]) => {
                            const isLive = (Date.now()/1000 - info.last_seen) < 30; // 30s timeout
                            const icon = id.includes('host') ? '💻' : '🌐';
                            return `
                                <div class="sensor-card">
                                    <div class="sensor-icon">${icon}</div>
                                    <div class="sensor-info">
                                        <div class="sensor-name">${id}</div>
                                        <div class="sensor-meta">${info.type} • ${new Date(info.last_seen*1000).toLocaleTimeString()}</div>
                                    </div>
                                    <div class="sensor-status ${isLive ? '' : 'inactive'}" title="${isLive ? 'Online' : 'Offline'}"></div>
                                </div>
                            `;
                        }).join('');
                    }

                    // Alerts Table
                    const alertsTable = document.getElementById('alerts-table');
                    alertsTable.innerHTML = data.alerts.map(a => `
                        <tr onclick='showDetails(${JSON.stringify(a).replace(/'/g, "&#39;")})'>
                            <td>${new Date(a.timestamp).toLocaleTimeString()}</td>
                            <td><span class="badge badge-${a.severity}">${a.severity}</span></td>
                            <td style="font-weight:500; color:white">${a.rule_name}</td>
                            <td>${a.matched_event.sensor_id || 'unknown'}</td>
                            <td><button class="badge" style="background:#334155; border:none; color:white; cursor:pointer">View</button></td>
                        </tr>
                    `).join('');

                    // Events Table
                    const eventsTable = document.getElementById('events-table');
                    eventsTable.innerHTML = data.events.map(e => `
                        <tr onclick='showDetails(${JSON.stringify(e).replace(/'/g, "&#39;")})'>
                            <td>
                                <div style="font-weight:500; color: #e2e8f0">${e.event_type}</div>
                                <div style="font-size:0.75rem">${new Date(e.timestamp || Date.now()).toLocaleTimeString()}</div>
                            </td>
                            <td>${e.sensor_id || 'unknown'}</td>
                        </tr>
                    `).join('');
                });
        }

        // --- Details Modal ---
        function showDetails(data) {
            document.getElementById('modal-title').textContent = data.rule_name ? 'Alert Details' : 'Event Details';
            document.getElementById('json-viewer').textContent = JSON.stringify(data, null, 2);
            document.getElementById('details-modal').classList.add('active');
        }
        function closeModal() {
            document.getElementById('details-modal').classList.remove('active');
        }
        document.getElementById('details-modal').addEventListener('click', (e) => {
            if (e.target.id === 'details-modal') closeModal();
        });

        // Loop
        setInterval(updateDashboard, 1000);
        updateDashboard();
    </script>
</body>
</html>
"""


@app.route("/")
def dashboard():
    return render_template_string(DASHBOARD_HTML)


@app.route("/api/data")
def get_data():
    # Helper to clean non-serializable data if needed
    clean_events = list(recent_events)[-50:]
    return jsonify({
        "stats": stats,
        "chart": update_chart_buckets(),
        "alerts": list(recent_alerts),
        "events": clean_events,
        "sensors": active_sensors
    })

# --- Charting Logic ---
bucket_history = deque(maxlen=30) # Last 5 minutes (30 * 10s)
current_bucket = {"ts": 0, "events": 0, "alerts": 0}

def update_chart_buckets():
    """Manage chart data aggregation"""
    global current_bucket
    now = time.time()
    period = 10 # 10 second buckets
    
    current_ts = int(now / period) * period
    
    if current_bucket["ts"] != current_ts:
        # Push completed bucket
        if current_bucket["ts"] != 0:
            bucket_history.append(current_bucket)
        
        # Start new bucket
        current_bucket = {
            "ts": current_ts,
            "events": 0,
            "alerts": 0,
            "label": datetime.fromtimestamp(current_ts).strftime("%H:%M:%S")
        }
    
    # Prepare chart data arrays
    labels = [b["label"] for b in bucket_history] + [datetime.now().strftime("%H:%M:%S")]
    event_counts = [b["events"] for b in bucket_history] + [current_bucket["events"]]
    alert_counts = [b["alerts"] for b in bucket_history] + [current_bucket["alerts"]]
    
    return {
        "labels": labels,
        "events": event_counts,
        "alerts": alert_counts
    }


def handle_message(topic: str, payload: dict):
    """Handle incoming MQTT message."""
    global stats
    
    try:
        events = telemetry_parser.parse_batch(topic, payload)
        
        sensor_id = payload.get("sensor_id", "unknown")
        
        # Update Sensor Status
        active_sensors[sensor_id] = {
            "last_seen": time.time(),
            "type": "host" if "host" in topic else "network",
            "ip": "unknown" 
        }
        
        # Update Stats
        stats["total_events"] += len(events)
        stats["events_by_sensor"][sensor_id] = stats["events_by_sensor"].get(sensor_id, 0) + len(events)
        current_bucket["events"] += len(events)
        
        for event in events:
            # Enrich event with ID if missing
            if "sensor_id" not in event: event["sensor_id"] = sensor_id
            
            recent_events.append(event)
            
            matches = rule_engine.evaluate(event)
            for match in matches:
                alert = alert_generator.generate_alert(match)
                if alert:
                    alert["timestamp"] = datetime.now().isoformat()
                    recent_alerts.appendleft(alert)
                    
                    # Update Alert Stats
                    stats["total_alerts"] += 1
                    severity = alert.get("severity", "low")
                    stats["alerts_by_severity"][severity] = stats["alerts_by_severity"].get(severity, 0) + 1
                    current_bucket["alerts"] += 1
                    
                    logger.warning(f"ALERT: [{severity.upper()}] {alert['rule_name']}")
                    
    except Exception as e:
        logger.error(f"Error handling message: {e}")


def run_mqtt():
    """Run MQTT subscriber in background thread."""
    global mqtt_subscriber
    
    # Load config
    config_path = os.path.join(os.path.dirname(__file__), "config", "engine_config.yaml")
    with open(config_path) as f:
        config = yaml.safe_load(f)
    
    mqtt_config = config.get("mqtt", {})
    # Use unique client ID for dashboard to avoid conflicts
    import random
    mqtt_config["client_id"] = f"{mqtt_config.get('client_id', 'vetraguard_engine')}_dashboard_{random.randint(1000,9999)}"
    
    mqtt_subscriber = MQTTSubscriber(mqtt_config, handle_message)
    
    if mqtt_subscriber.connect():
        logger.info("MQTT connected - waiting for telemetry")
        while True:
            time.sleep(1)


def main():
    global telemetry_parser, rule_engine, alert_generator
    
    print("=" * 50)
    print("VetraGuard Command Center v2.0")
    print("=" * 50)
    print()
    
    # Initialize components
    telemetry_parser = TelemetryParser()
    rules_dir = os.path.join(os.path.dirname(__file__), "config", "rules")
    rule_engine = RuleEngine(rules_dir)
    alert_generator = AlertGenerator(database=None)
    
    # Start MQTT in background thread
    mqtt_thread = threading.Thread(target=run_mqtt, daemon=True)
    mqtt_thread.start()
    
    print("Starting dashboard at http://localhost:5000")
    print("Press Ctrl+C to stop")
    print()
    
    # Run Flask
    app.run(host="0.0.0.0", port=5000, debug=False, use_reloader=False)


if __name__ == "__main__":
    main()
