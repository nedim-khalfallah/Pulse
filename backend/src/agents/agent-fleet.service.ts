import { Injectable, Logger } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';
import { ConfigService } from '@nestjs/config';
import * as mqtt from 'mqtt';
import { Sensor } from '../sensors/entities/sensor.entity';

@Injectable()
export class AgentFleetService {
    private readonly logger = new Logger(AgentFleetService.name);

    constructor(
        @InjectRepository(Sensor)
        private readonly sensorRepo: Repository<Sensor>,
        private readonly configService: ConfigService,
    ) {}

    /**
     * Broadcasts a command payload over MQTT to all active sensors of a given client.
     */
    async broadcastToClient(clientId: string, command: any): Promise<{ sent: number; failed: number }> {
        // Find all non-deleted sensors for this client
        const sensors = await this.sensorRepo.find({
            where: { clientId }
        });

        if (sensors.length === 0) {
            this.logger.log(`No sensors found for client ID ${clientId} to broadcast command: ${JSON.stringify(command)}`);
            return { sent: 0, failed: 0 };
        }

        const host = this.configService.get<string>('MQTT_HOST') ?? 'pulse-broker';
        const port = parseInt(this.configService.get<string>('MQTT_PORT') ?? '1883', 10);
        const username = 'engine';
        const password = this.configService.get<string>('MQTT_PASSWORD') ?? 'engine-dev-password';

        return new Promise((resolve) => {
            let sent = 0;
            let failed = 0;

            this.logger.log(`Connecting to Mosquitto at mqtt://${host}:${port} as ${username} to broadcast to client ${clientId}...`);
            const client = mqtt.connect(`mqtt://${host}:${port}`, {
                username,
                password,
                connectTimeout: 5000,
            });

            const cleanupAndResolve = () => {
                try {
                    client.end();
                } catch (e) {
                    this.logger.warn(`Failed to cleanly close MQTT connection: ${e.message}`);
                }
                resolve({ sent, failed });
            };

            client.on('connect', () => {
                this.logger.log(`MQTT connected. Broadcasting command to ${sensors.length} sensors...`);
                let pendingPublishes = sensors.length;

                for (const sensor of sensors) {
                    const agentId = sensor.serialNumber.replace('pulse-agent-', '');
                    const topic = `pulse/tenant/tenant-${clientId}/agents/${agentId}/commands`;
                    const payloadStr = JSON.stringify(command);

                    this.logger.log(`Publishing to ${topic}: ${payloadStr}`);
                    client.publish(topic, payloadStr, { qos: 1 }, (err) => {
                        if (err) {
                            this.logger.error(`Failed to publish to ${topic}: ${err.message}`);
                            failed++;
                        } else {
                            this.logger.log(`Successfully published to ${topic}`);
                            sent++;
                        }

                        pendingPublishes--;
                        if (pendingPublishes === 0) {
                            cleanupAndResolve();
                        }
                    });
                }
            });

            client.on('error', (err) => {
                this.logger.error(`MQTT connection error during broadcast: ${err.message}`);
                failed = sensors.length;
                cleanupAndResolve();
            });

            // Handle connection timeout manually in case connection hangs
            setTimeout(() => {
                if (!client.connected) {
                    this.logger.error('MQTT connection timeout during broadcast');
                    failed = sensors.length;
                    cleanupAndResolve();
                }
            }, 6000);
        });
    }

    /**
     * Publishes a suspend command to all agents of a client.
     */
    async suspendClient(clientId: string, reason: string): Promise<{ sent: number; failed: number }> {
        return this.broadcastToClient(clientId, { command: 'suspend', reason });
    }

    /**
     * Publishes a resume command to all agents of a client.
     */
    async resumeClient(clientId: string): Promise<{ sent: number; failed: number }> {
        return this.broadcastToClient(clientId, { command: 'resume_from_suspension' });
    }
}
