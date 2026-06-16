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

    async create(data: { clientId: string; email: string; fullName: string; password?: string; roleId?: string; mustChangePassword?: boolean }) {
        const response = await apiClient.post('/superadmin/users', data);
        return response.data;
    },

    async update(id: number, data: { email?: string; fullName?: string; clientId?: string; roleId?: string; mustChangePassword?: boolean }) {
        const response = await apiClient.patch(`/superadmin/users/${id}`, data);
        return response.data;
    },

    async delete(id: number) {
        const response = await apiClient.delete(`/superadmin/users/${id}`);
        return response.data;
    },

    async resetPassword(id: number, newPassword: string, mustChangePassword?: boolean) {
        const response = await apiClient.post(`/superadmin/users/${id}/reset-password`, { newPassword, mustChangePassword });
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

    /**
     * Get VPS agent binary compilation status
     */
    async getVpsStatus(): Promise<any> {
        const response = await apiClient.get('/agents/vps-status');
        return response.data;
    },

    /**
     * Publish new compiled agent version from VPS
     */
    async publishVpsUpdate(version: string, releaseNotes?: string, isMandatory?: boolean): Promise<any> {
        const response = await apiClient.post('/agents/publish-vps-update', { version, releaseNotes, isMandatory });
        return response.data;
    },

    /**
     * Tell the Pulse agent on this sensor to update on its next poll
     */
    async triggerUpdate(id: string | number): Promise<{ status: string; message: string }> {
        const response = await apiClient.post<{ status: string; message: string }>(
            `/sensors/${id}/trigger-update`,
        );
        return response.data;
    },
};

/**
 * Clients Service
 */
