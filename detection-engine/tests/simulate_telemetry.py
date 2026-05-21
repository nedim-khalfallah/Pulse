"""
VetraGuard Detection Engine - Telemetry Simulation Script

Simulates telemetry from both host and network sensors for testing.
Publishes mock telemetry messages to MQTT broker to test detection engine.
"""

import json
import time
import zlib
import argparse
import paho.mqtt.client as mqtt


def create_host_sensor_payload(sensor_id: str, batch_id: int, include_suspicious: bool = True) -> dict:
    """Create a mock host sensor telemetry payload."""
    timestamp_ms = int(time.time() * 1000)

    payload = {
        "sensor_id": sensor_id,
        "batch_id": batch_id,
        "timestamp_ms": timestamp_ms,
        "process_events": [
            {
                "event_type": "process_created",
                "timestamp_ms": timestamp_ms,
                "process_id": 1234,
                "parent_process_id": 456,
                "process_name": "notepad.exe",
                "command_line": "notepad.exe C:\\Users\\user\\notes.txt",
                "user": "DOMAIN\\user",
                "session_id": 1,
            }
        ],
        "file_events": [
            {
                "event_type": "file_created",
                "timestamp_ms": timestamp_ms,
                "file_path": "C:\\Users\\user\\Documents\\report.docx",
                "process_id": 5678,
                "process_name": "WINWORD.EXE",
            }
        ],
        "network_events": [
            {
                "event_type": "connection_established",
                "timestamp_ms": timestamp_ms,
                "process_id": 9012,
                "process_name": "chrome.exe",
                "source_ip": "192.168.1.100",
                "source_port": 50123,
                "destination_ip": "142.250.185.78",
                "destination_port": 443,
                "protocol": "TCP",
                "state": "ESTABLISHED",
            }
        ],
    }

    # Add suspicious events that should trigger alerts
    if include_suspicious:
        # HOST-001: Suspicious PowerShell with encoded command
        payload["process_events"].append({
            "event_type": "process_created",
            "timestamp_ms": timestamp_ms,
            "process_id": 9999,
            "parent_process_id": 1,
            "process_name": "powershell.exe",
            "command_line": "powershell.exe -enc SGVsbG8gV29ybGQgLSBUaGlzIGlzIGEgdGVzdA==",
            "user": "DOMAIN\\admin",
            "session_id": 1,
        })

        # HOST-002: Critical file modification in System32
        payload["file_events"].append({
            "event_type": "file_modified",
            "timestamp_ms": timestamp_ms,
            "file_path": "C:\\Windows\\System32\\config\\SAM",
            "process_id": 8888,
            "process_name": "suspicious.exe",
        })

        # HOST-003: Connection to C2 port
        payload["network_events"].append({
            "event_type": "connection_established",
            "timestamp_ms": timestamp_ms,
            "process_id": 7777,
            "process_name": "malware.exe",
            "source_ip": "192.168.1.100",
            "source_port": 51234,
            "destination_ip": "10.0.0.5",
            "destination_port": 4444,
            "protocol": "TCP",
            "state": "ESTABLISHED",
        })

    return payload


def create_network_sensor_payload(sensor_id: str, batch_id: int, include_suspicious: bool = True) -> dict:
    """Create a mock network sensor telemetry payload."""
    timestamp_ms = int(time.time() * 1000)

    payload = {
        "sensor_id": sensor_id,
        "batch_id": batch_id,
        "timestamp_ms": timestamp_ms,
        "is_compressed": False,
        "uncompressed_size": 0,
        "compressed_size": 0,
        "tcp_events": [
            {
                "event_type": "connection_established",
                "timestamp_ms": timestamp_ms,
                "src_ip": "192.168.1.100",
                "dst_ip": "142.250.185.78",
                "src_port": 50123,
                "dst_port": 443,
                "protocol": "TCP",
                "packet_size": 60,
                "tcp_flags": "SYN,ACK",
                "seq_number": 12345678,
                "ack_number": 87654321,
                "window_size": 65535,
                "connection_state": "ESTABLISHED",
                "details": "",
            }
        ],
        "udp_events": [
            {
                "event_type": "packet_captured",
                "timestamp_ms": timestamp_ms,
                "src_ip": "192.168.1.100",
                "dst_ip": "8.8.8.8",
                "src_port": 51234,
                "dst_port": 53,
                "protocol": "UDP",
                "packet_size": 45,
                "length": 45,
                "payload_hash": "abc123",
                "details": "",
            }
        ],
        "http_events": [],
        "dns_events": [
            {
                "event_type": "dns_query",
                "timestamp_ms": timestamp_ms,
                "src_ip": "192.168.1.100",
                "dst_ip": "8.8.8.8",
                "query_name": "www.google.com",
                "query_type": "A",
                "transaction_id": 12345,
                "answers": ["142.250.185.78"],
                "is_suspicious": False,
                "details": "",
            }
        ],
    }

    # Add suspicious events that should trigger network alerts
    if include_suspicious:
        # Port scan detection
        payload["tcp_events"].append({
            "event_type": "port_scan_detected",
            "timestamp_ms": timestamp_ms,
            "src_ip": "10.0.0.50",
            "dst_ip": "192.168.1.100",
            "src_port": 45000,
            "dst_port": 22,
            "protocol": "TCP",
            "packet_size": 40,
            "tcp_flags": "SYN",
            "connection_state": "SYN_SENT",
            "details": "Port scan: 100 ports scanned in 5 seconds",
        })

        # Suspicious DNS query
        payload["dns_events"].append({
            "event_type": "dns_query",
            "timestamp_ms": timestamp_ms,
            "src_ip": "192.168.1.100",
            "dst_ip": "8.8.8.8",
            "query_name": "c2.malware-domain.com",
            "query_type": "TXT",
            "transaction_id": 12346,
            "answers": [],
            "is_suspicious": True,
            "details": "Possible DNS tunneling",
        })

    return payload


