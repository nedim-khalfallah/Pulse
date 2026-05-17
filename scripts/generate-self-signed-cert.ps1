# =============================================================
# Generate Self-Signed TLS Certificate (Windows PowerShell)
# For use when WSL / Git Bash is not available
# =============================================================
# Usage:
#   Run from the repo root in PowerShell:
#   .\scripts\generate-self-signed-cert.ps1
# =============================================================

$certDir = ".\nginx\certs"
New-Item -ItemType Directory -Path $certDir -Force | Out-Null

Write-Host "==> Generating self-signed TLS certificate for local development..."

# Use OpenSSL from Git for Windows (adjust path if needed)
$openssl = "C:\Program Files\Git\usr\bin\openssl.exe"

if (-not (Test-Path $openssl)) {
    # Try system OpenSSL
    $openssl = (Get-Command openssl -ErrorAction SilentlyContinue)?.Source
}

if (-not $openssl) {
    Write-Error "OpenSSL not found. Install Git for Windows (includes OpenSSL) or install OpenSSL directly."
    exit 1
}

& $openssl req -x509 `
    -nodes `
    -days 365 `
    -newkey rsa:2048 `
    -keyout "$certDir\self-signed.key" `
    -out    "$certDir\self-signed.crt" `
    -subj "/C=DZ/ST=Algiers/L=Algiers/O=VetraGuard Dev/CN=localhost" `
    -addext "subjectAltName=DNS:localhost,IP:127.0.0.1"

Write-Host ""
Write-Host "==> Done! Certificate saved to:"
Write-Host "      $certDir\self-signed.crt"
Write-Host "      $certDir\self-signed.key"
Write-Host ""
Write-Host "==> Browser note: You will see a 'Your connection is not private' warning."
Write-Host "    Click Advanced > Proceed to localhost. This disappears with a real cert."
