# Final database cleanup - fix constraints and delete clients
Write-Host "=== Final Database Cleanup ===" -ForegroundColor Cyan

# Make client_id nullable for super admin
$sql1 = "ALTER TABLE users ALTER COLUMN client_id DROP NOT NULL;"
$result1 = psql -U postgres -d vetraguard -c $sql1 2>&1
Write-Host "Made client_id nullable: $result1"

# Update mediterasec to have no client
$sql2 = "UPDATE users SET client_id = NULL WHERE email = 'mediterasec@gmail.com';"
$result2 = psql -U postgres -d vetraguard -c $sql2 2>&1
Write-Host "Updated mediterasec: $result2"

# Delete all clients
$sql3 = "DELETE FROM clients;"
$result3 = psql -U postgres -d vetraguard -c $sql3 2>&1
Write-Host "Deleted clients: $result3"

# Verify final state
Write-Host "`n=== Final Database State ===" -ForegroundColor Green
$counts = psql -U postgres -d vetraguard -t -A -F "|" -c "SELECT 'Users', COUNT(*) FROM users UNION ALL SELECT 'Clients', COUNT(*) FROM clients UNION ALL SELECT 'Sensors', COUNT(*) FROM sensors UNION ALL SELECT 'Alerts', COUNT(*) FROM alerts;" 2>$null
$counts -split "`n" | ForEach-Object { Write-Host $_ }

Write-Host "`n=== Remaining User ===" -ForegroundColor Green
$user = psql -U postgres -d vetraguard -t -A -F "|" -c "SELECT u.email, r.name FROM users u LEFT JOIN user_roles ur ON u.id = ur.user_id LEFT JOIN roles r ON ur.role_id = r.id;" 2>$null
Write-Host $user
