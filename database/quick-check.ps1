# Simple sensor check
$sensors = psql -U postgres -d vetraguard -t -A -F "|" -c "SELECT id, serial_number, hostname, status, client_id FROM sensors;" 2>$null
Write-Host "=== Sensors in Database ===" -ForegroundColor Cyan
if ([string]::IsNullOrEmpty($sensors.Trim())) {
    Write-Host "No sensors found!" -ForegroundColor Yellow
}
else {
    $sensors -split "`n" | ForEach-Object { Write-Host $_ -ForegroundColor Green }
}
