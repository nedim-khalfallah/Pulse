/**
 * VetraGuard API Services
 * Service layer for backend API communication
 */

import apiClient from './api-client';
import {
    LoginRequest,
    LoginResponse,
    ApiAlert,
    AlertsResponse,
    SeverityCountsResponse,
    StateCountsResponse,
    ApiSensor,
    SensorsResponse,
    SensorStatusCountsResponse,
    SensorWithMetadata,
    TelemetryEventsResponse,
    DashboardLayoutResponse,
    adaptAlert,
    adaptSensor,
    adaptUser,
} from './api-types';
import { Alert, Sensor, User } from './types';

// ============================================
// Authentication Service
// ============================================

export const authService = {
    /**
     * Login with email and password
     */
    async login(email: string, password: string): Promise<LoginResponse> {
        const response = await apiClient.post<LoginResponse>('/auth/login', {
            email,
            password,
        });
        return response.data;
    },

    /**
     * Get current user profile
     */
    async getProfile(): Promise<{ userId: string; email: string; fullName: string }> {
        const response = await apiClient.get('/auth/profile');
        return response.data;
    },

    /**
     * Update user profile (name, email)
     */
    async updateProfile(data: { fullName?: string; email?: string }): Promise<any> {
        const response = await apiClient.patch('/auth/profile', data);
        return response.data;
    },

    /**
     * Change password
     */
    async changePassword(currentPassword: string, newPassword: string): Promise<any> {
        const response = await apiClient.post('/auth/change-password', {
            currentPassword,
            newPassword,
        });
        return response.data;
    },

    /**
     * Request a password reset email
     */
    async forgotPassword(email: string): Promise<{ message: string; resetUrl?: string }> {
        const response = await apiClient.post('/auth/forgot-password', { email });
        return response.data;
    },

    /**
     * Reset password using token from email
     */
    async resetPassword(email: string, token: string, newPassword: string): Promise<{ message: string }> {
        const response = await apiClient.post('/auth/reset-password', { email, token, newPassword });
        return response.data;
    },
};

// ============================================
// Alerts Service
// ============================================

export const alertsService = {
    /**
     * Get all alerts with optional filters
     */
    async getAlerts(params?: {
        severity?: string;
        state?: string;
        sensorId?: string;
        page?: number;
        pageSize?: number;
        limit?: number;
        sortBy?: string;
        sortOrder?: 'ASC' | 'DESC';
        search?: string;
        startDate?: string;
        endDate?: string;
    }): Promise<{ alerts: Alert[]; total: number }> {
        const backendParams: any = { ...params };
        if (params?.pageSize && !params.limit) {
            backendParams.limit = params.pageSize;
        }
        if (params?.state) {
            const stateMap: Record<string, string> = {
                'in_progress': 'investigating',
                'dismissed': 'false_positive'
            };
            backendParams.state = stateMap[params.state] || params.state;
        }
        if (params?.sortBy) {
            const sortByMap: Record<string, string> = {
                'timestamp': 'detectedAt',
                'ruleName': 'title',
                'status': 'currentState'
            };
            backendParams.sortBy = sortByMap[params.sortBy] || params.sortBy;
        }

        const response = await apiClient.get<any>('/alerts', { params: backendParams });

        // Defensive mapping for { alerts: ApiAlert[], total: number } vs ApiAlert[]
        if (response.data && typeof response.data === 'object' && Array.isArray(response.data.alerts)) {
            const apiAlerts = response.data.alerts as ApiAlert[];
            const total = typeof response.data.total === 'number' ? response.data.total : apiAlerts.length;
            return {
                alerts: apiAlerts.map(adaptAlert),
                total,
            };
        }

        const alerts = Array.isArray(response.data)
            ? (response.data as ApiAlert[]).map(adaptAlert)
            : [];

        return {
            alerts,
            total: alerts.length,
        };
    },

    /**
     * Get alert by ID
     */
    async getAlertById(id: string | number): Promise<Alert> {
        const response = await apiClient.get<ApiAlert>(`/alerts/${id}`);
        return adaptAlert(response.data);
    },

    /**
     * Get alert severity counts
     */
    async getSeverityCounts(): Promise<SeverityCountsResponse> {
        const response = await apiClient.get<SeverityCountsResponse>('/alerts/stats/severity');
        return response.data;
    },

    /**
     * Get alert state counts
     */
    async getStateCounts(): Promise<StateCountsResponse> {
        const response = await apiClient.get<any>('/alerts/stats/state');
        const data = response.data;
        return {
            new: data.new || 0,
            needs_review: data.needs_review || 0,
            acknowledged: data.acknowledged || 0,
            in_progress: data.investigating || 0, // Map backend 'investigating' to frontend 'in_progress'
            resolved: data.resolved || 0,
            dismissed: data.false_positive || 0, // Map backend 'false_positive' to frontend 'dismissed'
        };
    },

    /**
     * Update alert status
     */
    async updateAlertStatus(
        id: string | number,
        status: string,
        reason?: string,
        userId?: number
    ): Promise<Alert> {
        const response = await apiClient.patch<ApiAlert>(`/alerts/${id}/status`, {
            status,
            reason,
            userId,
        });
        return adaptAlert(response.data);
    },

    /**
     * Submit ML feedback
     */
    async submitMlFeedback(
        id: string | number,
        analystLabel: 'true_positive' | 'false_positive' | 'uncertain',
        notes?: string
    ): Promise<void> {
        await apiClient.post(`/alerts/${id}/feedback`, {
            analystLabel,
            notes,
        });
    },

    /**
     * Assign alert to user
     */
    async assignAlert(id: string | number, userId: number): Promise<Alert> {
        const response = await apiClient.patch<ApiAlert>(`/alerts/${id}/assign`, {
            userId,
        });
        return adaptAlert(response.data);
    },

    /**
     * Get alert state transitions
     */
    async getAlertTransitions(id: string | number): Promise<any[]> {
        const response = await apiClient.get(`/alerts/${id}/transitions`);
        return response.data;
    },

    /**
     * Delete an alert
     */
    async deleteAlert(id: string | number): Promise<void> {
        await apiClient.delete(`/alerts/${id}`);
    },

    /**
     * Bulk delete alerts
     */
    async bulkDelete(ids: (string | number)[]): Promise<void> {
        const numericIds = ids.map(id => typeof id === 'string' ? parseInt(id, 10) : id);
        await apiClient.post('/alerts/bulk-delete', { ids: numericIds });
    },
};

