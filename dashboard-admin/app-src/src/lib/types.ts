// VetraGuard Admin Dashboard - TypeScript Types

// ============================================
// ALERT TYPES
// ============================================

export type AlertSeverity = 'critical' | 'high' | 'medium' | 'low';
export type AlertStatus = 'new' | 'needs_review' | 'acknowledged' | 'in_progress' | 'resolved' | 'dismissed' | 'suppressed';

export interface MatchedEvent {
    eventType: string;
    sourceIp?: string;
    destIp?: string;
    destPort?: number;
    protocol?: string;
    processName?: string;
    processPath?: string;
    username?: string;
    hostname?: string;
    filePath?: string;
    commandLine?: string;
}

export interface Alert {
    id: string;
    severity: AlertSeverity;
    status: AlertStatus;
    ruleName: string;
    ruleDescription: string;
    timestamp: string;
    sensorId: string;
    matchedEvent: MatchedEvent;
    acknowledgedBy?: string;
    acknowledgedAt?: string;
    dismissedBy?: string;
    dismissedAt?: string;
    // Geo-IP enrichment (populated for network events)
    sourceCountry?: string;
    sourceCountryCode?: string;
    sourceAsn?: number;
    sourceAsnOrg?: string;
    // Threat intel enrichment
    isKnownIoc?: boolean;
    iocType?: string;
    iocSource?: string;
    context?: any;
}

// ============================================
// SENSOR TYPES
// ============================================

export type SensorType = 'host' | 'network' | 'host_sensor' | 'network_sensor' | 'cloud_sensor' | 'unified_sensor' | 'pulse-agent';
export type SensorStatus = 'online' | 'degraded' | 'offline' | 'warning' | 'active' | 'inactive';

export interface SensorStatusEvent {
    timestamp: string;
    status: SensorStatus;
    reason?: string;
}

export interface Sensor {
    id: string;
    hostname: string;
    type: SensorType;
    os: string;
    version: string;
    status: SensorStatus;
    lastHeartbeat: string;
    ipAddress: string;
    eventsToday: number;
    avgBatchSize: number;
    statusHistory: SensorStatusEvent[];
    // T4.1 — Pulse agent version fields
    agentVersion?: string | null;       // set on first heartbeat, null until then
    updateAvailable?: boolean;          // true when backend knows a newer version exists
    endpointProfile?: string;
    isolated?: boolean;
    metadata?: any;
}

// ============================================
// LOG TYPES
// ============================================

export type LogLevel = 'info' | 'warn' | 'error';
export type LogComponent = 'ingestion' | 'detection' | 'alerting' | 'system';

export interface SystemLog {
    id: string;
    timestamp: string;
    level: LogLevel;
    component: LogComponent;
    message: string;
    details?: string;
}

// ============================================
// USER TYPES
// ============================================

export type UserRole = 'admin' | 'superadmin';

export interface User {
    id: string;
    username: string;
    email: string;
    role: UserRole;
    lastLogin: string;
    createdAt: string;
    // Multi-tenant fields
    clientId?: string;
    clientName?: string;
}

// ============================================
// DASHBOARD TYPES
// ============================================

export interface SystemStatusItem {
    name: string;
    status: 'operational' | 'degraded' | 'down';
    lastChecked: string;
}

export interface DashboardMetrics {
    totalAlerts24h: number;
    criticalAlerts: number;
    highAlerts: number;
    mediumAlerts: number;
    lowAlerts: number;
    activeSensors: number;
    totalSensors: number;
    eventsToday: number;
}

export interface AlertTrendPoint {
    timestamp: string;
    hour: string;
    count: number;
    critical: number;
    high: number;
    medium: number;
    low: number;
}

// ============================================
// FILTER TYPES
// ============================================

export interface AlertFilters {
    severity: AlertSeverity | 'all';
    status: AlertStatus | 'all';
    timeRange: '1h' | '24h' | '7d' | '30d' | 'custom';
    sensorId?: string;
}

export interface LogFilters {
    level: LogLevel | 'all';
    component: LogComponent | 'all';
    timeRange: '1h' | '24h' | '7d' | '30d' | 'custom';
}

// ============================================
// API RESPONSE TYPES
// ============================================

export interface PaginatedResponse<T> {
    data: T[];
    total: number;
    page: number;
    pageSize: number;
    totalPages: number;
}
