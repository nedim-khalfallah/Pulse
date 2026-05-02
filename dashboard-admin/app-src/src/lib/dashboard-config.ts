// Dashboard configuration and widget registry
import { ReactNode } from 'react';

// Widget type definitions
export type WidgetType =
    | 'alerts-kpi'
    | 'critical-kpi'
    | 'sensors-kpi'
    | 'events-kpi'
    | 'traffic-chart'
    | 'threat-distribution'
    | 'priority-threats'
    | 'network-health'
    | 'clock'
    | 'system-health'
    | 'security-score'
    | 'security-status'
    | 'active-threats'
    | 'alerts-timeline'
    | 'anomaly-score'
    | 'top-talkers'
    | 'suspicious-processes'
    | 'ai-insight'
    | 'security-digest'
    | 'recommended-actions'
    | 'ml-threat-classes';

// Grid layout item structure
export interface LayoutItem {
    i: string;           // unique instance ID
    type: WidgetType;    // widget type from registry
    x: number;
    y: number;
    w: number;
    h: number;
}

// Widget metadata
export interface WidgetConfig {
    type: WidgetType;
    name: string;
    description: string;
    defaultSize: { w: number; h: number };
    minSize: { w: number; h: number };
    category: 'kpi' | 'chart' | 'info';
}

// Widget registry - defines all available widgets with COMPACT sizes
export const WIDGET_REGISTRY: Record<WidgetType, WidgetConfig> = {
    'alerts-kpi': {
        type: 'alerts-kpi',
        name: 'Total Alerts',
        description: 'Display total alert count',
        defaultSize: { w: 2, h: 1 },
        minSize: { w: 2, h: 1 },
        category: 'kpi'
    },
    'critical-kpi': {
        type: 'critical-kpi',
        name: 'Critical Alerts',
        description: 'Show critical severity alerts',
        defaultSize: { w: 2, h: 1 },
        minSize: { w: 2, h: 1 },
        category: 'kpi'
    },
    'sensors-kpi': {
        type: 'sensors-kpi',
        name: 'Active Sensors',
        description: 'Monitor active sensor count',
        defaultSize: { w: 2, h: 1 },
        minSize: { w: 2, h: 1 },
        category: 'kpi'
    },
    'events-kpi': {
        type: 'events-kpi',
        name: 'Events Today',
        description: 'Total events processed today',
        defaultSize: { w: 2, h: 1 },
        minSize: { w: 2, h: 1 },
        category: 'kpi'
    },
    'traffic-chart': {
        type: 'traffic-chart',
        name: 'Traffic Chart',
        description: 'Real-time network traffic visualization',
        defaultSize: { w: 8, h: 3 },
        minSize: { w: 4, h: 2 },
        category: 'chart'
    },
    'threat-distribution': {
        type: 'threat-distribution',
        name: 'Threat Distribution',
        description: 'Alert severity distribution',
        defaultSize: { w: 4, h: 3 },
        minSize: { w: 3, h: 2 },
        category: 'chart'
    },
    'priority-threats': {
        type: 'priority-threats',
        name: 'Priority Threats',
        description: 'Top priority security threats',
        defaultSize: { w: 6, h: 3 },
        minSize: { w: 4, h: 2 },
        category: 'info'
    },
    'network-health': {
        type: 'network-health',
        name: 'Network Health',
        description: 'Overall network health status',
        defaultSize: { w: 6, h: 3 },
        minSize: { w: 4, h: 2 },
        category: 'info'
    },
    'clock': {
        type: 'clock',
        name: 'System Clock',
        description: 'Current system time',
        defaultSize: { w: 2, h: 1 },
        minSize: { w: 2, h: 1 },
        category: 'info'
    },
    'system-health': {
        type: 'system-health',
        name: 'System Health',
        description: 'Backend system status',
        defaultSize: { w: 2, h: 1 },
        minSize: { w: 2, h: 1 },
        category: 'info'
    },
    'security-score': {
        type: 'security-score',
        name: 'Security Score',
        description: 'Overall security rating',
        defaultSize: { w: 2, h: 1 },
        minSize: { w: 2, h: 1 },
        category: 'info'
    },
    'security-status': {
        type: 'security-status',
        name: 'System Status',
        description: 'Overall system security status',
        defaultSize: { w: 4, h: 2 },
        minSize: { w: 2, h: 1 },
        category: 'kpi'
    },
    'active-threats': {
        type: 'active-threats',
        name: 'Active Threats',
        description: 'Detailed threat counter with trends',
        defaultSize: { w: 4, h: 2 },
        minSize: { w: 2, h: 1 },
        category: 'kpi'
    },
    'alerts-timeline': {
        type: 'alerts-timeline',
        name: 'Alert Timeline',
        description: 'Time-based view of recent alerts',
        defaultSize: { w: 12, h: 3 },
        minSize: { w: 6, h: 2 },
        category: 'chart'
    },
    'anomaly-score': {
        type: 'anomaly-score',
        name: 'ML Anomaly Score',
        description: 'AI-driven anomaly detection score',
        defaultSize: { w: 4, h: 2 },
        minSize: { w: 2, h: 1 },
        category: 'info'
    },
    'top-talkers': {
        type: 'top-talkers',
        name: 'Top Talkers',
        description: 'Highest volume network sources',
        defaultSize: { w: 6, h: 4 },
        minSize: { w: 4, h: 3 },
        category: 'chart'
    },
    'suspicious-processes': {
        type: 'suspicious-processes',
        name: 'Suspicious Processes',
        description: 'Processes with high risk scores',
        defaultSize: { w: 6, h: 4 },
        minSize: { w: 4, h: 3 },
        category: 'info'
    },
    'ai-insight': {
        type: 'ai-insight',
        name: 'AI Insight',
        description: 'Contextual AI explanation of alerts',
        defaultSize: { w: 4, h: 3 },
        minSize: { w: 3, h: 2 },
        category: 'info'
    },
    'security-digest': {
        type: 'security-digest',
        name: 'Daily Security Digest',
        description: 'SME-friendly daily summary',
        defaultSize: { w: 6, h: 3 },
        minSize: { w: 4, h: 2 },
        category: 'info'
    },
    'recommended-actions': {
        type: 'recommended-actions',
        name: 'Recommended Actions',
        description: 'Prioritized actionable items',
        defaultSize: { w: 6, h: 3 },
        minSize: { w: 4, h: 2 },
        category: 'info'
    },
    'ml-threat-classes': {
        type: 'ml-threat-classes',
        name: 'ML Threat Intelligence',
        description: 'Live ML-detected attack class distribution and detection source breakdown',
        defaultSize: { w: 6, h: 3 },
        minSize: { w: 4, h: 2 },
        category: 'chart'
    }
};

