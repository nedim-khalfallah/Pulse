import { ForbiddenException, ExecutionContext } from '@nestjs/common';
import { DashboardReadOnlyGuard } from './dashboard-read-only.guard';
import { DataSource } from 'typeorm';

describe('DashboardReadOnlyGuard', () => {
    let guard: DashboardReadOnlyGuard;
    let mockDataSource: jest.Mocked<DataSource>;
    let mockQuery: jest.Mock;

    beforeEach(() => {
        mockQuery = jest.fn();
        mockDataSource = {
            query: mockQuery,
        } as unknown as jest.Mocked<DataSource>;
        guard = new DashboardReadOnlyGuard(mockDataSource);
    });

    const createMockContext = (method: string, user: any): ExecutionContext => {
        const req = {
            method,
            user,
        };
        return {
            switchToHttp: () => ({
                getRequest: () => req,
            }),
        } as unknown as ExecutionContext;
    };

    it('should return true if no user is present', async () => {
        const context = createMockContext('POST', null);
        const result = await guard.canActivate(context);
        expect(result).toBe(true);
    });

    it('should return true if user has no clientId', async () => {
        const context = createMockContext('POST', { name: 'admin' });
        const result = await guard.canActivate(context);
        expect(result).toBe(true);
    });

    it('should return true for GET, HEAD, OPTIONS methods', async () => {
        const contextGet = createMockContext('GET', { clientId: 123 });
        const contextHead = createMockContext('HEAD', { clientId: 123 });
        const contextOptions = createMockContext('OPTIONS', { clientId: 123 });

        expect(await guard.canActivate(contextGet)).toBe(true);
        expect(await guard.canActivate(contextHead)).toBe(true);
        expect(await guard.canActivate(contextOptions)).toBe(true);
    });

    it('should return true if the user is a super_admin', async () => {
        const context = createMockContext('POST', {
            clientId: 123,
            roles: ['super_admin'],
        });
        const result = await guard.canActivate(context);
        expect(result).toBe(true);
    });

    it('should return true if client dashboard_read_only is false in DB', async () => {
        mockQuery.mockResolvedValue([{ dashboard_read_only: false }]);
        const context = createMockContext('POST', {
            clientId: 123,
            roles: ['admin'],
        });
        const result = await guard.canActivate(context);
        expect(result).toBe(true);
        expect(mockQuery).toHaveBeenCalledWith(
            expect.any(String),
            ['123']
        );
    });

    it('should throw ForbiddenException if client dashboard_read_only is true in DB', async () => {
        mockQuery.mockResolvedValue([{ dashboard_read_only: true }]);
        const context = createMockContext('POST', {
            clientId: 123,
            roles: ['admin'],
        });

        await expect(guard.canActivate(context)).rejects.toThrow(ForbiddenException);
    });
});
