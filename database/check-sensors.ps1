# Quick sensor check
$result = psql -U postgres -d vetraguard -t -A -F "|" -c "SELECT id, serial_number, hostname, status, client_id FROM sensors;" 2>$null
Write-Host $result