// Redesigned default dashboard layout - balanced and elegant
// Redesigned default dashboard layout - balanced and elegant
export const DEFAULT_LAYOUT: LayoutItem[] = [
    // Top Row: High-level Status & SME Insights
    { i: 'status-1', type: 'security-status', x: 0, y: 0, w: 3, h: 2 },
    { i: 'digest-1', type: 'security-digest', x: 3, y: 0, w: 6, h: 2 },
    { i: 'actions-1', type: 'recommended-actions', x: 9, y: 0, w: 3, h: 2 },

    // Middle Row: Threat Analysis
    { i: 'threats-1', type: 'active-threats', x: 0, y: 2, w: 3, h: 2 },
    { i: 'anomalies-1', type: 'anomaly-score', x: 3, y: 2, w: 3, h: 2 },
    { i: 'insight-1', type: 'ai-insight', x: 6, y: 2, w: 6, h: 2 },

    // Bottom Row: Detailed Monitoring
    { i: 'traffic-1',    type: 'traffic-chart',     x: 0, y: 4, w: 6, h: 3 },
    { i: 'ml-1',         type: 'ml-threat-classes', x: 6, y: 4, w: 6, h: 3 }
];

export type PresetType = 'morning' | 'incident' | 'executive' | 'netops' | 'audit' | 'ml';

