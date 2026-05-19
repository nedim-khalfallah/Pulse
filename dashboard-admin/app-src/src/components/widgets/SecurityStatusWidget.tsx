'use client';

import { useState, useEffect } from 'react';
import { ShieldCheck, AlertTriangle, ShieldAlert } from 'lucide-react';
import { metricsService } from '@/lib/api-services';

export default function SecurityStatusWidget() {
    const [metrics, setMetrics] = useState<{
        totalAlerts24h: number;
        criticalAlerts: number;
        highAlerts: number;
        mediumAlerts: number;
        lowAlerts: number;
        activeSensors: number;
        totalSensors: number;
        eventsToday: number;
    } | null>(null);
    const [loading, setLoading] = useState(true);

    useEffect(() => {
        let isMounted = true;
        async function fetchMetrics() {
            try {
                const data = await metricsService.getDashboardMetrics();
                if (isMounted) {
                    setMetrics(data);
                }
            } catch (err) {
                console.error('Failed to load dashboard metrics for security status:', err);
            } finally {
                if (isMounted) {
                    setLoading(false);
                }
            }
        }
        fetchMetrics();
        return () => {
            isMounted = false;
        };
    }, []);

    let status: 'secure' | 'degraded' | 'critical' = 'secure';
    let subtext = 'All defenses operational. No critical threats.';

    if (metrics) {
        const offlineCount = metrics.totalSensors - metrics.activeSensors;
        if (metrics.criticalAlerts > 0) {
            status = 'critical';
            subtext = `${metrics.criticalAlerts} critical warning${metrics.criticalAlerts > 1 ? 's' : ''} detected. Action required.`;
        } else if (offlineCount > 0) {
            status = 'degraded';
            subtext = `${offlineCount} device${offlineCount > 1 ? 's' : ''} unreachable. Monitoring active.`;
        }
    }

    const config = {
        secure: {
            color: 'var(--status-success)',
            bg: 'rgba(34, 197, 94, 0.1)',
            icon: ShieldCheck,
            text: 'System Secure',
            subtext: subtext
        },
        degraded: {
            color: 'var(--status-warning)',
            bg: 'rgba(234, 179, 8, 0.1)',
            icon: AlertTriangle,
            text: 'System Degraded',
            subtext: subtext
        },
        critical: {
            color: 'var(--status-critical)',
            bg: 'rgba(239, 68, 68, 0.1)',
            icon: ShieldAlert,
            text: 'Under Attack',
            subtext: subtext
        }
    };

    const current = config[status];
    const Icon = current.icon;

    if (loading) {
        return (
            <div style={{
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center',
                height: '100%',
                color: 'var(--text-secondary)'
            }}>
                Loading status...
            </div>
        );
    }

    return (
        <div style={{
            display: 'flex',
            flexDirection: 'column',
            alignItems: 'center',
            justifyContent: 'center',
            height: '100%',
            padding: '1rem',
            textAlign: 'center'
        }}>
            <div style={{
                width: '64px',
                height: '64px',
                borderRadius: '50%',
                background: current.bg,
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center',
                marginBottom: '1rem',
                color: current.color
            }}>
                <Icon size={32} />
            </div>

            <h2 style={{
                fontSize: '1.5rem',
                fontWeight: 600,
                color: current.color,
                marginBottom: '0.5rem'
            }}>
                {current.text}
            </h2>

            <p style={{ color: 'var(--text-secondary)', fontSize: '0.875rem', maxWidth: '80%' }}>
                {current.subtext}
            </p>
        </div>
    );
}
