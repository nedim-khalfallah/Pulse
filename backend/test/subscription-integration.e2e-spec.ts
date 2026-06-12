import { Test, TestingModule } from '@nestjs/testing';
import { INestApplication } from '@nestjs/common';
import { getRepositoryToken } from '@nestjs/typeorm';
import { Repository } from 'typeorm';
import { AppModule } from './../src/app.module';
import { ClientsService } from './../src/clients/clients.service';
import { AgentsService } from './../src/agents/agents.service';
import { Client } from './../src/clients/entities/client.entity';
import { Sensor } from './../src/sensors/entities/sensor.entity';
import { EmailService } from './../src/email/email.service';
import { AgentFleetService } from './../src/agents/agent-fleet.service';
import * as mqtt from 'mqtt';

jest.mock('mqtt');

describe('Subscription & Suspension Flow (e2e)', () => {
    let app: INestApplication;
    let clientsService: ClientsService;
    let agentsService: AgentsService;
    let clientRepo: Repository<Client>;
    let sensorRepo: Repository<Sensor>;
    
    const mockEmailService = {
        sendSubscriptionSuspended: jest.fn(),
        sendSubscriptionReactivated: jest.fn(),
        sendExpiryReminder: jest.fn(),
    };

    const mockMqttClient = {
        on: jest.fn((event, cb) => {
            if (event === 'connect') setTimeout(cb, 0);
            return mockMqttClient;
        }),
        publish: jest.fn((topic, payload, options, cb) => {
            if (cb) setTimeout(() => cb(null), 0);
            return mockMqttClient;
        }),
        subscribe: jest.fn((topic, options, cb) => {
            if (cb) setTimeout(() => cb(null), 0);
            return mockMqttClient;
        }),
        end: jest.fn(),
        connected: true,
    };

    beforeAll(async () => {
        (mqtt.connect as jest.Mock).mockReturnValue(mockMqttClient);

        const moduleFixture: TestingModule = await Test.createTestingModule({
            imports: [AppModule],
        })
        .overrideProvider(EmailService)
        .useValue(mockEmailService)
        .compile();

        app = moduleFixture.createNestApplication();
        await app.init();

        clientsService = moduleFixture.get<ClientsService>(ClientsService);
        agentsService = moduleFixture.get<AgentsService>(AgentsService);
        clientRepo = moduleFixture.get<Repository<Client>>(getRepositoryToken(Client));
        sensorRepo = moduleFixture.get<Repository<Sensor>>(getRepositoryToken(Sensor));
    });

    afterAll(async () => {
        await app.close();
    });

    it('should execute full suspension and reactivation cascade', async () => {
        // 1. Create a dummy client
        const client = clientRepo.create({
            name: 'E2E Test Client ' + Math.random().toString(36).substring(2, 7),
            slug: 'e2e-test-client-' + Math.random().toString(36).substring(2, 7),
            isActive: true,
            subscriptionStatus: 'active',
            contactEmail: 'e2e@test.com',
            apiKey: 'e2e-api-key-' + Math.random().toString(36).substring(2, 7),
        });
        const savedClient = await clientRepo.save(client);

        // 2. Create a dummy sensor under that client
        const sensor = sensorRepo.create({
            clientId: savedClient.id,
            serialNumber: 'pulse-agent-e2e-' + Math.random().toString(36).substring(2, 7),
            hostname: 'E2E-TEST-HOST',
            sensorType: 'host_sensor',
            status: 'active',
        });
        const savedSensor = await sensorRepo.save(sensor);

        // ─────────────────────────────────────────────────────────────────
        // Suspension Phase
        // ─────────────────────────────────────────────────────────────────
        mockEmailService.sendSubscriptionSuspended.mockClear();
        mockMqttClient.publish.mockClear();

        // Trigger deactivation
        await clientsService.deactivate(Number(savedClient.id), 'payment_failed');

        // Assert client states updated in DB
        const suspendedClient = await clientRepo.findOne({ where: { id: savedClient.id } });
        expect(suspendedClient).toBeDefined();
        expect(suspendedClient!.isActive).toBe(false);
        expect(suspendedClient!.subscriptionStatus).toBe('suspended');
        expect(suspendedClient!.suspensionReason).toBe('payment_failed');

        // Assert sensor cascaded to suspended
        const suspendedSensor = await sensorRepo.findOne({ where: { id: savedSensor.id } });
        expect(suspendedSensor).toBeDefined();
        expect(suspendedSensor!.status).toBe('suspended');

        // Assert email service invoked
        expect(mockEmailService.sendSubscriptionSuspended).toHaveBeenCalledWith(
            'e2e@test.com',
            savedClient.name,
            'payment_failed'
        );

        // Assert heartbeat returns suspended: true
        const heartbeatResult = await agentsService.recordHeartbeat(savedSensor.serialNumber, '1.0.0', savedClient.id);
        expect(heartbeatResult).toEqual(expect.objectContaining({
            suspended: true,
            reason: 'suspended',
        }));

        // ─────────────────────────────────────────────────────────────────
        // Reactivation Phase
        // ─────────────────────────────────────────────────────────────────
        mockEmailService.sendSubscriptionReactivated.mockClear();
        mockMqttClient.publish.mockClear();

        // Trigger reactivation
        await clientsService.activate(Number(savedClient.id));

        // Assert client states restored in DB
        const activeClient = await clientRepo.findOne({ where: { id: savedClient.id } });
        expect(activeClient!.isActive).toBe(true);
        expect(activeClient!.subscriptionStatus).toBe('active');
        expect(activeClient!.suspensionReason).toBeNull();

        // Assert sensor cascaded back to active
        const activeSensor = await sensorRepo.findOne({ where: { id: savedSensor.id } });
        expect(activeSensor!.status).toBe('active');

        // Assert email service invoked
        expect(mockEmailService.sendSubscriptionReactivated).toHaveBeenCalledWith(
            'e2e@test.com',
            savedClient.name
        );

        // Clean up test data
        await sensorRepo.delete(savedSensor.id);
        await clientRepo.delete(savedClient.id);
    });
});
