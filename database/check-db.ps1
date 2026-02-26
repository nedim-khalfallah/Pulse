# Quick database count check
Write-Host "=== Database State ===" -ForegroundColor Cyan
$result = psql -U postgres -d vetraguard -t -A -F "|" -c "SELECT 'Users' as tbl, COUNT(*) FROM users UNION ALL SELECT 'Clients', COUNT(*) FROM clients UNION ALL SELECT 'Sensors', COUNT(*) FROM sensors UNION ALL SELECT 'Alerts', COUNT(*) FROM alerts;" 2>$null
$result -split "`n" | ForEach-Object { Write-Host $_ }

Write-Host "`n=== Remaining Users ===" -ForegroundColor Cyan
$users = psql -U postgres -d vetraguard -t -A -F "|" -c "SELECT u.email, r.name as role FROM users u LEFT JOIN user_roles ur ON u.id = ur.user_id LEFT JOIN roles r ON ur.role_id = r.id;" 2>$null
$users -split "`n" | ForEach-Object { Write-Host $_ }
