// VetraGuard Admin Dashboard - Mock Data
// Realistic test data for frontend development

import {
    Alert,
    Sensor,
    SystemLog,
    User,
    DashboardMetrics,
    AlertTrendPoint,
    SystemStatusItem,
} from './types';

// ============================================
// HELPER FUNCTIONS
// ============================================

function randomId(prefix: string): string {
    return `${prefix}-${Date.now()}-${Math.random().toString(36).substr(2, 6)}`;
}

function hoursAgo(hours: number): string {
    const date = new Date();
    date.setHours(date.getHours() - hours);
    return date.toISOString();
}

function minutesAgo(minutes: number): string {
    const date = new Date();
    date.setMinutes(date.getMinutes() - minutes);
    return date.toISOString();
}

function daysAgo(days: number): string {
    const date = new Date();
    date.setDate(date.getDate() - days);
    return date.toISOString();
}

// ============================================
// MOCK ALERTS
// ============================================

export const mockAlerts: Alert[] = [
    {
        id: 'ALERT-2024-001234',
        severity: 'critical',
        status: 'new',
        ruleName: 'Ransomware Behavior Detected',
        ruleDescription: 'Process attempting to encrypt multiple files with suspicious file extensions.',
        timestamp: minutesAgo(5),
        sensorId: 'host-sensor-01',
        matchedEvent: {
            eventType: 'file_modification',
            processName: 'unknown_process.exe',
            processPath: 'C:\\Users\\Admin\\AppData\\Local\\Temp\\unknown_process.exe',
            filePath: 'C:\\Users\\Admin\\Documents\\*.encrypted',
            hostname: 'WORKSTATION-001',
        },
    },
    {
        id: 'ALERT-2024-001233',
        severity: 'critical',
        status: 'new',
        ruleName: 'C2 Communication Detected',
        ruleDescription: 'Outbound connection to known command and control server IP address.',
        timestamp: minutesAgo(12),
        sensorId: 'network-sensor-01',
        matchedEvent: {
            eventType: 'network_connection',
            sourceIp: '192.168.1.45',
            destIp: '185.220.101.45',
            destPort: 4444,
            protocol: 'TCP',
            hostname: 'WORKSTATION-003',
        },
    },
    {
        id: 'ALERT-2024-001232',
        severity: 'high',
        status: 'new',
        ruleName: 'SSH Brute Force Attack Detected',
        ruleDescription: 'Multiple failed SSH login attempts detected from a single IP address within 5 minutes.',
        timestamp: minutesAgo(28),
        sensorId: 'host-sensor-02',
        matchedEvent: {
            eventType: 'authentication_failure',
            sourceIp: '10.0.0.55',
            destPort: 22,
            protocol: 'TCP',
            username: 'root',
            hostname: 'SERVER-001',
        },
    },
    {
        id: 'ALERT-2024-001231',
        severity: 'high',
        status: 'acknowledged',
        ruleName: 'Suspicious PowerShell Execution',
        ruleDescription: 'PowerShell executing encoded command with network activity.',
        timestamp: minutesAgo(45),
        sensorId: 'host-sensor-01',
        matchedEvent: {
            eventType: 'process_creation',
            processName: 'powershell.exe',
            processPath: 'C:\\Windows\\System32\\WindowsPowerShell\\v1.0\\powershell.exe',
            commandLine: 'powershell.exe -enc UwB0AGEAcgB0AC0AUAByAG8AYwBlAHMAcwA...',
            hostname: 'WORKSTATION-001',
        },
        acknowledgedBy: 'admin',
        acknowledgedAt: minutesAgo(30),
    },
    {
        id: 'ALERT-2024-001230',
        severity: 'high',
        status: 'new',
        ruleName: 'Privilege Escalation Attempt',
        ruleDescription: 'Process attempting to escalate privileges using token manipulation.',
        timestamp: hoursAgo(1),
        sensorId: 'host-sensor-03',
        matchedEvent: {
            eventType: 'privilege_escalation',
            processName: 'cmd.exe',
            processPath: 'C:\\Windows\\System32\\cmd.exe',
            username: 'local_user',
            hostname: 'WORKSTATION-005',
        },
    },
    {
        id: 'ALERT-2024-001229',
        severity: 'medium',
        status: 'new',
        ruleName: 'Port Scan Detected',
        ruleDescription: 'Multiple connection attempts to different ports from single source.',
        timestamp: hoursAgo(2),
        sensorId: 'network-sensor-01',
        matchedEvent: {
            eventType: 'network_scan',
            sourceIp: '192.168.1.100',
            destIp: '192.168.1.50',
            protocol: 'TCP',
        },
    },
    {
        id: 'ALERT-2024-001228',
        severity: 'medium',
        status: 'acknowledged',
        ruleName: 'Unusual Outbound Data Transfer',
        ruleDescription: 'Large data transfer to external IP during non-business hours.',
        timestamp: hoursAgo(3),
        sensorId: 'network-sensor-02',
        matchedEvent: {
            eventType: 'data_exfiltration',
            sourceIp: '192.168.1.45',
            destIp: '104.21.56.128',
            destPort: 443,
            protocol: 'HTTPS',
        },
        acknowledgedBy: 'admin',
        acknowledgedAt: hoursAgo(2),
    },
    {
        id: 'ALERT-2024-001227',
        severity: 'medium',
        status: 'new',
        ruleName: 'Suspicious DNS Query',
        ruleDescription: 'DNS query to domain matching known malware domain pattern.',
        timestamp: hoursAgo(4),
        sensorId: 'network-sensor-01',
        matchedEvent: {
            eventType: 'dns_query',
            sourceIp: '192.168.1.78',
            destIp: '8.8.8.8',
            destPort: 53,
            protocol: 'UDP',
        },
    },
    {
        id: 'ALERT-2024-001226',
        severity: 'low',
        status: 'dismissed',
        ruleName: 'Failed Login Attempt',
        ruleDescription: 'Single failed login attempt detected.',
        timestamp: hoursAgo(5),
        sensorId: 'host-sensor-02',
        matchedEvent: {
            eventType: 'authentication_failure',
            username: 'john.doe',
            hostname: 'WORKSTATION-002',
        },
        dismissedBy: 'admin',
        dismissedAt: hoursAgo(4),
    },
    {
        id: 'ALERT-2024-001225',
        severity: 'low',
        status: 'new',
        ruleName: 'New USB Device Connected',
        ruleDescription: 'Previously unknown USB storage device connected to endpoint.',
        timestamp: hoursAgo(6),
        sensorId: 'host-sensor-04',
        matchedEvent: {
            eventType: 'device_connected',
            hostname: 'WORKSTATION-008',
        },
    },
    // Add more alerts for pagination testing
    ...Array.from({ length: 40 }, (_, i) => ({
        id: `ALERT-2024-00${1224 - i}`,
        severity: (['low', 'low', 'medium', 'medium', 'high', 'low'] as const)[i % 6],
        status: (['new', 'new', 'acknowledged', 'new', 'dismissed'] as const)[i % 5],
        ruleName: [
            'Network Connection to Suspicious Port',
            'Unusual Process Behavior',
            'File Integrity Change',
            'Service Configuration Modified',
            'Registry Key Modified',
            'Scheduled Task Created',
        ][i % 6],
        ruleDescription: 'Automated detection rule triggered based on behavioral analysis.',
        timestamp: hoursAgo(7 + i),
        sensorId: `host-sensor-0${(i % 5) + 1}`,
        matchedEvent: {
            eventType: 'behavioral_detection',
            hostname: `WORKSTATION-00${(i % 10) + 1}`,
        },
    })),
];

