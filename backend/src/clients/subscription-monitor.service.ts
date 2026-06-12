import { Injectable, Logger } from '@nestjs/common';
import { Cron } from '@nestjs/schedule';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository, LessThan, Not, In, IsNull } from 'typeorm';
import { Client } from './entities/client.entity';
import { ClientsService } from './clients.service';
import { EmailService } from '../email/email.service';
import { AgentFleetService } from '../agents/agent-fleet.service';
import { AgentsService } from '../agents/agents.service';
import { DownloadService } from '../download/download.service';
import { ProvisionToken } from '../agents/entities/provision-token.entity';
import { Sensor } from '../sensors/entities/sensor.entity';
import { SensorMetadata } from '../sensors/entities/sensor-metadata.entity';

@Injectable()
export class SubscriptionMonitorService {
    private readonly logger = new Logger(SubscriptionMonitorService.name);

    constructor(
        @InjectRepository(Client)
        private readonly clientRepo: Repository<Client>,
        private readonly clientsService: ClientsService,
        private readonly emailService: EmailService,
        private readonly agentFleetService: AgentFleetService,
        private readonly agentsService: AgentsService,
        private readonly downloadService: DownloadService,
    ) {}

    // Runs every 6 hours
    @Cron('0 */6 * * *')
    async checkExpiredSubscriptions() {
        this.logger.log('Running subscription monitor cron job...');
        
        const now = new Date();

        // 1. Transition Active -> Grace Period (Day 0)
        const expiredActiveClients = await this.clientRepo.find({
            where: {
                expiresAt: LessThan(now),
                subscriptionStatus: 'active',
                deletedAt: IsNull(),
            }
        });

        for (const client of expiredActiveClients) {
            try {
                this.logger.warn(`Subscription expired for client ${client.name} (ID: ${client.id}). Transitioning to grace_period.`);
                const graceEnds = new Date(client.expiresAt!.getTime() + 7 * 24 * 60 * 60 * 1000); // 7 days grace
                await this.clientRepo.update(client.id, {
                    subscriptionStatus: 'grace_period',
                    gracePeriodEndsAt: graceEnds,
                });
                
                // Broadcast grace period warning to client's sensors
                await this.agentFleetService.broadcastToClient(String(client.id), {
                    command: 'grace_period',
                    days_remaining: 7,
                });

                if (client.contactEmail) {
                    await this.emailService.sendExpiryReminder(client.contactEmail, client.name, 0); // Day 0 reminder
                }
            } catch (err) {
                this.logger.error(`Failed to transition client ${client.name} to grace period: ${err.message}`);
            }
        }

        // 2. Set dashboard read-only (Day 3)
        const threeDaysAgo = new Date();
        threeDaysAgo.setDate(now.getDate() - 3);

        const gracePeriodClientsToReadOnly = await this.clientRepo.find({
            where: {
                expiresAt: LessThan(threeDaysAgo),
                subscriptionStatus: 'grace_period',
                dashboardReadOnly: false,
                deletedAt: IsNull(),
            }
        });

        for (const client of gracePeriodClientsToReadOnly) {
            try {
                this.logger.warn(`Client ${client.name} (ID: ${client.id}) is in grace period for >3 days. Setting dashboard read-only.`);
                await this.clientRepo.update(client.id, {
                    dashboardReadOnly: true,
                });

                let daysRemaining = 4;
                if (client.gracePeriodEndsAt) {
                    const msLeft = client.gracePeriodEndsAt.getTime() - now.getTime();
                    daysRemaining = Math.max(0, Math.ceil(msLeft / (1000 * 60 * 60 * 24)));
                }

                // Broadcast grace period warning to client's sensors
                await this.agentFleetService.broadcastToClient(String(client.id), {
                    command: 'grace_period',
                    days_remaining: daysRemaining,
                });

                if (client.contactEmail) {
                    await this.emailService.sendExpiryReminder(client.contactEmail, client.name, -3); // Day 3 dunning notice
                }
            } catch (err) {
                this.logger.error(`Failed to set dashboard read-only for client ${client.name}: ${err.message}`);
            }
        }

        // 3. Suspend (Day 7)
        const suspendedGracePeriodClients = await this.clientRepo.find({
            where: {
                gracePeriodEndsAt: LessThan(now),
                subscriptionStatus: 'grace_period',
                deletedAt: IsNull(),
            }
        });

        this.logger.log(`Found ${suspendedGracePeriodClients.length} dunning-expired clients to suspend`);
        for (const client of suspendedGracePeriodClients) {
            try {
                this.logger.warn(`Suspending client ${client.name} (ID: ${client.id}) due to grace period expiration`);
                await this.clientsService.deactivate(Number(client.id), 'payment_failed');
            } catch (err) {
                this.logger.error(`Failed to deactivate client ${client.name}: ${err.message}`);
            }
        }

        // 3.5 Periodically broadcast grace_period warning to all clients currently in grace period
        const gracePeriodClients = await this.clientRepo.find({
            where: {
                subscriptionStatus: 'grace_period',
                deletedAt: IsNull(),
            }
        });

        for (const client of gracePeriodClients) {
            try {
                let daysRemaining = 0;
                if (client.gracePeriodEndsAt) {
                    const msLeft = client.gracePeriodEndsAt.getTime() - now.getTime();
                    daysRemaining = Math.max(0, Math.ceil(msLeft / (1000 * 60 * 60 * 24)));
                }
                this.logger.log(`Periodic broadcast of grace period warning for ${client.name} (${daysRemaining} days remaining)`);
                await this.agentFleetService.broadcastToClient(String(client.id), {
                    command: 'grace_period',
                    days_remaining: daysRemaining,
                });
            } catch (err) {
                this.logger.error(`Failed to periodically broadcast grace period warning to client ${client.name}: ${err.message}`);
            }
        }

        // 4. Query active clients where expiresAt is between now and now + 7 days
        const sevenDaysAhead = new Date();
        sevenDaysAhead.setDate(now.getDate() + 7);

        const expiringClients = await this.clientRepo.find({
            where: {
                expiresAt: LessThan(sevenDaysAhead),
                subscriptionStatus: 'active',
                deletedAt: IsNull(),
            }
        });

        for (const client of expiringClients) {
            if (client.expiresAt && client.expiresAt > now) {
                const msLeft = client.expiresAt.getTime() - now.getTime();
                const daysLeft = Math.ceil(msLeft / (1000 * 60 * 60 * 24));
                if (client.contactEmail) {
                    try {
                        this.logger.log(`Sending expiry reminder to ${client.name} (${daysLeft} days remaining)`);
                        await this.emailService.sendExpiryReminder(client.contactEmail, client.name, daysLeft);
                    } catch (err) {
                        this.logger.error(`Failed to send expiry reminder for ${client.name}: ${err.message}`);
                    }
                }
            }
        }

        // =====================================================================
        // GAP-19 — Automated Onboarding cron checks
        // =====================================================================

        // 5. First device protected notice
        const clientsForFirstDevice = await this.clientRepo.find({
            where: {
                deletedAt: IsNull(),
                isActive: true,
            },
            relations: ['sensors']
        });
        for (const client of clientsForFirstDevice) {
            const settings = client.settings || {};
            if (!settings.firstDeviceEmailSent) {
                const hasHeartbeat = client.sensors?.some(s => s.lastHeartbeatAt !== null);
                if (hasHeartbeat) {
                    const firstSensor = client.sensors.find(s => s.lastHeartbeatAt !== null);
                    const hostname = firstSensor?.hostname || 'Unknown Host';
                    if (client.contactEmail) {
                        try {
                            this.logger.log(`Sending first device protected email to ${client.name} (Sensor: ${hostname})`);
                            await this.emailService.sendFirstDeviceProtected(client.contactEmail, client.name, hostname);
                            settings.firstDeviceEmailSent = true;
                            await this.clientRepo.update(client.id, { settings });
                        } catch (err) {
                            this.logger.error(`Failed to send first device email for ${client.name}: ${err.message}`);
                        }
                    }
                }
            }
        }

        // 6. Fully protected notice (when all plan seats filled)
        for (const client of clientsForFirstDevice) {
            const settings = client.settings || {};
            if (settings.firstDeviceEmailSent && !settings.fullyProtectedEmailSent) {
                const activeSensorsCount = client.sensors?.filter(s => s.status === 'active' && s.deletedAt === null).length || 0;
                if (activeSensorsCount >= client.maxSensors) {
                    if (client.contactEmail) {
                        try {
                            this.logger.log(`Sending fully protected email to ${client.name} (Active: ${activeSensorsCount}/${client.maxSensors})`);
                            await this.emailService.sendFullyProtected(client.contactEmail, client.name);
                            settings.fullyProtectedEmailSent = true;
                            await this.clientRepo.update(client.id, { settings });
                        } catch (err) {
                            this.logger.error(`Failed to send fully protected email for ${client.name}: ${err.message}`);
                        }
                    }
                }
            }
        }

        // 7. Need help setup reminder (48h old client, 0 sensors)
        const fortyEightHoursAgo = new Date();
        fortyEightHoursAgo.setDate(now.getDate() - 2);

        const newClientsNoSensors = await this.clientRepo.find({
            where: {
                createdAt: LessThan(fortyEightHoursAgo),
                deletedAt: IsNull(),
                isActive: true,
            },
            relations: ['sensors']
        });
        for (const client of newClientsNoSensors) {
            const settings = client.settings || {};
            if (!settings.helpEmailSent) {
                const sensorsCount = client.sensors?.length || 0;
                if (sensorsCount === 0) {
                    if (client.contactEmail) {
                        try {
                            // Generate a new token and download link to help them set up
                            const tokenResult = await this.agentsService.generateToken({ clientId: String(client.id) });
                            const downloadUrl = this.downloadService.generateSetupDownloadUrl(tokenResult.token);
                            this.logger.log(`Sending help setup email to ${client.name}`);
                            await this.emailService.sendNeedHelpSettingUp(client.contactEmail, client.name, downloadUrl);
                            settings.helpEmailSent = true;
                            await this.clientRepo.update(client.id, { settings });
                        } catch (err) {
                            this.logger.error(`Failed to send help setup email for ${client.name}: ${err.message}`);
                        }
                    }
                }
            }
        }

        // 8. Token expiring in 24h reminder
        // Check provision tokens expiring in 24 hours (between now + 12h and now + 36h) that are unused/unrevoked
        const tokenRepo = this.clientRepo.manager.getRepository(ProvisionToken);
        const twelveHoursAhead = new Date(now.getTime() + 12 * 60 * 60 * 1000);
        const thirtySixHoursAhead = new Date(now.getTime() + 36 * 60 * 60 * 1000);
        const expiringTokens = await tokenRepo.find({
            where: {
                usedAt: IsNull(),
                expiresAt: LessThan(thirtySixHoursAhead),
            },
            relations: ['client']
        });

        for (const tokenRecord of expiringTokens) {
            if (tokenRecord.expiresAt > twelveHoursAhead && tokenRecord.client && tokenRecord.client.isActive) {
                const client = tokenRecord.client;
                const settings = client.settings || {};
                if (!settings.setupReminderSent) {
                    if (client.contactEmail) {
                        try {
                            const freshTokenResult = await this.agentsService.generateToken({ clientId: String(client.id) });
                            const downloadUrl = this.downloadService.generateSetupDownloadUrl(freshTokenResult.token);
                            this.logger.log(`Sending complete setup reminder to ${client.name} (Token expiring soon)`);
                            await this.emailService.sendCompleteSetupReminder(client.contactEmail, client.name, downloadUrl);
                            settings.setupReminderSent = true;
                            await this.clientRepo.update(client.id, { settings });
                        } catch (err) {
                            this.logger.error(`Failed to send complete setup reminder for ${client.name}: ${err.message}`);
                        }
                    }
                }
            }
        }

        // 9. Upcoming charge renewal notice (7 days before renewal)
        const sixDaysAhead = new Date(now.getTime() + 6 * 24 * 60 * 60 * 1000);
        const eightDaysAhead = new Date(now.getTime() + 8 * 24 * 60 * 60 * 1000);
        const renewalClients = await this.clientRepo.find({
            where: {
                expiresAt: LessThan(eightDaysAhead),
                subscriptionStatus: 'active',
                deletedAt: IsNull(),
            }
        });
        for (const client of renewalClients) {
            if (client.expiresAt && client.expiresAt > sixDaysAhead) {
                const settings = client.settings || {};
                if (!settings.upcomingChargeEmailSent) {
                    if (client.contactEmail) {
                        try {
                            const formattedDate = client.expiresAt.toLocaleDateString();
                            const planName = client.subscriptionPlan || 'Basic';
                            const amount = planName.toLowerCase() === 'enterprise' ? '$299.00' : planName.toLowerCase() === 'business' ? '$149.00' : '$49.00';
                            this.logger.log(`Sending upcoming charge renewal notice to ${client.name}`);
                            await this.emailService.sendUpcomingCharge(client.contactEmail, client.name, amount, formattedDate);
                            settings.upcomingChargeEmailSent = true;
                            await this.clientRepo.update(client.id, { settings });
                        } catch (err) {
                            this.logger.error(`Failed to send upcoming charge email for ${client.name}: ${err.message}`);
                        }
                    }
                }
            }
        }
    }

