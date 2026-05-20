import {
    WebSocketGateway,
    WebSocketServer,
    SubscribeMessage,
    OnGatewayConnection,
    OnGatewayDisconnect,
    OnGatewayInit,
    MessageBody,
    ConnectedSocket,
} from '@nestjs/websockets';
import { Server, Socket } from 'socket.io';
import { Logger, UseGuards, OnModuleInit, OnModuleDestroy } from '@nestjs/common';
import { JwtService } from '@nestjs/jwt';
import { ConfigService } from '@nestjs/config';
import { Client } from 'pg';

/**
 * WebSocket Gateway for real-time notifications.
 * 
 * Events:
 * - 'new_alert': Pushes new alerts to connected clients
 * - 'sensor_status': Pushes sensor status changes
 * - 'system_event': Pushes system-wide events
 * 
 * Clients authenticate by sending the JWT token in handshake auth.
 */
@WebSocketGateway({
    cors: {
        origin: [
            'http://localhost:3000',   // Admin Dashboard
            'http://localhost:3002',   // SuperAdmin Dashboard
            ...(process.env.CORS_ORIGIN ? process.env.CORS_ORIGIN.split(/[\s,]+/) : []),
        ].filter(Boolean),
        credentials: true,
    },
    namespace: '/notifications',
})
export class NotificationsGateway implements OnGatewayInit, OnGatewayConnection, OnGatewayDisconnect, OnModuleInit, OnModuleDestroy {
    @WebSocketServer()
    server: Server;

    private readonly logger = new Logger(NotificationsGateway.name);
    private clientRooms: Map<string, { clientId: string; userId: string }> = new Map();
    private pgClient: Client;

    constructor(
        private jwtService: JwtService,
        private configService: ConfigService,
    ) {
        const dbUser = process.env.POSTGRES_USER !== undefined ? process.env.POSTGRES_USER : (process.env.DATABASE_USER !== undefined ? process.env.DATABASE_USER : 'postgres');
        const dbPass = process.env.POSTGRES_PASSWORD !== undefined ? process.env.POSTGRES_PASSWORD : (process.env.DATABASE_PASSWORD !== undefined ? process.env.DATABASE_PASSWORD : 'vg_db_secure_pass_3892_KdaLxW');
        const dbHost = process.env.DATABASE_HOST || 'localhost';
        const dbPort = process.env.DATABASE_PORT || '5432';
        const dbName = process.env.POSTGRES_DB || process.env.DATABASE_NAME || 'pulse';

        const defaultUrl = `postgresql://${dbUser}:${dbPass}@${dbHost}:${dbPort}/${dbName}`;
        const url = process.env.DATABASE_URL || defaultUrl;
        
        this.pgClient = new Client({
            connectionString: url,
        });
    }

    afterInit(server: Server) {
        this.logger.log('WebSocket Gateway initialized');
    }

    async onModuleInit() {
        try {
            await this.pgClient.connect();
            this.logger.log('Connected to PostgreSQL for Notifications LISTEN/NOTIFY');

            // Set up listener
            this.pgClient.on('notification', (msg) => {
                try {
                    if (msg.channel === 'new_alert' && msg.payload) {
                        const payload = JSON.parse(msg.payload);
                        const clientId = payload.client_id;
                        
                        const alertData = {
                            id: payload.id,
                            severity: payload.severity,
                            currentState: payload.current_state,
                            title: payload.title,
                            ruleName: payload.title, // Map title to ruleName for frontend
                            description: payload.description,
                            sensorId: payload.sensor_id,
                            detectedAt: payload.detected_at,
                            context: payload.context,
                        };
                        
                        this.pushAlert(String(clientId), alertData);
                    } else if (msg.channel === 'sensor_status' && msg.payload) {
                        const payload = JSON.parse(msg.payload);
                        const clientId = payload.client_id;
                        
                        const sensorData = {
                            id: payload.id,
                            hostname: payload.hostname,
                            status: payload.status,
                        };
                        
                        this.pushSensorStatus(String(clientId), sensorData);
                    }
                } catch (e) {
                    this.logger.error('Failed to parse notifications DB trigger event', e);
                }
            });

            await this.pgClient.query('LISTEN new_alert');
            await this.pgClient.query('LISTEN sensor_status');
            this.logger.log('Listening to new_alert and sensor_status database channels');
            
            // Create database triggers standard
            await this.setupDatabaseTriggers();
        } catch (error) {
            this.logger.error('Failed to setup PostgreSQL Notifications LISTEN/NOTIFY', error);
        }
    }