// ============================================
// Sensors Service
// ============================================

export const sensorsService = {
    /**
     * Get all sensors with optional status filter
     */
    async getSensors(status?: string): Promise<Sensor[]> {
        const params = status && status !== 'all' ? { status } : {};
        const response = await apiClient.get<ApiSensor[]>('/sensors', { params });

        const sensors = Array.isArray(response.data)
            ? response.data.map(adaptSensor)
            : [];

        return sensors;
    },

    /**
     * Generate provision token for onboarding wizard
     */
    async generateProvisionToken(): Promise<{ token: string; expiresAt: string }> {
        const response = await apiClient.post('/agents/provision-tokens/my-tenant');
        return response.data;
    },

    /**
     * Get agent binary update status
     */
    async getAgentUpdateStatus(agentId: string | number): Promise<any> {
        const response = await apiClient.get(`/agents/${agentId}/update-status`);
        return response.data;
    },

    /**
     * Get sensor by ID with metadata
     */
    async getSensorById(id: string | number): Promise<Sensor> {
        const response = await apiClient.get<SensorWithMetadata>(`/sensors/${id}`);
        return adaptSensor(response.data);
    },

    /**
     * Get sensor status counts
     */
    async getSensorStatusCounts(): Promise<SensorStatusCountsResponse> {
        const response = await apiClient.get('/sensors/status/counts');
        const data = response.data;
        // Map backend status names to frontend expected names
        return {
            online: data.active || 0,
            offline: data.inactive || 0,
            degraded: data.maintenance || 0,
            total: data.total || 0,
            maxSensors: data.maxSensors || 10,
        };
    },

    /**
     * Send sensor heartbeat
     */
    async sendHeartbeat(id: string | number): Promise<void> {
        await apiClient.post(`/sensors/${id}/heartbeat`);
    },

    /**
     * Enable a sensor
     */
    async enableSensor(id: string | number): Promise<any> {
        const response = await apiClient.put(`/sensors/${id}/enable`);
        return response.data;
    },

    /**
     * Disable a sensor
     */
    async disableSensor(id: string | number): Promise<any> {
        const response = await apiClient.put(`/sensors/${id}/disable`);
        return response.data;
    },

    /**
     * Delete a sensor (soft delete)
     */
    async deleteSensor(id: string | number): Promise<void> {
        await apiClient.delete(`/sensors/${id}`);
    },

    /**
     * Patch sensor fields (e.g. endpointProfile)
     */
    async patchSensor(id: string | number, dto: { endpointProfile?: string }): Promise<any> {
        const response = await apiClient.patch(`/sensors/${id}`, dto);
        return response.data;
    },

    /**
     * T4.3 — Tell the Pulse agent on this sensor to update on its next poll.
     * Calls POST /sensors/:id/trigger-update (implemented in Phase 0).
     */
    async triggerUpdate(id: string | number): Promise<{ status: string; message: string }> {
        const response = await apiClient.post<{ status: string; message: string }>(
            `/sensors/${id}/trigger-update`,
        );
        return response.data;
    },

    /**
     * Send control/EDR command to the Pulse Agent
     */
    async controlAgent(
        sensorId: string | number,
        command: 'isolate' | 'quarantine' | 'terminate_process',
        payload?: any
    ): Promise<{ status: string; message: string }> {
        const response = await apiClient.post<{ status: string; message: string }>(
            '/agents/control',
            {
                sensorId: typeof sensorId === 'string' ? parseInt(sensorId, 10) : sensorId,
                command,
                payload,
            }
        );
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
    async publishVpsUpdate(version: string): Promise<any> {
        const response = await apiClient.post('/agents/publish-vps-update', { version });
        return response.data;
    },

    /**
     * Send a control command to a specific sensor
     */
    async sendCommand(id: string | number, command: string, params?: any): Promise<{ status: string; message: string }> {
        const response = await apiClient.post<{ status: string; message: string }>(
            `/sensors/${id}/command`,
            { command, params }
        );
        return response.data;
    },

    /**
     * Get effective agent config
     */
    async getAgentConfig(agentId: string | number): Promise<any> {
        const response = await apiClient.get(`/agents/${agentId}/config`);
        return response.data;
    },

    /**
     * Update agent config overrides (Admin only)
     */
    async updateAgentConfig(agentId: string | number, overrides: any): Promise<any> {
        const response = await apiClient.patch(`/agents/${agentId}/config`, overrides);
        return response.data;
    },

    /**
     * Propose agent config changes (Analyst or Admin)
     */
    async proposeAgentConfig(agentId: string | number, proposed: any): Promise<any> {
        const response = await apiClient.post(`/agents/${agentId}/config/propose`, proposed);
        return response.data;
    },

    /**
     * Get proposed agent config changes
     */
    async getProposedAgentConfig(agentId: string | number): Promise<any> {
        const response = await apiClient.get(`/agents/${agentId}/config/proposed`);
        return response.data;
    },

    /**
     * Approve proposed agent config changes (Admin only)
     */
    async approveAgentConfig(agentId: string | number): Promise<any> {
        const response = await apiClient.post(`/agents/${agentId}/config/approve`);
        return response.data;
    },
};


// ============================================
// Telemetry Service
// ============================================

export const telemetryService = {
    /**
     * Get telemetry events
     */
    async getTelemetryEvents(params?: {
        sensorId?: number;
        limit?: number;
    }): Promise<any[]> {
        const response = await apiClient.get('/telemetry/events', { params });
        return Array.isArray(response.data) ? response.data : [];
    },
};

// ============================================
// Dashboard Service
// ============================================

export const dashboardService = {
    /**
     * Get user dashboard layouts
     */
    async getDashboardLayouts(userId: number): Promise<DashboardLayoutResponse[]> {
        const response = await apiClient.get<DashboardLayoutResponse[]>('/dashboard/layouts', {
            params: { userId },
        });
        return Array.isArray(response.data) ? response.data : [];
    },
};

// ============================================
// Dashboard Metrics (Aggregated)
// ============================================

export const metricsService = {
    /**
     * Get dashboard metrics aggregated from multiple endpoints
     */
    async getDashboardMetrics(): Promise<{
        totalAlerts24h: number;
        criticalAlerts: number;
        highAlerts: number;
        mediumAlerts: number;
        lowAlerts: number;
        activeSensors: number;
        totalSensors: number;
        eventsToday: number;
    }> {
        try {
            // Fetch severity counts and sensor status in parallel
            const [severityCounts, sensorCounts, sensors] = await Promise.all([
                alertsService.getSeverityCounts(),
                sensorsService.getSensorStatusCounts(),
                sensorsService.getSensors(),
            ]);

            const totalAlerts =
                (severityCounts.low || 0) +
                (severityCounts.medium || 0) +
                (severityCounts.high || 0) +
                (severityCounts.critical || 0);

            const totalSensors =
                (sensorCounts.online || 0) +
                (sensorCounts.offline || 0) +
                (sensorCounts.degraded || 0);

            return {
                totalAlerts24h: totalAlerts,
                criticalAlerts: severityCounts.critical || 0,
                highAlerts: severityCounts.high || 0,
                mediumAlerts: severityCounts.medium || 0,
                lowAlerts: severityCounts.low || 0,
                activeSensors: sensorCounts.online || 0,
                totalSensors: totalSensors,
                eventsToday: sensors.reduce((acc, sensor) => acc + (sensor.eventsToday || 0), 0),
            };
        } catch (error) {
            console.error('Failed to fetch dashboard metrics:', error);
            // Return default values on error
            return {
                totalAlerts24h: 0,
                criticalAlerts: 0,
                highAlerts: 0,
                mediumAlerts: 0,
                lowAlerts: 0,
                activeSensors: 0,
                totalSensors: 0,
                eventsToday: 0,
            };
        }
    },
};

// ============================================
// ML Service
// ============================================

export const mlService = {
    /**
     * Get ML threat class distribution (e.g. { PortScan: 5, DDoS: 2 })
     */
    async getMlClassDistribution(): Promise<Record<string, number>> {
        try {
            const response = await apiClient.get<Record<string, number>>('/alerts/stats/ml-classes');
            return response.data || {};
        } catch {
            return {};
        }
    },

    /**
     * Get detection source breakdown (rule / ml / hybrid)
     */
    async getDetectionSourceStats(): Promise<{ rule: number; ml: number; hybrid: number; total: number }> {
        try {
            const response = await apiClient.get('/alerts/stats/detection-source');
            return response.data || { rule: 0, ml: 0, hybrid: 0, total: 0 };
        } catch {
            return { rule: 0, ml: 0, hybrid: 0, total: 0 };
        }
    },

    /**
     * Get top ML threat classes by alert count
     */
    async getTopMlClasses(limit = 10): Promise<{ mlClass: string; count: number }[]> {
        try {
            const response = await apiClient.get('/alerts/stats/top-ml-classes', { params: { limit } });
            return Array.isArray(response.data) ? response.data : [];
        } catch {
            return [];
        }
    },

    /**
     * Get model metadata for all deployed pipelines
     */
    async getModelStatus(): Promise<any[]> {
        try {
            const response = await apiClient.get('/ml/models');
            return Array.isArray(response.data) ? response.data : [];
        } catch {
            return [];
        }
    },
};


export const logsService = {
    /**
     * Get system logs for authenticated user's client
     */
    async getSystemLogs(params?: {
        level?: string;
        component?: string;
        limit?: number;
        offset?: number;
    }): Promise<{ items: any[]; total: number }> {
        const response = await apiClient.get('/logs/system', { params });
        return response.data;
    },

    /**
     * Get audit logs for authenticated user's client
     */
    async getAuditLogs(params?: {
        action?: string;
        userId?: number;
        limit?: number;
        offset?: number;
    }): Promise<{ items: any[]; total: number }> {
        const response = await apiClient.get('/logs/audit', { params });
        return response.data;
    },
};

// ============================================
// Reports Service
// ============================================

export const reportsService = {
    /**
     * Export alerts to CSV
     */
    async exportAlerts(params?: {
        startDate?: string;
        endDate?: string;
        severity?: string;
        status?: string;
    }): Promise<Blob> {
        const response = await apiClient.post('/reports/alerts', {
            format: 'csv',
            ...params,
        }, {
            responseType: 'blob',
        });
        return response.data;
    },

    /**
     * Export sensors to CSV
     */
    async exportSensors(params?: {
        status?: string;
    }): Promise<Blob> {
        const response = await apiClient.post('/reports/sensors', {
            format: 'csv',
            ...params,
        }, {
            responseType: 'blob',
        });
        return response.data;
    },

    /**
     * Get statistics summary
     */
    async getStatistics(): Promise<any> {
        const response = await apiClient.get('/reports/statistics');
        return response.data;
    },

    /**
     * Get security summary
     */
    async getSecuritySummary(params?: { startDate?: string; endDate?: string }): Promise<any> {
        const response = await apiClient.get('/reports/security-summary', { params });
        return response.data;
    },

    /**
     * Get posture compliance
     */
    async getPostureCompliance(): Promise<any> {
        const response = await apiClient.get('/reports/posture-compliance');
        return response.data;
    },

    /**
     * Get audit trail
     */
    async getAuditTrail(): Promise<any> {
        const response = await apiClient.get('/reports/audit-trail');
        return response.data;
    },

    /**
     * Get incident report
     */
    async getIncidentReport(alertId: number | string): Promise<any> {
        const response = await apiClient.get(`/reports/incident/${alertId}`);
        return response.data;
    },

    /**
     * Get all system wide reports (SuperAdmin)
     */
    async getSystemReports(params?: any): Promise<any[]> {
        const response = await apiClient.get('/superadmin/reports', { params });
        return response.data;
    },

    /**
     * Create/generate a new system wide report (SuperAdmin)
     */
    async createSystemReport(data: { name: string; type: string; format: string; parameters?: any }): Promise<any> {
        const response = await apiClient.post('/superadmin/reports', data);
        return response.data;
    },

    /**
     * Delete a system wide report (SuperAdmin)
     */
    async deleteSystemReport(id: number | string): Promise<any> {
        const response = await apiClient.delete(`/superadmin/reports/${id}`);
        return response.data;
    },
};

// ============================================
// Health Service
// ============================================

export const healthService = {
    /**
     * Get basic health status
     */
    async getHealth(): Promise<{
        status: string;
        timestamp: string;
        uptime: number;
    }> {
        const response = await apiClient.get('/health');
        return response.data;
    },

    /**
     * Get detailed system health
     */
    async getDetailedHealth(): Promise<any> {
        const response = await apiClient.get('/health/detailed');
        return response.data;
    },

    /**
     * Get client security health score and pillars
     */
    async getSecurityHealthScore(): Promise<any> {
        const response = await apiClient.get('/health/score');
        return response.data;
    },
};

// ============================================
// Users Service
// ============================================

export const usersService = {
    /**
     * Get all users for the authenticated client
     */
    async getUsers(): Promise<User[]> {
        const response = await apiClient.get('/users');
        const users = response.data;
        return Array.isArray(users) ? users.map(adaptUser) : [];
    },

    /**
     * Create a new user
     */
    async createUser(data: {
        email: string;
        password: string;
        fullName?: string;
        role?: string;
    }): Promise<User> {
        const response = await apiClient.post('/users', data);
        return adaptUser(response.data);
    },

    /**
     * Update a user
     */
    async updateUser(id: string, data: {
        fullName?: string;
        role?: string;
        email?: string;
    }): Promise<User> {
        const response = await apiClient.patch(`/users/${id}`, data);
        return adaptUser(response.data);
    },

    /**
     * Delete (soft-delete) a user
     */
    async deleteUser(id: string): Promise<void> {
        await apiClient.delete(`/users/${id}`);
    },
};

// ============================================
// Subscription / Client Service
// ============================================

export const subscriptionService = {
    /**
     * Get dynamic subscription and plan details for the logged-in user's client organization
     */
    async getClientSubscription(clientId: string | number): Promise<any> {
        const response = await apiClient.get(`/clients/${clientId}`);
        return response.data;
    },

    /**
     * Update client settings (expected countries)
     */
    async updateClientSettings(clientId: string | number, settings: { expectedCountries?: string[] }): Promise<any> {
        const response = await apiClient.patch(`/clients/${clientId}/settings`, settings);
        return response.data;
    },
};

// ============================================
// Exclusions Service
// ============================================

export const exclusionsService = {
    /**
     * Get all exclusions for the client (including global rules)
     */
    async getExclusions(): Promise<any[]> {
        const response = await apiClient.get('/exclusions');
        return Array.isArray(response.data) ? response.data : [];
    },

    /**
     * Create a client exclusion
     */
    async createExclusion(data: {
        name: string;
        description?: string;
        conditions: any;
        sensorId?: number | null;
        ruleId?: string | null;
        mlClass?: string | null;
        source?: string;
    }): Promise<any> {
        const response = await apiClient.post('/exclusions', data);
        return response.data;
    },

    /**
     * Update an exclusion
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
     * Delete an exclusion
     */
    async deleteExclusion(id: number | string): Promise<void> {
        await apiClient.delete(`/exclusions/${id}`);
    },

    /**
     * Generate a draft exclusion from an alert ID
     */
    async generateFromAlert(alertId: number | string): Promise<any> {
        const response = await apiClient.post(`/exclusions/from-alert/${alertId}`);
        return response.data;
    },

    /**
     * Get all pending exclusions for the client (from_alert source)
     */
    async getPendingExclusions(): Promise<any[]> {
        const response = await apiClient.get('/exclusions/pending');
        return Array.isArray(response.data) ? response.data : [];
    },

    /**
     * Approve a pending from_alert exclusion rule
     */
    async approveFromAlert(id: number | string): Promise<any> {
        const response = await apiClient.post(`/exclusions/${id}/approve-from-alert`);
        return response.data;
    },

    /**
     * Reject a pending from_alert exclusion rule (deletes it)
     */
    async rejectFromAlert(id: number | string): Promise<void> {
        await apiClient.post(`/exclusions/${id}/reject-from-alert`);
    },

    /**
     * Get historical impact report for an exclusion ID
     */
    async getImpact(id: number | string): Promise<any> {
        const response = await apiClient.get(`/exclusions/${id}/impact`);
        return response.data;
    },

    /**
     * Get historical impact report for raw draft conditions
     */
    async getDraftImpact(conditions: any): Promise<any> {
        const response = await apiClient.post('/exclusions/draft/impact', { conditions });
        return response.data;
    },

    /**
     * List all global exclusions (Super Admin only)
     */
    async listGlobal(): Promise<any[]> {
        const response = await apiClient.get('/exclusions/global/list');
        return Array.isArray(response.data) ? response.data : [];
    },

    /**
     * Create a global exclusion (Super Admin only)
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
     * Toggle the auto-enriched kill switch (Super Admin only)
     */
    async toggleKillSwitch(enabled: boolean, reason: string): Promise<any> {
        const response = await apiClient.post('/exclusions/global/kill-switch', { enabled, reason });
        return response.data;
    },

    /**
     * Approve a VirusTotal auto-enrichment candidate (Super Admin only)
     */
    async approveVtPending(id: number | string): Promise<any> {
        const response = await apiClient.post(`/exclusions/${id}/approve-vt`);
        return response.data;
    },

    /**
     * Reject a VirusTotal auto-enrichment candidate (Super Admin only)
     */
    async rejectVtPending(id: number | string, reason: string): Promise<any> {
        const response = await apiClient.post(`/exclusions/${id}/reject-vt`, { reason });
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

// ============================================
// Account Self-Service Service
// ============================================

export const accountService = {
    async getSubscription(): Promise<any> {
        const response = await apiClient.get('/account/subscription');
        return response.data;
    },
    async getInvoices(): Promise<any[]> {
        const response = await apiClient.get('/account/invoices');
        return Array.isArray(response.data) ? response.data : [];
    },
    async getUsage(): Promise<any> {
        const response = await apiClient.get('/account/usage');
        return response.data;
    },
    async requestUpgrade(planName: string, notes?: string): Promise<any> {
        const response = await apiClient.post('/account/upgrade-request', { planName, notes });
        return response.data;
    },
    async requestCancellation(reason?: string): Promise<any> {
        const response = await apiClient.post('/account/cancel-request', { reason });
        return response.data;
    },
    async generateInstallerLink(): Promise<any> {
        const response = await apiClient.post('/account/generate-installer-link');
        return response.data;
    },
};

// Threat Intelligence Service
export const threatIntelService = {
    async getStats(): Promise<any> {
        const response = await apiClient.get('/threat-intel/stats');
        return response.data;
    },
    async triggerSync(): Promise<any> {
        const response = await apiClient.post('/threat-intel/sync');
        return response.data;
    },
    async checkIndicator(indicator: string): Promise<{ indicator: string; isBlocked: boolean }> {
        const response = await apiClient.get('/threat-intel/check', { params: { indicator } });
        return response.data;
    }
};


