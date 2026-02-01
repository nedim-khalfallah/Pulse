'use client';

import { AlertOctagon } from 'lucide-react';

export default function SuspiciousProcessesWidget() {
    const processes = [
        { name: 'powershell.exe', pid: 4521, risk: 95, reason: 'Encoded command' },
        { name: 'svchost.exe', pid: 1120, risk: 82, reason: 'Parent spoofing' },
        { name: 'unknown_installer.exe', pid: 8892, risk: 65, reason: 'Unsigned binary' },
    ];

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
