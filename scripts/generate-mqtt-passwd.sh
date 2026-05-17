#!/bin/sh
# =============================================================
# Generate Mosquitto MQTT Credentials
# =============================================================
# Creates or updates the mosquitto/passwd file with user credentials.
# Run this BEFORE starting the stack for the first time.
#
# Usage:
#   chmod +x scripts/generate-mqtt-passwd.sh
#   ./scripts/generate-mqtt-passwd.sh
#
# Prerequisites:
#   mosquitto_passwd must be installed:
#   Ubuntu/Debian: sudo apt-get install -y mosquitto-clients
#   macOS:         brew install mosquitto
#   Or run inside Docker: see --docker flag below
#
# Usage with Docker (no local mosquitto install needed):
#   ./scripts/generate-mqtt-passwd.sh --docker
# =============================================================

set -e

PASSWD_FILE="./mosquitto/passwd"
USE_DOCKER=0

# Parse flags
for arg in "$@"; do
    case $arg in --docker) USE_DOCKER=1 ;; esac
done

# Load env vars
if [ -f .env ]; then
    export $(grep -v '^#' .env | xargs)
fi

MQTT_ENG_PASS="${MQTT_PASSWORD:-engine-dev-password}"

run_passwd() {
    if [ "$USE_DOCKER" = "1" ]; then
        docker run --rm -v "$(pwd)/mosquitto:/mosquitto" eclipse-mosquitto:2 \
            mosquitto_passwd "$@"
    else
        mosquitto_passwd "$@"
    fi
}

echo "==> Initialising Mosquitto password file: $PASSWD_FILE"

# Create empty password file (mosquitto_passwd -c flag creates/overwrites)
# -b flag = batch mode (non-interactive)
run_passwd -c -b "$PASSWD_FILE" engine "$MQTT_ENG_PASS"

echo "    [+] engine user added"

# Add more tenant users here as needed:
# run_passwd -b "$PASSWD_FILE" sensor_<client_slug> <password>

echo ""
echo "==> Password file updated. Restart pulse-broker for changes to take effect:"
echo "    docker compose restart pulse-broker"