    // Runs every 24 hours (daily) to check for credentials rotation
    @Cron('0 0 * * *')
    async checkCredentialsRotation() {
        this.logger.log('Running credentials rotation monitor cron job...');
        const now = new Date();
        const ninetyDaysAgo = new Date();
        ninetyDaysAgo.setDate(now.getDate() - 90);

        try {
            const metadataRepo = this.clientRepo.manager.getRepository(SensorMetadata);
            const records = await metadataRepo.find({
                relations: ['sensor']
            });

            for (const record of records) {
                if (!record.sensor || record.sensor.status === 'decommissioned' || record.sensor.deletedAt) {
                    continue;
                }

                const meta = record.metadata || {};
                const lastRotatedStr = meta.credential_last_rotated || record.sensor.createdAt || record.sensor.lastSeenAt;
                const lastRotated = lastRotatedStr ? new Date(lastRotatedStr) : new Date(0);

                if (lastRotated < ninetyDaysAgo) {
                    const agentId = record.sensor.serialNumber.replace('pulse-agent-', '');
                    this.logger.log(`Credentials expired for agent ${agentId} (Last rotated: ${lastRotated.toISOString()}). Triggering rotation command...`);

                    // Send the rotate_credentials MQTT command to the agent
                    await this.agentsService.controlAgent(record.sensor.id, 'rotate_credentials');
                }
            }
        } catch (err) {
            this.logger.error(`Failed to check credentials rotation: ${err.message}`);
        }
    }
}