// ============================================
// MOCK SENSORS
// ============================================

export const mockSensors: Sensor[] = [
    {
        id: 'host-sensor-01',
        hostname: 'WORKSTATION-001',
        type: 'host',
        os: 'Windows 11 Pro',
        version: '1.2.0',
        status: 'online',
        lastHeartbeat: minutesAgo(0.2),
        ipAddress: '192.168.1.45',
        eventsToday: 1234,
        avgBatchSize: 45,
        statusHistory: [
            { timestamp: daysAgo(0), status: 'online' },
            { timestamp: daysAgo(1), status: 'online' },
            { timestamp: daysAgo(2), status: 'degraded', reason: 'High CPU usage' },
            { timestamp: daysAgo(3), status: 'online' },
        ],
    },
    {
        id: 'host-sensor-02',
        hostname: 'SERVER-001',
        type: 'host',
        os: 'Windows Server 2022',
        version: '1.2.0',
        status: 'online',
        lastHeartbeat: minutesAgo(0.5),
        ipAddress: '192.168.1.10',
        eventsToday: 3456,
        avgBatchSize: 120,
        statusHistory: [
            { timestamp: daysAgo(0), status: 'online' },
            { timestamp: daysAgo(1), status: 'online' },
        ],
    },
    {
        id: 'host-sensor-03',
        hostname: 'WORKSTATION-005',
        type: 'host',
        os: 'Windows 10 Enterprise',
        version: '1.1.8',
        status: 'online',
        lastHeartbeat: minutesAgo(1),
        ipAddress: '192.168.1.55',
        eventsToday: 876,
        avgBatchSize: 32,
        statusHistory: [
            { timestamp: daysAgo(0), status: 'online' },
        ],
    },
    {
        id: 'host-sensor-04',
        hostname: 'WORKSTATION-008',
        type: 'host',
        os: 'Windows 11 Pro',
        version: '1.2.0',
        status: 'degraded',
        lastHeartbeat: minutesAgo(3),
        ipAddress: '192.168.1.88',
        eventsToday: 234,
        avgBatchSize: 28,
        statusHistory: [
            { timestamp: minutesAgo(3), status: 'degraded', reason: 'Delayed heartbeat' },
            { timestamp: daysAgo(1), status: 'online' },
        ],
    },
    {
        id: 'host-sensor-05',
        hostname: 'WORKSTATION-012',
        type: 'host',
        os: 'Windows 10 Pro',
        version: '1.1.5',
        status: 'offline',
        lastHeartbeat: hoursAgo(2),
        ipAddress: '192.168.1.112',
        eventsToday: 0,
        avgBatchSize: 0,
        statusHistory: [
            { timestamp: hoursAgo(2), status: 'offline', reason: 'No heartbeat received' },
            { timestamp: daysAgo(1), status: 'online' },
        ],
    },
    {
        id: 'network-sensor-01',
        hostname: 'NET-GATEWAY-01',
        type: 'network',
        os: 'Linux Ubuntu 22.04',
        version: '1.2.0',
        status: 'online',
        lastHeartbeat: minutesAgo(0.1),
        ipAddress: '192.168.1.1',
        eventsToday: 15678,
        avgBatchSize: 250,
        statusHistory: [
            { timestamp: daysAgo(0), status: 'online' },
            { timestamp: daysAgo(7), status: 'offline', reason: 'Scheduled maintenance' },
        ],
    },
    {
        id: 'network-sensor-02',
        hostname: 'NET-DMZ-01',
        type: 'network',
        os: 'Linux Ubuntu 22.04',
        version: '1.2.0',
        status: 'online',
        lastHeartbeat: minutesAgo(0.3),
        ipAddress: '10.0.0.1',
        eventsToday: 8934,
        avgBatchSize: 180,
        statusHistory: [
            { timestamp: daysAgo(0), status: 'online' },
        ],
    },
    {
        id: 'network-sensor-03',
        hostname: 'NET-CORE-01',
        type: 'network',
        os: 'Linux CentOS 8',
        version: '1.1.8',
        status: 'offline',
        lastHeartbeat: hoursAgo(5),
        ipAddress: '10.0.1.1',
        eventsToday: 0,
        avgBatchSize: 0,
        statusHistory: [
            { timestamp: hoursAgo(5), status: 'offline', reason: 'Network connectivity issue' },
            { timestamp: daysAgo(1), status: 'online' },
        ],
    },
];

