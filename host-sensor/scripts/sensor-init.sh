#!/bin/bash
# VetraGuard Host Sensor - Initialization Script
# This script generates a unique sensor configuration and registers it with the VetraGuard backend

set -e

echo "========================================"
echo "VetraGuard Host Sensor Setup"
echo "========================================"
echo ""

# Check if running as root
if [ "$EUID" -ne 0 ]; then
    echo "ERROR: This script must be run as root (use sudo)"
    exit 1
fi

# Get client slug from argument or prompt
CLIENT_SLUG="$1"
if [ -z "$CLIENT_SLUG" ]; then
    read -p "Enter your client slug (provided by VetraGuard admin): " CLIENT_SLUG
fi

if [ -z "$CLIENT_SLUG" ]; then
    echo "ERROR: Client slug is required"
    exit 1
fi

# Get hostname
HOSTNAME=$(hostname)

# Generate unique serial number
SERIAL_NUMBER="VG-HS-${CLIENT_SLUG}-${HOSTNAME}"

echo ""
echo "Configuration:"
echo "  Client Slug: $CLIENT_SLUG"
echo "  Hostname: $HOSTNAME"
echo "  Serial Number: $SERIAL_NUMBER"
echo ""

# Update sensor_config.json with actual values
CONFIG_FILE="config/sensor_config.json"

if [ ! -f "$CONFIG_FILE" ]; then
    echo "ERROR: sensor_config.json not found"
    exit 1
fi

# Replace placeholders in config file
sed -i "s/{CLIENT_SLUG}/$CLIENT_SLUG/g" "$CONFIG_FILE"
sed -i "s/{HOSTNAME}/$HOSTNAME/g" "$CONFIG_FILE"

echo "Updated sensor configuration file: $CONFIG_FILE"
echo ""

# Install sensor binary and service (if executable exists)
if [ -f "VetraGuardHostSensor" ]; then
    echo "Installing VetraGuard Host Sensor..."
    
    # Copy binary to /usr/local/bin
    cp VetraGuardHostSensor /usr/local/bin/
    chmod +x /usr/local/bin/VetraGuardHostSensor
    
    # Copy config to /etc/vetraguard
    mkdir -p /etc/vetraguard
    cp config/sensor_config.json /etc/vetraguard/
    
    # Create systemd service file
    cat > /etc/systemd/system/vetraguard-host-sensor.service <<EOF
[Unit]
Description=VetraGuard Host Sensor
After=network.target

[Service]
Type=simple
ExecStart=/usr/local/bin/VetraGuardHostSensor
Restart=always
RestartSec=10
User=root

[Install]
WantedBy=multi-user.target
EOF
    
    # Reload systemd and enable service
    systemctl daemon-reload
    systemctl enable vetraguard-host-sensor.service
    systemctl start vetraguard-host-sensor.service
    
    if systemctl is-active --quiet vetraguard-host-sensor.service; then
        echo ""
        echo "========================================"
        echo "SUCCESS: VetraGuard Host Sensor is now running"
        echo "========================================"
        echo ""
        echo "The sensor will automatically register with your VetraGuard dashboard."
        echo "Check your dashboard in 1-2 minutes to see this sensor appear."
        echo ""
        echo "Sensor Details:"
        echo "  Serial Number: $SERIAL_NUMBER"
        echo "  Client: $CLIENT_SLUG"
        echo "  Hostname: $HOSTNAME"
        echo ""
        echo "Service commands:"
        echo "  Status:  systemctl status vetraguard-host-sensor"
        echo "  Stop:    systemctl stop vetraguard-host-sensor"
        echo "  Restart: systemctl restart vetraguard-host-sensor"
        echo ""
    else
        echo "WARNING: Service installation succeeded but failed to start"
        echo "Check logs with: journalctl -u vetraguard-host-sensor -f"
    fi
else
    echo ""
    echo "NOTE: VetraGuardHostSensor binary not found"
    echo "Configuration has been updated. Please compile and install the sensor manually."
fi
