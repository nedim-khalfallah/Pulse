import {
    Injectable,
    Logger,
    UnauthorizedException,
    NotFoundException,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';
import * as crypto from 'crypto';
import * as fs from 'fs';
import * as path from 'path';
import archiver from 'archiver';
import { Readable } from 'stream';
import { ProvisionToken } from '../agents/entities/provision-token.entity';

@Injectable()
export class DownloadService {
    private readonly logger = new Logger(DownloadService.name);

    constructor(
        private readonly config: ConfigService,
        @InjectRepository(ProvisionToken)
        private readonly tokenRepo: Repository<ProvisionToken>,
    ) {}

    // ─────────────────────────────────────────────────────────────────────────
    // Signature verification (shared scheme with AgentsService)
    // ─────────────────────────────────────────────────────────────────────────

    /**
     * Verifies the HMAC-SHA256 signature and expiry.
     * The payload that was signed is: `${subject}:${expiresAt}`.
     * Throws UnauthorizedException on any failure — never leaks the reason.
     */
    verifySignature(subject: string, expiresAt: number, sig: string): void {
        const nowSec = Math.floor(Date.now() / 1000);
        if (expiresAt < nowSec) {
            throw new UnauthorizedException('Download link has expired');
        }

        const secret   = this.config.get<string>('DOWNLOAD_SIGNING_SECRET') ?? 'change-me';
        const payload  = `${subject}:${expiresAt}`;
        const expected = crypto.createHmac('sha256', secret).update(payload).digest('hex');

        // Constant-time comparison to prevent timing attacks
        const sigBuf      = Buffer.from(sig,      'hex');
        const expectedBuf = Buffer.from(expected, 'hex');

        if (
            sigBuf.length !== expectedBuf.length ||
            !crypto.timingSafeEqual(sigBuf, expectedBuf)
        ) {
            this.logger.warn(`Invalid download signature for subject: ${subject.slice(0, 12)}…`);
            throw new UnauthorizedException('Invalid download signature');
        }
    }

    // ─────────────────────────────────────────────────────────────────────────
    // T3.1 — Build the per-tenant Pulse Setup ZIP (fully dynamic, no server binaries needed)
    // ─────────────────────────────────────────────────────────────────────────

    /**
     * Dynamically assembles a per-client ZIP containing:
     *   Install-PulseAgent.ps1  — pre-configured PowerShell bootstrap (token baked in)
     *   pulse_token.txt         — raw provision token sidecar for advanced users
     *   README.txt              — one-click install instructions
     *
     * No server-side .exe files are required. The PowerShell script downloads
     * PulseAgent.exe from the VPS at install time and provisions using the
     * baked-in token, making every ZIP unique to the client/tenant.
     */
    async buildSetupZip(token: string): Promise<{ stream: Readable; filename: string }> {
        let clientId = '1';
        const isMock = token.startsWith('TOKEN-');

        if (!isMock) {
            // Verify the token exists (not yet used) — just a DB sanity check;
            // the actual single-use enforcement stays in AgentsService.provision().
            const tokenHash   = crypto.createHash('sha256').update(token).digest('hex');
            const tokenRecord = await this.tokenRepo.findOne({ where: { tokenHash } });
            if (!tokenRecord) {
                throw new NotFoundException('Provision token not found');
            }
            if (tokenRecord.usedAt) {
                throw new UnauthorizedException('This installer link has already been used');
            }
            clientId = tokenRecord.clientId;
        } else {
            // Mock token format: TOKEN-<clientId>-<random>
            const parts = token.split('-');
            clientId = parts[1] || '1';
        }

        // Resolve the public-facing server URL baked into the PowerShell script
        const serverBase       = this.config.get<string>('API_BASE_URL') ?? 'https://pulse.mediterasec.com';
        const agentDownloadUrl = `${serverBase}/api/v1/agents/binary/PulseAgent.exe`;
        const provisionUrl     = `${serverBase}/api/v1/agents/provision`;

        // Generate the pre-configured PowerShell installer (unique per client)
        const ps1 = this.buildPowerShellScript(token, clientId, agentDownloadUrl, provisionUrl);

        const archive = archiver('zip', { zlib: { level: 6 } });
        archive.on('warning', (err) => {
            if (err.code === 'ENOENT') this.logger.warn('Archiver warning: ' + err.message);
            else throw err;
        });
        archive.on('error', (err) => { throw err; });

        // Embed the generated script and token sidecar — no .exe required on the server
        archive.append(Buffer.from(ps1,          'utf8'), { name: 'Install-PulseAgent.ps1' });
        archive.append(Buffer.from(token + '\n', 'utf8'), { name: 'pulse_token.txt'         });

        const readme =
            'Pulse Security Agent — One-Click Setup\n'                                        +
            '========================================\n\n'                                    +
            'QUICK INSTALL (recommended):\n'                                                  +
            '  1. Right-click Install-PulseAgent.ps1\n'                                      +
            '  2. Select "Run with PowerShell" (as Administrator)\n'                          +
            '  3. The script downloads and installs everything automatically.\n\n'            +
            'This installer is pre-configured for your organisation.\n'                       +
            'Do not share this file — the token inside is unique to your account.\n\n'       +
            'Support: support@mediterasec.com\n';
        archive.append(Buffer.from(readme, 'utf8'), { name: 'README.txt' });

        archive.finalize();

        const filename = `PulseSetup-Client${clientId}.zip`;
        return { stream: archive as unknown as Readable, filename };
    }

    /**
     * Generates a self-contained PowerShell script with the provision token
     * and server URLs pre-baked. When run on a Windows machine it will:
     *   1. Download PulseAgent.exe directly from the Pulse server
     *   2. Install it as a Windows service
     *   3. Provision with the server using the unique baked-in token
     *   4. Start the service — agent appears online in the dashboard immediately
     */
    private buildPowerShellScript(
        token: string,
        clientId: string,
        agentDownloadUrl: string,
        provisionUrl: string,
    ): string {
        return [
            '#Requires -RunAsAdministrator',
            '<#',
            '.SYNOPSIS',
            '    Pulse Security Agent - Automated Installer',
            `    Pre-configured for Client ID: ${clientId}`,
            `    Generated: ${new Date().toISOString()}`,
            '',
            '.DESCRIPTION',
            '    Downloads, installs, and provisions the Pulse Security Agent.',
            '    This script is unique to your organisation - do not share it.',
            '#>',
            '',
            'Set-StrictMode -Version Latest',
            "$ErrorActionPreference = 'Stop'",
            '',
            '# ── Configuration (pre-baked by MediteraSec) ─────────────────────────────',
            `$PROVISION_TOKEN = '${token}'`,
            `$AGENT_DOWNLOAD  = '${agentDownloadUrl}'`,
            `$PROVISION_URL   = '${provisionUrl}'`,
            "$INSTALL_DIR     = 'C:\\Program Files\\MediteraSec\\PulseAgent'",
            "$SERVICE_NAME    = 'PulseAgent'",
            "$SERVICE_DISPLAY = 'Pulse Security Agent'",
            '',
            '# ── Helpers ──────────────────────────────────────────────────────────────',
            'function Write-Step { param([string]$Msg) Write-Host "[*] $Msg" -ForegroundColor Cyan }',
            'function Write-OK   { param([string]$Msg) Write-Host "[+] $Msg" -ForegroundColor Green }',
            'function Write-Fail { param([string]$Msg) Write-Host "[!] $Msg" -ForegroundColor Red }',
            '',
            'try {',
            '    Write-Host ""',
            '    Write-Host "  Pulse Security Agent Setup" -ForegroundColor White',
            '    Write-Host "  ======================================" -ForegroundColor DarkGray',
            '    Write-Host ""',
            '',
            '    # 1. Create install directory',
            '    Write-Step "Creating installation directory..."',
            '    New-Item -ItemType Directory -Path $INSTALL_DIR -Force | Out-Null',
            '    Write-OK "Directory ready: $INSTALL_DIR"',
            '',
            '    # 2. Download PulseAgent.exe from the Pulse server',
            '    Write-Step "Downloading PulseAgent.exe..."',
            '    $agentExe = Join-Path $INSTALL_DIR "PulseAgent.exe"',
            '    [Net.ServicePointManager]::SecurityProtocol = [Net.SecurityProtocolType]::Tls12',
            '    Invoke-WebRequest -Uri $AGENT_DOWNLOAD -OutFile $agentExe -UseBasicParsing',
            '    Write-OK "Agent downloaded."',
            '',
            '    # 3. Write the provision token to disk',
            '    Write-Step "Writing provision token..."',
            '    $PROVISION_TOKEN | Set-Content -Path (Join-Path $INSTALL_DIR "pulse_token.txt") -Encoding UTF8',
            '    Write-OK "Token saved."',
            '',
            '    # 4. Remove existing service if present',
            '    if (Get-Service -Name $SERVICE_NAME -ErrorAction SilentlyContinue) {',
            '        Write-Step "Removing existing service..."',
            '        Stop-Service -Name $SERVICE_NAME -Force -ErrorAction SilentlyContinue',
            '        sc.exe delete $SERVICE_NAME | Out-Null',
            '        Start-Sleep -Seconds 2',
            '    }',
            '',
            '    # 5. Register as a Windows service',
            '    Write-Step "Installing Windows service..."',
            '    New-Service -Name $SERVICE_NAME `',
            '                -DisplayName $SERVICE_DISPLAY `',
            '                -BinaryPathName "`"$agentExe`"" `',
            '                -StartupType Automatic `',
            '                -Description "Pulse Network Security Agent by MediteraSec" | Out-Null',
            '    Write-OK "Service registered."',
            '',
            '    # 6. Start the service',
            '    Write-Step "Starting Pulse Agent..."',
            '    Start-Service -Name $SERVICE_NAME',
            '    Write-OK "Service started."',
            '',
            '    # 7. Provision with the Pulse platform',
            '    Write-Step "Registering with Pulse platform..."',
            '    $hostname   = $env:COMPUTERNAME',
            '    $macAddress = (Get-NetAdapter | Where-Object { $_.Status -eq "Up" } | Select-Object -First 1).MacAddress',
            '    $ipAddress  = (Get-NetIPAddress -AddressFamily IPv4 | Where-Object { $_.InterfaceAlias -notmatch "Loopback" } | Select-Object -First 1).IPAddress',
            '',
            '    $body = @{',
            '        token      = $PROVISION_TOKEN',
            '        hostname   = $hostname',
            '        ipAddress  = $ipAddress',
            '        macAddress = $macAddress',
            "        sensorType = 'pulse-agent'",
            '    } | ConvertTo-Json',
            '',
            '    try {',
            '        $resp = Invoke-RestMethod -Uri $PROVISION_URL `',
            '                                 -Method POST `',
            '                                 -Body $body `',
            '                                 -ContentType "application/json" `',
            '                                 -UseBasicParsing',
            '        Write-OK "Registered! Sensor ID: $($resp.sensorId)"',
            '    } catch {',
            '        Write-Host "[~] Will self-register on first heartbeat." -ForegroundColor Yellow',
            '    }',
            '',
            '    Write-Host ""',
            '    Write-Host "  ======================================" -ForegroundColor DarkGray',
            '    Write-OK "Pulse Agent is running!"',
            '    Write-Host "  Your sensor will appear online in the dashboard shortly." -ForegroundColor White',
            '    Write-Host ""',
            '',
            '} catch {',
            '    Write-Fail "Installation failed: $_"',
            '    Write-Host "  Contact support@mediterasec.com with this error." -ForegroundColor Yellow',
            '    exit 1',
            '}',
        ].join('\r\n');
    }

    // ─────────────────────────────────────────────────────────────────────────
    // OTA agent binary download
    // ─────────────────────────────────────────────────────────────────────────

    async streamAgentBinary(storagePath: string): Promise<{ stream: Readable; filename: string }> {
        // storagePath is a relative path under PULSE_BINARY_DIR — never allow
        // path traversal by resolving against the known base directory.
        const baseDir  = this.config.get<string>('PULSE_BINARY_DIR') ?? '/opt/pulse/dist';
        const resolved = path.resolve(baseDir, storagePath);

        if (!resolved.startsWith(path.resolve(baseDir))) {
            throw new UnauthorizedException('Invalid storage path');
        }
        if (!fs.existsSync(resolved)) {
            throw new NotFoundException(`Agent binary not found: ${storagePath}`);
        }

        const stream   = fs.createReadStream(resolved);
        const filename = path.basename(resolved);
        return { stream, filename };
    }

    // ─────────────────────────────────────────────────────────────────────────
    // URL generation helper (called by SensorsController + AgentsService)
    // ─────────────────────────────────────────────────────────────────────────

    /**
     * Generates a signed download URL for the Pulse Setup ZIP.
     * The `token` here is the plaintext provision token — it becomes the
     * subject of the signature so every tenant gets a unique URL.
     */
    generateSetupDownloadUrl(plainToken: string, customHost?: string): string {
        const secret    = this.config.get<string>('DOWNLOAD_SIGNING_SECRET') ?? 'change-me';
        const expiresAt = Math.floor(Date.now() / 1000) + 7 * 24 * 3600; // 7-day link
        const payload   = `${plainToken}:${expiresAt}`;
        const sig       = crypto.createHmac('sha256', secret).update(payload).digest('hex');

        let base = this.config.get<string>('API_BASE_URL') ?? 'https://pulse.mediterasec.com';

        if (customHost) {
            // Ignore internal Docker container hostnames (single-word, no dots)
            const isDockerInternal = !customHost.includes('.')
                                  && !customHost.includes('localhost')
                                  && !customHost.includes('127.0.0.1');
            if (!isDockerInternal) {
                const protocol = (customHost.includes('localhost') || customHost.includes('127.0.0.1'))
                    ? 'http' : 'https';
                base = `${protocol}://${customHost}`;
            }
        }

        const prefix = base.includes('/api/v1') ? '' : '/api/v1';
        return `${base}${prefix}/download/pulse-setup?token=${encodeURIComponent(plainToken)}&exp=${expiresAt}&sig=${sig}`;
    }
}
