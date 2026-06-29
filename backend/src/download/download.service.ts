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

    verifySignature(subject: string, expiresAt: number, sig: string): void {
        const nowSec = Math.floor(Date.now() / 1000);
        if (expiresAt < nowSec) {
            throw new UnauthorizedException('Download link has expired');
        }

        const secret   = this.config.get<string>('DOWNLOAD_SIGNING_SECRET') ?? 'change-me';
        const payload  = `${subject}:${expiresAt}`;
        const expected = crypto.createHmac('sha256', secret).update(payload).digest('hex');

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
    // GAP-10 — Stream the compiled installer binary (EXE)
    // ─────────────────────────────────────────────────────────────────────────

    async buildInstallerStream(token: string, clientSlug: string): Promise<{ stream: Readable; filename: string }> {
        const isMock = process.env.NODE_ENV !== 'production' && token.startsWith('TOKEN-');
        
        let clientId = '1';
        if (!isMock) {
            const tokenHash = crypto.createHash('sha256').update(token).digest('hex');
            const tokenRecord = await this.tokenRepo.findOne({
                where: { tokenHash },
                relations: ['client']
            });
            if (!tokenRecord) {
                throw new NotFoundException('Provision token not found');
            }
            if (tokenRecord.expiresAt < new Date()) {
                throw new UnauthorizedException('Provision token has expired');
            }
            if (tokenRecord.usedAt) {
                throw new UnauthorizedException('This provision token has already been used');
            }
            if (!tokenRecord.client || tokenRecord.client.slug !== clientSlug) {
                throw new UnauthorizedException('Token does not match the client slug');
            }
            clientId = tokenRecord.clientId;
        } else {
            const parts = token.split('-');
            clientId = parts[1] || '1';
        }

        // Location of the installer binary
        let binaryDir = this.config.get<string>('PULSE_INSTALLER_DIR') ?? path.join(process.cwd(), '../pulse-installer/dist');
        
        // Failsafe: Override host paths inside the Linux Docker container
        if (process.platform === 'linux') {
            const containerDefaultDir = '/tmp/pulse-installer/dist';
            if (fs.existsSync(containerDefaultDir)) {
                binaryDir = containerDefaultDir;
            }
        }

        const installerPath = path.join(binaryDir, 'PulseSetup-1.0.0.exe');

        // Create dummy file for local dev if missing
        if (!fs.existsSync(installerPath)) {
            try {
                fs.mkdirSync(binaryDir, { recursive: true });
                fs.writeFileSync(installerPath, 'Mock PulseSetup.exe content for development');
                this.logger.log(`Created dummy PulseSetup-1.0.0.exe in ${binaryDir} for local development.`);
            } catch (err) {
                this.logger.warn(`Failed to create dummy PulseSetup-1.0.0.exe: ${err.message}`);
            }
        }

        if (!fs.existsSync(installerPath)) {
            throw new InternalServerErrorException('Installer executable not found on server');
        }

        const stream = fs.createReadStream(installerPath);
        const filename = `PulseSetup-Client${clientId}.exe`;
        return { stream, filename };
    }

    // ─────────────────────────────────────────────────────────────────────────
    // T3.1 — Build the per-tenant Pulse Setup ZIP
    // ─────────────────────────────────────────────────────────────────────────

    async buildSetupZip(token: string, customHost?: string): Promise<{ stream: Readable; filename: string; size: number }> {
        let clientId = '1';
        const isMock = process.env.NODE_ENV !== 'production' && token.startsWith('TOKEN-');

        if (!isMock) {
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
            const parts = token.split('-');
            clientId = parts[1] || '1';
        }

        const filename = `PulseSetup-Client${clientId}.zip`;

        // Cache the generated ZIP file inside the system temp directory to serve subsequent requests instantly
        const tmpDir = process.platform === 'linux' ? '/tmp' : path.join(process.cwd(), 'temp');
        if (!fs.existsSync(tmpDir)) {
            fs.mkdirSync(tmpDir, { recursive: true });
        }
        const cachePath = path.join(tmpDir, `pulse-setup-${token}.zip`);

        if (fs.existsSync(cachePath)) {
            const size = fs.statSync(cachePath).size;
            const stream = fs.createReadStream(cachePath);
            return { stream, filename, size };
        }

        // Look for the GUI wizard and Agent binaries to bundle
        let binaryDir = this.config.get<string>('PULSE_BINARY_DIR') ?? path.join(process.cwd(), 'dist-binaries');
        
        // Failsafe: Override host paths inside the Linux Docker container
        // to use the mounted /tmp/dist-binaries directory.
        if (process.platform === 'linux') {
            const containerDefaultDir = '/tmp/dist-binaries';
            if (fs.existsSync(containerDefaultDir)) {
                binaryDir = containerDefaultDir;
            }
        }

        const agentExe   = path.join(binaryDir, 'PulseAgent.exe');
        const wizardExe  = path.join(binaryDir, 'PulseWizard.exe');
        const updaterExe = path.join(binaryDir, 'PulseUpdater.exe');

        // If we are missing them (e.g. local dev), create dummy files to avoid 500 crashes
        if (!fs.existsSync(agentExe)) {
            try {
                fs.mkdirSync(binaryDir, { recursive: true });
                fs.writeFileSync(agentExe, 'Mock PulseAgent.exe content for development');
                this.logger.log(`Created dummy PulseAgent.exe in ${binaryDir} for local development.`);
            } catch (err) {
                this.logger.warn(`Failed to create dummy PulseAgent.exe: ${err.message}`);
            }
        }
        if (!fs.existsSync(wizardExe)) {
            try {
                fs.mkdirSync(binaryDir, { recursive: true });
                fs.writeFileSync(wizardExe, 'Mock PulseWizard.exe content for development');
                this.logger.log(`Created dummy PulseWizard.exe in ${binaryDir} for local development.`);
            } catch (err) {
                this.logger.warn(`Failed to create dummy PulseWizard.exe: ${err.message}`);
            }
        }
        // PulseUpdater.exe is required for OTA self-updates to work on installed machines.
        // In dev mode create a dummy; in production a missing updater is a hard error.
        if (!fs.existsSync(updaterExe)) {
            if (process.env.NODE_ENV !== 'production') {
                try {
                    fs.mkdirSync(binaryDir, { recursive: true });
                    fs.writeFileSync(updaterExe, 'Mock PulseUpdater.exe content for development');
                    this.logger.log(`Created dummy PulseUpdater.exe in ${binaryDir} for local development.`);
                } catch (err) {
                    this.logger.warn(`Failed to create dummy PulseUpdater.exe: ${err.message}`);
                }
            } else {
                // Production: updater must be present — OTA will silently fail without it
                throw new InternalServerErrorException(
                    'PulseUpdater.exe not found in dist-binaries. ' +
                    'Run: dotnet publish pulse-updater -c Release -r win-x64 --self-contained -o dist-binaries/ ' +
                    'before packaging the installer.',
                );
            }
        }

        if (!fs.existsSync(agentExe))   throw new InternalServerErrorException('PulseAgent.exe not found on server');
        if (!fs.existsSync(wizardExe))  throw new InternalServerErrorException('PulseWizard.exe not found on server');
        if (!fs.existsSync(updaterExe)) throw new InternalServerErrorException('PulseUpdater.exe not found on server');

        const archive = archiver('zip', { zlib: { level: 1 } }); // Use level 1 (fastest) to avoid CPU bottlenecks on VPS
        const output = fs.createWriteStream(cachePath);

        archive.pipe(output);

        archive.on('warning', (err) => {
            if (err.code === 'ENOENT') this.logger.warn('Archiver warning: ' + err.message);
            else throw err;
        });
        archive.on('error', (err) => { throw err; });

        // 1. Bundle all executables and WPF dependency DLLs dynamically
        const files = fs.readdirSync(binaryDir);
        for (const file of files) {
            const filePath = path.join(binaryDir, file);
            if (fs.statSync(filePath).isFile()) {
                // Skip debug symbols (.pdb), text instruction sidecars (.txt), zip files, and setup installers
                if (!file.endsWith('.pdb') && 
                    !file.endsWith('.txt') && 
                    !file.endsWith('.zip') && 
                    !file.toLowerCase().includes('setup')) {
                    archive.file(filePath, { name: file });
                }
            }
        }

        // 2. Bake in the provision token sidecar
        // The Wizard GUI will read this text file to automatically register without typing
        archive.append(Buffer.from(token + '\n', 'utf8'), { name: 'pulse_token.txt' });

        // 2a. Bake in the server URL sidecar
        // The Wizard GUI will read this text file to automatically activate against the correct host dynamically
        let finalServerUrl = this.config.get<string>('API_BASE_URL') ?? 'https://pulse.mediterasec.com';

        if (customHost) {
            // Ignore internal Docker container hostnames (single-word, no dots)
            const isDockerInternal = !customHost.includes('.')
                                  && !customHost.includes('localhost')
                                  && !customHost.includes('127.0.0.1');
            if (!isDockerInternal) {
                const protocol = (customHost.includes('localhost') || customHost.includes('127.0.0.1'))
                    ? 'http' : 'https';
                finalServerUrl = `${protocol}://${customHost}`;
            }
        }
        archive.append(Buffer.from(finalServerUrl + '\n', 'utf8'), { name: 'pulse_server.txt' });

        // 3. Simple, non-technical instructions
        const readme =
            'Pulse Security Agent — One-Click Setup\n' +
            '========================================\n\n' +
            'INSTALLATION INSTRUCTIONS:\n' +
            '  1. Extract this ZIP folder (Right-click -> Extract All...)\n' +
            '  2. Double-click "PulseWizard.exe" (The GUI Installer)\n' +
            '  3. Follow the on-screen prompts.\n\n' +
            'Note: This installer is pre-configured for your organisation.\n' +
            'Do not share this folder — it contains your unique security token.\n\n' +
            'Support: support@mediterasec.com\n';
        archive.append(Buffer.from(readme, 'utf8'), { name: 'README.txt' });

        archive.finalize();

        // Wait for the write stream to finish zipping to disk
        await new Promise<void>((resolve, reject) => {
            output.on('close', resolve);
            output.on('error', reject);
            archive.on('error', reject);
        });

        const size = fs.statSync(cachePath).size;
        const stream = fs.createReadStream(cachePath);
        return { stream, filename, size };
    }

    // ─────────────────────────────────────────────────────────────────────────
    // OTA agent binary download
    // ─────────────────────────────────────────────────────────────────────────

    async streamAgentBinary(storagePath: string): Promise<{ stream: Readable; filename: string }> {
        let baseDir  = this.config.get<string>('PULSE_BINARY_DIR') ?? '/opt/pulse/dist';
        
        // Failsafe: Override Windows host paths or unwritable paths inside Linux container
        // to use /tmp/dist-binaries (which is globally writable by the non-root pulse user).
        if (process.platform === 'linux') {
            if (baseDir.includes('\\') || /^[a-zA-Z]:/.test(baseDir) || baseDir.startsWith(process.cwd())) {
                baseDir = '/tmp/dist-binaries';
            }
        }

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
