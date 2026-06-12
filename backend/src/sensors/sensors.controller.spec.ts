import { Test, TestingModule } from '@nestjs/testing';
import { SensorsController } from './sensors.controller';
import { SensorsService } from './sensors.service';
import { AgentsService } from '../agents/agents.service';
import { DownloadService } from '../download/download.service';
import { NotFoundException } from '@nestjs/common';
import { HeartbeatMonitorService } from './heartbeat-monitor.service';

describe('SensorsController - Pause/Resume', () => {
    let controller: SensorsController;
    let sensorsService: jest.Mocked<SensorsService>;
    let agentsService: jest.Mocked<AgentsService>;

    beforeEach(async () => {
        const mockSensorsService = {
            findOne: jest.fn(),
            setStatus: jest.fn(),
        };
        const mockAgentsService = {
            controlAgent: jest.fn(),
            triggerUpdate: jest.fn(),
        };
        const mockHeartbeatMonitor = {};
        const mockDownloadService = {};

        const module: TestingModule = await Test.createTestingModule({
            controllers: [SensorsController],
            providers: [
                { provide: SensorsService, useValue: mockSensorsService },
                { provide: AgentsService, useValue: mockAgentsService },
                { provide: HeartbeatMonitorService, useValue: mockHeartbeatMonitor },
                { provide: DownloadService, useValue: mockDownloadService },
            ],
        }).compile();

        controller = module.get<SensorsController>(SensorsController);
        sensorsService = module.get(SensorsService);
        agentsService = module.get(AgentsService);
    });

    describe('pause', () => {
        it('should throw NotFoundException if sensor does not exist or belong to client', async () => {
            sensorsService.findOne.mockResolvedValue(null);

            await expect(
                controller.pause({ user: { clientId: '42' } }, '101', { duration_minutes: 30, reason: 'test' })
            ).rejects.toThrow(NotFoundException);
        });

        it('should set status to maintenance and send MQTT pause command', async () => {
            const mockSensor = { id: 101, clientId: '42', status: 'active' } as any;
            sensorsService.findOne.mockResolvedValue(mockSensor);
            sensorsService.setStatus.mockResolvedValue(mockSensor);
            agentsService.controlAgent.mockResolvedValue({ status: 'ok', message: 'OK' });

            const result = await controller.pause(
                { user: { clientId: '42' } },
                '101',
                { duration_minutes: 30, reason: 'test-pause' }
            );

            expect(sensorsService.findOne).toHaveBeenCalledWith('42', 101);
            expect(sensorsService.setStatus).toHaveBeenCalledWith('42', 101, 'maintenance');
            expect(agentsService.controlAgent).toHaveBeenCalledWith(101, 'pause', {
                duration_minutes: 30,
                reason: 'test-pause',
            });
            expect(result).toEqual({ status: 'ok', message: 'OK' });
        });
    });

    describe('resume', () => {
        it('should throw NotFoundException if sensor does not exist or belong to client', async () => {
            sensorsService.findOne.mockResolvedValue(null);

            await expect(
                controller.resume({ user: { clientId: '42' } }, '101')
            ).rejects.toThrow(NotFoundException);
        });

        it('should set status to active and send MQTT resume command', async () => {
            const mockSensor = { id: 101, clientId: '42', status: 'maintenance' } as any;
            sensorsService.findOne.mockResolvedValue(mockSensor);
            sensorsService.setStatus.mockResolvedValue(mockSensor);
            agentsService.controlAgent.mockResolvedValue({ status: 'ok', message: 'OK' });

            const result = await controller.resume({ user: { clientId: '42' } }, '101');

            expect(sensorsService.findOne).toHaveBeenCalledWith('42', 101);
            expect(sensorsService.setStatus).toHaveBeenCalledWith('42', 101, 'active');
            expect(agentsService.controlAgent).toHaveBeenCalledWith(101, 'resume');
            expect(result).toEqual({ status: 'ok', message: 'OK' });
        });
    });
});