export const clientsService = {
    async getAll(filters?: { isActive?: string; plan?: string; search?: string }) {
        const response = await apiClient.get('/superadmin/clients', { params: filters });
        return response.data;
    },

    async getOne(id: string) {
        const response = await apiClient.get(`/superadmin/clients/${id}`);
        return response.data;
    },

    async create(data: any) {
        const response = await apiClient.post('/superadmin/clients', data);
        return response.data;
    },

    async update(id: string, data: any) {
        const response = await apiClient.patch(`/superadmin/clients/${id}`, data);
        return response.data;
    },

    async delete(id: string) {
        await apiClient.delete(`/superadmin/clients/${id}`);
    },

    async activate(id: string) {
        const response = await apiClient.put(`/superadmin/clients/${id}/activate`);
        return response.data;
    },

    async deactivate(id: string, reason?: 'cancelled' | 'payment_failed' | 'manual') {
        const response = await apiClient.put(`/superadmin/clients/${id}/deactivate`, { reason });
        return response.data;
    },

    async generateApiKey(id: string) {
        const response = await apiClient.post(`/superadmin/clients/${id}/generate-api-key`);
        return response.data;
    },

    async regenerateApiKey(id: string) {
        const response = await apiClient.post(`/superadmin/clients/${id}/regenerate-api-key`);
        return response.data;
    },

    async sendCredentials(id: string, recipientEmail: string) {
        const response = await apiClient.post(`/superadmin/clients/${id}/send-credentials`, { recipientEmail });
        return response.data;
    },

    async getResolvedFeatures(id: string) {
        const response = await apiClient.get(`/superadmin/clients/${id}/resolved-features`);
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

    async bulkUpdate(alertIds: number[], updates: any) {
        const response = await apiClient.patch('/superadmin/alerts/bulk', {
            alertIds,
            updates
        });
        return response.data;
    },

    async update(id: number, updates: any) {
        const response = await apiClient.patch(`/superadmin/alerts/${id}`, updates);
        return response.data;
    },

    async delete(id: number) {
        await apiClient.delete(`/superadmin/alerts/${id}`);
    },
};

/**
 * Logs Service (Super Admin)
 */
export const logsService = {
    async getAll(filters?: { clientId?: string; eventType?: string; limit?: number; startDate?: string; endDate?: string }) {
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

    async getPlans() {
        const response = await apiClient.get('/superadmin/finance/plans');
        return response.data;
    },

    async getPlan(id: number) {
        const response = await apiClient.get(`/superadmin/finance/plans/${id}`);
        return response.data;
    },

    async createPlan(data: any) {
        const response = await apiClient.post('/superadmin/finance/plans', data);
        return response.data;
    },

    async updatePlan(id: number, data: any) {
        const response = await apiClient.patch(`/superadmin/finance/plans/${id}`, data);
        return response.data;
    },

    async deletePlan(id: number) {
        const response = await apiClient.delete(`/superadmin/finance/plans/${id}`);
        return response.data;
    },

    async getAddons() {
        const response = await apiClient.get('/superadmin/finance/addons');
        return response.data;
    },

    async getAddon(id: number) {
        const response = await apiClient.get(`/superadmin/finance/addons/${id}`);
        return response.data;
    },

    async createAddon(data: any) {
        const response = await apiClient.post('/superadmin/finance/addons', data);
        return response.data;
    },

    async updateAddon(id: number, data: any) {
        const response = await apiClient.patch(`/superadmin/finance/addons/${id}`, data);
        return response.data;
    },

    async deleteAddon(id: number) {
        const response = await apiClient.delete(`/superadmin/finance/addons/${id}`);
        return response.data;
    },

    async getInvoices() {
        const response = await apiClient.get('/superadmin/finance/invoices');
        return response.data;
    },
};

/**
 * Global Configuration Service (Super Admin)
 */
export const configService = {
    async getConfig() {
        const response = await apiClient.get('/superadmin/config');
        return response.data;
    },

    async updateConfig(data: any) {
        const response = await apiClient.put('/superadmin/config', data);
        return response.data;
    },

    async getDefaults() {
        const response = await apiClient.get('/superadmin/config/defaults');
        return response.data;
    },
};

/**
 * Signatures Service (Detection Rules)
 */
export const signaturesService = {
    async getAll(filters?: { category?: string; severity?: string; isEnabled?: boolean; search?: string }) {
        const response = await apiClient.get('/signatures', { params: filters });
        return response.data;
    },

    async getOne(id: number) {
        const response = await apiClient.get(`/signatures/${id}`);
        return response.data;
    },

    async create(data: any) {
        const response = await apiClient.post('/signatures', data);
        return response.data;
    },

    async update(id: number, data: any) {
        const response = await apiClient.put(`/signatures/${id}`, data);
        return response.data;
    },

    async delete(id: number) {
        const response = await apiClient.delete(`/signatures/${id}`);
        return response.data;
    },

    async enable(id: number) {
        const response = await apiClient.put(`/signatures/${id}/enable`);
        return response.data;
    },

    async disable(id: number) {
        const response = await apiClient.put(`/signatures/${id}/disable`);
        return response.data;
    },

    async getStats() {
        const response = await apiClient.get('/signatures/stats');
        return response.data;
    },

    async getPending() {
        const response = await apiClient.get('/signatures/pending');
        return response.data;
    },

    async approve(id: number) {
        const response = await apiClient.put(`/signatures/${id}/approve`, {});
        return response.data;
    },

    async reject(id: number) {
        const response = await apiClient.put(`/signatures/${id}/reject`, {});
        return response.data;
    },
};

/**
 * Health Monitoring Service (Super Admin)
 */
export const healthService = {
    async getHealth() {
        const response = await apiClient.get('/superadmin/health');
        return response.data;
    },

    async getHealthHistory(hours: number = 24) {
        const response = await apiClient.get('/superadmin/health/history', { params: { hours } });
        return response.data;
    },
};

/**
 * Integrations Service (Super Admin)
 */
export const integrationsService = {
    async getAll() {
        const response = await apiClient.get('/superadmin/integrations');
        return response.data;
    },

    async getById(id: number) {
        const response = await apiClient.get(`/superadmin/integrations/${id}`);
        return response.data;
    },

    async create(data: any) {
        const response = await apiClient.post('/superadmin/integrations', data);
        return response.data;
    },

    async update(id: number, data: any) {
        const response = await apiClient.patch(`/superadmin/integrations/${id}`, data);
        return response.data;
    },

    async delete(id: number) {
        await apiClient.delete(`/superadmin/integrations/${id}`);
    },

    async test(id: number, payload?: any) {
        const response = await apiClient.post(`/superadmin/integrations/${id}/test`, { testPayload: payload });
        return response.data;
    },

    async getDeliveries(id: number, limit?: number) {
        const response = await apiClient.get(`/superadmin/integrations/${id}/deliveries`, { params: { limit } });
        return response.data;
    }
};

/**
 * Reports Service (Super Admin)
 */
export const reportsService = {
    async create(data: any) {
        const response = await apiClient.post('/superadmin/reports', data);
        return response.data;
    },

    async getAll(filters?: any) {
        const response = await apiClient.get('/superadmin/reports', { params: filters });
        return response.data;
    },

    async getById(id: number) {
        const response = await apiClient.get(`/superadmin/reports/${id}`);
        return response.data;
    },

    async download(id: number, fileName: string) {
        const response = await apiClient.get(`/superadmin/reports/${id}/download`, {
            responseType: 'blob',
        });

        // Create download link
        const url = window.URL.createObjectURL(new Blob([response.data]));
        const link = document.createElement('a');
        link.href = url;
        link.setAttribute('download', fileName);
        document.body.appendChild(link);
        link.click();
        link.remove();
        window.URL.revokeObjectURL(url);
    },

    async delete(id: number) {
        await apiClient.delete(`/superadmin/reports/${id}`);
    }
};

/**
 * ML Models Service (Super Admin)
 * Reads from the shared /ml endpoints exposed by the backend.
 */
export const mlService = {
    /** Get metadata for both deployed ML pipelines */
    async getModelStatus(): Promise<any[]> {
        try {
            const response = await apiClient.get('/ml/models');
            return Array.isArray(response.data) ? response.data : [];
        } catch { return []; }
    },

    /** Global ML class distribution across ALL clients (superadmin-scoped endpoint) */
    async getGlobalMlClassDistribution(): Promise<Record<string, number>> {
        try {
            const response = await apiClient.get('/superadmin/alerts/stats/ml-classes');
            return response.data || {};
        } catch { return {}; }
    },

    /** Global detection source breakdown across ALL clients (superadmin-scoped endpoint) */
    async getGlobalDetectionSourceStats(): Promise<{ rule: number; ml: number; hybrid: number; total: number }> {
        try {
            const response = await apiClient.get('/superadmin/alerts/stats/detection-source');
            return response.data || { rule: 0, ml: 0, hybrid: 0, total: 0 };
        } catch { return { rule: 0, ml: 0, hybrid: 0, total: 0 }; }
    },
};

// ============================================
// Exclusions Service (Super Admin)
// ============================================

export const exclusionsService = {
    /**
     * List all global exclusions (including NSRL/VT and promotions)
     */
    async listGlobal(page?: number, limit?: number): Promise<{ data: any[], total: number, page: number, limit: number }> {
        const response = await apiClient.get('/exclusions/global/list', { params: { page, limit } });
        return response.data;
    },

    /**
     * Get auto-enricher stats
     */
    async getEnricherStats(): Promise<{
        queue_depth: number;
        circl_hits_today: number;
        vt_pending_count: number;
        revalidations_due_this_week: number;
        last_enrichment_at: string;
        auto_enriched_enabled: boolean;
    }> {
        const response = await apiClient.get('/exclusions/superadmin/enricher/stats');
        return response.data;
    },

    /**
     * Create a new global exclusion
     */
    async createGlobal(data: {
        name: string;
        description?: string;
        conditions: any;
        ruleId?: string | null;
        mlClass?: string | null;
        source?: string;
    }): Promise<any> {
        const response = await apiClient.post('/exclusions/global/create', data);
        return response.data;
    },

    /**
     * Toggle the auto-enriched kill switch
     */
    async toggleKillSwitch(enabled: boolean, reason: string): Promise<any> {
        const response = await apiClient.post('/exclusions/global/kill-switch', { enabled, reason });
        return response.data;
    },

    /**
     * Update a global exclusion (enable/disable, description, name)
     */
    async updateExclusion(id: number | string, data: {
        name?: string;
        description?: string;
        conditions?: any;
        isEnabled?: boolean;
        reviewNotes?: string;
    }): Promise<any> {
        const response = await apiClient.patch(`/exclusions/${id}`, data);
        return response.data;
    },

    /**
     * Delete a global exclusion
     */
    async deleteExclusion(id: number | string): Promise<void> {
        await apiClient.delete(`/exclusions/${id}`);
    },

    /**
     * Approve a VirusTotal auto-enrichment candidate
     */
    async approveVtPending(id: number | string): Promise<any> {
        const response = await apiClient.post(`/exclusions/${id}/approve-vt`);
        return response.data;
    },

    /**
     * Reject a VirusTotal auto-enrichment candidate
     */
    async rejectVtPending(id: number | string, reason: string): Promise<any> {
        const response = await apiClient.post(`/exclusions/${id}/reject-vt`, { reason });
        return response.data;
    },

    /**
     * Approve a cross-client promotion candidate
     */
    async approvePromotion(id: number | string): Promise<any> {
        const response = await apiClient.post(`/exclusions/${id}/approve-promotion`);
        return response.data;
    },

    /**
     * Reject a cross-client promotion candidate
     */
    async rejectPromotion(id: number | string, reason: string): Promise<any> {
        const response = await apiClient.post(`/exclusions/${id}/reject-promotion`, { reason });
        return response.data;
    },

    /**
     * Get suppressed events for an exclusion (auditing)
     */
    async getSuppressedEvents(id: number | string): Promise<any[]> {
        const response = await apiClient.get(`/exclusions/${id}/suppressed-events`);
        return response.data;
    },

    /**
     * Get trusted publishers registry
     */
    async getTrustedPublishers(): Promise<string[]> {
        const response = await apiClient.get('/exclusions/config/trusted-publishers');
        return response.data;
    },

    /**
     * Update trusted publishers registry
     */
    async updateTrustedPublishers(publishers: string[]): Promise<any> {
        const response = await apiClient.put('/exclusions/config/trusted-publishers', { publishers });
        return response.data;
    },

    /**
     * Get LoLBAS processes registry
     */
    async getLoLBASProcesses(): Promise<string[]> {
        const response = await apiClient.get('/exclusions/config/lolbas-processes');
        return response.data;
    },

    /**
     * Update LoLBAS processes registry
     */
    async updateLoLBASProcesses(processes: string[]): Promise<any> {
        const response = await apiClient.put('/exclusions/config/lolbas-processes', { processes });
        return response.data;
    },

    /**
     * Export exclusions list as CSV
     */
    async exportAuditLog(): Promise<Blob> {
        const response = await apiClient.get('/exclusions/audit/export', {
            responseType: 'blob',
        });
        return response.data;
    },
};

