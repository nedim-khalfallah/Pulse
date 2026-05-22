import { Test, TestingModule } from '@nestjs/testing';
import { getRepositoryToken } from '@nestjs/typeorm';
import { Repository } from 'typeorm';
import { ConfigService } from '@nestjs/config';
import { WeeklyDigestScheduler } from './weekly-digest.scheduler';
import { EmailService } from './email.service';
import { Client } from '../clients/entities/client.entity';
import { Alert } from '../alerts/entities/alert.entity';
import { Sensor } from '../sensors/entities/sensor.entity';

describe('WeeklyDigestScheduler', () => {
    let scheduler: WeeklyDigestScheduler;
    let clientsRepository: jest.Mocked<Repository<Client>>;
    let alertsRepository: jest.Mocked<Repository<Alert>>;
    let sensorsRepository: jest.Mocked<Repository<Sensor>>;
    let emailService: jest.Mocked<EmailService>;
    let configService: jest.Mocked<ConfigService>;

    const mockClientsRepository = {
        find: jest.fn(),
    };

    const mockAlertsRepository = {
        find: jest.fn(),
    };

    const mockSensorsRepository = {
        find: jest.fn(),
    };

    const mockEmailService = {
        sendWeeklyDigestEmail: jest.fn(),
    };

    const mockConfigService = {
        get: jest.fn(),
    };

    beforeEach(async () => {
        const module: TestingModule = await Test.createTestingModule({
            providers: [
                WeeklyDigestScheduler,
                {
                    provide: getRepositoryToken(Client),
                    useValue: mockClientsRepository,
                },
                {
                    provide: getRepositoryToken(Alert),
                    useValue: mockAlertsRepository,
                },
                {
                    provide: getRepositoryToken(Sensor),
                    useValue: mockSensorsRepository,
                },
                {
                    provide: EmailService,
                    useValue: mockEmailService,
                },
                {
                    provide: ConfigService,
                    useValue: mockConfigService,
                },
            ],
        }).compile();

        scheduler = module.get<WeeklyDigestScheduler>(WeeklyDigestScheduler);
        clientsRepository = module.get(getRepositoryToken(Client));
        alertsRepository = module.get(getRepositoryToken(Alert));
        sensorsRepository = module.get(getRepositoryToken(Sensor));
        emailService = module.get(EmailService);
        configService = module.get(ConfigService);
    });

    afterEach(() => {
        jest.clearAllMocks();
    });

    it('should be defined', () => {
        expect(scheduler).toBeDefined();
    });

    describe('sendDigests', () => {
        it('should send digests to active clients with correct metrics and health score', async () => {
            const client = {
                id: '1',
                name: 'Acme Corp',
                isActive: true,
                contactEmail: 'admin@acme.com',
                users: [
                    { id: '10', email: 'user1@acme.com', isActive: true },
                    { id: '11', email: 'user2@acme.com', isActive: false },
                ],
            } as any;

            clientsRepository.find.mockResolvedValue([client]);

            const alerts = [
                {
                    id: '100',
                    severity: 'critical',
                    title: 'Ransomware Canary Alert',
                    description: 'Canary file salary_2026.xlsx modified',
                    currentState: 'active',
                    context: { eventType: 'canary' },
                },
                {
                    id: '101',
                    severity: 'high',
                    title: 'Agent Tamper Attempt',
                    description: 'Unauthorized attempt to stop VetraGuard sensor',
                    currentState: 'active',
                    context: { eventType: 'tamper' },
                },
                {
                    id: '102',
                    severity: 'medium',
                    title: 'Suspicious Decoy Read',
                    description: 'Honey credentials accessed',
                    currentState: 'resolved', // should not penalize health score
                    context: {},
                },
            ] as any[];

            alertsRepository.find.mockResolvedValue(alerts);

            const sensors = [
                { id: '200', status: 'active', clientId: '1' },
                { id: '201', status: 'offline', clientId: '1' },
            ] as any[];

            sensorsRepository.find.mockResolvedValue(sensors);
            configService.get.mockReturnValue('http://localhost:3000');

            await scheduler.sendDigests();

            expect(clientsRepository.find).toHaveBeenCalledWith({
                where: { isActive: true },
                relations: ['users'],
            });

            expect(alertsRepository.find).toHaveBeenCalled();
            expect(sensorsRepository.find).toHaveBeenCalledWith({
                where: { clientId: '1' },
            });

            // Health Score calculation check:
            // Starts at 100
            // -10 for 1 offline sensor (201)
            // -10 for 2 unresolved active alerts (100 and 101 are critical/high active; 102 is resolved)
            // Total Health Score = 100 - 10 - 10 = 80
            // Verify that emailService was called for each recipient
            expect(emailService.sendWeeklyDigestEmail).toHaveBeenCalledTimes(2);
            expect(emailService.sendWeeklyDigestEmail).toHaveBeenCalledWith(
                'admin@acme.com',
                'Acme Corp',
                expect.stringContaining('Health Score'),
            );
            expect(emailService.sendWeeklyDigestEmail).toHaveBeenCalledWith(
                'user1@acme.com',
                'Acme Corp',
                expect.stringContaining('80'), // health score should be 80
            );

            // Verify HTML contains stats
            const htmlArg = emailService.sendWeeklyDigestEmail.mock.calls[0][2];
            expect(htmlArg).toContain('Acme Corp');
            expect(htmlArg).toContain('80'); // health score
            expect(htmlArg).toContain('3'); // threats blocked
            expect(htmlArg).toContain('1 / 2'); // sensors online
        });

        it('should skip sending email if client has no recipients', async () => {
            const client = {
                id: '2',
                name: 'Empty Corp',
                isActive: true,
                contactEmail: null,
                users: [],
            } as any;

            clientsRepository.find.mockResolvedValue([client]);
            alertsRepository.find.mockResolvedValue([]);
            sensorsRepository.find.mockResolvedValue([]);

            await scheduler.sendDigests();

            expect(emailService.sendWeeklyDigestEmail).not.toHaveBeenCalled();
        });
    });
});
