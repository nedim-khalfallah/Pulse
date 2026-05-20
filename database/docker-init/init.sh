#!/bin/sh
# =============================================================
# VetraGuard DB Initialisation — runs in order inside the
# postgres:14-alpine container on first start.
# Mounted at: /docker-entrypoint-initdb.d/init.sh
# =============================================================

set -e

echo "==> [init] Running VetraGuard database initialisation..."

psql -v ON_ERROR_STOP=1 --username "$POSTGRES_USER" --dbname "$POSTGRES_DB" <<-EOSQL

    -- ── Base schema (domains, indexes, triggers, seed data) ─────────
    \i /docker-entrypoint-initdb.d/sql/01_schema.sql

    -- ── Multi-tenancy: clients table + client_id columns ─────────────
    \i /docker-entrypoint-initdb.d/sql/02_multi_tenant.sql

    -- ── Superadmin user seed ─────────────────────────────────────────
    \i /docker-entrypoint-initdb.d/sql/03_superadmin_seed.sql

    -- ── Remaining feature migrations ─────────────────────────────────
    \i /docker-entrypoint-initdb.d/sql/04_sensor_enhancements.sql
    \i /docker-entrypoint-initdb.d/sql/05_audit_logs.sql
    \i /docker-entrypoint-initdb.d/sql/06_global_config.sql
    \i /docker-entrypoint-initdb.d/sql/07_integrations.sql
    \i /docker-entrypoint-initdb.d/sql/08_reports.sql
    \i /docker-entrypoint-initdb.d/sql/09_password_reset.sql
    \i /docker-entrypoint-initdb.d/sql/11_signature_review.sql
    \i /docker-entrypoint-initdb.d/sql/12_pricing_plans.sql
    \i /docker-entrypoint-initdb.d/sql/13_saas_features.sql
    \i /docker-entrypoint-initdb.d/sql/14_populate_role_permissions.sql
    \i /docker-entrypoint-initdb.d/sql/15_agent_foundation.sql

    -- ── Row-Level Security policies + MediteraSec Demo tenant seed ───────
    \i /docker-entrypoint-initdb.d/sql/10_rls_policies.sql

EOSQL

echo "==> [init] VetraGuard database initialised successfully."
