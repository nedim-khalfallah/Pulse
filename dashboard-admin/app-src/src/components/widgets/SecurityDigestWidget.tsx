'use client';

import { CheckCircle2 } from 'lucide-react';

export default function SecurityDigestWidget() {
    const summaryPoints = [
        "No critical breaches detected in the last 24 hours.",
        "Network traffic spike observed at 14:00 (backup job confirmed).",
        "3 new host sensors successfully onboarded.",
        "Policy update v1.4 applied to all firewalls."
    ];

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

            <ul style={{ listStyle: 'none', padding: 0, margin: 0, display: 'flex', flexDirection: 'column', gap: '0.75rem' }}>
                {summaryPoints.map((point, i) => (
                    <li key={i} style={{ display: 'flex', gap: '0.75rem', fontSize: '0.9375rem', color: 'var(--text-primary)', lineHeight: 1.5 }}>
                        <CheckCircle2 size={18} style={{ color: 'var(--status-success)', flexShrink: 0, marginTop: '2px' }} />
                        <span>{point}</span>
                    </li>
                ))}
            </ul>
        </div>
    );
}
