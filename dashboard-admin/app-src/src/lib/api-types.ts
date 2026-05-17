/**
 * VetraGuard API Response Types
 * TypeScript interfaces matching backend response structures
 */

// ============================================
// Authentication Types
// ============================================

export interface LoginRequest {
    email: string;
    password: string;
}

export interface LoginResponse {
    access_token: string;
    user: {
        userId: string;
        email: string;
        fullName: string;
    };
}

export interface ApiUser {
    id: number;
    email: string;
    username: string;
    role: string;
    createdAt: string;
    lastLogin: string | null;
}

// ============================================
// Alert Types
// ============================================

export interface ApiAlert {
    id: number;
    sensorId: number;
    severity: 'low' | 'medium' | 'high' | 'critical';
    currentState: 'new' | 'acknowledged' | 'investigating' | 'resolved' | 'false_positive';
    title: string;
    description: string | null;
    context: any;
    detectedAt: string;
    createdAt: string;
    updatedAt: string;
}

export interface AlertsResponse {
    data: ApiAlert[];
    total: number;
    page?: number;
    pageSize?: number;
}

export interface SeverityCountsResponse {
    low: number;
    medium: number;
    high: number;
    critical: number;
}

export interface StateCountsResponse {
    new: number;
    acknowledged: number;
    in_progress: number;
    resolved: number;
    dismissed: number;
}

// ============================================
// Sensor Types
// ============================================

export interface ApiSensor {
    id: number;
    serialNumber: string;
    hostname: string;
    sensorType: string;
    status: 'active' | 'inactive' | 'maintenance' | 'decommissioned';
    softwareVersion: string | null;
    ipAddress: string | null;
    macAddress: string | null;
    lastSeenAt: string | null;
    lastHeartbeatAt: string | null;
    createdAt: string;
    updatedAt: string;
    // T4.1 — Pulse agent version fields (set by heartbeat handler)
    agentVersion?: string | null;
    settings?: { pendingUpdate?: boolean; [k: string]: unknown } | null;
}

export interface SensorWithMetadata extends ApiSensor {
    eventsToday?: number;
    avgBatchSize?: number;
}

export interface SensorsResponse {
    data: ApiSensor[];
    total: number;
}

export interface SensorStatusCountsResponse {
    online: number;
    offline: number;
    degraded: number;
    total: number;
    maxSensors: number;
}

// ============================================
// Telemetry Types
// ============================================

export interface ApiTelemetryEvent {
    id: number;
    batchId: number;
    eventType: string;
    timestamp: string;
    payload: any; // JSON object
    createdAt: string;
}

export interface TelemetryEventsResponse {
    data: ApiTelemetryEvent[];
    total: number;
}

// ============================================
// Dashboard Types
// ============================================

export interface DashboardLayoutResponse {
    id: number;
    userId: number;
    layoutName: string;
    layoutData: any; // JSON object
    createdAt: string;
    updatedAt: string;
}

// ============================================
// Error Response
// ============================================

export interface ApiErrorResponse {
    statusCode: number;
    message: string | string[];
    error?: string;
}

// ============================================
// Adapter Functions
// Convert backend types to frontend types
// ============================================

import { Alert, Sensor, User } from './types';

/**
 * Convert ApiAlert to frontend Alert type
 */
export function adaptAlert(apiAlert: ApiAlert): Alert {
    // Map backend state to frontend status
    const statusMap: Record<string, any> = {
        'new': 'new',
        'acknowledged': 'acknowledged',
        'investigating': 'in_progress',
        'resolved': 'resolved',
        'false_positive': 'dismissed'
    };

    return {
        id: apiAlert.id.toString(),
        severity: apiAlert.severity,
        status: statusMap[apiAlert.currentState] || 'new',
        ruleName: apiAlert.title,
        ruleDescription: apiAlert.description || '',
        timestamp: apiAlert.detectedAt,
        sensorId: apiAlert.sensorId.toString(),
        matchedEvent: apiAlert.context,
    };
}

/**
 * Convert ApiSensor to frontend Sensor type
 */
export function adaptSensor(apiSensor: ApiSensor | SensorWithMetadata): Sensor {
    const metadata = apiSensor as SensorWithMetadata;

    // Map backend status to frontend status
    const statusMap: Record<string, 'online' | 'offline' | 'degraded'> = {
        'active': 'online',
        'inactive': 'offline',
        'maintenance': 'degraded',
        'error': 'degraded',
        'warning': 'degraded',
        'decommissioned': 'offline',
    };

    return {
        id: apiSensor.id.toString(),
        hostname: apiSensor.hostname,
        type: (apiSensor.sensorType as 'host' | 'network') || 'host',
        os: (apiSensor as any).metadata?.metadata?.os_version || (apiSensor as any).metadata?.os_version || 'Unknown',
        version: apiSensor.softwareVersion || 'Unknown',
        status: statusMap[apiSensor.status] || 'offline',
        lastHeartbeat: apiSensor.lastHeartbeatAt || apiSensor.lastSeenAt || new Date().toISOString(),
        ipAddress: apiSensor.ipAddress || 'Unknown',
        eventsToday: metadata.eventsToday || 0,
        avgBatchSize: metadata.avgBatchSize || 0,
        statusHistory: [],
        // T4.1 — Pulse agent version
        agentVersion: apiSensor.agentVersion ?? null,
        updateAvailable: apiSensor.settings?.pendingUpdate === true,
    };
}

/**
 * Convert ApiUser to frontend User type
 */
export function adaptUser(apiUser: ApiUser): User {
    return {
        id: apiUser.id.toString(),
        username: apiUser.username,
        email: apiUser.email,
        role: apiUser.role as User['role'],
        lastLogin: apiUser.lastLogin || '',
        createdAt: apiUser.createdAt,
    };
}
