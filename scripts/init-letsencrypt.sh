#!/bin/sh
# =============================================================
# Let's Encrypt — First-Time Certificate Bootstrap
# (Production only — requires a real domain and a live server)
# =============================================================
# Solves the chicken-and-egg problem:
#   Nginx needs a cert to start → Certbot needs Nginx to respond to ACME
#
# Solution: start Nginx with a self-signed cert first (HTTP only),
# then run certbot to get the real cert, then switch to the real cert.
#
# Prerequisites:
#   1. Server is publicly reachable on port 80 and 443
#   2. DNS A record for $CERTBOT_DOMAIN points to this server's IP
#   3. $CERTBOT_EMAIL and $CERTBOT_DOMAIN are set in .env
#
# Usage (on the deployment server):
#   chmod +x scripts/init-letsencrypt.sh
#   ./scripts/init-letsencrypt.sh
# =============================================================

set -e

# Load specific certbot env vars directly from .env (robust against multi-value vars and CRs)
if [ -f .env ]; then
    CERTBOT_DOMAIN=$(grep -E "^CERTBOT_DOMAIN=" .env | cut -d'=' -f2- | tr -d '"\r' | xargs)
    CERTBOT_EMAIL=$(grep -E "^CERTBOT_EMAIL=" .env | cut -d'=' -f2- | tr -d '"\r' | xargs)
fi

if [ -z "$CERTBOT_DOMAIN" ] || [ -z "$CERTBOT_EMAIL" ]; then
    echo "ERROR: CERTBOT_DOMAIN and CERTBOT_EMAIL must be set in .env"
    exit 1
fi

echo "==> Requesting Let's Encrypt certificate for: $CERTBOT_DOMAIN"
echo "==> Email: $CERTBOT_EMAIL"

# Step 1: Start the stack with self-signed cert so Nginx is up
echo "==> Step 1: Starting Nginx with self-signed cert..."
./scripts/generate-self-signed-cert.sh
docker compose up -d pulse-proxy pulse-certbot

# Give Nginx a moment to start
sleep 3

# Step 2: Dry run first to validate everything is correct
echo "==> Step 2: Dry run (no cert issued)..."
docker compose run --rm --entrypoint certbot pulse-certbot certonly \
    --webroot \
    --webroot-path=/var/www/certbot \
    --email "$CERTBOT_EMAIL" \
    --agree-tos \
    --no-eff-email \
    --dry-run \
    -d "$CERTBOT_DOMAIN" \
    -d "superadmin.mediterasec.com"

echo "==> Dry run passed!"

# Step 3: Issue the real certificate
echo "==> Step 3: Issuing real certificate..."
docker compose run --rm --entrypoint certbot pulse-certbot certonly \
    --webroot \
    --webroot-path=/var/www/certbot \
    --email "$CERTBOT_EMAIL" \
    --agree-tos \
    --no-eff-email \
    -d "$CERTBOT_DOMAIN" \
    -d "superadmin.mediterasec.com"

# Step 4: Update nginx.conf to use Let's Encrypt cert
echo ""
echo "==> Step 4: ACTION REQUIRED — update nginx/nginx.conf:"
echo "    1. Comment out:   ssl_certificate     /etc/nginx/certs/self-signed.crt;"
echo "    2. Comment out:   ssl_certificate_key /etc/nginx/certs/self-signed.key;"
echo "    3. Uncomment:     ssl_certificate     /etc/letsencrypt/live/$CERTBOT_DOMAIN/fullchain.pem;"
echo "    4. Uncomment:     ssl_certificate_key /etc/letsencrypt/live/$CERTBOT_DOMAIN/privkey.pem;"
echo "    5. Enable HSTS in nginx/ssl-params.conf"
echo "    6. Run: docker compose restart pulse-proxy"
echo ""
echo "==> Certificate issued. Auto-renewal is handled by the pulse-certbot container."