// ============================================
// MOCK SYSTEM LOGS
// ============================================

export const mockLogs: SystemLog[] = [
    {
        id: 'LOG-001',
        timestamp: minutesAgo(1),
        level: 'info',
        component: 'ingestion',
        message: 'Telemetry batch received from host-sensor-01',
        details: 'Processed 45 events in 0.23s',
    },
    {
        id: 'LOG-002',
        timestamp: minutesAgo(2),
        level: 'info',
        component: 'detection',
        message: 'Rule evaluation completed for batch',
        details: '2 matches found from 45 events',
    },
    {
        id: 'LOG-003',
        timestamp: minutesAgo(3),
        level: 'warn',
        component: 'alerting',
        message: 'High severity alert generated',
        details: 'ALERT-2024-001232: SSH Brute Force Attack Detected',
    },
    {
        id: 'LOG-004',
        timestamp: minutesAgo(5),
        level: 'error',
        component: 'ingestion',
        message: 'Failed to parse telemetry from host-sensor-05',
        details: 'Connection timeout after 30s',
    },
    {
        id: 'LOG-005',
        timestamp: minutesAgo(8),
        level: 'info',
        component: 'system',
        message: 'Sensor heartbeat received',
        details: 'network-sensor-01 is online',
    },
    {
        id: 'LOG-006',
        timestamp: minutesAgo(10),
        level: 'warn',
        component: 'detection',
        message: 'Rule file updated',
        details: 'Loaded 45 detection rules from configuration',
    },
    {
        id: 'LOG-007',
        timestamp: minutesAgo(15),
        level: 'info',
        component: 'alerting',
        message: 'Alert acknowledged by admin',
        details: 'ALERT-2024-001231 status changed to acknowledged',
    },
    {
        id: 'LOG-008',
        timestamp: minutesAgo(20),
        level: 'error',
        component: 'system',
        message: 'Database connection pool exhausted',
        details: 'Retrying with exponential backoff',
    },
    {
        id: 'LOG-009',
        timestamp: minutesAgo(25),
        level: 'info',
        component: 'system',
        message: 'Database connection restored',
        details: 'Pool size: 10 connections',
    },
    {
        id: 'LOG-010',
        timestamp: minutesAgo(30),
        level: 'info',
        component: 'ingestion',
        message: 'Network sensor batch processed',
        details: 'network-sensor-01: 250 events',
    },
    // Generate more logs for pagination
    ...Array.from({ length: 90 }, (_, i) => ({
        id: `LOG-${String(11 + i).padStart(3, '0')}`,
        timestamp: minutesAgo(35 + i * 5),
        level: (['info', 'info', 'info', 'warn', 'info'] as const)[i % 5],
        component: (['ingestion', 'detection', 'alerting', 'system'] as const)[i % 4],
        message: [
            'Telemetry batch processed successfully',
            'Rule evaluation completed',
            'Event correlation analysis finished',
            'Health check passed',
            'Cache refreshed',
        ][i % 5],
        details: 'Automated system operation completed normally.',
    })),
];

