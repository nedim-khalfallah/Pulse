import { Test, TestingModule } from '@nestjs/testing';
import { INestApplication } from '@nestjs/common';
import { getRepositoryToken } from '@nestjs/typeorm';
import { Repository } from 'typeorm';
import request from 'supertest';
import { AppModule } from './../src/app.module';
import { AgentsService } from './../src/agents/agents.service';
import { Client } from './../src/clients/entities/client.entity';
import { Sensor } from './../src/sensors/entities/sensor.entity';
import { EmailService } from './../src/email/email.service';
import * as mqtt from 'mqtt';

jest.mock('mqtt');

describe('Silent Onboarding & Provision Flow (e2e)', () => {
    let app: INestApplication;
    let clientRepo: Repository<Client>;
    let sensorRepo: Repository<Sensor>;
    
    const mockEmailService = {
        sendSubscriptionSuspended: jest.fn(),
        sendSubscriptionReactivated: jest.fn(),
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

        clientRepo = moduleFixture.get<Repository<Client>>(getRepositoryToken(Client));
        sensorRepo = moduleFixture.get<Repository<Sensor>>(getRepositoryToken(Sensor));
    });

    afterAll(async () => {
        await app.close();
    });

    it('should provision a new agent and handle first heartbeat', async () => {
        // 1. Create a dummy client
        const client = clientRepo.create({
            name: 'Silent Onboarding Client ' + Math.random().toString(36).substring(2, 7),
            slug: 'silent-client-' + Math.random().toString(36).substring(2, 7),
            isActive: true,
            subscriptionStatus: 'active',
            contactEmail: 'silent@test.com',
            apiKey: 'silent-api-key-' + Math.random().toString(36).substring(2, 7),
        });
        const savedClient = await clientRepo.save(client);

        // 2. Generate provision token via agentsService
        const agentsService = app.get(AgentsService);
        const tokenResult = await agentsService.generateToken({ clientId: savedClient.id });
        const token = tokenResult.token;

        // 3. Call provision API endpoint (simulates PulseSetup.exe silent installation)
        const provisionRes = await request(app.getHttpServer())
            .post('/agents/provision')
            .send({
                token: token,
                hostname: 'SILENT-INSTALL-HOST',
                os_version: 'Windows 11 Build 22621',
            })
            .expect(200);

        const provisionData = provisionRes.body;
        expect(provisionData).toHaveProperty('agent_id');
        expect(provisionData).toHaveProperty('mqtt_username');
        expect(provisionData).toHaveProperty('mqtt_password');
        expect(provisionData).toHaveProperty('config_hmac_secret');
        expect(provisionData).toHaveProperty('queue_encryption_key');
        expect(provisionData.config_hmac_secret).toMatch(/^[0-9a-f]{64}$/);
        expect(provisionData.queue_encryption_key).toMatch(/^[0-9a-f]{64}$/);
 
        const agentId = provisionData.agent_id;

        // 3.5. Simulate setup wizard auto-registration (registers/updates host details)
        await request(app.getHttpServer())
            .post('/sensors/auto-register')
            .set('x-api-key', savedClient.apiKey)
            .send({
                serialNumber: 'pulse-agent-' + agentId,
                clientSlug: savedClient.slug,
                hostname: 'SILENT-INSTALL-HOST',
                sensorType: 'host_sensor',
                softwareVersion: '1.0.0',
            })
            .expect(201);

        // 4. Simulate C++ agent first heartbeat
        const heartbeatResult = await agentsService.recordHeartbeat('pulse-agent-' + agentId, '1.0.0', savedClient.id);
        expect(heartbeatResult).toEqual(expect.objectContaining({
            status: 'ok',
        }));

        // 5. Query sensor in database to assert it is created and active
        const serialNumber = 'pulse-agent-' + agentId;
        const sensor = await sensorRepo.findOne({ where: { serialNumber } });
        expect(sensor).toBeDefined();
        expect(sensor!.status).toBe('active');
        expect(sensor!.hostname).toBe('SILENT-INSTALL-HOST');

        // Clean up
        await sensorRepo.delete(sensor!.id);
        await clientRepo.delete(savedClient.id);
    });
});
