import { WebSocketGateway, WebSocketServer, OnGatewayInit, OnGatewayConnection, OnGatewayDisconnect, SubscribeMessage } from '@nestjs/websockets';
import { Server, Socket } from 'socket.io';
import { Injectable, OnModuleInit, OnModuleDestroy, Logger } from '@nestjs/common';
import { Client } from 'pg';

@WebSocketGateway({
    cors: {
        origin: '*', // Adjust in production
    },
    namespace: '/telemetry',
})
@Injectable()
export class TelemetryGateway implements OnGatewayInit, OnGatewayConnection, OnGatewayDisconnect, OnModuleInit, OnModuleDestroy {
    @WebSocketServer()
    server: Server;

    private readonly logger = new Logger(TelemetryGateway.name);
    private pgClient: Client;

    constructor() {
        const dbUrl = process.env.DATABASE_URL || 'postgresql://postgres:vg_db_secure_pass_3892_KdaLxW@localhost:5432/vetraguard';
        // Need to change 'pulse-db' to 'localhost' if running outside Docker, or use DATABASE_URL directly.
        // Assuming backend runs in Docker or process.env has the right URL.
        const url = process.env.DATABASE_URL ? process.env.DATABASE_URL : 'postgresql://postgres:vg_db_secure_pass_3892_KdaLxW@localhost:5432/vetraguard';
        this.pgClient = new Client({
            connectionString: url,
        });
    }

    async onModuleInit() {
        try {
            await this.pgClient.connect();
            this.logger.log('Connected to PostgreSQL for LISTEN/NOTIFY');

            // Set up listener
            this.pgClient.on('notification', (msg) => {
                if (msg.channel === 'new_telemetry' && msg.payload) {
                    try {
                        const payload = JSON.parse(msg.payload);
                        const sensorId = payload.sensor_id;
                        
                        // Broadcast to the specific sensor room
                        this.server.to(`sensor_${sensorId}`).emit('telemetry_event', payload);
                    } catch (e) {
                        this.logger.error('Failed to parse telemetry notification', e);
                    }
                }
            });

            await this.pgClient.query('LISTEN new_telemetry');
            this.logger.log('Listening to new_telemetry channel');
            
            // Create trigger if it doesn't exist
            await this.setupDatabaseTrigger();
        } catch (error) {
            this.logger.error('Failed to setup PostgreSQL LISTEN/NOTIFY', error);
        }
    }

    private async setupDatabaseTrigger() {
        const createFunction = `
            CREATE OR REPLACE FUNCTION notify_telemetry_event() RETURNS TRIGGER AS $$
            BEGIN
                PERFORM pg_notify('new_telemetry', row_to_json(NEW)::text);
                RETURN NULL;
            END;
            $$ LANGUAGE plpgsql;
        `;

        const createTrigger = `
            DROP TRIGGER IF EXISTS telemetry_insert_trigger ON telemetry_events;
            CREATE TRIGGER telemetry_insert_trigger
            AFTER INSERT ON telemetry_events
            FOR EACH ROW EXECUTE FUNCTION notify_telemetry_event();
        `;

        await this.pgClient.query(createFunction);
        await this.pgClient.query(createTrigger);
        this.logger.log('Database trigger for new_telemetry verified');
    }

    async onModuleDestroy() {
        if (this.pgClient) {
            await this.pgClient.end();
        }
    }

    afterInit(server: Server) {
        this.logger.log('Telemetry WebSockets Gateway initialized');
    }

    handleConnection(client: Socket, ...args: any[]) {
        this.logger.log(`Client connected: ${client.id}`);
    }

    handleDisconnect(client: Socket) {
        this.logger.log(`Client disconnected: ${client.id}`);
    }

    @SubscribeMessage('subscribeToSensor')
    handleSubscribeToSensor(client: Socket, payload: { sensorId: number | string }) {
        if (payload && payload.sensorId) {
            const room = `sensor_${payload.sensorId}`;
            client.join(room);
            this.logger.log(`Client ${client.id} joined room ${room}`);
            return { event: 'subscribed', data: room };
        }
        return { event: 'error', data: 'Invalid sensorId' };
    }

    @SubscribeMessage('unsubscribeFromSensor')
    handleUnsubscribeFromSensor(client: Socket, payload: { sensorId: number | string }) {
        if (payload && payload.sensorId) {
            const room = `sensor_${payload.sensorId}`;
            client.leave(room);
            this.logger.log(`Client ${client.id} left room ${room}`);
            return { event: 'unsubscribed', data: room };
        }
    }
}