def publish_telemetry(
    broker_host: str = "localhost",
    broker_port: int = 1883,
    compress: bool = False,
    count: int = 3,
    interval: float = 2.0,
    include_suspicious: bool = True,
    username: str = None,
    password: str = None,
):
    """Publish simulated telemetry to MQTT broker."""
    print(f"{'=' * 50}")
    print("VetraGuard Telemetry Simulator")
    print(f"{'=' * 50}")
    print(f"Broker: {broker_host}:{broker_port}")
    if username:
        print(f"Username: {username}")
    print(f"Compression: {'enabled' if compress else 'disabled'}")
    print(f"Batches to send: {count}")
    print(f"Include suspicious events: {include_suspicious}")
    print()

    client = mqtt.Client(client_id="vetraguard_simulator")
    if username:
        client.username_pw_set(username, password)

    try:
        print(f"Connecting to MQTT broker...")
        client.connect(broker_host, broker_port, 60)
        client.loop_start()
        time.sleep(1)  # Wait for connection

        print("Connected successfully!")
        print()

        for batch_id in range(1, count + 1):
            # Send host sensor telemetry
            host_payload = create_host_sensor_payload(
                "simulated-host-sensor-001", batch_id, include_suspicious
            )

            host_data = json.dumps(host_payload).encode("utf-8")
            if compress:
                host_data = zlib.compress(host_data)

            event_count = (
                len(host_payload["process_events"])
                + len(host_payload["file_events"])
                + len(host_payload["network_events"])
            )

            client.publish("vetraguard/telemetry/host", host_data, qos=1)
            print(f"[Batch {batch_id}] Published host sensor telemetry ({event_count} events, {len(host_data)} bytes)")

            # Send network sensor telemetry
            network_payload = create_network_sensor_payload(
                "simulated-network-sensor-001", batch_id, include_suspicious
            )

            network_data = json.dumps(network_payload).encode("utf-8")
            if compress:
                network_data = zlib.compress(network_data)

            event_count = (
                len(network_payload["tcp_events"])
                + len(network_payload["udp_events"])
                + len(network_payload["http_events"])
                + len(network_payload["dns_events"])
            )

            client.publish("vetraguard/telemetry/network", network_data, qos=1)
            print(f"[Batch {batch_id}] Published network sensor telemetry ({event_count} events, {len(network_data)} bytes)")

            if batch_id < count:
                print(f"Waiting {interval}s before next batch...")
                time.sleep(interval)

        print()
        print(f"{'=' * 50}")
        print("Simulation complete!")
        print()
        print("Expected alerts (if detection engine is running):")
        print("  - HOST-001: Suspicious PowerShell with -enc flag")
        print("  - HOST-002: Critical file modification in System32")
        print("  - HOST-003: Connection to C2 port 4444")
        print("  - Network port scan detected")
        print("  - Suspicious DNS query to malware domain")
        print(f"{'=' * 50}")

    except Exception as e:
        print(f"Error: {e}")
    finally:
        client.loop_stop()
        client.disconnect()


def main():
    parser = argparse.ArgumentParser(
        description="Simulate telemetry from VetraGuard sensors"
    )
    parser.add_argument(
        "--host", default="localhost", help="MQTT broker host (default: localhost)"
    )
    parser.add_argument(
        "--port", type=int, default=1883, help="MQTT broker port (default: 1883)"
    )
    parser.add_argument(
        "--username", default=None, help="MQTT broker username"
    )
    parser.add_argument(
        "--password", default=None, help="MQTT broker password"
    )
    parser.add_argument(
        "--compress", action="store_true", help="Enable zlib compression"
    )
    parser.add_argument(
        "--count", type=int, default=3, help="Number of batches to send (default: 3)"
    )
    parser.add_argument(
        "--interval", type=float, default=2.0, help="Interval between batches in seconds (default: 2.0)"
    )
    parser.add_argument(
        "--benign-only", action="store_true", help="Only send benign events (no alerts expected)"
    )

    args = parser.parse_args()

    publish_telemetry(
        broker_host=args.host,
        broker_port=args.port,
        compress=args.compress,
        count=args.count,
        interval=args.interval,
        include_suspicious=not args.benign_only,
        username=args.username,
        password=args.password,
    )


if __name__ == "__main__":
    main()
