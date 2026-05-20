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
        name: 'Total Alerts Today',
        description: 'Number of safety warnings detected today',
        defaultSize: { w: 3, h: 1 },
        minSize: { w: 2, h: 1 },
        category: 'kpi'
    },
    'critical-kpi': {
        type: 'critical-kpi',
        name: 'Urgent Risks Found',
        description: 'Safety warnings requiring immediate attention',
        defaultSize: { w: 3, h: 1 },
        minSize: { w: 2, h: 1 },
        category: 'kpi'
    },
    'sensors-kpi': {
        type: 'sensors-kpi',
        name: 'Active Protection Guards',
        description: 'Connected and active monitoring devices',
        defaultSize: { w: 3, h: 1 },
        minSize: { w: 2, h: 1 },
        category: 'kpi'
    },
    'events-kpi': {
        type: 'events-kpi',
        name: 'Network Activities Monitored',
        description: 'Total background activities checked today',
        defaultSize: { w: 3, h: 1 },
        minSize: { w: 2, h: 1 },
        category: 'kpi'
    },
    'traffic-chart': {
        type: 'traffic-chart',
        name: 'Security Warnings Traffic Chart',
        description: 'Timeline of safety warnings over the last 24 hours',
        defaultSize: { w: 6, h: 3 },
        minSize: { w: 6, h: 2 },
        category: 'chart'
    },
    'threat-distribution': {
        type: 'threat-distribution',
        name: 'Severity Levels Overview',
        description: 'Breakdown of warnings from low to critical severity',
        defaultSize: { w: 6, h: 3 },
        minSize: { w: 4, h: 2 },
        category: 'chart'
    },
    'priority-threats': {
        type: 'priority-threats',
        name: 'Top Urgent Tasks',
        description: 'Most important items that need to be resolved',
        defaultSize: { w: 6, h: 3 },
        minSize: { w: 4, h: 2 },
        category: 'info'
    },
    'network-health': {
        type: 'network-health',
        name: 'Connection & Network Status',
        description: 'Operational health of your network and servers',
        defaultSize: { w: 6, h: 3 },
        minSize: { w: 4, h: 2 },
        category: 'info'
    },
    'clock': {
        type: 'clock',
        name: 'System Clock',
        description: 'Current local standard time',
        defaultSize: { w: 3, h: 1 },
        minSize: { w: 2, h: 1 },
        category: 'info'
    },
    'system-health': {
        type: 'system-health',
        name: 'Protection System Health',
        description: 'Uptime and status of background protection systems',
        defaultSize: { w: 3, h: 1 },
        minSize: { w: 2, h: 1 },
        category: 'info'
    },
    'security-score': {
        type: 'security-score',
        name: 'Overall Safety Rating',
        description: 'Safety percentage based on current warning levels',
        defaultSize: { w: 3, h: 1 },
        minSize: { w: 2, h: 1 },
        category: 'info'
    },
    'security-status': {
        type: 'security-status',
        name: 'System Defense Status',
        description: 'Current real-time status of your system defenses',
        defaultSize: { w: 3, h: 1 },
        minSize: { w: 2, h: 1 },
        category: 'kpi'
    },
    'active-threats': {
        type: 'active-threats',
        name: 'Current Safety Risks',
        description: 'Active risks categorized by threat type',
        defaultSize: { w: 3, h: 1 },
        minSize: { w: 2, h: 1 },
        category: 'kpi'
    },
    'alerts-timeline': {
        type: 'alerts-timeline',
        name: 'Recent Security Log Timeline',
        description: 'Visual timeline showing when alerts were detected',
        defaultSize: { w: 12, h: 3 },
        minSize: { w: 6, h: 2 },
        category: 'chart'
    },
    'anomaly-score': {
        type: 'anomaly-score',
        name: 'Unusual Activity Score',
        description: 'AI-driven score measuring abnormal activities',
        defaultSize: { w: 3, h: 1 },
        minSize: { w: 2, h: 1 },
        category: 'info'
    },
    'top-talkers': {
        type: 'top-talkers',
        name: 'Busiest Network Devices',
        description: 'Devices sending or receiving the most network data',
        defaultSize: { w: 6, h: 3 },
        minSize: { w: 4, h: 2 },
        category: 'chart'
    },
    'suspicious-processes': {
        type: 'suspicious-processes',
        name: 'Unusual Background App Activities',
        description: 'Active programs showing abnormal or risky behavior',
        defaultSize: { w: 6, h: 3 },
        minSize: { w: 4, h: 2 },
        category: 'info'
    },
    'ai-insight': {
        type: 'ai-insight',
        name: 'Smart AI Security Advisor',
        description: 'Clear, plain-English AI explanations of active issues',
        defaultSize: { w: 6, h: 3 },
        minSize: { w: 4, h: 2 },
        category: 'info'
    },
    'security-digest': {
        type: 'security-digest',
        name: 'Daily Safety Report Summary',
        description: 'A friendly daily summary of system operations',
        defaultSize: { w: 6, h: 3 },
        minSize: { w: 4, h: 2 },
        category: 'info'
    },
    'recommended-actions': {
        type: 'recommended-actions',
        name: 'How to Improve Safety Checklist',
        description: 'Clear, step-by-step actions to make your system safer',
        defaultSize: { w: 6, h: 3 },
        minSize: { w: 4, h: 2 },
        category: 'info'
    },
    'ml-threat-classes': {
        type: 'ml-threat-classes',
        name: 'AI Attack Analysis Breakdown',
        description: 'Visual breakdown of attack categories classified by the AI engine',
        defaultSize: { w: 6, h: 3 },
        minSize: { w: 4, h: 2 },
        category: 'chart'
    }
};

