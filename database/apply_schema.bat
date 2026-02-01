@echo off
psql -U postgres -d vetraguard -f "c:\VetraGuard\database\schema.sql" 2>&1
