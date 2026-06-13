import { Test, TestingModule } from '@nestjs/testing';
import { getRepositoryToken } from '@nestjs/typeorm';
import { ConfigService } from '@nestjs/config';
import { AgentFleetService } from './agent-fleet.service';
import { Sensor } from '../sensors/entities/sensor.entity';
import * as mqtt from 'mqtt';

jest.mock('mqtt');

describe('AgentFleetService', () => {
    let service: AgentFleetService;
    let mockSensorRepo: any;
    let mockConfigService: any;
    let mockMqttClient: any;

    beforeEach(async () => {
        mockSensorRepo = {
            find: jest.fn(),
        };

        mockConfigService = {
            get: jest.fn((key: string) => {
                if (key === 'MQTT_HOST') return 'mock-broker';
                if (key === 'MQTT_PORT') return '1883';
                return undefined;
            }),
        };

        mockMqttClient = {
            on: jest.fn(),
            publish: jest.fn(),
            end: jest.fn(),
            connected: true,
        };

        (mqtt.connect as jest.Mock).mockReturnValue(mockMqttClient);

        const module: TestingModule = await Test.createTestingModule({
            providers: [
                AgentFleetService,
                { provide: getRepositoryToken(Sensor), useValue: mockSensorRepo },
                { provide: ConfigService, useValue: mockConfigService },
            ],
        }).compile();

        service = module.get<AgentFleetService>(AgentFleetService);
    });

    afterEach(() => {
        jest.clearAllMocks();
    });

    it('should broadcast command to all sensors of a client over MQTT', async () => {
        const mockSensors = [
            { id: 101, serialNumber: 'pulse-agent-xyz', clientId: '42' },
            { id: 102, serialNumber: 'pulse-agent-abc', clientId: '42' },
        ];
        mockSensorRepo.find.mockResolvedValue(mockSensors);

        // Setup mock event listeners and publish behavior
        mockMqttClient.on.mockImplementation((event: string, callback: Function) => {
            if (event === 'connect') {
                setTimeout(() => callback(), 0);
            }
            return mockMqttClient;
        });

        mockMqttClient.publish.mockImplementation((topic: string, payload: string, options: any, callback: Function) => {
            setTimeout(() => callback(null), 0);
            return mockMqttClient;
        });

        const result = await service.broadcastToClient('42', { command: 'test_cmd' });

        expect(mockSensorRepo.find).toHaveBeenCalledWith({ where: { clientId: '42' } });
        expect(mqtt.connect).toHaveBeenCalled();
        expect(mockMqttClient.publish).toHaveBeenCalledTimes(2);
        expect(mockMqttClient.publish).toHaveBeenCalledWith(
            'pulse/tenant/tenant-42/agents/xyz/commands',
            JSON.stringify({ command: 'test_cmd' }),
            { qos: 1 },
            expect.any(Function)
        );
        expect(mockMqttClient.publish).toHaveBeenCalledWith(
            'pulse/tenant/tenant-42/agents/abc/commands',
            JSON.stringify({ command: 'test_cmd' }),
            { qos: 1 },
            expect.any(Function)
        );
        expect(mockMqttClient.end).toHaveBeenCalled();
        expect(result).toEqual({ sent: 2, failed: 0 });
    });

    it('should return zero when no sensors found', async () => {
        mockSensorRepo.find.mockResolvedValue([]);

        const result = await service.broadcastToClient('42', { command: 'test' });

        expect(result).toEqual({ sent: 0, failed: 0 });
        expect(mqtt.connect).not.toHaveBeenCalled();
    });

    it('should handle publish errors and count them as failed', async () => {
        const mockSensors = [{ id: 101, serialNumber: 'pulse-agent-xyz', clientId: '42' }];
        mockSensorRepo.find.mockResolvedValue(mockSensors);

        mockMqttClient.on.mockImplementation((event: string, callback: Function) => {
            if (event === 'connect') {
                setTimeout(() => callback(), 0);
            }
            return mockMqttClient;
        });

        mockMqttClient.publish.mockImplementation((topic: string, payload: string, options: any, callback: Function) => {
            setTimeout(() => callback(new Error('Publish failed')), 0);
            return mockMqttClient;
        });

        const result = await service.broadcastToClient('42', { command: 'test' });

        expect(result).toEqual({ sent: 0, failed: 1 });
    });
});
