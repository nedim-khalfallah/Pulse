import { Injectable, Logger, NotFoundException } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';
import { Client } from '../clients/entities/client.entity';
import { ClientsService } from '../clients/clients.service';
import { EmailService } from '../email/email.service';
import Stripe from 'stripe';

@Injectable()
export class PaymentsService {
    private readonly logger = new Logger(PaymentsService.name);
    private readonly stripe: Stripe;

    constructor(
        private readonly configService: ConfigService,
        private readonly clientsService: ClientsService,
        private readonly emailService: EmailService,
        @InjectRepository(Client)
        private readonly clientRepo: Repository<Client>,
    ) {
        const stripeKey = this.configService.get<string>('STRIPE_SECRET_KEY') || 'mock_stripe_key';
        this.stripe = new Stripe(stripeKey, {
            apiVersion: '2023-10-16' as any,
        });
    }

    async createSubscription(clientId: number, planId: number) {
        const client = await this.clientsService.findOne(clientId);
        if (!client) {
            throw new NotFoundException(`Client ${clientId} not found`);
        }

        // 1. Create or retrieve Stripe customer
        let stripeCustomerId = client.stripeCustomerId;
        if (!stripeCustomerId) {
            const customer = await this.stripe.customers.create({
                email: client.contactEmail || undefined,
                name: client.name,
                metadata: { clientId: String(clientId) },
            });
            stripeCustomerId = customer.id;
            await this.clientRepo.update(clientId, { stripeCustomerId });
        }

        // 2. Create subscription
        const stripePriceId = this.configService.get<string>(`STRIPE_PRICE_PLAN_${planId}`) || 'price_mock_plan';

        const subscription = await this.stripe.subscriptions.create({
            customer: stripeCustomerId,
            items: [{ price: stripePriceId }],
            payment_behavior: 'default_incomplete',
            payment_settings: { save_default_payment_method: 'on_subscription' },
            expand: ['latest_invoice.payment_intent'],
        });

        await this.clientRepo.update(clientId, {
            stripeSubscriptionId: subscription.id,
        });

        return {
            subscriptionId: subscription.id,
            clientSecret: (subscription.latest_invoice as any)?.payment_intent?.client_secret,
        };
    }

    async cancelSubscription(clientId: number) {
        const client = await this.clientsService.findOne(clientId);
        if (!client || !client.stripeSubscriptionId) {
            throw new NotFoundException(`Client subscription not found for client ${clientId}`);
        }

        const subscription = await this.stripe.subscriptions.update(client.stripeSubscriptionId, {
            cancel_at_period_end: true,
        });

        return { status: 'cancelled_at_period_end', cancelAt: new Date(subscription.cancel_at * 1000) };
    }

    async handleWebhookEvent(payload: string, signature: string, webhookSecret: string) {
        let event: Stripe.Event;

        try {
            event = this.stripe.webhooks.constructEvent(payload, signature, webhookSecret);
        } catch (err) {
            this.logger.error(`Webhook signature verification failed: ${err.message}`);
            throw new Error(`Webhook Error: ${err.message}`);
        }

        this.logger.log(`Received Stripe Webhook event: ${event.type}`);

        switch (event.type) {
            case 'invoice.paid': {
                const invoice = event.data.object as Stripe.Invoice;
                const customerId = invoice.customer as string;
                const subscriptionId = invoice.subscription as string;
                
                const client = await this.clientRepo.findOne({
                    where: [{ stripeCustomerId: customerId }, { stripeSubscriptionId: subscriptionId }],
                });
                
                if (client) {
                    const newExpiresAt = new Date();
                    newExpiresAt.setMonth(newExpiresAt.getMonth() + 1); // Extend 30 days
                    await this.clientsService.extendSubscription(Number(client.id), newExpiresAt);
                    this.logger.log(`Subscription extended for client ${client.name} to ${newExpiresAt.toISOString()}`);
                } else {
                    this.logger.warn(`Client not found for Stripe customer ${customerId}`);
                }
                break;
            }
            case 'invoice.payment_failed': {
                const invoice = event.data.object as Stripe.Invoice;
                const customerId = invoice.customer as string;
                
                const client = await this.clientRepo.findOne({ where: { stripeCustomerId: customerId } });
                if (client) {
                    await this.clientsService.enterGracePeriod(Number(client.id), 'payment_failed');
                    this.logger.warn(`Grace period entered for client ${client.name} due to payment failure`);
                }
                break;
            }
            case 'customer.subscription.deleted': {
                const sub = event.data.object as Stripe.Subscription;
                const client = await this.clientRepo.findOne({ where: { stripeSubscriptionId: sub.id } });
                if (client) {
                    await this.clientsService.deactivate(Number(client.id), 'cancelled');
                    this.logger.log(`Client ${client.name} subscription deleted / suspended.`);
                }
                break;
            }
            case 'customer.subscription.trial_will_end': {
                const sub = event.data.object as Stripe.Subscription;
                const client = await this.clientRepo.findOne({ where: { stripeSubscriptionId: sub.id } });
                if (client && client.contactEmail) {
                    await this.emailService.sendExpiryReminder(client.contactEmail, client.name, 3); // 3 days remaining
                }
                break;
            }
            default:
                this.logger.log(`Unhandled Stripe event type: ${event.type}`);
        }

        return { received: true };
    }

    async getInvoicePdfUrl(clientId: number, invoiceId: string): Promise<string> {
        const client = await this.clientsService.findOne(clientId);
        if (client && client.stripeCustomerId) {
            try {
                const invoices = await this.stripe.invoices.list({
                    customer: client.stripeCustomerId,
                    limit: 50,
                });
                const stripeInvoice = invoices.data.find(
                    (inv) => inv.id === invoiceId || inv.number === invoiceId,
                );
                if (stripeInvoice && stripeInvoice.invoice_pdf) {
                    return stripeInvoice.invoice_pdf;
                }
            } catch (err) {
                this.logger.error(`Error retrieving Stripe invoice PDF: ${err.message}`);
            }
        }
        // Fallback for mock/local invoices
        if (invoiceId.startsWith('INV-')) {
            return 'https://www.w3.org/WAI/ER/tests/xhtml/testfiles/resources/pdf-test.pdf';
        }
        throw new NotFoundException(`Invoice PDF not found for ID ${invoiceId}`);
    }
}
