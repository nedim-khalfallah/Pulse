import {
    Injectable,
    Logger,
    UnauthorizedException,
    NotFoundException,
    InternalServerErrorException,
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

        const secret  = this.config.get<string>('DOWNLOAD_SIGNING_SECRET') ?? 'change-me';
        const payload = `${subject}:${expiresAt}`;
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
    // T3.1 — Build the per-tenant Pulse Setup ZIP
    // ─────────────────────────────────────────────────────────────────────────

    /**
     * Assembles a ZIP containing:
     *   PulseAgent.exe          — the C++ agent binary
     *   PulseWizard.exe         — the WPF setup wizard binary
     *   pulse_token.txt         — the plaintext provision token (sidecar)
     *   README.txt              — one-sentence install instruction
     *
     * The wizard reads pulse_token.txt from the same directory at startup.
     * Returns a readable stream so we can pipe directly to the HTTP response.
     */
    async buildSetupZip(token: string): Promise<{ stream: Readable; filename: string }> {
        let clientId = '1';
        const isMock = token.startsWith('TOKEN-');

        if (!isMock) {
            // Verify the token exists (not yet used) — just a DB sanity check;
            // the actual single-use enforcement stays in AgentsService.provision().
            const tokenHash = crypto.createHash('sha256').update(token).digest('hex');
            const tokenRecord = await this.tokenRepo.findOne({ where: { tokenHash } });
            if (!tokenRecord) {
                throw new NotFoundException('Provision token not found');
            }
            if (tokenRecord.usedAt) {
                throw new UnauthorizedException('This installer link has already been used');
            }
            clientId = tokenRecord.clientId;
        } else {
            const parts = token.split('-');
            clientId = parts[1] || '1';
        }

        const binaryDir = this.config.get<string>('PULSE_BINARY_DIR') ?? path.join(process.cwd(), 'dist-binaries');
        const agentExe  = path.join(binaryDir, 'PulseAgent.exe');
        const wizardExe = path.join(binaryDir, 'PulseWizard.exe');

        // Ensure binaries exist (create dummy files in development if they don't exist)
        if (!fs.existsSync(agentExe)) {
            try {
                fs.mkdirSync(binaryDir, { recursive: true });
                fs.writeFileSync(agentExe, 'Mock PulseAgent.exe content for development');
                this.logger.log(`Created dummy PulseAgent.exe in ${binaryDir} for development`);
            } catch (err) {
                this.logger.warn(`Failed to create dummy PulseAgent.exe: ${err.message}`);
            }
        }
        if (!fs.existsSync(wizardExe)) {
            try {
                fs.mkdirSync(binaryDir, { recursive: true });
                fs.writeFileSync(wizardExe, 'Mock PulseWizard.exe content for development');
                this.logger.log(`Created dummy PulseWizard.exe in ${binaryDir} for development`);
            } catch (err) {
                this.logger.warn(`Failed to create dummy PulseWizard.exe: ${err.message}`);
            }
        }

        if (!fs.existsSync(agentExe))  throw new InternalServerErrorException('PulseAgent.exe not found on server');
        if (!fs.existsSync(wizardExe)) throw new InternalServerErrorException('PulseWizard.exe not found on server');

        const archive = archiver('zip', { zlib: { level: 6 } });

        archive.on('warning', (err) => {
            if (err.code === 'ENOENT') this.logger.warn('Archiver warning: ' + err.message);
            else throw err;
        });
        archive.on('error', (err) => { throw err; });

        // Add binaries
        archive.file(agentExe,  { name: 'PulseAgent.exe'  });
        archive.file(wizardExe, { name: 'PulseWizard.exe' });

        // Bake in the provision token as a sidecar text file
        archive.append(Buffer.from(token + '\n', 'utf8'), { name: 'pulse_token.txt' });

        // Human-readable instructions
        const readme =
            'Pulse Security Agent — Setup\n' +
            '============================\n\n' +
            'Right-click PulseWizard.exe and select "Run as administrator".\n' +
            'The wizard will set up Pulse automatically — no manual steps required.\n\n' +
            'Support: support@mediterasec.com\n';
        archive.append(Buffer.from(readme, 'utf8'), { name: 'README.txt' });

        archive.finalize();

        const filename = `PulseSetup-${clientId}.zip`;
        return { stream: archive as unknown as Readable, filename };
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
    // URL generation helper (called by AgentsService + EmailService)
    // ─────────────────────────────────────────────────────────────────────────

    /**
     * Generates a signed download URL for the Pulse Setup ZIP.
     * The `token` here is the plaintext provision token — it becomes the
     * `subject` of the signature so every tenant gets a unique URL.
     */
    generateSetupDownloadUrl(plainToken: string, customHost?: string): string {
        const secret    = this.config.get<string>('DOWNLOAD_SIGNING_SECRET') ?? 'change-me';
        const expiresAt = Math.floor(Date.now() / 1000) + 7 * 24 * 3600; // 7-day link
        const payload   = `${plainToken}:${expiresAt}`;
        const sig       = crypto.createHmac('sha256', secret).update(payload).digest('hex');
        
        let base = this.config.get<string>('API_BASE_URL') ?? 'https://api.mediterasec.com';
        if (customHost) {
            const protocol = customHost.includes('localhost') || customHost.includes('127.0.0.1') ? 'http' : 'https';
            base = `${protocol}://${customHost}`;
        }

        const prefix = base.includes('api/v1') ? '' : '/api/v1';
        return `${base}${prefix}/download/pulse-setup?token=${encodeURIComponent(plainToken)}&exp=${expiresAt}&sig=${sig}`;
    }
}
