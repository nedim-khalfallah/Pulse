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
import { Logger, UseGuards } from '@nestjs/common';
import { JwtService } from '@nestjs/jwt';
import { ConfigService } from '@nestjs/config';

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
export class NotificationsGateway implements OnGatewayInit, OnGatewayConnection, OnGatewayDisconnect {
    @WebSocketServer()
    server: Server;

    private readonly logger = new Logger(NotificationsGateway.name);
    private clientRooms: Map<string, { clientId: string; userId: string }> = new Map();

    constructor(
        private jwtService: JwtService,
        private configService: ConfigService,
    ) { }

    afterInit(server: Server) {
        this.logger.log('WebSocket Gateway initialized');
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
