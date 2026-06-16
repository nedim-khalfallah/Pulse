import { Test, TestingModule } from '@nestjs/testing';
import { getRepositoryToken } from '@nestjs/typeorm';
import { Repository, DataSource } from 'typeorm';
import { ConfigService } from '@nestjs/config';
import { AgentsService } from './agents.service';
import { ProvisionToken } from './entities/provision-token.entity';
import { AgentVersionConfig } from './entities/agent-version-config.entity';
import { Sensor } from '../sensors/entities/sensor.entity';
import { SensorMetadata } from '../sensors/entities/sensor-metadata.entity';
import { Client } from '../clients/entities/client.entity';
import { NotificationsGateway } from '../notifications/notifications.gateway';

describe('AgentsService - checkMqttAcl', () => {
    let service: AgentsService;
    let mockSensorMetadataRepo: any;

    const mockTokenRepo = {
        findOne: jest.fn(),
        save: jest.fn(),
        create: jest.fn(),
    };

    const mockVersionRepo = {
        findOne: jest.fn(),
        save: jest.fn(),
        create: jest.fn(),
    };

    const mockConfigService = {
        get: jest.fn((key: string) => {
            if (key === 'MQTT_PASSWORD') return 'engine-dev-password';
            return undefined;
        }),
    };

    // Create a query builder mock that can return a mock SensorMetadata record
    const mockQueryBuilder = {
        where: jest.fn().mockReturnThis(),
        leftJoinAndSelect: jest.fn().mockReturnThis(),
        getOne: jest.fn(),
    };

    const mockSensorRepo = {
        findOne: jest.fn(),
        save: jest.fn(),
        create: jest.fn(),
        manager: {
            getRepository: jest.fn(() => mockSensorMetadataRepo),
        },
    };

    beforeEach(async () => {
        mockSensorMetadataRepo = {
            createQueryBuilder: jest.fn(() => mockQueryBuilder),
            findOne: jest.fn().mockResolvedValue(null),
            create: jest.fn().mockImplementation((dto) => dto),
            save: jest.fn().mockImplementation((dto) => Promise.resolve(dto)),
        };

        const mockDataSource = {
            query: jest.fn(),
        };

        const module: TestingModule = await Test.createTestingModule({
            providers: [
                AgentsService,
                { provide: getRepositoryToken(ProvisionToken), useValue: mockTokenRepo },
                { provide: getRepositoryToken(AgentVersionConfig), useValue: mockVersionRepo },
                { provide: getRepositoryToken(Sensor), useValue: mockSensorRepo },
                { provide: ConfigService, useValue: mockConfigService },
                { provide: DataSource, useValue: mockDataSource },
                { provide: NotificationsGateway, useValue: { server: { emit: jest.fn() } } },
            ],
        }).compile();

        service = module.get<AgentsService>(AgentsService);
        jest.clearAllMocks();
    });

    it('should allow engine user (superuser) to access any topic', async () => {
        const result = await service.checkMqttAcl('engine', 'any/topic/path', 'client_id', 1);
        expect(result).toBe(true);
    });

    it('should allow sensor-user fallback to access telemetry, status, and tenant topics', async () => {
        expect(await service.checkMqttAcl('sensor-user', 'pulse/telemetry/host', 'client_id', 2)).toBe(true);
        expect(await service.checkMqttAcl('sensor-user', 'pulse/tenant/123/agents/xyz/heartbeat', 'client_id', 2)).toBe(true);
        expect(await service.checkMqttAcl('sensor-user', 'other/topic', 'client_id', 1)).toBe(false);
    });

    describe('Real agent ACL authorization', () => {
        const mockMetadataRecord = {
            sensor: {
                serialNumber: 'pulse-agent-agent-abc',
                clientId: '42',
            },
        };

        beforeEach(() => {
            mockQueryBuilder.getOne.mockResolvedValue(mockMetadataRecord);
        });

        it('should allow agent to publish to its own tenant heartbeat and status topics', async () => {
            const heartbeatTopic = 'pulse/tenant/tenant-42/agents/agent-abc/heartbeat';
            const statusTopic = 'pulse/tenant/tenant-42/agents/agent-abc/status';

            // acc = 2 is write/publish
            expect(await service.checkMqttAcl('agent_user', heartbeatTopic, 'client_id', 2)).toBe(true);
            expect(await service.checkMqttAcl('agent_user', statusTopic, 'client_id', 2)).toBe(true);

            // acc = 1 (read/subscribe) should be denied for status/heartbeat
            expect(await service.checkMqttAcl('agent_user', heartbeatTopic, 'client_id', 1)).toBe(false);
        });

        it('should allow agent to subscribe to its own tenant commands and alerts topics', async () => {
            const commandsTopic = 'pulse/tenant/tenant-42/agents/agent-abc/commands';
            const alertsTopic = 'pulse/tenant/tenant-42/agents/agent-abc/alerts';

            // acc = 1 is read/subscribe
            expect(await service.checkMqttAcl('agent_user', commandsTopic, 'client_id', 1)).toBe(true);
            expect(await service.checkMqttAcl('agent_user', alertsTopic, 'client_id', 1)).toBe(true);

            // acc = 2 (write/publish) should be denied for commands/alerts
            expect(await service.checkMqttAcl('agent_user', commandsTopic, 'client_id', 2)).toBe(false);
        });

        it('should allow agent to publish to its own tenant telemetry topics', async () => {
            const hostTelemetry = 'pulse/tenant/tenant-42/telemetry/host';
            const netTelemetry = 'pulse/tenant/tenant-42/telemetry/network';

            // acc = 2 is write/publish
            expect(await service.checkMqttAcl('agent_user', hostTelemetry, 'client_id', 2)).toBe(true);
            expect(await service.checkMqttAcl('agent_user', netTelemetry, 'client_id', 2)).toBe(true);
        });

        it('should REJECT cross-tenant publishes or subscribes (critical isolation check)', async () => {
            const otherTenantHeartbeat = 'pulse/tenant/tenant-99/agents/agent-abc/heartbeat';
            const otherTenantTelemetry = 'pulse/tenant/tenant-99/telemetry/host';
            const otherTenantCommands = 'pulse/tenant/tenant-99/agents/agent-abc/commands';

            expect(await service.checkMqttAcl('agent_user', otherTenantHeartbeat, 'client_id', 2)).toBe(false);
            expect(await service.checkMqttAcl('agent_user', otherTenantTelemetry, 'client_id', 2)).toBe(false);
            expect(await service.checkMqttAcl('agent_user', otherTenantCommands, 'client_id', 1)).toBe(false);
        });
    });

    describe('recordHeartbeat subscription enforcement', () => {
        let mockClientRepo: any;

        beforeEach(() => {
            mockClientRepo = {
                findOne: jest.fn(),
            };
            // Inject client repository mock into connection manager
            mockSensorRepo.manager.getRepository = jest.fn((entity) => {
                if (entity === Client) return mockClientRepo;
                return mockSensorMetadataRepo;
            });
        });

        it('should mark sensor suspended and broadcast MQTT command if client is inactive', async () => {
            const mockSensor = { id: 101, serialNumber: 'pulse-agent-agent-abc', clientId: '42', status: 'active' };
            const mockClient = { id: '42', isActive: false, subscriptionStatus: 'suspended' };

            mockSensorRepo.findOne.mockResolvedValue(mockSensor);
            mockClientRepo.findOne.mockResolvedValue(mockClient);

            // Spy on controlAgent
            const controlAgentSpy = jest.spyOn(service, 'controlAgent').mockResolvedValue({ status: 'ok', message: 'OK' });

            const result = await service.recordHeartbeat('pulse-agent-agent-abc', '1.0.0', '42');

            expect(result).toEqual({ suspended: true, reason: 'suspended' });
            expect(mockSensor.status).toBe('suspended');
            expect(mockSensorRepo.save).toHaveBeenCalledWith(mockSensor);
            expect(controlAgentSpy).toHaveBeenCalledWith(101, 'suspend', expect.objectContaining({
                reason: 'suspended',
            }));
        });

        it('should return gracePeriod: true and daysRemaining, and broadcast grace_period command if client is in grace_period', async () => {
            const mockSensor = { id: 101, serialNumber: 'pulse-agent-agent-abc', clientId: '42', status: 'active' };
            const gracePeriodEndsAt = new Date();
            gracePeriodEndsAt.setDate(gracePeriodEndsAt.getDate() + 5); // 5 days remaining
            const mockClient = { id: '42', isActive: true, subscriptionStatus: 'grace_period', gracePeriodEndsAt };

            mockSensorRepo.findOne.mockResolvedValue(mockSensor);
            mockClientRepo.findOne.mockResolvedValue(mockClient);

            // Spy on controlAgent
            const controlAgentSpy = jest.spyOn(service, 'controlAgent').mockResolvedValue({ status: 'ok', message: 'OK' });

            const result = await service.recordHeartbeat('pulse-agent-agent-abc', '1.0.0', '42');

            expect(result).toEqual(expect.objectContaining({ gracePeriod: true, daysRemaining: 5 }));
            expect(mockSensor.status).toBe('active');
            expect(mockSensorRepo.save).toHaveBeenCalledWith(mockSensor);
            expect(controlAgentSpy).toHaveBeenCalledWith(101, 'grace_period', expect.objectContaining({
                days_remaining: 5,
            }));
        });
    });

    describe('setNotificationFilter', () => {
        it('should update sensor metadata and send set_notification_filter command via MQTT', async () => {
            const mockSensor = { id: 101, serialNumber: 'pulse-agent-agent-abc', clientId: '42' };
            const mockFilter = { show_critical: true, show_high: true, show_medium: false, show_low: false };

            mockSensorRepo.findOne.mockResolvedValue(mockSensor);
            const controlAgentSpy = jest.spyOn(service, 'controlAgent').mockResolvedValue({ status: 'ok', message: 'OK' });

            const result = await service.setNotificationFilter('agent-abc', mockFilter);

            expect(result).toEqual({ success: true });
            expect(controlAgentSpy).toHaveBeenCalledWith(101, 'set_notification_filter', mockFilter);
        });
    });

    describe('generateDashboardLink', () => {
        it('should generate a signed SSO redirect link with client, agent, and optional alert info', async () => {
            const mockClient = {
                id: '42',
                name: 'Test Client',
                contactEmail: 'admin@test.com',
                users: [{ email: 'admin@test.com' }],
            };

            const mockClientRepo = {
                findOne: jest.fn().mockResolvedValue(mockClient),
            };

            // We mock client repo lookups inside the service manager
            jest.spyOn(service['sensorRepo'].manager, 'getRepository').mockReturnValue(mockClientRepo as any);
            mockConfigService.get.mockImplementation((key) => {
                if (key === 'JWT_SECRET') return 'testSecret';
                if (key === 'FRONTEND_URL') return 'http://localhost:3000';
                return null;
            });

            const result = await service.generateDashboardLink('42', 'test-client', 'agent-abc', 999);

            expect(result.url).toContain('http://localhost:3000/login?token=');
            expect(result.url).toContain('redirect=%2Falerts%3FalertId%3D999');
        });
    });
});
