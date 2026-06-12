import { Test, TestingModule } from '@nestjs/testing';
import { getRepositoryToken } from '@nestjs/typeorm';
import { LessThan, Repository, IsNull } from 'typeorm';
import { SubscriptionMonitorService } from './subscription-monitor.service';
import { Client } from './entities/client.entity';
import { ClientsService } from './clients.service';
import { EmailService } from '../email/email.service';
import { AgentFleetService } from '../agents/agent-fleet.service';
import { AgentsService } from '../agents/agents.service';
import { DownloadService } from '../download/download.service';
import { ProvisionToken } from '../agents/entities/provision-token.entity';

describe('SubscriptionMonitorService', () => {
    let service: SubscriptionMonitorService;
    let mockClientRepo: any;
    let mockClientsService: any;
    let mockEmailService: any;
    let mockAgentFleetService: any;
    let mockAgentsService: any;
    let mockDownloadService: any;
    let mockTokenRepo: any;

    beforeEach(async () => {
        mockClientRepo = {
            find: jest.fn().mockResolvedValue([]),
            update: jest.fn(),
            manager: {
                getRepository: jest.fn(),
            },
        };

        mockClientsService = {
            deactivate: jest.fn(),
        };

        mockEmailService = {
            sendExpiryReminder: jest.fn(),
            sendFirstDeviceProtected: jest.fn(),
            sendFullyProtected: jest.fn(),
            sendNeedHelpSettingUp: jest.fn(),
            sendCompleteSetupReminder: jest.fn(),
            sendUpcomingCharge: jest.fn(),
        };

        mockAgentFleetService = {
            broadcastToClient: jest.fn(),
        };

        mockAgentsService = {
            generateToken: jest.fn().mockResolvedValue({ token: 'new-tok-456' }),
        };

        mockDownloadService = {
            generateSetupDownloadUrl: jest.fn().mockReturnValue('http://download.url/token'),
        };

        mockTokenRepo = {
            find: jest.fn().mockResolvedValue([]),
        };

        mockClientRepo.manager.getRepository.mockReturnValue(mockTokenRepo);

        const module: TestingModule = await Test.createTestingModule({
            providers: [
                SubscriptionMonitorService,
                { provide: getRepositoryToken(Client), useValue: mockClientRepo },
                { provide: ClientsService, useValue: mockClientsService },
                { provide: EmailService, useValue: mockEmailService },
                { provide: AgentFleetService, useValue: mockAgentFleetService },
                { provide: AgentsService, useValue: mockAgentsService },
                { provide: DownloadService, useValue: mockDownloadService },
            ],
        }).compile();

        service = module.get<SubscriptionMonitorService>(SubscriptionMonitorService);
    });

    it('should transition active expired clients to grace period', async () => {
        const mockExpiredClient = {
            id: '1',
            name: 'Client 1',
            contactEmail: 'client1@test.com',
            expiresAt: new Date(Date.now() - 3600000), // 1 hour ago
        };

        mockClientRepo.find.mockImplementation((opts) => {
            if (opts?.where?.subscriptionStatus === 'active' && opts?.where?.expiresAt) {
                // Step 1 check
                return Promise.resolve([mockExpiredClient]);
            }
            return Promise.resolve([]);
        });

        await service.checkExpiredSubscriptions();

        expect(mockClientRepo.update).toHaveBeenCalledWith('1', expect.objectContaining({
            subscriptionStatus: 'grace_period',
        }));
        expect(mockAgentFleetService.broadcastToClient).toHaveBeenCalledWith('1', expect.objectContaining({
            command: 'grace_period',
            days_remaining: 7,
        }));
        expect(mockEmailService.sendExpiryReminder).toHaveBeenCalledWith('client1@test.com', 'Client 1', 0);
    });

    it('should lock dashboard (read-only) on Day 3 of grace period', async () => {
        const mockGraceClient = {
            id: '2',
            name: 'Client 2',
            contactEmail: 'client2@test.com',
            expiresAt: new Date(Date.now() - 4 * 24 * 3600 * 1000), // 4 days ago
            gracePeriodEndsAt: new Date(Date.now() + 3 * 24 * 3600 * 1000), // 3 days remaining
        };

        mockClientRepo.find.mockImplementation((opts) => {
            if (opts?.where?.subscriptionStatus === 'grace_period' && opts?.where?.dashboardReadOnly === false) {
                return Promise.resolve([mockGraceClient]);
            }
            return Promise.resolve([]);
        });

        await service.checkExpiredSubscriptions();

        expect(mockClientRepo.update).toHaveBeenCalledWith('2', expect.objectContaining({
            dashboardReadOnly: true,
        }));
        expect(mockEmailService.sendExpiryReminder).toHaveBeenCalledWith('client2@test.com', 'Client 2', -3);
    });

    it('should send first device protected notice on first heartbeat', async () => {
        const mockClient = {
            id: '3',
            name: 'Client 3',
            contactEmail: 'client3@test.com',
            settings: {},
            sensors: [
                { id: '101', hostname: 'host-a', lastHeartbeatAt: new Date() },
            ],
        };

        mockClientRepo.find.mockImplementation((opts) => {
            if (opts?.relations?.includes('sensors') && !opts?.where?.createdAt) {
                return Promise.resolve([mockClient]);
            }
            return Promise.resolve([]);
        });

        await service.checkExpiredSubscriptions();

        expect(mockEmailService.sendFirstDeviceProtected).toHaveBeenCalledWith('client3@test.com', 'Client 3', 'host-a');
        expect(mockClientRepo.update).toHaveBeenCalledWith('3', {
            settings: { firstDeviceEmailSent: true },
        });
    });

    it('should send fully protected notice when all subscription seats are filled', async () => {
        const mockClient = {
            id: '4',
            name: 'Client 4',
            contactEmail: 'client4@test.com',
            maxSensors: 2,
            settings: { firstDeviceEmailSent: true },
            sensors: [
                { id: '101', status: 'active', deletedAt: null },
                { id: '102', status: 'active', deletedAt: null },
            ],
        };

        mockClientRepo.find.mockImplementation((opts) => {
            if (opts?.relations?.includes('sensors') && !opts?.where?.createdAt) {
                return Promise.resolve([mockClient]);
            }
            return Promise.resolve([]);
        });

        await service.checkExpiredSubscriptions();

        expect(mockEmailService.sendFullyProtected).toHaveBeenCalledWith('client4@test.com', 'Client 4');
        expect(mockClientRepo.update).toHaveBeenCalledWith('4', {
            settings: { firstDeviceEmailSent: true, fullyProtectedEmailSent: true },
        });
    });

    it('should send setup assistance email to clients created > 48h ago with 0 sensors', async () => {
        const mockClient = {
            id: '5',
            name: 'Client 5',
            contactEmail: 'client5@test.com',
            createdAt: new Date(Date.now() - 3 * 24 * 3600 * 1000), // 3 days ago
            settings: {},
            sensors: [],
        };

        mockClientRepo.find.mockImplementation((opts) => {
            if (opts?.where?.createdAt && opts?.relations?.includes('sensors')) {
                return Promise.resolve([mockClient]);
            }
            return Promise.resolve([]);
        });

        await service.checkExpiredSubscriptions();

        expect(mockEmailService.sendNeedHelpSettingUp).toHaveBeenCalledWith(
            'client5@test.com',
            'Client 5',
            'http://download.url/token'
        );
        expect(mockClientRepo.update).toHaveBeenCalledWith('5', {
            settings: { helpEmailSent: true },
        });
    });
});
