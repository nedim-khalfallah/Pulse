'use client';

import { useState, useEffect } from 'react';
import { ArrowRight } from 'lucide-react';
import { alertsService, sensorsService } from '@/lib/api-services';

export default function RecommendedActionsWidget() {
    const [actions, setActions] = useState<{ id: string; title: string; desc: string; priority: 'high' | 'medium' | 'low' }[]>([]);
    const [loading, setLoading] = useState(true);

    useEffect(() => {
        let isMounted = true;
        async function calculateActions() {
            try {
                const [alertsRes, sensors] = await Promise.all([
                    alertsService.getAlerts({ state: 'new' }),
                    sensorsService.getSensors()
                ]);
                
                const activeAlerts = alertsRes.alerts || [];
                const offlineSensors = sensors.filter(s => s.status !== 'online' && s.status !== 'active');
                
                if (isMounted) {
                    const list: { id: string; title: string; desc: string; priority: 'high' | 'medium' | 'low' }[] = [];
                    
                    // 1. High/Critical Alerts action
                    const highAlert = activeAlerts.find(a => a.severity === 'critical' || a.severity === 'high');
                    if (highAlert) {
                        list.push({
                            id: 'high-alert',
                            title: `Review High-Severity Warning`,
                            desc: `Triage "${highAlert.ruleName}" warning on guard "${highAlert.sensorId}".`,
                            priority: 'high'
                        });
                    } else if (activeAlerts.length > 0) {
                        list.push({
                            id: 'medium-alert',
                            title: `Triage Active Warnings`,
                            desc: `${activeAlerts.length} lower severity warnings are currently unacknowledged.`,
                            priority: 'medium'
                        });
                    }
                    
                    // 2. Offline sensors action
                    if (offlineSensors.length > 0) {
                        const firstOffline = offlineSensors[0];
                        list.push({
                            id: 'offline-sensor',
                            title: `Check Offline Device`,
                            desc: `Reconnect unreachable guard "${firstOffline.hostname}" (${firstOffline.ipAddress}).`,
                            priority: offlineSensors.length > 1 ? 'high' : 'medium'
                        });
                    }
                    
                    // 3. Fallback compliance audits
                    list.push({
                        id: 'firewall-audit',
                        title: "Perform Firewall Ruleset Audit",
                        desc: "Review inbound security policies and block lists.",
                        priority: 'low'
                    });
                    
                    if (list.length < 3) {
                        list.push({
                            id: 'system-backup',
                            title: "Review System Backups",
                            desc: "Ensure scheduled snapshots are fully synchronized.",
                            priority: 'low'
                        });
                    }
                    
                    setActions(list.slice(0, 3));
                }
            } catch (err) {
                console.error('Failed to calculate recommended actions:', err);
            } finally {
                if (isMounted) {
                    setLoading(false);
                }
            }
        }
        calculateActions();
        return () => {
            isMounted = false;
        };
    }, []);

    if (loading) {
        return (
            <div style={{ height: '100%', display: 'flex', alignItems: 'center', justifyContent: 'center', color: 'var(--text-secondary)' }}>
                Calculating recommendations...
            </div>
        );
    }

    return (
        <div style={{ height: '100%', padding: '0.5rem', display: 'flex', flexDirection: 'column', gap: '0.75rem' }}>
            {actions.map(action => (
                <div key={action.id} style={{
                    background: 'var(--bg-tertiary)',
                    borderRadius: 'var(--radius-md)',
                    padding: '0.75rem',
                    display: 'flex',
                    alignItems: 'center',
                    gap: '1rem',
                    cursor: 'pointer',
                    transition: 'background 0.2s'
                }}>
                    <div style={{
                        width: '4px',
                        alignSelf: 'stretch',
                        background: action.priority === 'high' ? 'var(--status-critical)' :
                            action.priority === 'medium' ? 'var(--status-warning)' : 'var(--status-success)',
                        borderRadius: '2px'
                    }} />

                    <div style={{ flex: 1 }}>
                        <div style={{ fontWeight: 500, fontSize: '0.9375rem', marginBottom: '0.125rem' }}>
                            {action.title}
                        </div>
                        <div style={{ fontSize: '0.8125rem', color: 'var(--text-secondary)' }}>
                            {action.desc}
                        </div>
                    </div>

                    <button style={{
                        background: 'none',
                        border: 'none',
                        color: 'var(--text-tertiary)',
                        cursor: 'pointer'
                    }}>
                        <ArrowRight size={16} />
                    </button>
                </div>
            ))}
        </div>
    );
}