export const LAYOUT_PRESETS: Record<PresetType, { name: string; description: string; layout: LayoutItem[] }> = {
    'morning': {
        name: '☀️ Morning Briefing',
        description: 'Start your day - quick catch-up and priorities',
        layout: [
            // Top: What happened & what to do
            { i: 'status-morning', type: 'security-status', x: 0, y: 0, w: 4, h: 2 },
            { i: 'digest-morning', type: 'security-digest', x: 4, y: 0, w: 5, h: 2 },
            { i: 'actions-morning', type: 'recommended-actions', x: 9, y: 0, w: 3, h: 2 },

            // Middle: Current threats
            { i: 'threats-morning', type: 'active-threats', x: 0, y: 2, w: 4, h: 2 },
            { i: 'timeline-morning', type: 'alerts-timeline', x: 4, y: 2, w: 8, h: 2 },

            // Bottom: Quick metrics
            { i: 'sensors-morning', type: 'sensors-kpi', x: 0, y: 4, w: 3, h: 1 },
            { i: 'events-morning', type: 'events-kpi', x: 3, y: 4, w: 3, h: 1 },
            { i: 'critical-morning', type: 'critical-kpi', x: 6, y: 4, w: 3, h: 1 },
            { i: 'score-morning', type: 'security-score', x: 9, y: 4, w: 3, h: 1 }
        ]
    },
    'incident': {
        name: '🚨 Incident Response',
        description: 'Fast-paced investigation and threat hunting',
        layout: [
            // Top: Alert stream (full focus)
            { i: 'timeline-incident', type: 'alerts-timeline', x: 0, y: 0, w: 12, h: 3 },

            // Middle: Investigation tools
            { i: 'threats-incident', type: 'active-threats', x: 0, y: 3, w: 3, h: 3 },
            { i: 'processes-incident', type: 'suspicious-processes', x: 3, y: 3, w: 5, h: 3 },
            { i: 'insight-incident', type: 'ai-insight', x: 8, y: 3, w: 4, h: 3 },

            // Bottom: Context
            { i: 'talkers-incident', type: 'top-talkers', x: 0, y: 6, w: 6, h: 3 },
            { i: 'distribution-incident', type: 'threat-distribution', x: 6, y: 6, w: 6, h: 3 }
        ]
    },
    'executive': {
        name: '👔 Executive Dashboard',
        description: 'High-level overview for leadership',
        layout: [
            // Top: Big picture status
            { i: 'status-exec', type: 'security-status', x: 0, y: 0, w: 6, h: 3 },
            { i: 'score-exec', type: 'security-score', x: 6, y: 0, w: 3, h: 3 },
            { i: 'anomalies-exec', type: 'anomaly-score', x: 9, y: 0, w: 3, h: 3 },

            // Middle: Trends
            { i: 'traffic-exec', type: 'traffic-chart', x: 0, y: 3, w: 12, h: 3 },

            // Bottom: Key metrics
            { i: 'sensors-exec', type: 'sensors-kpi', x: 0, y: 6, w: 4, h: 1 },
            { i: 'critical-exec', type: 'critical-kpi', x: 4, y: 6, w: 4, h: 1 },
            { i: 'events-exec', type: 'events-kpi', x: 8, y: 6, w: 4, h: 1 }
        ]
    },
    'netops': {
        name: '🌐 Network Operations',
        description: 'Traffic analysis and network monitoring',
        layout: [
            // Top: Traffic overview
            { i: 'traffic-netops', type: 'traffic-chart', x: 0, y: 0, w: 8, h: 3 },
            { i: 'anomalies-netops', type: 'anomaly-score', x: 8, y: 0, w: 4, h: 3 },

            // Middle: Deep dive
            { i: 'talkers-netops', type: 'top-talkers', x: 0, y: 3, w: 6, h: 4 },
            { i: 'health-netops', type: 'network-health', x: 6, y: 3, w: 6, h: 4 },

            // Bottom: Supporting metrics
            { i: 'sensors-netops', type: 'sensors-kpi', x: 0, y: 7, w: 6, h: 1 },
            { i: 'events-netops', type: 'events-kpi', x: 6, y: 7, w: 6, h: 1 }
        ]
    },
    'audit': {
        name: '📋 Audit & Compliance',
        description: 'Documentation, review, and sensor health',
        layout: [
            // Top: System health
            { i: 'sensors-audit', type: 'sensors-kpi', x: 0, y: 0, w: 3, h: 1 },
            { i: 'system-audit', type: 'system-health', x: 3, y: 0, w: 3, h: 1 },
            { i: 'score-audit', type: 'security-score', x: 6, y: 0, w: 6, h: 1 },

            // Middle: Activity log
            { i: 'timeline-audit', type: 'alerts-timeline', x: 0, y: 1, w: 8, h: 4 },
            { i: 'digest-audit', type: 'security-digest', x: 8, y: 1, w: 4, h: 4 },

            // Bottom: Distribution
            { i: 'distribution-audit', type: 'threat-distribution', x: 0, y: 5, w: 6, h: 3 },
            { i: 'network-audit', type: 'network-health', x: 6, y: 5, w: 6, h: 3 }
        ]
    },
    'ml': {
        name: '🧠 ML Threat Intelligence',
        description: 'Focus on ML-detected attacks and anomaly analysis',
        layout: [
            // Top: KPIs + anomaly
            { i: 'alerts-ml',    type: 'alerts-kpi',      x: 0, y: 0, w: 3, h: 1 },
            { i: 'critical-ml',  type: 'critical-kpi',    x: 3, y: 0, w: 3, h: 1 },
            { i: 'sensors-ml',   type: 'sensors-kpi',     x: 6, y: 0, w: 3, h: 1 },
            { i: 'score-ml',     type: 'security-score',  x: 9, y: 0, w: 3, h: 1 },

            // Middle: Active threats + anomaly score
            { i: 'threats-ml',   type: 'active-threats',  x: 0, y: 1, w: 4, h: 2 },
            { i: 'anomaly-ml',   type: 'anomaly-score',   x: 4, y: 1, w: 4, h: 2 },
            { i: 'insight-ml',   type: 'ai-insight',      x: 8, y: 1, w: 4, h: 2 },

            // Bottom: ML breakdown + severity
            { i: 'ml-classes-ml', type: 'ml-threat-classes',  x: 0, y: 3, w: 6, h: 3 },
            { i: 'dist-ml',       type: 'threat-distribution', x: 6, y: 3, w: 6, h: 3 },
        ]
    }
};

