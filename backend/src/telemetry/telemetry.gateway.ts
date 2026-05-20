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
        // Construct DB URL from individual environment variables standard in our Docker setup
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
                        
                        // Also broadcast globally so widgets like EventsKPI can capture it in real-time
                        this.server.emit('global_telemetry_event', payload);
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
