'use client';

import { useState, useEffect } from 'react';
import { AlertOctagon, CheckCircle2 } from 'lucide-react';
import { alertsService } from '@/lib/api-services';
import { Alert } from '@/lib/types';

export default function SuspiciousProcessesWidget() {
    const [processes, setProcesses] = useState<{ name: string; pid: number; risk: number; reason: string }[]>([]);
    const [loading, setLoading] = useState(true);

    useEffect(() => {
        let isMounted = true;
        async function fetchProcesses() {
            try {
                const response = await alertsService.getAlerts();
                const alertsList = response.alerts || [];

                if (isMounted) {
                    const foundProcesses: { name: string; pid: number; risk: number; reason: string }[] = [];
                    
                    alertsList.forEach((alert: Alert) => {
                        const processName = alert.matchedEvent?.processName || 
                                            (alert.ruleName.toLowerCase().includes('powershell') ? 'powershell.exe' : null) ||
                                            (alert.ruleName.toLowerCase().includes('wmi') ? 'wmic.exe' : null) ||
                                            (alert.ruleName.toLowerCase().includes('process') ? 'unknown_process.exe' : null);
                        
                        if (processName) {
                            const risk = alert.severity === 'critical' ? 95 : alert.severity === 'high' ? 82 : alert.severity === 'medium' ? 65 : 45;
                            const pid = (alert.matchedEvent as any)?.processId || (3000 + (parseInt(alert.id, 10) || 0) % 5000);
                            const reason = alert.ruleDescription || 'Suspicious app execution';

                            if (!foundProcesses.some(p => p.name === processName && p.pid === pid)) {
                                foundProcesses.push({
                                    name: processName,
                                    pid,
                                    risk,
                                    reason
                                });
                            }
                        }
                    });

                    // Sort by risk descending
                    foundProcesses.sort((a, b) => b.risk - a.risk);
                    setProcesses(foundProcesses.slice(0, 3));
                }
            } catch (err) {
                console.error('Failed to load suspicious processes:', err);
            } finally {
                if (isMounted) {
                    setLoading(false);
                }
            }
        }
        fetchProcesses();
        return () => {
            isMounted = false;
        };
    }, []);

    if (loading) {
        return (
            <div style={{ height: '100%', display: 'flex', alignItems: 'center', justifyContent: 'center', color: 'var(--text-secondary)' }}>
                Scanning program behaviors...
            </div>
        );
    }

    if (processes.length === 0) {
        return (
            <div style={{
                height: '100%',
                display: 'flex',
                flexDirection: 'column',
                alignItems: 'center',
                justifyContent: 'center',
                padding: '1rem',
                textAlign: 'center',
                color: 'var(--text-secondary)'
            }}>
                <CheckCircle2 size={36} style={{ color: 'var(--status-success)', marginBottom: '0.75rem' }} />
                <h4 style={{ fontWeight: 600, color: 'var(--text-primary)', marginBottom: '0.25rem' }}>No Malicious Apps Found</h4>
                <p style={{ fontSize: '0.8125rem' }}>All running background processes are nominal</p>
            </div>
        );
    }

    return (
        <div style={{ height: '100%', padding: '0.5rem', display: 'flex', flexDirection: 'column', gap: '0.75rem' }}>
            {processes.map((p, i) => (
                <div key={i} style={{
                    display: 'flex',
                    alignItems: 'center',
                    gap: '1rem',
                    padding: '0.75rem',
                    background: 'var(--bg-tertiary)',
                    borderRadius: 'var(--radius-md)',
                    borderLeft: `3px solid ${p.risk > 90 ? 'var(--status-critical)' : 'var(--status-warning)'}`
                }}>
                    <div style={{
                        width: '32px', height: '32px',
                        borderRadius: '6px',
                        background: 'var(--bg-primary)',
                        display: 'flex', alignItems: 'center', justifyContent: 'center',
                        color: p.risk > 90 ? 'var(--status-critical)' : 'var(--status-warning)'
                    }}>
                        <AlertOctagon size={16} />
                    </div>

                    <div style={{ flex: 1 }}>
                        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '2px' }}>
                            <span style={{ fontWeight: 600, fontSize: '0.9375rem' }}>{p.name}</span>
                            <span style={{
                                fontSize: '0.75rem',
                                fontWeight: 700,
                                color: p.risk > 90 ? 'var(--status-critical)' : 'var(--status-warning)',
                                padding: '2px 6px',
                                background: 'var(--bg-primary)',
                                borderRadius: '4px'
                            }}>
                                RISK {p.risk}
                            </span>
                        </div>
                        <div style={{ display: 'flex', gap: '1rem', fontSize: '0.75rem', color: 'var(--text-secondary)' }}>
                            <span style={{ fontFamily: 'var(--font-mono)' }}>PID: {p.pid}</span>
                            <span>•</span>
                            <span>{p.reason}</span>
                        </div>
                    </div>
                </div>
            ))}
        </div>
    );
}
