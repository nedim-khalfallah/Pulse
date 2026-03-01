---
description: How to run the VetraGuard backend, frontend, and database
---

# Running VetraGuard Stack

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

## 3. Frontend (Next.js Dashboard)

### Install Dependencies (first time)
```powershell
cd c:\VetraGuard\dashboard-admin\app-src
npm install
```

// turbo
### Start Frontend
```powershell
cd c:\VetraGuard\dashboard-admin\app-src
npm run dev
```

Frontend runs at: **http://localhost:3000**

---

## Quick Start (All Components)

Open 2 terminal windows:

**Terminal 1 - Backend:**
```powershell
cd c:\VetraGuard\backend
npm run start:dev
```

**Terminal 2 - Frontend:**
```powershell
cd c:\VetraGuard\dashboard-admin\app-src
npm run dev
```

---

## Troubleshooting

### Backend won't connect to database
1. Verify PostgreSQL is running: `Get-Service -Name "postgresql*"`
2. Check `.env` has correct `DATABASE_PASSWORD`
3. Verify database exists: `psql -U postgres -c "\l"`

### Port already in use
```powershell
# Find process using port 3001
netstat -ano | findstr :3001
# Kill process by PID
taskkill /PID <pid> /F
```
