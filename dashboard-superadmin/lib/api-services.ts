/**
 * Super Admin API Services
 * Service layer for super admin backend endpoints
 */

import apiClient from './api-client';

/**
 * Authentication Service
 */
export const authService = {
    async login(email: string, password: string) {
        const response = await apiClient.post('/auth/login', { email, password });
        return response.data;
    },

    async getProfile() {
        const response = await apiClient.get('/auth/profile');
        return response.data;
    },

    async updateProfile(data: { fullName: string; email: string }) {
        const response = await apiClient.patch('/auth/profile', data);
        return response.data;
    },

    async changePassword(currentPassword: string, newPassword: string) {
        const response = await apiClient.post('/auth/change-password', {
            currentPassword,
            newPassword,
        });
        return response.data;
    },
};

/**
 * Users Management Service (Super Admin)
 */
export const usersService = {
    async getAll(filters?: { clientId?: string; role?: string; isActive?: boolean }) {
        const response = await apiClient.get('/superadmin/users', { params: filters });
        return response.data;
    },

    async getOne(id: number) {
        const response = await apiClient.get(`/superadmin/users/${id}`);
        return response.data;
    },

    async create(data: { clientId: string; email: string; fullName: string; password?: string }) {
        const response = await apiClient.post('/superadmin/users', data);
        return response.data;
    },

    async update(id: number, data: { email?: string; fullName?: string }) {
        const response = await apiClient.patch(`/superadmin/users/${id}`, data);
        return response.data;
    },

    async delete(id: number) {
        const response = await apiClient.delete(`/superadmin/users/${id}`);
        return response.data;
    },

    async resetPassword(id: number, newPassword: string) {
        const response = await apiClient.post(`/superadmin/users/${id}/reset-password`, { newPassword });
        return response.data;
    },

    async activate(id: number) {
        const response = await apiClient.put(`/superadmin/users/${id}/activate`);
        return response.data;
    },

    async deactivate(id: number) {
        const response = await apiClient.put(`/superadmin/users/${id}/deactivate`);
        return response.data;
    },
};

/**
 * Sensors Management Service (Super Admin)
 */
export const sensorsService = {
    async getAll(filters?: { clientId?: string; status?: string; type?: string }) {
        const response = await apiClient.get('/superadmin/sensors', { params: filters });
        return response.data;
    },

    async getOne(id: number) {
        const response = await apiClient.get(`/superadmin/sensors/${id}`);
        return response.data;
    },

    async register(data: any) {
        const response = await apiClient.post('/superadmin/sensors', data);
        return response.data;
    },

    async enable(id: number) {
        const response = await apiClient.put(`/superadmin/sensors/${id}/enable`);
        return response.data;
    },

    async disable(id: number) {
        const response = await apiClient.put(`/superadmin/sensors/${id}/disable`);
        return response.data;
    },

    async delete(id: number) {
        const response = await apiClient.delete(`/superadmin/sensors/${id}`);
        return response.data;
    },

    async getLogs(id: number, limit?: number) {
        const response = await apiClient.get(`/superadmin/sensors/${id}/logs`, { params: { limit } });
        return response.data;
    },

    async getOverviewStats() {
        const response = await apiClient.get('/superadmin/sensors/stats/overview');
        return response.data;
    },
};

/**
 * Clients Service
 */
export const clientsService = {
    async getAll() {
        const response = await apiClient.get('/clients');
        return response.data;
    },

    async getOne(id: string) {
        const response = await apiClient.get(`/clients/${id}`);
        return response.data;
    },

    async create(data: any) {
        const response = await apiClient.post('/clients', data);
        return response.data;
    },

    async update(id: string, data: any) {
        const response = await apiClient.patch(`/clients/${id}`, data);
        return response.data;
    },
};

/**
 * Alerts Service (Super Admin)
 */
export const alertsService = {
    async getAll(filters?: { clientId?: string; severity?: string; status?: string; limit?: number }) {
        const response = await apiClient.get('/superadmin/alerts', { params: filters });
        return response.data;
    },

    async getStats() {
        const response = await apiClient.get('/superadmin/alerts/stats');
        return response.data;
    },
};

/**
 * Logs Service (Super Admin)
 */
export const logsService = {
    async getAll(filters?: { clientId?: string; eventType?: string; limit?: number }) {
        const response = await apiClient.get('/superadmin/logs', { params: filters });
        return response.data;
    },

    async getStats() {
        const response = await apiClient.get('/superadmin/logs/stats');
        return response.data;
    },
};

/**
 * Finance Service (Super Admin)
 */
export const financeService = {
    async getStats() {
        const response = await apiClient.get('/superadmin/finance/stats');
        return response.data;
    },
};
