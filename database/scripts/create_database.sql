-- ===================================================================
-- VetraGuard Database Creation Script
-- ===================================================================

-- Create database (run this as postgres superuser)
CREATE DATABASE vetraguard
    WITH 
    OWNER = postgres
    ENCODING = 'UTF8'
    TABLESPACE = pg_default
    CONNECTION LIMIT = -1;

-- Connect to the new database and enable extensions
\c vetraguard

-- Enable required extensions
CREATE EXTENSION IF NOT EXISTS "uuid-ossp";
CREATE EXTENSION IF NOT EXISTS "pgcrypto";

COMMENT ON DATABASE vetraguard IS 'VetraGuard IDS/IPS Database';