// Redesigned default dashboard layout - single unified master console named '🛡️ Pulse Unified Operations Console'
export const DEFAULT_LAYOUT: LayoutItem[] = [
    // Top Row: Status KPIs (w: 3, h: 1 fits 4 in a row perfectly)
    { i: 'status-ops', type: 'security-status', x: 0, y: 0, w: 3, h: 1 },
    { i: 'alerts-ops', type: 'alerts-kpi', x: 3, y: 0, w: 3, h: 1 },
    { i: 'critical-ops', type: 'critical-kpi', x: 6, y: 0, w: 3, h: 1 },
    { i: 'sensors-ops', type: 'sensors-kpi', x: 9, y: 0, w: 3, h: 1 },

    // Mid Row 1: AI Advisor & Network status
    { i: 'insight-ops', type: 'ai-insight', x: 0, y: 1, w: 6, h: 3 },
    { i: 'network-ops', type: 'network-health', x: 6, y: 1, w: 6, h: 3 },

    // Mid Row 2: Priority threats & Suspicious processes
    { i: 'threats-ops', type: 'priority-threats', x: 0, y: 4, w: 6, h: 3 },
    { i: 'processes-ops', type: 'suspicious-processes', x: 6, y: 4, w: 6, h: 3 },

    // Mid Row 3: Security Traffic Chart & ML threat classes
    { i: 'traffic-ops', type: 'traffic-chart', x: 0, y: 7, w: 6, h: 3 },
    { i: 'ml-ops', type: 'ml-threat-classes', x: 6, y: 7, w: 6, h: 3 },

    // Mid Row 4: Recommended actions & Threat distribution
    { i: 'actions-ops', type: 'recommended-actions', x: 0, y: 10, w: 6, h: 3 },
    { i: 'dist-ops', type: 'threat-distribution', x: 6, y: 10, w: 6, h: 3 },

    // Bottom Row: Full-width logs timeline
    { i: 'timeline-ops', type: 'alerts-timeline', x: 0, y: 13, w: 12, h: 3 }
];

// LocalStorage utilities
const STORAGE_KEY = 'pulse-dashboard-layout';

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
const CUSTOM_LAYOUTS_KEY = 'pulse-custom-layouts';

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
