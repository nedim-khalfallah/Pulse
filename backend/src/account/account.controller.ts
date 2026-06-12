import { Controller, Get, Post, UseGuards, Request, Body, Headers, HttpCode, HttpStatus, Param, Res } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository, IsNull } from 'typeorm';
import { ApiTags, ApiOperation, ApiBody } from '@nestjs/swagger';
import { JwtAuthGuard } from '../auth/guards/jwt-auth.guard';
import { ClientsService } from '../clients/clients.service';
import { SuperAdminFinanceService } from '../superadmin/finance/superadmin-finance.service';
import { DownloadService } from '../download/download.service';
import { AgentsService } from '../agents/agents.service';
import { EmailService } from '../email/email.service';
import { PaymentsService } from '../payments/payments.service';
import { Sensor } from '../sensors/entities/sensor.entity';
import { User } from '../users/entities/user.entity';
import { Client } from '../clients/entities/client.entity';

@ApiTags('account')
@Controller('account')
@UseGuards(JwtAuthGuard)
export class AccountController {
    constructor(
        private readonly clientsService: ClientsService,
        private readonly financeService: SuperAdminFinanceService,
        private readonly downloadService: DownloadService,
        private readonly agentsService: AgentsService,
        private readonly emailService: EmailService,
        private readonly paymentsService: PaymentsService,
        @InjectRepository(Sensor)
        private readonly sensorRepo: Repository<Sensor>,
        @InjectRepository(User)
        private readonly userRepo: Repository<User>,
        @InjectRepository(Client)
        private readonly clientRepo: Repository<Client>,
    ) {}

    @Get('subscription')
    @ApiOperation({ summary: 'Get current subscription details' })
    async getSubscription(@Request() req) {
        const clientId = req.user.clientId;
        const client = await this.clientsService.findOne(+clientId);
        const activeSensorsCount = await this.sensorRepo.count({
            where: { clientId: String(clientId), deletedAt: IsNull() },
        });

        return {
            subscriptionStatus: client.subscriptionStatus,
            subscriptionPlan: client.subscriptionPlan,
            expiresAt: client.expiresAt,
            maxSensors: client.maxSensors,
            activeSensorsCount,
        };
    }

    @Get('invoices')
    @ApiOperation({ summary: 'Get current customer invoices' })
    async getInvoices(@Request() req) {
        const clientId = req.user.clientId;
        const client = await this.clientsService.findOne(+clientId);
        const allInvoices = await this.financeService.getInvoices();
        
        return allInvoices.filter((inv) => inv.client === client.name);
    }

    @Get('invoices/:id/pdf')
    @ApiOperation({ summary: 'Get redirect URL for customer invoice PDF' })
    async getInvoicePdf(@Request() req, @Param('id') id: string, @Res() res) {
        const clientId = req.user.clientId;
        const pdfUrl = await this.paymentsService.getInvoicePdfUrl(+clientId, id);
        return res.redirect(pdfUrl);
    }

    @Get('usage')
    @ApiOperation({ summary: 'Get seat and resource usage' })
    async getUsage(@Request() req) {
        const clientId = req.user.clientId;
        const client = await this.clientsService.findOne(+clientId);
        
        const sensors_used = await this.sensorRepo.count({
            where: { clientId: String(clientId), deletedAt: IsNull() },
        });
        const users_used = await this.userRepo.count({
            where: { clientId: String(clientId), deletedAt: IsNull() },
        });

        return {
            sensors_used,
            sensors_max: client.maxSensors,
            users_used,
            users_max: client.maxUsers,
            telemetry_storage_mb: 124, // Mock storage metrics
        };
    }

    @Post('upgrade-request')
    @HttpCode(HttpStatus.OK)
    @ApiOperation({ summary: 'Submit plan upgrade request' })
    @ApiBody({
        schema: {
            type: 'object',
            properties: {
                planName: { type: 'string' },
                notes: { type: 'string' },
            },
            required: ['planName'],
        },
    })
    async requestUpgrade(@Request() req, @Body() body: { planName: string; notes?: string }) {
        const clientId = req.user.clientId;
        const client = await this.clientsService.findOne(+clientId);
        const contactEmail = client.contactEmail || req.user.username;

        await this.emailService.sendUpgradeRequestEmail(client.name, contactEmail, body.planName, body.notes);

        return { message: 'Upgrade request submitted successfully' };
    }

    @Post('cancel-request')
    @HttpCode(HttpStatus.OK)
    @ApiOperation({ summary: 'Submit subscription cancellation request' })
    @ApiBody({
        schema: {
            type: 'object',
            properties: {
                reason: { type: 'string' },
            },
        },
    })
    async requestCancellation(@Request() req, @Body() body: { reason?: string }) {
        const clientId = req.user.clientId;
        const client = await this.clientsService.findOne(+clientId);
        const contactEmail = client.contactEmail || req.user.username;

        await this.emailService.sendCancellationRequestEmail(client.name, contactEmail, body.reason);

        return { message: 'Cancellation request submitted successfully' };
    }

    @Post('generate-installer-link')
    @ApiOperation({ summary: 'Generate agent setup provisioning token and installer link' })
    async generateInstallerLink(@Request() req, @Headers('host') host?: string) {
        const clientId = req.user.clientId;

        let token: string;
        let expiresAt: Date;

        if (process.env.NODE_ENV === 'production') {
            const result = await this.agentsService.generateToken({ clientId: String(clientId) });
            token = result.token;
            expiresAt = result.expiresAt;
        } else {
            token = `TOKEN-${clientId}-` + Math.random().toString(36).substring(2, 15).toUpperCase();
            expiresAt = new Date(Date.now() + 24 * 60 * 60 * 1000);
        }

        const downloadUrl = this.downloadService.generateSetupDownloadUrl(token, host);

        return {
            token,
            provisionToken: token,
            expiresAt,
            downloadUrl,
        };
    }
}
