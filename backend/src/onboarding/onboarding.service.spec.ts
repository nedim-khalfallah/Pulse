import { Test, TestingModule } from '@nestjs/testing';
import { getRepositoryToken } from '@nestjs/typeorm';
import { OnboardingService } from './onboarding.service';
import { Client } from '../clients/entities/client.entity';
import { ClientsService } from '../clients/clients.service';
import { AgentsService } from '../agents/agents.service';
import { DownloadService } from '../download/download.service';
import { EmailService } from '../email/email.service';

describe('OnboardingService', () => {
    let service: OnboardingService;
    let mockClientRepo: any;
    let mockClientsService: any;
    let mockAgentsService: any;
    let mockDownloadService: any;
    let mockEmailService: any;

    beforeEach(async () => {
        mockClientRepo = {
            save: jest.fn((val) => Promise.resolve(val)),
        };

        mockClientsService = {
            findBySlug: jest.fn(),
            create: jest.fn(),
            generateApiKey: jest.fn(),
        };

        mockAgentsService = {
            generateToken: jest.fn(),
        };

        mockDownloadService = {
            generateSetupDownloadUrl: jest.fn(),
        };

        mockEmailService = {
            sendInstallerPackage: jest.fn().mockResolvedValue({ success: true }),
        };

        const module: TestingModule = await Test.createTestingModule({
            providers: [
                OnboardingService,
                { provide: getRepositoryToken(Client), useValue: mockClientRepo },
                { provide: ClientsService, useValue: mockClientsService },
                { provide: AgentsService, useValue: mockAgentsService },
                { provide: DownloadService, useValue: mockDownloadService },
                { provide: EmailService, useValue: mockEmailService },
            ],
        }).compile();

        service = module.get<OnboardingService>(OnboardingService);
    });

    it('should successfully onboard a new client with direct slug', async () => {
        const dto = {
            name: 'Acme Corp',
            contactEmail: 'admin@acme.com',
            subscriptionPlan: 'business',
        };

        mockClientsService.findBySlug.mockResolvedValue(null); // No collision
        mockClientsService.create.mockResolvedValue({
            id: '10',
            name: 'Acme Corp',
            slug: 'acme-corp',
            contactEmail: 'admin@acme.com',
            settings: {},
        });
        mockClientsService.generateApiKey.mockResolvedValue({ apiKey: 'key-123' });
        mockAgentsService.generateToken.mockResolvedValue({ token: 'tok-123', expiresAt: new Date() });
        mockDownloadService.generateSetupDownloadUrl.mockReturnValue('https://api.pulse.com/download/setup?token=tok-123');

        const result = await service.onboardNewClient(dto);

        expect(result.apiKey).toBe('key-123');
        expect(result.token).toBe('tok-123');
        expect(result.downloadUrl).toContain('token=tok-123');
        expect(mockClientsService.create).toHaveBeenCalledWith(expect.objectContaining({
            name: 'Acme Corp',
            slug: 'acme-corp',
            contactEmail: 'admin@acme.com',
            subscriptionPlan: 'business',
        }));
        expect(mockEmailService.sendInstallerPackage).toHaveBeenCalledWith(
            'admin@acme.com',
            'Acme Corp',
            'https://api.pulse.com/download/setup?token=tok-123'
        );
        expect(mockClientRepo.save).toHaveBeenCalledWith(expect.objectContaining({
            settings: { welcomeSent: true },
        }));
    });

    it('should resolve slug collision by appending a suffix', async () => {
        const dto = {
            name: 'Acme Corp',
            contactEmail: 'admin@acme.com',
        };

        // First findBySlug call returns an existing client (collision)
        mockClientsService.findBySlug.mockResolvedValue({ id: '1', name: 'Existing Acme Corp' });
        mockClientsService.create.mockResolvedValue({
            id: '11',
            name: 'Acme Corp',
            slug: 'acme-corp-1a2b',
            contactEmail: 'admin@acme.com',
            settings: {},
        });
        mockClientsService.generateApiKey.mockResolvedValue({ apiKey: 'key-123' });
        mockAgentsService.generateToken.mockResolvedValue({ token: 'tok-123' });
        mockDownloadService.generateSetupDownloadUrl.mockReturnValue('http://localhost');

        await service.onboardNewClient(dto);

        expect(mockClientsService.create).toHaveBeenCalledWith(expect.objectContaining({
            slug: expect.stringMatching(/^acme-corp-[a-f0-9]{4}$/),
        }));
    });
});
