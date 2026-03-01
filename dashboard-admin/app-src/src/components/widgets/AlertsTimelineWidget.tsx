import { useState, useEffect } from 'react';
import { AlertCircle, ShieldAlert, BadgeAlert, ArrowUpRight } from 'lucide-react';
import { Alert } from '@/lib/types';

export default function AlertsTimelineWidget() {
    const [alerts, setAlerts] = useState<Alert[]>([]);
    const [isLoading, setIsLoading] = useState(true);

    useEffect(() => {
        async function fetchAlerts() {
            try {
                const { alertsService } = await import('@/lib/api-services');
                // Fetch latest 5 alerts
                const response = await alertsService.getAlerts({
                    page: 1,
                    pageSize: 5
                });
                setAlerts(response.alerts.slice(0, 5));
            } catch (error) {
                console.error('Failed to fetch timeline alerts:', error);
            } finally {
                setIsLoading(false);
            }
        }
        fetchAlerts();
    }, []);

    const getIcon = (severity: string) => {
        switch (severity) {
            case 'critical': return <ShieldAlert size={16} />;
            case 'high': return <BadgeAlert size={16} />;
            default: return <AlertCircle size={16} />;
        }
    };

    const getColor = (severity: string) => {
        switch (severity) {
            case 'critical': return 'var(--status-critical)';
            case 'high': return 'var(--status-warning)';
            default: return 'var(--status-success)'; // or blue for medium
        }
    };

    if (isLoading) {
        return <div style={{ padding: '1rem', color: 'var(--text-secondary)' }}>Loading alerts...</div>;
    }

    if (alerts.length === 0) {
        return <div style={{ padding: '1rem', color: 'var(--text-secondary)' }}>No recent alerts</div>;
    }

    return (
        <div style={{ height: '100%', padding: '0.5rem', overflow: 'auto' }}>
            <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: '0.875rem' }}>
                <thead>
                    <tr style={{ borderBottom: '1px solid var(--border-subtle)', color: 'var(--text-secondary)', fontSize: '0.75rem', textAlign: 'left' }}>
                        <th style={{ padding: '0.5rem', fontWeight: 500 }}>Time</th>
                        <th style={{ padding: '0.5rem', fontWeight: 500 }}>Severity</th>
                        <th style={{ padding: '0.5rem', fontWeight: 500 }}>Rule Name</th>
                        <th style={{ padding: '0.5rem', fontWeight: 500 }}>Target</th>
                        <th style={{ padding: '0.5rem', width: '32px' }}></th>
                    </tr>
                </thead>
                <tbody>
                    {alerts.map(alert => (
                        <tr key={alert.id} style={{ borderBottom: '1px solid var(--border-subtle)', transition: 'background 0.2s' }}>
                            <td style={{ padding: '0.75rem 0.5rem', color: 'var(--text-secondary)', fontFamily: 'var(--font-mono)', fontSize: '0.75rem' }}>
                                {new Date(alert.timestamp).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}
                            </td>
                            <td style={{ padding: '0.75rem 0.5rem' }}>
                                <span style={{
                                    display: 'inline-flex', alignItems: 'center', gap: '6px',
                                    color: getColor(alert.severity),
                                    fontWeight: 600,
                                    fontSize: '0.75rem',
                                    textTransform: 'uppercase'
                                }}>
                                    {getIcon(alert.severity)}
                                    {alert.severity}
                                </span>
                            </td>
                            <td style={{ padding: '0.75rem 0.5rem', fontWeight: 500 }}>
                                {alert.ruleName}
                            </td>
                            <td style={{ padding: '0.75rem 0.5rem', color: 'var(--text-secondary)' }}>
                                {alert.sensorId || 'N/A'}
                            </td>
                            <td style={{ padding: '0.75rem 0.5rem', textAlign: 'right' }}>
                                <button style={{ background: 'none', border: 'none', color: 'var(--text-tertiary)', cursor: 'pointer' }}>
                                    <ArrowUpRight size={16} />
                                </button>
                            </td>
                        </tr>
                    ))}
                </tbody>
            </table>
        </div>
    );
}
