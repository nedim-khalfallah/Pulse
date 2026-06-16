# VetraGuard Database

PostgreSQL database setup and configuration for VetraGuard IDS/IPS system.

## Quick Start

### Prerequisites

- PostgreSQL 14+ installed
- Node.js 18+ (for mock data generation)

### Setup Database

```powershell
cd C:\VetraGuard\database\scripts
.\setup.ps1
```

This will:
1. Create `vetraguard` database
2. Run schema.sql
3. Generate and seed mock data
4. Verify setup

### Manual Setup

If you prefer manual setup:

```powershell
# Create database
psql -U postgres -f scripts\create_database.sql

# Run schema
psql -U postgres -d vetraguard -f schema.sql

# Seed mock data
cd seeds
npm install
node generate_mock_data.js localhost 5432 postgres <your-password>
```

## Database Structure

- **16 tables** across 9 logical domains
- Full RBAC authorization
- Time-series telemetry data
- Audit trails for all critical actions

See [database_design.md](file:///C:/Users/knedi/.gemini/antigravity/brain/2053eccb-3df4-4e11-ac9c-63b4d5b883b4/database_design.md) for detailed documentation.

## Mock Data

The setup creates realistic test data:

- **10 users** (super_admin, admin, analyst, viewer roles)
- **15 sensors** (8 host, 5 network, 2 cloud)
- **150 alerts** with full state history
- **1000 telemetry events** over 7 days
- **25 detection signatures**
- **Dashboard layouts** for each user

### Default Login Credentials

All users have the same password for testing:

```
Email: admin@pulse.local
Password: Pulse2026!
```

Other test users:
- john.analyst@pulse.local
- jane.admin@pulse.local
- mike.security@pulse.local
- etc.

## Connection Details

Default PostgreSQL connection:

```
Host: localhost
Port: 5432
Database: vetraguard
User: postgres
```

For NestJS backend, use `.env`:

```env
DATABASE_HOST=localhost
DATABASE_PORT=5432
DATABASE_NAME=vetraguard
DATABASE_USER=postgres
DATABASE_PASSWORD=your_password_here
```

## Directory Structure

```
database/
├── schema.sql              # Complete database schema
├── migrations/             # Version-controlled migrations
├── seeds/                  # Mock data generators
│   ├── generate_mock_data.js
│   └── package.json
└── scripts/                # Setup utilities
    ├── create_database.sql
    ├── setup.ps1           # Automated setup
    └── verify_schema.ps1   # Schema validation
```

## Maintenance

### Backup

```powershell
pg_dump -U postgres -d vetraguard > backup_$(Get-Date -Format 'yyyyMMdd_HHmmss').sql
```

### Reset Database

```powershell
psql -U postgres -c "DROP DATABASE vetraguard;"
cd scripts
.\setup.ps1
```

### Query Examples

```sql
-- Get all high-severity alerts
SELECT * FROM alerts WHERE severity = 'high' AND current_state = 'new';

-- Get active sensors
SELECT * FROM sensors WHERE status = 'active';

-- Get recent telemetry from sensor
SELECT * FROM telemetry_events 
WHERE sensor_id = 1 
AND received_at > NOW() - INTERVAL '24 hours'
ORDER BY received_at DESC;

-- Get alert state change history
SELECT a.title, ast.from_state, ast.to_state, ast.changed_at, u.full_name
FROM alerts a
JOIN alert_state_transitions ast ON a.id = ast.alert_id
LEFT JOIN users u ON ast.changed_by = u.id
WHERE a.id = 1
ORDER BY ast.changed_at;
```

## Troubleshooting

### Connection refused

Ensure PostgreSQL service is running:

```powershell
Get-Service postgresql*
# If stopped:
Start-Service postgresql-x64-14
```

### Permission denied

Grant privileges to user:

```sql
GRANT ALL PRIVILEGES ON DATABASE vetraguard TO postgres;
GRANT ALL PRIVILEGES ON ALL TABLES IN SCHEMA public TO postgres;
```

### Mock data generation fails

Ensure dependencies are installed:

```powershell
cd seeds
npm install
```

## Database Migrations

Database schema modifications are managed under `database/migrations/`.
- Confidential/bootstrapped migrations `004` through `007` are executed via `docker-init` and do not require manual execution.
- Migration collisions and version sequencing prefixes have been fixed. COLLISION prefixes `001_` and `010_` are renamed/aliased to `001b_` and `010b_` to guarantee deterministic ordering.
- A tracking table `schema_migrations` records applied files to prevent duplicate executions.

## Next Steps

After database setup:

1. Configure NestJS backend (See `../backend/README.md`)
2. Start API server
3. Connect Next.js dashboard