// ============================================
// MOCK USER
// ============================================

export const mockCurrentUser: User = {
    id: 'user-001',
    username: 'admin',
    email: 'admin@vetraguard.local',
    role: 'admin',
    lastLogin: hoursAgo(2),
    createdAt: daysAgo(90),
};

// ============================================
// MOCK DASHBOARD DATA
// ============================================

export const mockDashboardMetrics: DashboardMetrics = {
    totalAlerts24h: 127,
    criticalAlerts: 3,
    highAlerts: 12,
    mediumAlerts: 45,
    lowAlerts: 67,
    activeSensors: 6,
    totalSensors: 8,
    eventsToday: 24567,
};

export const mockSystemStatus: SystemStatusItem[] = [
    {
        name: 'Detection Engine',
        status: 'operational',
        lastChecked: minutesAgo(1),
    },
    {
        name: 'Database',
        status: 'operational',
        lastChecked: minutesAgo(1),
    },
    {
        name: 'MQTT Broker',
        status: 'operational',
        lastChecked: minutesAgo(1),
    },
    {
        name: 'Alert Service',
        status: 'operational',
        lastChecked: minutesAgo(1),
    },
];

export const mockAlertTrend: AlertTrendPoint[] = Array.from({ length: 24 }, (_, i) => {
    const hour = 23 - i;
    const baseCount = Math.floor(Math.random() * 10) + 3;
    return {
        timestamp: hoursAgo(i),
        hour: `${String(hour).padStart(2, '0')}:00`,
        count: baseCount,
        critical: Math.floor(Math.random() * 2),
        high: Math.floor(Math.random() * 3),
        medium: Math.floor(Math.random() * 4) + 1,
        low: Math.floor(Math.random() * 5) + 1,
    };
}).reverse();