// LocalStorage utilities
const STORAGE_KEY = 'vetraguard-dashboard-layout';

export function saveLayout(layout: LayoutItem[]): void {
    try {
        localStorage.setItem(STORAGE_KEY, JSON.stringify(layout));
    } catch (error) {
        console.error('Failed to save layout:', error);
    }
}

export function loadLayout(): LayoutItem[] | null {
    try {
        const saved = localStorage.getItem(STORAGE_KEY);
        return saved ? JSON.parse(saved) : null;
    } catch (error) {
        console.error('Failed to load layout:', error);
        return null;
    }
}

export function clearLayout(): void {
    try {
        localStorage.removeItem(STORAGE_KEY);
    } catch (error) {
        console.error('Failed to clear layout:', error);
    }
}

// Generate unique widget instance ID
export function generateWidgetId(type: WidgetType): string {
    const timestamp = Date.now();
    const random = Math.random().toString().substring(2, 6);
    return `${type}-${timestamp}-${random}`;
}

// Custom Layouts Management
const CUSTOM_LAYOUTS_KEY = 'vetraguard-custom-layouts';

export interface CustomLayout {
    name: string;
    layout: LayoutItem[];
    createdAt: string;
}

export function saveCustomLayout(name: string, layout: LayoutItem[]): void {
    try {
        const customLayouts = loadCustomLayouts();
        const newLayout: CustomLayout = {
            name,
            layout,
            createdAt: new Date().toISOString()
        };

        // Replace if exists, otherwise add
        const index = customLayouts.findIndex(l => l.name === name);
        if (index >= 0) {
            customLayouts[index] = newLayout;
        } else {
            customLayouts.push(newLayout);
        }

        localStorage.setItem(CUSTOM_LAYOUTS_KEY, JSON.stringify(customLayouts));
    } catch (error) {
        console.error('Failed to save custom layout:', error);
    }
}

export function loadCustomLayouts(): CustomLayout[] {
    try {
        const saved = localStorage.getItem(CUSTOM_LAYOUTS_KEY);
        return saved ? JSON.parse(saved) : [];
    } catch (error) {
        console.error('Failed to load custom layouts:', error);
        return [];
    }
}

export function deleteCustomLayout(name: string): void {
    try {
        const customLayouts = loadCustomLayouts().filter(l => l.name !== name);
        localStorage.setItem(CUSTOM_LAYOUTS_KEY, JSON.stringify(customLayouts));
    } catch (error) {
        console.error('Failed to delete custom layout:', error);
    }
}
