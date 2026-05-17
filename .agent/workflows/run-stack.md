---
description: How to run the VetraGuard backend, frontend, and database
---

# Running VetraGuard Stack

## Quick Start (Recommended)

Run everything with a single script from the repo root:

```powershell
cd c:\VetraGuard
.\start-services.ps1
```

This starts:
- **Backend API** → http://localhost:3001
- **Admin Dashboard** → http://localhost:3000
- **Super Admin Dashboard** → http://localhost:3002

Each service opens in its own terminal window. The script also kills any processes already holding those ports.

### Selective start (optional flags)

```powershell
.\start-services.ps1 -Backend      # backend only
.\start-services.ps1 -Admin        # admin dashboard only
.\start-services.ps1 -SuperAdmin   # super admin only
```

---

## Prerequisites

- PostgreSQL 14+ installed and running
- Node.js 18+ installed
- npm installed

---

## 1. Database Setup

### Start PostgreSQL Service (if not running)

```powershell
# Check if running
Get-Service -Name "postgresql*"

# Start if stopped (run as Administrator)
Start-Service -Name "postgresql-x64-16"
```

### Create Database (first time only)

```powershell
psql -U postgres -c "CREATE DATABASE vetraguard;"
```

### Apply Schema (first time or reset)

```powershell
psql -U postgres -d vetraguard -f "c:\VetraGuard\database\schema.sql"
```

---

## 2. Backend (NestJS)

### Configure Environment

Edit `c:\VetraGuard\backend\.env`:

```
DATABASE_HOST=localhost
DATABASE_PORT=5432
DATABASE_USER=postgres
DATABASE_PASSWORD=your_password_here
DATABASE_NAME=vetraguard
JWT_SECRET=your_secret_key
PORT=3001
```

### Install Dependencies (first time)

```powershell
cd c:\VetraGuard\backend
npm install
```

// turbo
### Start Backend

```powershell
cd c:\VetraGuard\backend
npm run start:dev
```

Backend runs at: **http://localhost:3001**  
Swagger API docs: **http://localhost:3001/api**

---

## 3. Admin Dashboard (Next.js)

### Install Dependencies (first time)

```powershell
cd c:\VetraGuard\dashboard-admin\app-src
npm install
```

// turbo
### Start Admin Dashboard

```powershell
cd c:\VetraGuard\dashboard-admin\app-src
$env:PORT = 3000; npm run dev
```

Runs at: **http://localhost:3000**

---

## 4. Super Admin Dashboard (Next.js)

### Install Dependencies (first time)

```powershell
cd c:\VetraGuard\dashboard-superadmin
npm install
```

// turbo
### Start Super Admin Dashboard

```powershell
cd c:\VetraGuard\dashboard-superadmin
$env:PORT = 3002; npm run dev
```

Runs at: **http://localhost:3002**

---

## Auth

Both dashboards require login. If you navigate to any page without a token, the app redirects to `/login` automatically.

Default superadmin credentials are set in `backend/.env` or seeded via `database/schema.sql`.

---

## Troubleshooting

### Backend won't connect to database

1. Verify PostgreSQL is running: `Get-Service -Name "postgresql*"`
2. Check `.env` has correct `DATABASE_PASSWORD`
3. Verify database exists: `psql -U postgres -c "\l"`

### Port already in use

The `start-services.ps1` script handles this automatically. To do it manually:

```powershell
# Find and kill process on a port (e.g. 3001)
Get-NetTCPConnection -LocalPort 3001 | Select-Object OwningProcess | ForEach-Object { Stop-Process -Id $_.OwningProcess -Force }
```