    private async setupDatabaseTriggers() {
        try {
            const createAlertFunction = `
                CREATE OR REPLACE FUNCTION notify_alert_event() RETURNS TRIGGER AS $$
                BEGIN
                    PERFORM pg_notify('new_alert', row_to_json(NEW)::text);
                    RETURN NULL;
                END;
                $$ LANGUAGE plpgsql;
            `;

            const createAlertTrigger = `
                DROP TRIGGER IF EXISTS alert_insert_trigger ON alerts;
                CREATE TRIGGER alert_insert_trigger
                AFTER INSERT ON alerts
                FOR EACH ROW EXECUTE FUNCTION notify_alert_event();
            `;

            const createSensorFunction = `
                CREATE OR REPLACE FUNCTION notify_sensor_status_event() RETURNS TRIGGER AS $$
                BEGIN
                    IF (OLD.status IS DISTINCT FROM NEW.status) THEN
                        PERFORM pg_notify('sensor_status', row_to_json(NEW)::text);
                    END IF;
                    RETURN NULL;
                END;
                $$ LANGUAGE plpgsql;
            `;

            const createSensorTrigger = `
                DROP TRIGGER IF EXISTS sensor_status_update_trigger ON sensors;
                CREATE TRIGGER sensor_status_update_trigger
                AFTER UPDATE ON sensors
                FOR EACH ROW EXECUTE FUNCTION notify_sensor_status_event();
            `;

            await this.pgClient.query(createAlertFunction);
            await this.pgClient.query(createAlertTrigger);
            await this.pgClient.query(createSensorFunction);
            await this.pgClient.query(createSensorTrigger);
            
            this.logger.log('Database triggers for new_alert and sensor_status verified');
        } catch (e) {
            this.logger.error('Failed to create alerts or sensors status db triggers', e);
        }
    }

    async onModuleDestroy() {
        if (this.pgClient) {
            await this.pgClient.end();
        }
    }

    async handleConnection(client: Socket) {
        try {
            // Extract JWT from handshake auth or query
            const token = client.handshake.auth?.token || client.handshake.query?.token;

            if (!token) {
                this.logger.warn(`Client ${client.id} - No auth token, disconnecting`);
                client.disconnect();
                return;
            }

            // Verify JWT
            const payload = await this.jwtService.verifyAsync(token, {
                secret: this.configService.get<string>('JWT_SECRET') || 'secretKey',
            });

            const clientId = payload.clientId;
            const userId = payload.sub;

            // Store client info
            this.clientRooms.set(client.id, { clientId, userId });

            // Join client-specific room for targeted notifications
            client.join(`client:${clientId}`);
            client.join(`user:${userId}`);

            this.logger.log(`Client ${client.id} connected - User: ${userId}, Client: ${clientId}`);

            // Send connection confirmation
            client.emit('connected', {
                message: 'Connected to VetraGuard notifications',
                timestamp: new Date().toISOString(),
            });

        } catch (error) {
            this.logger.error(`Client ${client.id} - Auth failed: ${error.message}`);
            client.emit('error', { message: 'Authentication failed' });
            client.disconnect();
        }
    }

    handleDisconnect(client: Socket) {
        const clientInfo = this.clientRooms.get(client.id);
        if (clientInfo) {
            this.logger.log(`Client ${client.id} disconnected - User: ${clientInfo.userId}`);
            this.clientRooms.delete(client.id);
        }
    }

    /**
     * Client can subscribe to specific alert severity levels
     */
    @SubscribeMessage('subscribe_alerts')
    handleSubscribeAlerts(
        @ConnectedSocket() client: Socket,
        @MessageBody() data: { severities?: string[] },
    ) {
        const clientInfo = this.clientRooms.get(client.id);
        if (!clientInfo) return;

        const severities = data?.severities || ['critical', 'high', 'medium', 'low'];
        severities.forEach((severity) => {
            client.join(`alerts:${severity}:${clientInfo.clientId}`);
        });

        this.logger.log(`Client ${client.id} subscribed to alerts: ${severities.join(', ')}`);
        return { status: 'subscribed', severities };
    }

    /**
     * Push a new alert to all clients of a specific organization
     */
    pushAlert(clientId: string, alert: any) {
        const room = `client:${clientId}`;
        this.server.to(room).emit('new_alert', {
            type: 'new_alert',
            data: alert,
            timestamp: new Date().toISOString(),
        });
        this.logger.debug(`Alert pushed to client ${clientId}: ${alert.id}`);
    }

    /**
     * Push sensor status change to all clients of a specific organization
     */
    pushSensorStatus(clientId: string, sensor: { id: number; status: string; hostname: string }) {
        const room = `client:${clientId}`;
        this.server.to(room).emit('sensor_status', {
            type: 'sensor_status',
            data: sensor,
            timestamp: new Date().toISOString(),
        });
        this.logger.debug(`Sensor status pushed to client ${clientId}: ${sensor.id} - ${sensor.status}`);
    }

    /**
     * Push system-wide event (for super-admins)
     */
    pushSystemEvent(event: { type: string; message: string; severity: string }) {
        this.server.emit('system_event', {
            type: 'system_event',
            data: event,
            timestamp: new Date().toISOString(),
        });
        this.logger.debug(`System event broadcast: ${event.type}`);
    }

    /**
     * Push notification to a specific user
     */
    pushToUser(userId: string, notification: any) {
        const room = `user:${userId}`;
        this.server.to(room).emit('notification', {
            type: 'notification',
            data: notification,
            timestamp: new Date().toISOString(),
        });
    }

    /**
     * Get count of connected clients for a specific organization
     */
    async getConnectedClientsCount(clientId: string): Promise<number> {
        const room = `client:${clientId}`;
        const sockets = await this.server.in(room).fetchSockets();
        return sockets.length;
    }
}
