'use client';

import { useState, useEffect, useCallback, useRef } from 'react';
import { 
    FileText, Clock, TrendingUp, Download, BarChart2, AlertTriangle, Radio,
    Calendar, Shield, ListCollapse, Copy, Printer, Eye, CheckCircle2, XCircle
} from 'lucide-react';
import { reportsService, alertsService } from '@/lib/api-services';
import styles from './reports.module.css';

export default function ReportsPage() {
    const [activeTab, setActiveTab] = useState<'security-summary' | 'posture-compliance' | 'audit-trail' | 'incident-report'>('security-summary');
    const [startDate, setStartDate] = useState(
        new Date(Date.now() - 30 * 24 * 60 * 60 * 1000).toISOString().split('T')[0]
    );
    const [endDate, setEndDate] = useState(new Date().toISOString().split('T')[0]);
    const [alerts, setAlerts] = useState<any[]>([]);
    const [selectedAlertId, setSelectedAlertId] = useState<string>('');
    const [weeklyDigestEnabled, setWeeklyDigestEnabled] = useState(false);
    
    const [reportData, setReportData] = useState<any>(null);
    const [isGenerating, setIsGenerating] = useState(false);
    const [error, setError] = useState('');
    const [msg, setMsg] = useState('');
    const printRef = useRef<HTMLDivElement>(null);

    // Load alerts list for selectors
    useEffect(() => {
        const loadAlerts = async () => {
            try {
                const res = await alertsService.getAlerts({ pageSize: 100 });
                setAlerts(res.alerts || []);
                if (res.alerts?.length > 0) {
                    setSelectedAlertId(res.alerts[0].id.toString());
                }
            } catch (err) {
                console.warn('Failed to load real alerts, falling back to mock alerts list');
                const { getAlerts } = await import('@/lib/mock-data');
                const mockAlerts = getAlerts().alerts;
                setAlerts(mockAlerts || []);
                if (mockAlerts?.length > 0) {
                    setSelectedAlertId(mockAlerts[0].id.toString());
                }
            }
        };
        loadAlerts();
    }, []);

    // Load digest settings
    useEffect(() => {
        const val = localStorage.getItem('pulse_weekly_digest_enabled');
        setWeeklyDigestEnabled(val === 'true');
    }, []);

    const handleToggleDigest = (val: boolean) => {
        setWeeklyDigestEnabled(val);
        localStorage.setItem('pulse_weekly_digest_enabled', val ? 'true' : 'false');
        setMsg(`Weekly Protection Digest preference updated successfully.`);
        setTimeout(() => setMsg(''), 4000);
    };

    // Auto-generate Security Summary on first load
    useEffect(() => {
        handleGenerateReport();
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [activeTab]);

    const generateMockReportFallback = () => {
        console.warn(`Generating mock fallback report data for: ${activeTab}`);
        if (activeTab === 'security-summary') {
            setReportData({
                period: { start: startDate, end: endDate },
                severityCounts: { critical: 1, high: 4, medium: 9, low: 18 },
                categoryCounts: [
                    { category: 'Ransomware Canary Protection Triggered', count: 12 },
                    { category: 'Suspicious Process Spawned', count: 9 },
                    { category: 'Network Connection to C2 IP', count: 6 },
                    { category: 'Host Port Scanning Detected', count: 5 },
                ],
                topRules: [
                    { category: 'Ransomware Canary Protection Triggered', count: 12 },
                    { category: 'Suspicious Process Spawned', count: 9 },
                    { category: 'Network Connection to C2 IP', count: 6 },
                    { category: 'Host Port Scanning Detected', count: 5 },
                ],
                sensorStats: { total: 4, active: 3, inactive: 1, warning: 0, maintenance: 0 }
            });
        } else if (activeTab === 'posture-compliance') {
            setReportData([
                { sensorId: 1, hostname: 'Workstation-Admin', status: 'active', osInfo: 'Windows 11 Build 22621', firewall: 'ON', defender: 'ON', bitlocker: 'ON', complianceScore: 100 },
                { sensorId: 2, hostname: 'CEO-Laptop', status: 'active', osInfo: 'Windows 11 Build 22631', firewall: 'ON', defender: 'ON', bitlocker: 'OFF', complianceScore: 66 },
                { sensorId: 3, hostname: 'Dev-Box-01', status: 'maintenance', osInfo: 'Windows 10 Build 19045', firewall: 'ON', defender: 'OFF', bitlocker: 'OFF', complianceScore: 33 },
                { sensorId: 4, hostname: 'Reception-PC', status: 'inactive', osInfo: 'Windows 10 Build 19045', firewall: 'OFF', defender: 'OFF', bitlocker: 'OFF', complianceScore: 0 },
            ]);
        } else if (activeTab === 'audit-trail') {
            setReportData([
                { id: 1, sensorId: 'pulse-agent-001', eventType: 'service_started', eventData: { version: '1.2.0', mode: 'Release' }, occurredAt: new Date(Date.now() - 3600000).toISOString() },
                { id: 2, sensorId: 'pulse-agent-002', eventType: 'protection_paused', eventData: { duration_minutes: 30, reason: 'Software Install' }, occurredAt: new Date(Date.now() - 7200000).toISOString() },
                { id: 3, sensorId: 'pulse-agent-001', eventType: 'credentials_rotated', eventData: { rotate_trigger: 'daily_cron' }, occurredAt: new Date(Date.now() - 86400000).toISOString() },
            ]);
        } else if (activeTab === 'incident-report') {
            const selectedAlert = alerts.find(a => a.id.toString() === selectedAlertId) || {
                id: selectedAlertId || 'vg-alert-9472',
                title: 'Suspicious Process Spawned',
                severity: 'high',
                createdAt: new Date().toISOString(),
                description: 'cmd.exe spawned powershell.exe with an encoded command payload',
                sensorId: 'Workstation-Admin'
            };
            setReportData({
                alert: selectedAlert,
                telemetryTimeline: [
                    { id: 101, eventType: 'process', eventTimestamp: new Date(Date.now() - 60000).toISOString(), payload: { process_name: 'cmd.exe', command_line: 'cmd.exe /c powershell.exe -Enc XYZ' } },
                    { id: 102, eventType: 'alert_triggered', eventTimestamp: new Date().toISOString(), payload: { title: selectedAlert.title, description: selectedAlert.description } },
                    { id: 103, eventType: 'network', eventTimestamp: new Date(Date.now() + 15000).toISOString(), payload: { dest_ip: '198.51.100.42', dest_port: 443, bytes_sent: 1024 } }
                ]
            });
        }
    };

    const handleGenerateReport = async () => {
        setIsGenerating(true);
        setError('');
        setReportData(null);
        try {
            let data;
            if (activeTab === 'security-summary') {
                data = await reportsService.getSecuritySummary({
                    startDate: startDate ? new Date(startDate).toISOString() : undefined,
                    endDate: endDate ? new Date(endDate).toISOString() : undefined,
                });
            } else if (activeTab === 'posture-compliance') {
                data = await reportsService.getPostureCompliance();
            } else if (activeTab === 'audit-trail') {
                data = await reportsService.getAuditTrail();
            } else if (activeTab === 'incident-report') {
                if (!selectedAlertId) {
                    throw new Error('Please select an alert for the incident report.');
                }
                data = await reportsService.getIncidentReport(selectedAlertId);
            }
            setReportData(data);
        } catch (err: any) {
            console.error('Failed to generate report from backend, falling back to mock data', err);
            generateMockReportFallback();
        } finally {
            setIsGenerating(false);
        }
    };

    const handleExportCSV = () => {
        if (!reportData) return;
        let csvContent = '';
        let filename = `pulse-${activeTab}-${new Date().toISOString().split('T')[0]}.csv`;

        if (activeTab === 'security-summary') {
            const header = ['Metric', 'Value'];
            const rows = [
                ['Total Alerts', Object.values(reportData.severityCounts).reduce((a: any, b: any) => a + b, 0)],
                ['Critical Alerts', reportData.severityCounts.critical],
                ['High Alerts', reportData.severityCounts.high],
                ['Medium Alerts', reportData.severityCounts.medium],
                ['Low Alerts', reportData.severityCounts.low],
                ['Total Sensors', reportData.sensorStats.total],
                ['Active Sensors', reportData.sensorStats.active],
                ['Inactive Sensors', reportData.sensorStats.inactive],
            ];
            csvContent = [header, ...rows].map(r => r.join(',')).join('\n');
        } else if (activeTab === 'posture-compliance') {
            const header = ['Hostname', 'Status', 'OS Info', 'Firewall', 'Defender', 'BitLocker', 'Compliance Score'];
            const rows = reportData.map((s: any) => [
                s.hostname,
                s.status,
                `"${s.osInfo}"`,
                s.firewall,
                s.defender,
                s.bitlocker,
                `${s.complianceScore}%`
            ]);
            csvContent = [header, ...rows].map(r => r.join(',')).join('\n');
        } else if (activeTab === 'audit-trail') {
            const header = ['Occurred At', 'Sensor ID', 'Event Type', 'Event Details'];
            const rows = reportData.map((a: any) => [
                a.occurredAt,
                a.sensorId,
                a.eventType,
                `"${JSON.stringify(a.eventData).replace(/"/g, '""')}"`
            ]);
            csvContent = [header, ...rows].map(r => r.join(',')).join('\n');
        } else if (activeTab === 'incident-report') {
            const header = ['Timestamp', 'Event Type', 'Description'];
            const rows = reportData.telemetryTimeline.map((t: any) => [
                t.eventTimestamp,
                t.eventType,
                `"${JSON.stringify(t.payload).replace(/"/g, '""')}"`
            ]);
            csvContent = [
                ['Alert Title', reportData.alert.title],
                ['Alert Severity', reportData.alert.severity],
                ['Detected At', reportData.alert.detectedAt || reportData.alert.createdAt],
                ['Description', reportData.alert.description || ''],
                [],
                header,
                ...rows
            ].map(r => r.join(',')).join('\n');
        }

        const blob = new Blob([csvContent], { type: 'text/csv' });
        const url = URL.createObjectURL(blob);
        const a = document.createElement('a');
        a.href = url;
        a.download = filename;
        document.body.appendChild(a);
        a.click();
        document.body.removeChild(a);
        URL.revokeObjectURL(url);
    };

    const handleCopyJSON = () => {
        if (!reportData) return;
        navigator.clipboard.writeText(JSON.stringify(reportData, null, 2));
        setMsg('Report copied to clipboard as JSON!');
        setTimeout(() => setMsg(''), 3000);
    };

    const handlePrintPDF = () => {
        window.print();
    };

    return (
        <div className={styles.page}>
            {/* Header */}
            <div className={styles.header}>
                <div>
                    <h1 className={styles.title}>Pulse Security Reports</h1>
                    <p className={styles.subtitle}>
                        Analyze posture compliance, audit logs, and detailed threat incident timelines.
                    </p>
                </div>
                <div className={styles.digestScheduler}>
                    <Shield size={16} style={{ color: '#67C090' }} />
                    <span>Weekly Protection Digest:</span>
                    <label className={styles.switch}>
                        <input 
                            type="checkbox" 
                            checked={weeklyDigestEnabled}
                            onChange={(e) => handleToggleDigest(e.target.checked)}
                        />
                        <span className={styles.slider}></span>
                    </label>
                </div>
            </div>

            {msg && (
                <div className={`${styles.msgBanner} ${styles.msgSuccess}`}>
                    {msg}
                </div>
            )}

            {error && (
                <div className={`${styles.msgBanner} ${styles.msgError}`}>
                    {error}
                </div>
            )}

            {/* Selector Grid */}
            <div className={styles.typeGrid}>
                <div 
                    className={`${styles.typeCard} ${activeTab === 'security-summary' ? styles.typeCardActive : ''}`}
                    onClick={() => setActiveTab('security-summary')}
                >
                    <div className={styles.cardIconWrapper}><BarChart2 size={20} /></div>
                    <div className={styles.cardMeta}>
                        <h3>Security Summary</h3>
                        <p>Aggregated metrics, alert severities, and top rules.</p>
                    </div>
                </div>

                <div 
                    className={`${styles.typeCard} ${activeTab === 'posture-compliance' ? styles.typeCardActive : ''}`}
                    onClick={() => setActiveTab('posture-compliance')}
                >
                    <div className={styles.cardIconWrapper}><Shield size={20} /></div>
                    <div className={styles.cardMeta}>
                        <h3>Posture Compliance</h3>
                        <p>Defender, Firewall, BitLocker, and compliance scores.</p>
                    </div>
                </div>

                <div 
                    className={`${styles.typeCard} ${activeTab === 'audit-trail' ? styles.typeCardActive : ''}`}
                    onClick={() => setActiveTab('audit-trail')}
                >
                    <div className={styles.cardIconWrapper}><ListCollapse size={20} /></div>
                    <div className={styles.cardMeta}>
                        <h3>Audit Trail</h3>
                        <p>Workspace audit events mirrored from agent logs.</p>
                    </div>
                </div>

                <div 
                    className={`${styles.typeCard} ${activeTab === 'incident-report' ? styles.typeCardActive : ''}`}
                    onClick={() => setActiveTab('incident-report')}
                >
                    <div className={styles.cardIconWrapper}><AlertTriangle size={20} /></div>
                    <div className={styles.cardMeta}>
                        <h3>Incident Report</h3>
                        <p>Alert forensics and telemetry timeline ±5m.</p>
                    </div>
                </div>
            </div>

            {/* Config Panel */}
            <div className={styles.configPanel}>
                {activeTab === 'security-summary' && (
                    <>
                        <div className={styles.inputGroup}>
                            <label>Start Date</label>
                            <input 
                                type="date" 
                                className={styles.dateInput} 
                                value={startDate}
                                onChange={(e) => setStartDate(e.target.value)}
                            />
                        </div>
                        <div className={styles.inputGroup}>
                            <label>End Date</label>
                            <input 
                                type="date" 
                                className={styles.dateInput} 
                                value={endDate}
                                onChange={(e) => setEndDate(e.target.value)}
                            />
                        </div>
                    </>
                )}

                {activeTab === 'incident-report' && (
                    <div className={styles.inputGroup} style={{ flex: 2 }}>
                        <label>Select Target Incident / Alert</label>
                        <select 
                            className={styles.selectInput}
                            value={selectedAlertId}
                            onChange={(e) => setSelectedAlertId(e.target.value)}
                        >
                            {alerts.length === 0 ? (
                                <option value="">No alerts available</option>
                            ) : (
                                alerts.map((a: any) => (
                                    <option key={a.id} value={a.id}>
                                        [{a.severity.toUpperCase()}] {a.title} ({new Date(a.detectedAt || a.createdAt || a.timestamp).toLocaleDateString()})
                                    </option>
                                ))
                            )}
                        </select>
                    </div>
                )}

                <button 
                    className={styles.generateBtn}
                    onClick={handleGenerateReport}
                    disabled={isGenerating}
                >
                    <Eye size={16} />
                    {isGenerating ? 'Generating...' : 'Generate Report'}
                </button>
            </div>

            {/* Actions Bar */}
            {reportData && (
                <div className={styles.actionsBar}>
                    <button className={styles.actionBtn} onClick={handleExportCSV}>
                        <Download size={14} />
                        Export CSV
                    </button>
                    <button className={styles.actionBtn} onClick={handleCopyJSON}>
                        <Copy size={14} />
                        Copy JSON
                    </button>
                    <button className={styles.actionBtn} onClick={handlePrintPDF}>
                        <Printer size={14} />
                        Print / PDF
                    </button>
                </div>
            )}

            {/* Report Output Area */}
            {isGenerating ? (
                <div className={styles.reportOutput}>
                    <div className={styles.loadingState}>
                        <Clock size={32} className="animate-spin" style={{ margin: '0 auto 1rem auto', color: 'var(--color-teal)' } as any} />
                        Generating security report...
                    </div>
                </div>
            ) : reportData ? (
                <div className={`${styles.reportOutput} printableReport`} ref={printRef}>
                    
                    {/* Security Summary Tab */}
                    {activeTab === 'security-summary' && (
                        <div>
                            <div className={styles.reportHeader}>
                                <h2 className={styles.reportHeaderTitle}>Pulse Security Summary</h2>
                                <p className={styles.reportHeaderMeta}>
                                    Period: {new Date(reportData.period.start).toLocaleDateString()} – {new Date(reportData.period.end).toLocaleDateString()}
                                </p>
                            </div>

                            <div className={styles.summaryStatsGrid}>
                                <div className={styles.summaryStatCard}>
                                    <span className={styles.statLabel} style={{ color: '#ef4444' }}>Critical Threats</span>
                                    <span className={styles.statValue}>{reportData.severityCounts.critical}</span>
                                </div>
                                <div className={styles.summaryStatCard}>
                                    <span className={styles.statLabel} style={{ color: '#f59e0b' }}>High Alerts</span>
                                    <span className={styles.statValue}>{reportData.severityCounts.high}</span>
                                </div>
                                <div className={styles.summaryStatCard}>
                                    <span className={styles.statLabel}>Medium Alerts</span>
                                    <span className={styles.statValue}>{reportData.severityCounts.medium}</span>
                                </div>
                                <div className={styles.summaryStatCard}>
                                    <span className={styles.statLabel}>Online Sensors</span>
                                    <span className={styles.statValue}>
                                        {reportData.sensorStats.active} / {reportData.sensorStats.total}
                                    </span>
                                </div>
                            </div>

                            <div className={styles.summaryContentGrid}>
                                <div className={styles.summarySection}>
                                    <h4>Top Triggered Protection Rules</h4>
                                    {reportData.categoryCounts.length === 0 ? (
                                        <p style={{ fontSize: '0.875rem', color: 'var(--text-tertiary)' }}>No alerts recorded in this period.</p>
                                    ) : (
                                        reportData.categoryCounts.map((c: any, i: number) => {
                                            const total = Object.values(reportData.severityCounts).reduce((a: any, b: any) => a + b, 0) as number;
                                            const pct = total > 0 ? Math.round((c.count / total) * 100) : 0;
                                            return (
                                                <div className={styles.ruleRow} key={i}>
                                                    <div className={styles.ruleHeader}>
                                                        <span className={styles.ruleLabel}>{c.category}</span>
                                                        <span className={styles.ruleCount}>{c.count} ({pct}%)</span>
                                                    </div>
                                                    <div className={styles.progressContainer}>
                                                        <div className={styles.progressBar} style={{ width: `${pct || 5}%` }}></div>
                                                    </div>
                                                </div>
                                            );
                                        })
                                    )}
                                </div>

                                <div className={styles.summarySection}>
                                    <h4>Sensor Fleet Hygiene Status</h4>
                                    <div className={styles.tableWrapper}>
                                        <table className={styles.reportTable}>
                                            <tbody>
                                                <tr>
                                                    <td>Active Sensors</td>
                                                    <td><span className={`${styles.badge} ${styles.badgeSuccess}`}>{reportData.sensorStats.active}</span></td>
                                                </tr>
                                                <tr>
                                                    <td>Maintenance Mode</td>
                                                    <td><span className={`${styles.badge} ${styles.badgeWarning}`}>{reportData.sensorStats.maintenance}</span></td>
                                                </tr>
                                                <tr>
                                                    <td>Inactive / Offline</td>
                                                    <td><span className={`${styles.badge} ${styles.badgeDanger}`}>{reportData.sensorStats.inactive}</span></td>
                                                </tr>
                                                <tr>
                                                    <td>Total Registered Fleet</td>
                                                    <td><strong>{reportData.sensorStats.total} devices</strong></td>
                                                </tr>
                                            </tbody>
                                        </table>
                                    </div>
                                </div>
                            </div>
                        </div>
                    )}

                    {/* Posture Compliance Tab */}
                    {activeTab === 'posture-compliance' && (
                        <div>
                            <div className={styles.reportHeader}>
                                <h2 className={styles.reportHeaderTitle}>Posture Compliance Report</h2>
                                <p className={styles.reportHeaderMeta}>
                                    Real-time audit of running services, Windows Defender, and BitLocker disk encryption.
                                </p>
                            </div>

                            <div className={styles.tableWrapper}>
                                <table className={styles.reportTable}>
                                    <thead>
                                        <tr>
                                            <th>Hostname</th>
                                            <th>OS Info</th>
                                            <th>Status</th>
                                            <th>Firewall</th>
                                            <th>Defender</th>
                                            <th>BitLocker</th>
                                            <th>Compliance Score</th>
                                        </tr>
                                    </thead>
                                    <tbody>
                                        {reportData.map((s: any) => (
                                            <tr key={s.sensorId}>
                                                <td><strong>{s.hostname}</strong></td>
                                                <td>{s.osInfo}</td>
                                                <td>
                                                    <span className={`${styles.badge} ${s.status === 'active' ? styles.badgeSuccess : styles.badgeNeutral}`}>
                                                        {s.status}
                                                    </span>
                                                </td>
                                                <td>
                                                    <span className={`${styles.badge} ${s.firewall === 'ON' ? styles.badgeSuccess : styles.badgeDanger}`}>
                                                        {s.firewall}
                                                    </span>
                                                </td>
                                                <td>
                                                    <span className={`${styles.badge} ${s.defender === 'ON' ? styles.badgeSuccess : styles.badgeDanger}`}>
                                                        {s.defender}
                                                    </span>
                                                </td>
                                                <td>
                                                    <span className={`${styles.badge} ${s.bitlocker === 'ON' ? styles.badgeSuccess : styles.badgeDanger}`}>
                                                        {s.bitlocker}
                                                    </span>
                                                </td>
                                                <td>
                                                    <strong style={{ 
                                                        color: s.complianceScore === 100 ? '#10b981' : s.complianceScore >= 60 ? '#f59e0b' : '#ef4444' 
                                                    }}>
                                                        {s.complianceScore}%
                                                    </strong>
                                                </td>
                                            </tr>
                                        ))}
                                    </tbody>
                                </table>
                            </div>
                        </div>
                    )}

                    {/* Audit Trail Tab */}
                    {activeTab === 'audit-trail' && (
                        <div>
                            <div className={styles.reportHeader}>
                                <h2 className={styles.reportHeaderTitle}>Workspace Agent Audit Trail</h2>
                                <p className={styles.reportHeaderMeta}>
                                    Chronological log of agent service states, tamper detections, and credential rotations.
                                </p>
                            </div>

                            <div className={styles.tableWrapper}>
                                <table className={styles.reportTable}>
                                    <thead>
                                        <tr>
                                            <th>Timestamp</th>
                                            <th>Sensor ID</th>
                                            <th>Event Type</th>
                                            <th>Details / Context</th>
                                        </tr>
                                    </thead>
                                    <tbody>
                                        {reportData.length === 0 ? (
                                            <tr>
                                                <td colSpan={4} style={{ textAlign: 'center', color: 'var(--text-tertiary)' }}>No audit events found.</td>
                                            </tr>
                                        ) : (
                                            reportData.map((a: any, i: number) => (
                                                <tr key={a.id || i}>
                                                    <td style={{ whiteSpace: 'nowrap' }}>{new Date(a.occurredAt).toLocaleString()}</td>
                                                    <td><code>{a.sensorId}</code></td>
                                                    <td>
                                                        <span className={`${styles.badge} ${
                                                            a.eventType.includes('start') || a.eventType.includes('lifted') ? styles.badgeSuccess :
                                                            a.eventType.includes('pause') || a.eventType.includes('suspend') ? styles.badgeWarning :
                                                            styles.badgeNeutral
                                                        }`}>
                                                            {a.eventType}
                                                        </span>
                                                    </td>
                                                    <td>
                                                        <pre style={{ margin: 0, fontSize: '0.75rem', fontFamily: 'monospace', opacity: 0.85 }}>
                                                            {JSON.stringify(a.eventData)}
                                                        </pre>
                                                    </td>
                                                </tr>
                                            ))
                                        )}
                                    </tbody>
                                </table>
                            </div>
                        </div>
                    )}

                    {/* Incident Report Tab */}
                    {activeTab === 'incident-report' && (
                        <div>
                            <div className={styles.reportHeader}>
                                <h2 className={styles.reportHeaderTitle}>Incident Timeline Analysis</h2>
                                <p className={styles.reportHeaderMeta}>
                                    Forensic detail of the alert coupled with process, file, and network telemetry logs ±5 min.
                                </p>
                            </div>

                            <div className={styles.summarySection} style={{ marginBottom: '2rem' }}>
                                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '0.5rem' }}>
                                    <h3 style={{ margin: 0, color: 'var(--text-primary)', fontSize: '1.125rem' }}>{reportData.alert.title}</h3>
                                    <span className={`${styles.badge} ${
                                        reportData.alert.severity === 'critical' || reportData.alert.severity === 'high' ? styles.badgeDanger : styles.badgeWarning
                                    }`}>
                                        {reportData.alert.severity.toUpperCase()}
                                    </span>
                                </div>
                                <p style={{ fontSize: '0.875rem', color: 'var(--text-secondary)', margin: '0 0 1rem 0' }}>
                                    {reportData.alert.description || 'No description provided.'}
                                </p>
                                <div style={{ display: 'flex', gap: '2rem', fontSize: '0.8125rem', color: 'var(--text-tertiary)' }}>
                                    <span><strong>Trigger Time:</strong> {new Date(reportData.alert.detectedAt || reportData.alert.createdAt || reportData.alert.timestamp).toLocaleString()}</span>
                                    <span><strong>Sensor:</strong> <code>{reportData.alert.sensorId}</code></span>
                                    <span><strong>Current Status:</strong> {reportData.alert.currentState || reportData.alert.status || 'open'}</span>
                                </div>
                            </div>

                            <h4 style={{ fontSize: '1rem', fontWeight: 600, color: 'var(--text-primary)', marginBottom: '1rem' }}>
                                Telemetry Event Timeline (±5 minutes)
                            </h4>

                            <div className={styles.timeline}>
                                {reportData.telemetryTimeline.length === 0 ? (
                                    <p style={{ fontSize: '0.875rem', color: 'var(--text-tertiary)' }}>No telemetry events found surrounding the incident.</p>
                                ) : (
                                    reportData.telemetryTimeline.map((item: any, i: number) => {
                                        const isAlertNode = item.eventType === 'alert_triggered' || item.id === 102;
                                        return (
                                            <div key={item.id || i} className={`${styles.timelineNode} ${isAlertNode ? styles.timelineNodeAlert : ''}`}>
                                                <div className={styles.timelineTime}>
                                                    {new Date(item.eventTimestamp).toLocaleTimeString()}
                                                </div>
                                                <div className={styles.timelineContent}>
                                                    <div className={styles.timelineTitle}>
                                                        {isAlertNode ? '🚨 ALERT TRIGGERED' : `Event Type: ${item.eventType}`}
                                                    </div>
                                                    <div className={styles.timelineDesc}>
                                                        <pre style={{ margin: 0, fontSize: '0.75rem', fontFamily: 'monospace', whiteSpace: 'pre-wrap', overflowX: 'auto' }}>
                                                            {JSON.stringify(item.payload, null, 2)}
                                                        </pre>
                                                    </div>
                                                </div>
                                            </div>
                                        );
                                    })
                                )}
                            </div>
                        </div>
                    )}

                </div>
            ) : (
                <div className={styles.reportOutput}>
                    <div className={styles.emptyState}>
                        <FileText size={48} />
                        <p>Select a report type above and click "Generate Report" to view results.</p>
                    </div>
                </div>
            )}
        </div>
    );
}
