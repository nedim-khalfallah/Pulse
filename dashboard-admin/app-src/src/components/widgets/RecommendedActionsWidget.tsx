'use client';

import { ArrowRight, AlertCircle } from 'lucide-react';

export default function RecommendedActionsWidget() {
    const actions = [
        {
            id: 1,
            title: "Review Suspicious Login",
            desc: "Alert #1234 on Server-01 needs triage.",
            priority: 'high'
        },
        {
            id: 2,
            title: "Update Sensor Config",
            desc: "Host-05 is running outdated ruleset v1.1.",
            priority: 'medium'
        },
        {
            id: 3,
            title: "Approve Exception",
            desc: "Dev team requested port 8080 access.",
            priority: 'low'
        }
    ];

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
