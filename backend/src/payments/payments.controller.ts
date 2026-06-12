import { Controller, Post, Req, Headers, HttpCode, HttpStatus, BadRequestException, Body } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { PaymentsService } from './payments.service';
import { ClientsService } from '../clients/clients.service';
import { Request } from 'express';
import * as crypto from 'crypto';

@Controller('webhooks')
export class PaymentsController {
    constructor(
        private readonly paymentsService: PaymentsService,
        private readonly clientsService: ClientsService,
        private readonly configService: ConfigService,
    ) {}

    @Post('stripe')
    @HttpCode(HttpStatus.OK)
    async handleStripeWebhook(
        @Req() req: Request,
        @Headers('stripe-signature') signature: string,
    ) {
        if (!signature) {
            throw new BadRequestException('Missing stripe-signature header');
        }

        const webhookSecret = this.configService.get<string>('STRIPE_WEBHOOK_SECRET');
        if (!webhookSecret) {
            throw new BadRequestException('Stripe webhook secret is not configured');
        }

        const rawBody = req.rawBody;
        if (!rawBody) {
            throw new BadRequestException('Raw body is required for signature verification');
        }

        try {
            return await this.paymentsService.handleWebhookEvent(
                rawBody.toString('utf8'),
                signature,
                webhookSecret,
            );
        } catch (err) {
            throw new BadRequestException(err.message);
        }
    }

    @Post('konnect')
    @HttpCode(HttpStatus.OK)
    async handleKonnectWebhook(
        @Req() req: Request,
        @Headers('x-konnect-signature') signature: string,
        @Body() body: any,
    ) {
        const secret = this.configService.get<string>('KONNECT_SECRET_KEY');
        const rawBody = req.rawBody;

        if (secret && signature && rawBody) {
            const computedSignature = crypto
                .createHmac('sha256', secret)
                .update(rawBody)
                .digest('hex');

            if (computedSignature !== signature) {
                throw new BadRequestException('Invalid Konnect signature');
            }
        }

        // Process Konnect Webhook
        const clientId = body.clientId || body.metadata?.clientId;
        if (!clientId) {
            throw new BadRequestException('Missing clientId in webhook payload');
        }

        const status = body.status;
        if (status === 'completed' || status === 'success') {
            const newExpiresAt = new Date();
            newExpiresAt.setMonth(newExpiresAt.getMonth() + 1); // 1 month extension
            await this.clientsService.extendSubscription(Number(clientId), newExpiresAt);
        } else if (status === 'failed') {
            await this.clientsService.enterGracePeriod(Number(clientId), 'payment_failed');
        }

        return { received: true };
    }
}
