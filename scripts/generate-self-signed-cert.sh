#!/bin/sh
# =============================================================
# Generate a self-signed TLS certificate for local development
# =============================================================
# Produces:
#   nginx/certs/self-signed.crt
#   nginx/certs/self-signed.key
#
# Usage:
#   chmod +x scripts/generate-self-signed-cert.sh
#   ./scripts/generate-self-signed-cert.sh
#
# On Windows (PowerShell alternative — see below)
# =============================================================

set -e

CERT_DIR="./nginx/certs"
mkdir -p "$CERT_DIR"

echo "==> Generating self-signed TLS certificate for local development..."

openssl req -x509 \
  -nodes \
  -days 365 \
  -newkey rsa:2048 \
  -keyout "$CERT_DIR/self-signed.key" \
  -out    "$CERT_DIR/self-signed.crt" \
  -subj "/C=DZ/ST=Algiers/L=Algiers/O=VetraGuard Dev/CN=localhost" \
  -addext "subjectAltName=DNS:localhost,IP:127.0.0.1"

chmod 600 "$CERT_DIR/self-signed.key"
chmod 644 "$CERT_DIR/self-signed.crt"

echo ""
echo "==> Done! Certificate saved to:"
echo "      $CERT_DIR/self-signed.crt"
echo "      $CERT_DIR/self-signed.key"
echo ""
echo "==> Browser note: You will see a 'Your connection is not private' warning."
echo "    Click 'Advanced' > 'Proceed to localhost' to access the dashboards."
echo "    This warning disappears when a real Let's Encrypt certificate is used."
