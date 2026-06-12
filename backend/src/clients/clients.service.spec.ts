import { Test, TestingModule } from '@nestjs/testing';
import { getRepositoryToken } from '@nestjs/typeorm';
import { DataSource, Repository } from 'typeorm';
import { ClientsService } from './clients.service';
import { Client } from './entities/client.entity';
import { EmailService } from '../email/email.service';
import { ConfigService } from '@nestjs/config';
import { AgentFleetService } from '../agents/agent-fleet.service';

describe('ClientsService', () => {
    let service: ClientsService;
    let mockClientRepo: any;
    let mockEmailService: any;
    let mockConfigService: any;
    let mockAgentFleetService: any;
    let mockDataSource: any;

    beforeEach(async () => {
        mockClientRepo = {
            findOne: jest.fn(),
            update: jest.fn(),
            save: jest.fn(),
            create: jest.fn(),
        };

        mockEmailService = {
            sendSubscriptionSuspended: jest.fn(),
            sendSubscriptionReactivated: jest.fn(),
        };

        mockConfigService = {
            get: jest.fn(),
        };

        mockAgentFleetService = {
            suspendClient: jest.fn(),
            resumeClient: jest.fn(),
        };

        mockDataSource = {
            query: jest.fn(),
        };

        const module: TestingModule = await Test.createTestingModule({
            providers: [
                ClientsService,
                { provide: getRepositoryToken(Client), useValue: mockClientRepo },
                { provide: EmailService, useValue: mockEmailService },
                { provide: ConfigService, useValue: mockConfigService },
                { provide: DataSource, useValue: mockDataSource },
                { provide: AgentFleetService, useValue: mockAgentFleetService },
            ],
        }).compile();

        service = module.get<ClientsService>(ClientsService);
    });

    it('deactivate should suspend client, cascade to sensors/tokens/fleet, and send email', async () => {
        const clientMock = { id: '42', name: 'Test Client', contactEmail: 'test@client.com' };
        mockClientRepo.findOne.mockResolvedValue(clientMock);

        await service.deactivate(42, 'payment_failed');

        // Check client status update
        expect(mockClientRepo.update).toHaveBeenCalledWith(42, expect.objectContaining({
            isActive: false,
            subscriptionStatus: 'suspended',
            suspensionReason: 'payment_failed',
        }));

        // Check raw SQL queries for sensors and tokens
        expect(mockDataSource.query).toHaveBeenCalledWith(
            expect.stringContaining('UPDATE sensors SET status = $1'),
            expect.arrayContaining(['suspended', 'payment_failed', '42'])
        );
        expect(mockDataSource.query).toHaveBeenCalledWith(
            expect.stringContaining('UPDATE provision_tokens SET revoked = true'),
            expect.arrayContaining(['42'])
        );

        // Check agent fleet suspension broadcast
        expect(mockAgentFleetService.suspendClient).toHaveBeenCalledWith('42', 'payment_failed');

        // Check email notification
        expect(mockEmailService.sendSubscriptionSuspended).toHaveBeenCalledWith('test@client.com', 'Test Client', 'payment_failed');
    });

    it('activate should restore client, cascade to sensors/fleet, and send email', async () => {
        const clientMock = { id: '42', name: 'Test Client', contactEmail: 'test@client.com' };
        mockClientRepo.findOne.mockResolvedValue(clientMock);

        await service.activate(42);

        // Check client status update
        expect(mockClientRepo.update).toHaveBeenCalledWith(42, expect.objectContaining({
            isActive: true,
            subscriptionStatus: 'active',
            suspendedAt: null,
            cancelledAt: null,
            gracePeriodEndsAt: null,
            suspensionReason: null,
        }));

        // Check raw SQL queries to activate sensors
        expect(mockDataSource.query).toHaveBeenCalledWith(
            expect.stringContaining("UPDATE sensors SET status = 'active'"),
            expect.arrayContaining(['42'])
        );

        // Check agent fleet resume broadcast
        expect(mockAgentFleetService.resumeClient).toHaveBeenCalledWith('42');

        // Check email notification
        expect(mockEmailService.sendSubscriptionReactivated).toHaveBeenCalledWith('test@client.com', 'Test Client');
    });
});
