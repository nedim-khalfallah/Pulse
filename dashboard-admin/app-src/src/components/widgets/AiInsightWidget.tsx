'use client';

import { Sparkles, ThumbsUp, ThumbsDown } from 'lucide-react';

export default function AiInsightWidget() {
    return (
        <div style={{ height: '100%', padding: '1rem', display: 'flex', flexDirection: 'column' }}>
            <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem', marginBottom: '1rem', color: 'var(--accent-primary)' }}>
                <Sparkles size={18} />
                <span style={{ fontWeight: 600, fontSize: '0.875rem' }}>AI Analysis</span>
            </div>

            <p style={{ fontSize: '0.9375rem', lineHeight: 1.6, color: 'var(--text-primary)', marginBottom: '1.5rem', flex: 1 }}>
                "We detected <strong style={{ color: 'var(--status-warning)' }}>unusual outbound traffic</strong> pattern from <strong>WORKSTATION-012</strong> at 03:00 AM (local time). This behavior deviates <strong>85%</strong> from the host"s standard baseline."
            </p>

            <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', borderTop: '1px solid var(--border-subtle)', paddingTop: '1rem' }}>
                <div style={{ display: 'flex', flexDirection: 'column' }}>
                    <span style={{ fontSize: '0.75rem', color: 'var(--text-tertiary)' }}>CONFIDENCE SCORE</span>
                    <span style={{ fontSize: '1.125rem', fontWeight: 700 }}>92%</span>
                </div>

                <div style={{ display: 'flex', gap: '0.5rem' }}>
                    <button style={{
                        padding: '6px 12px',
                        borderRadius: '6px',
                        border: '1px solid var(--border-medium)',
                        background: 'none',
                        color: 'var(--text-secondary)',
                        cursor: 'pointer',
                        display: 'flex', alignItems: 'center', gap: '6px',
                        fontSize: '0.75rem'
                    }}>
                        <ThumbsUp size={14} /> Legitimate
                    </button>
                    <button style={{
                        padding: '6px 12px',
                        borderRadius: '6px',
                        border: '1px solid var(--border-medium)',
                        background: 'none',
                        color: 'var(--text-secondary)',
                        cursor: 'pointer',
                        display: 'flex', alignItems: 'center', gap: '6px',
                        fontSize: '0.75rem'
                    }}>
                        <ThumbsDown size={14} /> False Alarm
                    </button>
                </div>
            </div>
        </div>
    );
}
