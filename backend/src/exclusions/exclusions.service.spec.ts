import { Test, TestingModule } from '@nestjs/testing';
import { getRepositoryToken } from '@nestjs/typeorm';
import { Repository } from 'typeorm';
import { ExclusionsService } from './exclusions.service';
import { ClientExclusion } from './entities/exclusion.entity';
import { BadRequestException, NotFoundException } from '@nestjs/common';

describe('ExclusionsService', () => {
  let service: ExclusionsService;
  let repository: Repository<ClientExclusion>;

  const mockRepository = {
    create: jest.fn(),
    save: jest.fn(),
    findOne: jest.fn(),
    find: jest.fn(),
    findAndCount: jest.fn().mockResolvedValue([[], 0]),
    count: jest.fn(),
    remove: jest.fn(),
    createQueryBuilder: jest.fn(() => ({
      where: jest.fn().mockReturnThis(),
      andWhere: jest.fn().mockReturnThis(),
      orderBy: jest.fn().mockReturnThis(),
      addOrderBy: jest.fn().mockReturnThis(),
      getMany: jest.fn(),
      select: jest.fn().mockReturnThis(),
      getRawOne: jest.fn(),
      getCount: jest.fn(),
    })),
    manager: {
      query: jest.fn().mockResolvedValue([]),
    },
  };

  beforeEach(async () => {
    const module: TestingModule = await Test.createTestingModule({
      providers: [
        ExclusionsService,
        {
          provide: getRepositoryToken(ClientExclusion),
          useValue: mockRepository,
        },
      ],
    }).compile();

    service = module.get<ExclusionsService>(ExclusionsService);
    repository = module.get<Repository<ClientExclusion>>(getRepositoryToken(ClientExclusion));

    jest.clearAllMocks();
    // Default mocks to prevent database calls
    jest.spyOn(service, 'getLoLBASProcesses').mockResolvedValue([]);
  });

  describe('validateConditions', () => {
    it('should fail validation on empty conditions', async () => {
      const result = await service.validateConditions({});
      expect(result.valid).toBe(false);
      expect(result.errors).toContain('Match conditions cannot be empty.');
    });

    it('should fail validation on bare wildcard', async () => {
      const result = await service.validateConditions({
        operator: 'equals',
        field: 'process_name',
        value: '*',
      });
      expect(result.valid).toBe(false);
      expect(result.errors.some(e => e.includes('too broad'))).toBe(true);
    });

    it('should fail validation on short value < 3 chars', async () => {
      const result = await service.validateConditions({
        operator: 'equals',
        field: 'process_name',
        value: 'ab',
      });
      expect(result.valid).toBe(false);
      expect(result.errors.some(e => e.includes('at least 3 characters'))).toBe(true);
    });

    it('should fail validation on broad CIDR less than /16', async () => {
      const result = await service.validateConditions({
        operator: 'equals',
        field: 'src_ip',
        value: '10.0.0.0/8',
      });
      expect(result.valid).toBe(false);
      expect(result.errors.some(e => e.includes('prefix must be /16 or larger'))).toBe(true);
    });

    it('should allow CIDR /16 or larger', async () => {
      const result = await service.validateConditions({
        operator: 'equals',
        field: 'src_ip',
        value: '10.0.0.0/16',
      });
      expect(result.valid).toBe(true);
    });

    it('should fail validation on LOLBAS process name with single field restriction', async () => {
      // Temporarily mock getLoLBASProcesses to return powershell.exe
      jest.spyOn(service, 'getLoLBASProcesses').mockResolvedValue(['powershell.exe']);
      const result = await service.validateConditions({
        operator: 'equals',
        field: 'process_name',
        value: 'powershell.exe',
      });
      expect(result.valid).toBe(false);
      expect(result.errors.some(e => e.includes('requires at least 2 distinct condition fields'))).toBe(true);
    });

    it('should pass validation on LOLBAS process name with multiple fields', async () => {
      jest.spyOn(service, 'getLoLBASProcesses').mockResolvedValue(['powershell.exe']);
      const result = await service.validateConditions({
        operator: 'and',
        conditions: [
          { operator: 'equals', field: 'process_name', value: 'powershell.exe' },
          { operator: 'equals', field: 'command_line', value: '-NoProfile -NonInteractive' },
        ],
      });
      expect(result.valid).toBe(true);
    });

    it('should return warnings on weak identity (no hash, path, or command_line)', async () => {
      const result = await service.validateConditions({
        operator: 'equals',
        field: 'process_name',
        value: 'clean_app.exe',
      });
      expect(result.valid).toBe(true);
      expect(result.warnings.some(w => w.includes('identity is weak'))).toBe(true);
    });
  });

  describe('generateFromAlert', () => {
    it('should generate hash-based condition when hash is available', async () => {
      mockRepository.manager.query.mockResolvedValue([
        {
          title: 'Suspicious Execution',
          severity: 'high',
          context: {
            process_name: 'malware.exe',
            process_hash: '1234567890abcdef1234567890abcdef1234567890abcdef1234567890abcdef',
          },
        },
      ]);

      const draft = await service.generateFromAlert(1, 10);
      expect(draft.clientId).toBe(10);
      expect(draft.conditions).toEqual({
        operator: 'equals',
        field: 'process_hash',
        value: '1234567890abcdef1234567890abcdef1234567890abcdef1234567890abcdef',
      });
    });

    it('should generate path and command-line condition when hash is missing', async () => {
      mockRepository.manager.query.mockResolvedValue([
        {
          title: 'Suspicious Execution',
          severity: 'high',
          context: {
            process_path: 'C:\\Windows\\System32\\cmd.exe',
            command_line: 'cmd.exe /c echo hello',
          },
        },
      ]);

      const draft = await service.generateFromAlert(1, 10);
      expect(draft.conditions).toEqual({
        operator: 'and',
        conditions: [
          { operator: 'equals', field: 'process_path', value: 'C:\\Windows\\System32\\cmd.exe' },
          { operator: 'wildcard', field: 'command_line', value: 'cmd.exe /c echo hello' },
        ],
      });
    });

    it('should throw NotFoundException if alert does not exist', async () => {
      mockRepository.manager.query.mockResolvedValue([]);
      await expect(service.generateFromAlert(999, 10)).rejects.toThrow(NotFoundException);
    });
  });

  describe('getDraftImpact', () => {
    it('should calculate draft impact for valid conditions', async () => {
      const validConditions = {
        operator: 'equals',
        field: 'process_hash',
        value: '1234567890abcdef1234567890abcdef1234567890abcdef1234567890abcdef',
      };

      mockRepository.manager.query
        .mockResolvedValueOnce([{ count: '10' }]) // telemetry count
        .mockResolvedValueOnce([{ count: '2' }])  // alert count
        .mockResolvedValueOnce([{ process: 'app.exe' }]) // top processes
        .mockResolvedValueOnce([{ hostname: 'sensor1' }]); // top sensors

      const result = await service.getDraftImpact(validConditions, 10);
      expect(result).toHaveProperty('matched_events_7d', 10);
      expect(result).toHaveProperty('matched_alerts_7d', 2);
      expect(result).toHaveProperty('top_processes');
      expect(result).toHaveProperty('top_sensors');
    });

    it('should throw BadRequestException if draft conditions are invalid', async () => {
      const invalidConditions = {
        operator: 'equals',
        field: 'process_name',
        value: '*',
      };

      await expect(service.getDraftImpact(invalidConditions, 10)).rejects.toThrow(BadRequestException);
    });
  });

  describe('CRUD Operations & Pagination', () => {
    it('should create an exclusion rule', async () => {
      const dto = {
        name: 'Test Rule',
        conditions: { operator: 'equals', field: 'process_name', value: 'test.exe' },
      };
      mockRepository.create.mockReturnValue(dto);
      mockRepository.save.mockResolvedValue({ id: 1, ...dto });

      const result = await service.create(dto, 99);
      expect(result).toHaveProperty('id', 1);
      expect(result.name).toBe('Test Rule');
    });

    it('should find list of global rules with pagination', async () => {
      mockRepository.findAndCount.mockResolvedValue([
        [{ id: 1, name: 'Global Rule', clientId: null }],
        1
      ]);
      mockRepository.manager.query.mockResolvedValue([{ id: 1, name: 'Client A' }]);

      const result = await service.listGlobal(1, 10);
      expect(result.total).toBe(1);
      expect(result.data[0].clientName).toBe('Global');
    });

    it('should throw BadRequestException if conditions are empty', async () => {
      await expect(service.create({ name: 'Test', conditions: {} }, 99)).rejects.toThrow(BadRequestException);
    });

    it('should throw BadRequestException for single-field LOLBAS rule', async () => {
      jest.spyOn(service, 'getLoLBASProcesses').mockResolvedValue(['powershell.exe']);
      await expect(service.create({
        name: 'Test LOLBAS',
        conditions: { operator: 'equals', field: 'process_name', value: 'powershell.exe' }
      }, 99)).rejects.toThrow(BadRequestException);
    });

    it('should find one exclusion by ID', async () => {
      const exclusion = { id: 1, name: 'Rule 1', clientId: 99 };
      mockRepository.findOne.mockResolvedValue(exclusion);
      const result = await service.findOne(1);
      expect(result).toEqual(exclusion);
    });

    it('should throw NotFoundException for missing ID', async () => {
      mockRepository.findOne.mockResolvedValue(null);
      await expect(service.findOne(999)).rejects.toThrow(NotFoundException);
    });

    it('should update and disable rule', async () => {
      const exclusion = { id: 1, name: 'Rule 1', isEnabled: true, clientId: 99 };
      mockRepository.findOne.mockResolvedValue(exclusion);
      mockRepository.save.mockImplementation(x => Promise.resolve(x));
      const result = await service.update(1, { isEnabled: false }, 99, false);
      expect(result.isEnabled).toBe(false);
    });

    it('should remove rule', async () => {
      const exclusion = { id: 1, name: 'Rule 1', clientId: 99 };
      mockRepository.findOne.mockResolvedValue(exclusion);
      mockRepository.remove.mockResolvedValue(exclusion);
      await expect(service.remove(1, 99, false)).resolves.not.toThrow();
    });

    it('should set shadowUntil 1 day in the future for manual rule', async () => {
      const dto = {
        name: 'Manual Rule',
        conditions: { operator: 'equals', field: 'process_name', value: 'manual.exe' },
        source: 'manual',
      };
      mockRepository.create.mockImplementation(x => x);
      mockRepository.save.mockImplementation(x => Promise.resolve({ id: 1, ...x }));
      const result = await service.create(dto, 99);
      expect(result.source).toBe('manual');
      expect(result.shadowUntil).toBeDefined();
      const shadowDate = new Date(result.shadowUntil);
      const diffMs = shadowDate.getTime() - Date.now();
      expect(diffMs).toBeGreaterThan(23 * 3600 * 1000); // approx 24h
      expect(diffMs).toBeLessThan(25 * 3600 * 1000);
    });
  });
});