// ============================================
// MOCK API FUNCTIONS
// ============================================

export function getAlerts(filters?: {
    severity?: string;
    status?: string;
    page?: number;
    pageSize?: number;
}): { alerts: Alert[]; total: number } {
    let filtered = [...mockAlerts];

    if (filters?.severity && filters.severity !== 'all') {
        filtered = filtered.filter(a => a.severity === filters.severity);
    }
    if (filters?.status && filters.status !== 'all') {
        filtered = filtered.filter(a => a.status === filters.status);
    }

    const page = filters?.page || 1;
    const pageSize = filters?.pageSize || 10;
    const start = (page - 1) * pageSize;
    const end = start + pageSize;

    return {
        alerts: filtered.slice(start, end),
        total: filtered.length,
    };
}

export function getAlertById(id: string): Alert | undefined {
    return mockAlerts.find(a => a.id === id);
}

export function getSensors(): Sensor[] {
    return mockSensors;
}

export function getSensorById(id: string): Sensor | undefined {
    return mockSensors.find(s => s.id === id);
}

export function getLogs(filters?: {
    level?: string;
    component?: string;
    page?: number;
    pageSize?: number;
}): { logs: SystemLog[]; total: number } {
    let filtered = [...mockLogs];

    if (filters?.level && filters.level !== 'all') {
        filtered = filtered.filter(l => l.level === filters.level);
    }
    if (filters?.component && filters.component !== 'all') {
        filtered = filtered.filter(l => l.component === filters.component);
    }

    const page = filters?.page || 1;
    const pageSize = filters?.pageSize || 50;
    const start = (page - 1) * pageSize;
    const end = start + pageSize;

    return {
        logs: filtered.slice(start, end),
        total: filtered.length,
    };
}

// ============================================
// MOCK AUDIT LOGS
// ============================================

export const mockAuditLogs = [
    {
        id: 'AUDIT-001',
        timestamp: minutesAgo(5),
        action: 'user.login',
        userId: 1,
        userEmail: 'admin@vetraguard.local',
        ipAddress: '192.168.1.55',
        details: 'Successful authentication via SSO',
    },
    {
        id: 'AUDIT-002',
        timestamp: minutesAgo(45),
        action: 'alert.acknowledge',
        userId: 1,
        userEmail: 'admin@vetraguard.local',
        ipAddress: '192.168.1.55',
        details: 'Acknowledged alert ALERT-2024-001231',
    },
    {
        id: 'AUDIT-003',
        timestamp: hoursAgo(2),
        action: 'sensor.disable',
        userId: 2,
        userEmail: 'analyst@vetraguard.local',
        ipAddress: '10.0.0.15',
        details: 'Disabled sensor host-sensor-04 for maintenance',
    },
    {
        id: 'AUDIT-004',
        timestamp: hoursAgo(5),
        action: 'report.export',
        userId: 1,
        userEmail: 'admin@vetraguard.local',
        ipAddress: '192.168.1.55',
        details: 'Exported alerts CSV report',
    },
    {
        id: 'AUDIT-005',
        timestamp: hoursAgo(24),
        action: 'user.logout',
        userId: 2,
        userEmail: 'analyst@vetraguard.local',
        ipAddress: '10.0.0.15',
        details: 'User initiated logout',
    }
];

export function getAuditLogs(): { items: any[]; total: number } {
    return {
        items: mockAuditLogs,
        total: mockAuditLogs.length,
    };
}
