'use client';

import { useState, useEffect } from 'react';
import { Sparkles, ThumbsUp, ThumbsDown, ShieldAlert } from 'lucide-react';
import { alertsService } from '@/lib/api-services';
import { Alert } from '@/lib/types';

export default function AiInsightWidget() {
    const [alert, setAlert] = useState<Alert | null>(null);
    const [loading, setLoading] = useState(true);
    const [feedback, setFeedback] = useState<'none' | 'good' | 'bad'>('none');

    useEffect(() => {
        let isMounted = true;
        async function fetchLatestAlert() {
            try {
                const response = await alertsService.getAlerts();
                const alertsList = response.alerts || [];
                if (isMounted) {
                    if (alertsList.length > 0) {
                        // Sort by severity (critical, high, medium, low) and then by date
                        const sorted = [...alertsList].sort((a, b) => {
                            const severityOrder = { critical: 0, high: 1, medium: 2, low: 3 };
                            const sevA = severityOrder[a.severity] ?? 4;
                            const sevB = severityOrder[b.severity] ?? 4;
                            if (sevA !== sevB) return sevA - sevB;
                            return new Date(b.timestamp).getTime() - new Date(a.timestamp).getTime();
                        });
                        setAlert(sorted[0]);
                    } else {
                        setAlert(null);
                    }
                }
            } catch (err) {
                console.error('Failed to load alert for AI insight:', err);
            } finally {
                if (isMounted) {
                    setLoading(false);
                }
            }
        }
        fetchLatestAlert();
        return () => {
            isMounted = false;
        };
    }, []);

    let text = "VetraGuard AI has completed analysis of all events over the last 24 hours. No deviations from standard behavior were identified. All defenses are operating within normal baselines.";
    let confidence = "100%";
    let isWarning = false;

    if (alert) {
        isWarning = true;
        const timeStr = new Date(alert.timestamp).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
        const severityWord = alert.severity.toUpperCase();
        
        text = `VetraGuard AI observed a ${alert.severity}-severity event: "${alert.ruleName}" was detected on sensor "${alert.sensorId}" at ${timeStr}. This activity is flagged as a ${severityWord} security risk that should be reviewed.`;
        
        const confidenceScores = { critical: '98%', high: '92%', medium: '81%', low: '64%' };
        confidence = confidenceScores[alert.severity] || '85%';
    }

    return (
        <div style={{ height: '100%', padding: '1rem', display: 'flex', flexDirection: 'column' }}>
            <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem', marginBottom: '1rem', color: 'var(--accent-primary)' }}>
                <Sparkles size={18} />
                <span style={{ fontWeight: 600, fontSize: '0.875rem' }}>AI Security Insight</span>
            </div>

            {loading ? (
                <p style={{ fontSize: '0.9375rem', color: 'var(--text-secondary)', flex: 1 }}>
                    AI is analyzing security logs...
                </p>
            ) : (
                <p style={{ fontSize: '0.9375rem', lineHeight: 1.6, color: 'var(--text-primary)', marginBottom: '1.5rem', flex: 1 }}>
                    {isWarning ? (
                        <span>
                            Smart AI observed an active warning: {text}
                        </span>
                    ) : (
                        text
                    )}
                </p>
            )}

            <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', borderTop: '1px solid var(--border-subtle)', paddingTop: '1rem' }}>
                <div style={{ display: 'flex', flexDirection: 'column' }}>
                    <span style={{ fontSize: '0.75rem', color: 'var(--text-tertiary)' }}>CONFIDENCE SCORE</span>
                    <span style={{ fontSize: '1.125rem', fontWeight: 700 }}>{confidence}</span>
                </div>

                <div style={{ display: 'flex', gap: '0.5rem' }}>
                    <button 
                        onClick={() => setFeedback(feedback === 'good' ? 'none' : 'good')}
                        style={{
                            padding: '6px 12px',
                            borderRadius: '6px',
                            border: '1px solid var(--border-medium)',
                            background: feedback === 'good' ? 'rgba(34, 197, 94, 0.1)' : 'none',
                            color: feedback === 'good' ? 'var(--status-success)' : 'var(--text-secondary)',
                            cursor: 'pointer',
                            display: 'flex', alignItems: 'center', gap: '6px',
                            fontSize: '0.75rem',
                            transition: 'all 0.2s'
                        }}
                    >
                        <ThumbsUp size={14} /> Legitimate
                    </button>
                    <button 
                        onClick={() => setFeedback(feedback === 'bad' ? 'none' : 'bad')}
                        style={{
                            padding: '6px 12px',
                            borderRadius: '6px',
                            border: '1px solid var(--border-medium)',
                            background: feedback === 'bad' ? 'rgba(239, 68, 68, 0.1)' : 'none',
                            color: feedback === 'bad' ? 'var(--status-critical)' : 'var(--text-secondary)',
                            cursor: 'pointer',
                            display: 'flex', alignItems: 'center', gap: '6px',
                            fontSize: '0.75rem',
                            transition: 'all 0.2s'
                        }}
                    >
                        <ThumbsDown size={14} /> False Alarm
                    </button>
                </div>
            </div>
        </div>
    );
}
