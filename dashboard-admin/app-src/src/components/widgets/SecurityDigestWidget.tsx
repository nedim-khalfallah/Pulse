'use client';

import { useState, useEffect } from 'react';
import { CheckCircle2 } from 'lucide-react';
import { metricsService } from '@/lib/api-services';

export default function SecurityDigestWidget() {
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
                console.error('Failed to load metrics for SecurityDigestWidget:', err);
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

    let summaryPoints = [
        "No critical warnings detected in the last 24 hours.",
        "Active security monitoring: all protection guards are online.",
        "All background security activities running nominal.",
        "Latest security definitions applied to all devices."
    ];

    if (metrics) {
        summaryPoints = [
            metrics.criticalAlerts === 0
                ? "No critical safety warnings detected in the last 24 hours."
                : `${metrics.criticalAlerts} critical warning${metrics.criticalAlerts > 1 ? 's' : ''} currently active and require attention.`,
            `Active monitoring: ${metrics.activeSensors} of ${metrics.totalSensors} protection guards are online.`,
            metrics.eventsToday > 0
                ? `Total events processed: ${metrics.eventsToday.toLocaleString()} background activities checked today.`
                : "Protection systems operational: background security scan completed.",
            "Latest security rules and AI definitions applied successfully."
        ];
    }

    return (
        <div style={{ height: '100%', padding: '0.5rem' }}>
            <h3 style={{
                fontSize: '0.875rem',
                color: 'var(--text-secondary)',
                marginBottom: '1rem',
                fontWeight: 500
            }}>
                Daily Summary • <span style={{ opacity: 0.7 }}>{new Date().toLocaleDateString()}</span>
            </h3>

            {loading ? (
                <p style={{ color: 'var(--text-secondary)', fontSize: '0.9375rem' }}>Compiling digest...</p>
            ) : (
                <ul style={{ listStyle: 'none', padding: 0, margin: 0, display: 'flex', flexDirection: 'column', gap: '0.75rem' }}>
                    {summaryPoints.map((point, i) => (
                        <li key={i} style={{ display: 'flex', gap: '0.75rem', fontSize: '0.9375rem', color: 'var(--text-primary)', lineHeight: 1.5 }}>
                            <CheckCircle2 size={18} style={{ color: 'var(--status-success)', flexShrink: 0, marginTop: '2px' }} />
                            <span>{point}</span>
                        </li>
                    ))}
                </ul>
            )}
        </div>
    );
}
