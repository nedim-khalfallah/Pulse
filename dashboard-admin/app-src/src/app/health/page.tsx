// @ts-nocheck
'use client';

import { useState, useEffect } from 'react';
import { useRouter } from 'next/navigation';
import { 
    Shield, 
    Laptop, 
    AlertTriangle, 
    RefreshCw, 
    Key, 
    ShieldCheck, 
    FileText, 
    ArrowUpRight, 
    Activity,
    Compass
} from 'lucide-react';
import { ResponsiveContainer, AreaChart, Area, XAxis, YAxis, Tooltip, CartesianGrid } from 'recharts';
import { healthService } from '@/lib/api-services';
import { useTranslation } from '@/i18n/provider';
import styles from './health.module.css';

export default function SecurityHealthPage() {
    const { t } = useTranslation();
    const router = useRouter();
    const [healthData, setHealthData] = useState<any>(null);
    const [isLoading, setIsLoading] = useState(true);
    const [error, setError] = useState<string | null>(null);

    const fetchHealthData = async () => {
        try {
            setIsLoading(true);
            const data = await healthService.getSecurityHealthScore();
            setHealthData(data);
            setError(null);
        } catch (err: any) {
            console.error('Failed to load health metrics:', err);
            setError('Could not fetch security health score data.');
        } finally {
            setIsLoading(false);
        }
    };

    useEffect(() => {
        fetchHealthData();
    }, []);

    const handleAction = (action: string) => {
        const lowerAction = action.toLowerCase();
        if (lowerAction.includes('sensor') || lowerAction.includes('agent')) {
            router.push('/sensors');
        } else if (lowerAction.includes('alert')) {
            router.push('/alerts');
        } else if (lowerAction.includes('exclusion') || lowerAction.includes('policy')) {
            router.push('/policies');
        } else if (lowerAction.includes('threat') || lowerAction.includes('feed')) {
            router.push('/threats');
        } else {
            router.push('/');
        }
    };

    const handlePrint = () => {
        window.print();
    };

    if (isLoading) {
        return (
            <div className={styles.loadingContainer}>
                <div className={styles.loader}></div>
                <p>Analyzing tenant security health metrics...</p>
            </div>
        );
    }

    if (error || !healthData) {
        return (
            <div className={styles.errorContainer}>
                <AlertTriangle size={48} color="var(--text-error)" />
                <h3>Failed to Load Security Metrics</h3>
                <p>{error || 'An unexpected error occurred.'}</p>
                <button className={styles.retryBtn} onClick={fetchHealthData}>
                    Retry
                </button>
            </div>
        );
    }

    const { score, pillars, history } = healthData;

    // Determine color theme based on score
    const getScoreColor = (val: number) => {
        if (val >= 80) return '#10b981'; // Green
        if (val >= 50) return '#f59e0b'; // Amber
        return '#ef4444'; // Red
    };

    const getScoreLabel = (val: number) => {
        if (val >= 80) return 'Healthy';
        if (val >= 50) return 'Degraded';
        return 'Critical';
    };

    const activeColor = getScoreColor(score);
    const scoreLabel = getScoreLabel(score);

    // Speedometer circle calculation
    const radius = 70;
    const strokeWidth = 10;
    const circumference = 2 * Math.PI * radius;
    const strokeDashoffset = circumference - (score / 100) * circumference;

    return (
        <div className={styles.container}>
            {/* Header */}
            <div className={styles.header}>
                <div className={styles.headerTitle}>
                    <h1>Security Health Score</h1>
                    <p>Dynamic assessment of client-scoped agent coverage, alert backlogs, and policy compliance.</p>
                </div>
                <div className={styles.headerActions}>
                    <button className={styles.exportBtn} onClick={handlePrint}>
                        <FileText size={16} style={{ marginRight: '6px' }} />
                        Export PDF Report
                    </button>
                </div>
            </div>

            {/* Top Score Grid */}
            <div className={styles.topGrid}>
                {/* Speedometer card */}
                <div className={styles.scoreCard}>
                    <h3 className={styles.cardTitle}>Global Status</h3>
                    <div className={styles.gaugeContainer}>
                        <svg className={styles.gaugeSvg} width="160" height="160" viewBox="0 0 160 160">
                            {/* Track */}
                            <circle
                                className={styles.gaugeTrack}
                                cx="80"
                                cy="80"
                                r={radius}
                                strokeWidth={strokeWidth}
                            />
                            {/* Value indicator */}
                            <circle
                                className={styles.gaugeIndicator}
                                cx="80"
                                cy="80"
                                r={radius}
                                strokeWidth={strokeWidth}
                                stroke={activeColor}
                                strokeDasharray={circumference}
                                strokeDashoffset={strokeDashoffset}
                                transform="rotate(-90 80 80)"
                            />
                        </svg>
                        <div className={styles.gaugeText}>
                            <span className={styles.gaugeNumber}>{score}</span>
                            <span className={styles.gaugeUnit}>/100</span>
                        </div>
                    </div>
                    <div className={styles.badgeWrapper} style={{ backgroundColor: `${activeColor}15`, color: activeColor }}>
                        <Shield size={14} style={{ marginRight: '4px' }} />
                        {scoreLabel}
                    </div>
                </div>

                {/* 30-Day Trend Chart Card */}
                <div className={styles.chartCard}>
                    <h3 className={styles.cardTitle}>30-Day Security Trend</h3>
                    <div className={styles.chartContainer}>
                        <ResponsiveContainer width="100%" height="100%">
                            <AreaChart data={history} margin={{ top: 10, right: 10, left: -20, bottom: 0 }}>
                                <defs>
                                    <linearGradient id="colorScore" x1="0" y1="0" x2="0" y2="1">
                                        <stop offset="5%" stopColor={activeColor} stopOpacity={0.2} />
                                        <stop offset="95%" stopColor={activeColor} stopOpacity={0} />
                                    </linearGradient>
                                </defs>
                                <CartesianGrid strokeDasharray="3 3" stroke="var(--border-subtle)" vertical={false} />
                                <XAxis 
                                    dataKey="date" 
                                    stroke="var(--text-tertiary)" 
                                    fontSize={10} 
                                    tickLine={false} 
                                    axisLine={false} 
                                />
                                <YAxis 
                                    domain={[0, 100]} 
                                    stroke="var(--text-tertiary)" 
                                    fontSize={10} 
                                    tickLine={false} 
                                    axisLine={false} 
                                />
                                <Tooltip
                                    contentStyle={{
                                        backgroundColor: 'var(--bg-secondary)',
                                        border: '1px solid var(--border-subtle)',
                                        borderRadius: '8px',
                                        fontSize: '12px'
                                    }}
                                />
                                <Area 
                                    type="monotone" 
                                    dataKey="value" 
                                    stroke={activeColor} 
                                    strokeWidth={2}
                                    fillOpacity={1} 
                                    fill="url(#colorScore)" 
                                />
                            </AreaChart>
                        </ResponsiveContainer>
                    </div>
                </div>
            </div>

            {/* Pillars Cards */}
            <h2 className={styles.sectionTitle}>Security Pillars Breakdown</h2>
            <div className={styles.pillarsGrid}>
                {/* Pillar 1: Agent Coverage */}
                <div className={styles.pillarCard}>
                    <div className={styles.pillarHeader}>
                        <div className={styles.iconBox}>
                            <Laptop size={20} color="var(--text-primary)" />
                        </div>
                        <span className={styles.pillarScore} style={{ color: getScoreColor(pillars.agentCoverage.score) }}>
                            {pillars.agentCoverage.score}/100
                        </span>
                    </div>
                    <h3 className={styles.pillarTitle}>Agent Coverage</h3>
                    <p className={styles.pillarDesc}>{pillars.agentCoverage.text}</p>
                    <button 
                        className={styles.pillarActionBtn}
                        onClick={() => handleAction(pillars.agentCoverage.action)}
                    >
                        {pillars.agentCoverage.action}
                        <ArrowUpRight size={14} style={{ marginLeft: '4px' }} />
                    </button>
                </div>

                {/* Pillar 2: Alert Backlog */}
                <div className={styles.pillarCard}>
                    <div className={styles.pillarHeader}>
                        <div className={styles.iconBox}>
                            <AlertTriangle size={20} color="var(--text-primary)" />
                        </div>
                        <span className={styles.pillarScore} style={{ color: getScoreColor(pillars.alertBacklog.score) }}>
                            {pillars.alertBacklog.score}/100
                        </span>
                    </div>
                    <h3 className={styles.pillarTitle}>Alert Backlog</h3>
                    <p className={styles.pillarDesc}>{pillars.alertBacklog.text}</p>
                    <button 
                        className={styles.pillarActionBtn}
                        onClick={() => handleAction(pillars.alertBacklog.action)}
                    >
                        {pillars.alertBacklog.action}
                        <ArrowUpRight size={14} style={{ marginLeft: '4px' }} />
                    </button>
                </div>

                {/* Pillar 3: Threat Intel Sync */}
                <div className={styles.pillarCard}>
                    <div className={styles.pillarHeader}>
                        <div className={styles.iconBox}>
                            <Compass size={20} color="var(--text-primary)" />
                        </div>
                        <span className={styles.pillarScore} style={{ color: getScoreColor(pillars.threatIntelHealth.score) }}>
                            {pillars.threatIntelHealth.score}/100
                        </span>
                    </div>
                    <h3 className={styles.pillarTitle}>Threat Intel Sync</h3>
                    <p className={styles.pillarDesc}>{pillars.threatIntelHealth.text}</p>
                    <button 
                        className={styles.pillarActionBtn}
                        onClick={() => handleAction(pillars.threatIntelHealth.action)}
                    >
                        {pillars.threatIntelHealth.action}
                        <ArrowUpRight size={14} style={{ marginLeft: '4px' }} />
                    </button>
                </div>

                {/* Pillar 4: Access Hygiene */}
                <div className={styles.pillarCard}>
                    <div className={styles.pillarHeader}>
                        <div className={styles.iconBox}>
                            <Key size={20} color="var(--text-primary)" />
                        </div>
                        <span className={styles.pillarScore} style={{ color: getScoreColor(pillars.accessHygiene.score) }}>
                            {pillars.accessHygiene.score}/100
                        </span>
                    </div>
                    <h3 className={styles.pillarTitle}>Access Hygiene</h3>
                    <p className={styles.pillarDesc}>{pillars.accessHygiene.text}</p>
                    <button 
                        className={styles.pillarActionBtn}
                        onClick={() => handleAction(pillars.accessHygiene.action)}
                    >
                        {pillars.accessHygiene.action}
                        <ArrowUpRight size={14} style={{ marginLeft: '4px' }} />
                    </button>
                </div>

                {/* Pillar 5: Policy Compliance */}
                <div className={styles.pillarCard}>
                    <div className={styles.pillarHeader}>
                        <div className={styles.iconBox}>
                            <ShieldCheck size={20} color="var(--text-primary)" />
                        </div>
                        <span className={styles.pillarScore} style={{ color: getScoreColor(pillars.policyCompliance.score) }}>
                            {pillars.policyCompliance.score}/100
                        </span>
                    </div>
                    <h3 className={styles.pillarTitle}>Policy Compliance</h3>
                    <p className={styles.pillarDesc}>{pillars.policyCompliance.text}</p>
                    <button 
                        className={styles.pillarActionBtn}
                        onClick={() => handleAction(pillars.policyCompliance.action)}
                    >
                        {pillars.policyCompliance.action}
                        <ArrowUpRight size={14} style={{ marginLeft: '4px' }} />
                    </button>
                </div>
            </div>
        </div>
    );
}
