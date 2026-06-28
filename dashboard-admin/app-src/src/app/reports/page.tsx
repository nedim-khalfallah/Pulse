'use client';

import { useState, useEffect } from 'react';
import { 
    Download, Check, Plus
} from 'lucide-react';
import { reportsService, usersService } from '@/lib/api-services';
import apiClient from '@/lib/api-client';
import { useTranslation } from '@/i18n/provider';
import styles from './reports.module.css';

interface ReportItem {
    id: string;
    title: string;
    date: string;
    period: string;
    format: string;
    type?: string;
    recipient?: string;
    modules?: string;
}

interface ScheduledReport {
    id: string;
    title: string;
    schedule: string;
    format: string;
    recipients: string;
    active: boolean;
}

interface UserEmail {
    id: string;
    email: string;
}

export default function ReportsPage() {
    const { t, locale } = useTranslation();

    // Tab State: 'mgr' (Security summary) or 'analyst' (Report builder)
    const [activeTab, setActiveTab] = useState<'mgr' | 'analyst'>('mgr');
    
    // Status and toast messaging
    const [msg, setMsg] = useState('');
    const [error, setError] = useState('');
    const [isGenerating, setIsGenerating] = useState(false);

    // Live statistics from the backend
    const [stats, setStats] = useState<any>(null);

    // Live lists of reports from backend database
    const [mgrReports, setMgrReports] = useState<ReportItem[]>([]);
    const [analystReports, setAnalystReports] = useState<ReportItem[]>([]);

    // Live list of users (recipients) from backend database
    const [userList, setUserList] = useState<UserEmail[]>([]);
    const [recipients, setRecipients] = useState<string[]>([]);
    const [newRecipient, setNewRecipient] = useState('');

    // Scheduled reports configuration (persisted dynamically in localStorage)
    const [scheduledReports, setScheduledReports] = useState<ScheduledReport[]>([]);

    // ────────────────────────────────────────────────────────────────────────
    // Tab 1: Manager View (Security summary) Options
    // ────────────────────────────────────────────────────────────────────────
    const [mgrPeriod, setMgrPeriod] = useState('This week');
    const [mgrModules, setMgrModules] = useState({
        alerts: true,
        coverage: true,
        actions: true,
        exclusions: false,
        compliance: false
    });
    const [mgrFormat, setMgrFormat] = useState<'PDF' | 'Word'>('PDF');

    // ────────────────────────────────────────────────────────────────────────
    // Tab 2: Analyst View (Report builder) Options
    // ────────────────────────────────────────────────────────────────────────
    const [customFrom, setCustomFrom] = useState('');
    const [customTo, setCustomTo] = useState('');
    const [scope, setScope] = useState<'all' | 'device' | 'threat' | 'analyst'>('all');
    const [scopeDetail, setScopeDetail] = useState('');
    const [analystModules, setAnalystModules] = useState({
        alerts: true,
        mttr: true,
        containment: true,
        exclusions: true,
        topIps: false,
        falsePositives: false,
        rawLogs: false
    });
    const [comparePeriod, setComparePeriod] = useState<boolean>(true);
    const [exportFormat, setExportFormat] = useState<'PDF' | 'CSV' | 'JSON'>('PDF');

    // ────────────────────────────────────────────────────────────────────────
    // Data Loading & API Hookups
    // ────────────────────────────────────────────────────────────────────────

    // Fetch reports and map to UI list
    const fetchAllReports = async () => {
        try {
            const list = await reportsService.getSystemReports();
            
            const mapReportEntityToUI = (r: any): ReportItem => {
                let displayType = t('reports.types.system_report');
                if (r.type === 'alerts_summary') displayType = t('reports.types.alerts_summary');
                else if (r.type === 'system_health') displayType = t('reports.types.system_health');
                else if (r.type === 'client_activity') displayType = t('reports.types.client_activity');
                else if (r.type === 'sensor_status') displayType = t('reports.types.sensor_status');
                else if (r.type === 'custom') displayType = t('reports.types.custom_report');

                let start = r.parameters?.startDate;
                let end = r.parameters?.endDate;
                let rangeText = t('reports.all_time');
                if (start && end) {
                    const startStr = new Date(start).toLocaleDateString(locale === 'en' ? 'en-US' : 'fr-FR', { month: 'short', day: 'numeric' });
                    const endStr = new Date(end).toLocaleDateString(locale === 'en' ? 'en-US' : 'fr-FR', { month: 'short', day: 'numeric' });
                    rangeText = t('reports.range_to', { start: startStr, end: endStr });
                } else if (start) {
                    rangeText = t('reports.range_from', { date: new Date(start).toLocaleDateString(locale === 'en' ? 'en-US' : 'fr-FR') });
                } else if (end) {
                    rangeText = t('reports.range_to_single', { date: new Date(end).toLocaleDateString(locale === 'en' ? 'en-US' : 'fr-FR') });
                }

                // Zero hyphen status checks
                let statusText = t('reports.statuses.unknown');
                if (r.status === 'completed') statusText = t('reports.statuses.ready');
                else if (r.status === 'generating') statusText = t('reports.statuses.generating');
                else if (r.status === 'pending') statusText = t('reports.statuses.pending');
                else if (r.status === 'failed') statusText = t('reports.statuses.failed');

                return {
                    id: r.id.toString(),
                    title: r.name || displayType,
                    date: new Date(r.createdAt || r.generatedAt).toLocaleDateString(locale === 'en' ? 'en-US' : 'fr-FR', { month: 'short', day: 'numeric' }),
                    period: rangeText,
                    format: (r.format || 'pdf').toUpperCase(),
                    type: r.requestedBy ? t('reports.requested_by_admin') : t('reports.auto_scheduled'),
                    recipient: r.requester?.email || t('reports.system_generated'),
                    modules: t('reports.status_label', { status: statusText })
                };
            };

            const mappedMgr = list.filter((r: any) => 
                r.type === 'alerts_summary' || r.type === 'system_health' || r.type === 'client_activity'
            ).map(mapReportEntityToUI);

            const mappedAnalyst = list.filter((r: any) => 
                r.type === 'sensor_status' || r.type === 'custom'
            ).map(mapReportEntityToUI);

            setMgrReports(mappedMgr);
            setAnalystReports(mappedAnalyst);
        } catch (err) {
            console.error(t('reports.logs.load_reports_failed'), err);
        }
    };

    // Load dynamic users list
    const loadRecipients = async () => {
        try {
            const users = await usersService.getUsers();
            setUserList(users.map(u => ({ id: u.id.toString(), email: u.email })));
            setRecipients(users.map(u => u.email).filter(Boolean));
        } catch (err) {
            console.warn(t('reports.logs.load_recipients_failed'), err);
        }
    };

    // Initialize all dynamic data on mount
    useEffect(() => {
        const fetchStats = async () => {
            try {
                const data = await reportsService.getStatistics();
                setStats(data);
            } catch (err) {
                console.warn(t('reports.logs.fetch_stats_failed'));
            }
        };
        
        fetchStats();
        fetchAllReports();
        loadRecipients();

        // Load automated schedules
        const stored = localStorage.getItem('pulse_scheduled_reports');
        if (stored) {
            try {
                setScheduledReports(JSON.parse(stored));
            } catch (e) {
                setScheduledReports([]);
            }
        } else {
            setScheduledReports([]);
        }
    }, []);

    // Helper to persist scheduled reports
    const saveSchedules = (list: ScheduledReport[]) => {
        setScheduledReports(list);
        localStorage.setItem('pulse_scheduled_reports', JSON.stringify(list));
    };

    // Add email recipient user to database
    const handleAddRecipient = async () => {
        const trimmed = newRecipient.trim();
        if (!trimmed) return;
        
        if (trimmed.includes('-')) {
            setError(t('reports.errors.hyphen_email'));
            setTimeout(() => setError(''), 4000);
            return;
        }

        if (!trimmed.includes('@') || !trimmed.includes('.')) {
            setError(t('reports.errors.invalid_email'));
            setTimeout(() => setError(''), 4000);
            return;
        }

        if (recipients.includes(trimmed)) {
            setError(t('reports.errors.email_exists'));
            setTimeout(() => setError(''), 4000);
            return;
        }

        try {
            const usernamePart = trimmed.split('@')[0];
            await usersService.createUser({
                email: trimmed,
                password: 'TempPassword123!',
                fullName: usernamePart,
                role: 'analyst'
            });
            
            // Reload from backend to keep it perfectly in sync
            await loadRecipients();
            setNewRecipient('');
            setMsg(t('reports.messages.recipient_added'));
            setTimeout(() => setMsg(''), 3000);
        } catch (err) {
            setError(t('reports.errors.add_failed'));
            setTimeout(() => setError(''), 4000);
        }
    };

    // Remove recipient user from database
    const handleRemoveRecipient = async (email: string) => {
        const userObj = userList.find(u => u.email === email);
        if (!userObj) {
            setRecipients(recipients.filter(r => r !== email));
            return;
        }

        try {
            await usersService.deleteUser(userObj.id);
            await loadRecipients();
            setMsg(t('reports.messages.recipient_removed'));
            setTimeout(() => setMsg(''), 3000);
        } catch (err) {
            setError(t('reports.errors.remove_failed'));
            setTimeout(() => setError(''), 4000);
        }
    };

    // Generate manager report now (Security summary)
    const handleGenerateMgrReport = async () => {
        setIsGenerating(true);
        setError('');
        
        // Calculate start date based on mgrPeriod selection
        let startDate: string | undefined = undefined;
        const now = new Date();
        if (mgrPeriod === 'This week') {
            const day = now.getDay();
            const diff = now.getDate() - day + (day === 0 ? -6 : 1); // Monday
            startDate = new Date(now.setDate(diff)).toISOString().split('T')[0];
        } else if (mgrPeriod === 'Last 7 days') {
            startDate = new Date(now.getTime() - 7 * 24 * 60 * 60 * 1000).toISOString().split('T')[0];
        } else if (mgrPeriod === 'Last 30 days') {
            startDate = new Date(now.getTime() - 30 * 24 * 60 * 60 * 1000).toISOString().split('T')[0];
        } else if (mgrPeriod === 'This month') {
            startDate = new Date(now.getFullYear(), now.getMonth(), 1).toISOString().split('T')[0];
        }
        const endDate = new Date().toISOString().split('T')[0];

        try {
            const periodKey = mgrPeriod.replace(/\s+/g, '_').toLowerCase();
            const localizedPeriod = t(`reports.periods.${periodKey}`).toLowerCase();
            const reportName = mgrModules.compliance 
                ? `Compliance Snapshot — Tunisian SME Audit (${localizedPeriod})`
                : `${t('reports.alerts_summary_label')} ${localizedPeriod}`;
            const reportType = mgrModules.compliance ? 'system_health' : 'alerts_summary';
            const format = mgrFormat.toLowerCase() === 'pdf' ? 'pdf' : 'html';

            await reportsService.createSystemReport({
                name: reportName,
                type: reportType,
                format,
                parameters: {
                    startDate,
                    endDate
                }
            });

            setMsg(t('reports.messages.mgr_report_submitted'));
            setTimeout(() => setMsg(''), 3000);
            
            // Reload previous reports to display pending/generating status
            await fetchAllReports();
        } catch (err) {
            setError(t('reports.errors.mgr_report_failed'));
            setTimeout(() => setError(''), 4000);
        } finally {
            setIsGenerating(false);
        }
    };

    // Build custom analyst report (Report builder)
    const handleGenerateAnalystReport = async () => {
        setIsGenerating(true);
        setError('');

        let scopeLabel = t('reports.scopes.all_devices');
        if (scope === 'device') scopeLabel = scopeDetail ? t('reports.scopes.device_detail', { detail: scopeDetail }) : t('reports.scopes.device_specific');
        if (scope === 'threat') scopeLabel = scopeDetail ? t('reports.scopes.threat_detail', { detail: scopeDetail }) : t('reports.scopes.threat_specific');
        if (scope === 'analyst') scopeLabel = scopeDetail ? t('reports.scopes.analyst_detail', { detail: scopeDetail }) : t('reports.scopes.analyst_specific');

        const name = t('reports.custom_report_name', { scope: scopeLabel });
        const format = exportFormat.toLowerCase(); // pdf, csv, or json

        const parameters: any = {
            startDate: customFrom || undefined,
            endDate: customTo || undefined,
        };
        if (scope !== 'all') {
            parameters.statuses = [scope];
            parameters.severities = [scopeDetail];
        }

        try {
            await reportsService.createSystemReport({
                name,
                type: 'custom',
                format,
                parameters
            });

            setMsg(t('reports.messages.analyst_report_submitted'));
            setTimeout(() => setMsg(''), 3000);
            await fetchAllReports();
        } catch (err) {
            setError(t('reports.errors.analyst_report_failed'));
            setTimeout(() => setError(''), 4000);
        } finally {
            setIsGenerating(false);
        }
    };

    // Toggle scheduled report active state
    const handleToggleSchedule = (id: string) => {
        const updated = scheduledReports.map(item => {
            if (item.id === id) {
                return { ...item, active: !item.active };
            }
            return item;
        });
        saveSchedules(updated);
        setMsg(t('reports.messages.schedule_updated'));
        setTimeout(() => setMsg(''), 3000);
    };

    // Add new scheduled report
    const handleAddScheduledReport = () => {
        const newSched: ScheduledReport = {
            id: `sched-${Date.now()}`,
            title: `Custom compliance export ${scheduledReports.length + 1}`,
            schedule: 'Every Friday 17:00',
            format: 'PDF',
            recipients: '1 recipient',
            active: true
        };
        saveSchedules([...scheduledReports, newSched]);
        setMsg(t('reports.messages.schedule_added'));
        setTimeout(() => setMsg(''), 3000);
    };

    // Download an existing report file from backend
    const handleDownloadExistingReport = async (report: ReportItem) => {
        setMsg(t('reports.messages.download_starting'));
        try {
            const response = await apiClient.get(`/superadmin/reports/${report.id}/download`, {
                responseType: 'blob'
            });
            const url = window.URL.createObjectURL(new Blob([response.data]));
            const link = document.createElement('a');
            link.href = url;
            
            let ext = 'pdf';
            if (report.format.toLowerCase().includes('csv')) ext = 'csv';
            else if (report.format.toLowerCase().includes('json')) ext = 'json';
            else if (report.format.toLowerCase().includes('html')) ext = 'html';
            
            link.setAttribute('download', `${report.title.toLowerCase().replace(/\s+/g, ' ')}.${ext}`);
            document.body.appendChild(link);
            link.click();
            link.remove();
            window.URL.revokeObjectURL(url);
            
            setMsg(t('reports.messages.download_completed'));
            setTimeout(() => setMsg(''), 3000);
        } catch (err) {
            console.error('Failed to download report:', err);
            setError(t('reports.errors.download_failed'));
            setTimeout(() => setError(''), 4000);
        }
    };

    const getScopePlaceholder = () => {
        if (scope === 'device') return t('reports.placeholders.enter_hostname');
        if (scope === 'threat') return t('reports.placeholders.enter_threat_name');
        return t('reports.placeholders.enter_analyst_email');
    };

    return (
        <div className={styles.page}>
            {/* Shared Header Layout */}
            <div className={styles.header}>
                <div className={styles.titleContainer}>
                    <h1 className={styles.pageTitle}>{t('reports.page_title')}</h1>
                    <p className={styles.pageSubtitle}>{t('reports.page_subtitle')}</p>
                </div>
                <div className={styles.tabContainer}>
                    <button 
                        id="tab-mgr"
                        onClick={() => setActiveTab('mgr')}
                        className={`${styles.tabButton} ${activeTab === 'mgr' ? styles.tabButtonActive : ''}`}
                    >
                        {t('reports.tabs.security_summary')}
                    </button>
                    <button 
                        id="tab-analyst"
                        onClick={() => setActiveTab('analyst')}
                        className={`${styles.tabButton} ${activeTab === 'analyst' ? styles.tabButtonActive : ''}`}
                    >
                        {t('reports.tabs.report_builder')}
                    </button>
                </div>
            </div>

            {/* Notification messages */}
            {msg && (
                <div className={`${styles.messageBannerSuccess}`}>
                    <Check size={14} />
                    <span>{msg}</span>
                </div>
            )}

            {error && (
                <div className={`${styles.messageBannerError}`}>
                    <span>{error}</span>
                </div>
            )}

            {/* ──────────────────────────────────────────────────────────────────────── */}
            {/* Tab 1: Manager View (Security summary) */}
            {/* ──────────────────────────────────────────────────────────────────────── */}
            {activeTab === 'mgr' && (
                <div id="mgr-view">
                    {/* KPI Cards Row */}
                    <div className={styles.statsGrid}>
                        <div className={styles.statCard}>
                            <p className={styles.statTitle}>{t('reports.stats.reports_generated')}</p>
                            <p className={styles.statValue}>{mgrReports.length}</p>
                            <p className={styles.statMeta}>{t('reports.stats.last_30_days')}</p>
                        </div>
                        <div className={styles.statCard}>
                            <p className={styles.statTitle}>{t('reports.stats.next_scheduled_report')}</p>
                            <p className={styles.statValue}>{t('reports.stats.mon')}</p>
                            <p className={styles.statMeta}>{t('reports.stats.every_monday_recipients', { count: 2 })}</p>
                        </div>
                        <div className={styles.statCard}>
                            <p className={styles.statTitle}>{t('reports.stats.last_report_sent')}</p>
                            <p className={styles.statValue}>{t('reports.stats.mon')}</p>
                            <p className={styles.statMeta}>{t('reports.stats.delivered_meta', { date: t('reports.stats.june_16'), count: 2 })}</p>
                        </div>
                    </div>

                    {/* Double Column Grid */}
                    <div className={styles.layoutGrid}>
                        {/* Left Column widgets */}
                        <div className={styles.leftColumn}>
                            {/* Generate a report now Card */}
                            <div className={styles.cardPanel}>
                                <p className={styles.panelTitle}>{t('reports.generate_report_title')}</p>
                                <p className={styles.panelSubtitle}>{t('reports.generate_report_subtitle')}</p>

                                <p className={styles.fieldLabel}>{t('reports.field_time_period')}</p>
                                <select 
                                    className={styles.selectInput}
                                    value={mgrPeriod}
                                    onChange={(e) => setMgrPeriod(e.target.value)}
                                >
                                    <option value="This week">{t('reports.periods.this_week')}</option>
                                    <option value="Last 7 days">{t('reports.periods.last_7_days')}</option>
                                    <option value="Last 30 days">{t('reports.periods.last_30_days')}</option>
                                    <option value="This month">{t('reports.periods.this_month')}</option>
                                    <option value="Custom range">{t('reports.periods.custom_range')}</option>
                                </select>

                                <p className={styles.fieldLabel}>{t('reports.field_what_to_include')}</p>
                                <div className={styles.checkboxGroup}>
                                    <label className={styles.checkboxLabel}>
                                        <input 
                                            type="checkbox" 
                                            checked={mgrModules.alerts}
                                            onChange={(e) => setMgrModules({ ...mgrModules, alerts: e.target.checked })}
                                        />
                                        <span>{t('reports.includes.alerts_summary')}</span>
                                    </label>
                                    <label className={styles.checkboxLabel}>
                                        <input 
                                            type="checkbox" 
                                            checked={mgrModules.coverage}
                                            onChange={(e) => setMgrModules({ ...mgrModules, coverage: e.target.checked })}
                                        />
                                        <span>{t('reports.includes.device_protection')}</span>
                                    </label>
                                    <label className={styles.checkboxLabel}>
                                        <input 
                                            type="checkbox" 
                                            checked={mgrModules.actions}
                                            onChange={(e) => setMgrModules({ ...mgrModules, actions: e.target.checked })}
                                        />
                                        <span>{t('reports.includes.actions_taken')}</span>
                                    </label>
                                    <label className={styles.checkboxLabel}>
                                        <input 
                                            type="checkbox" 
                                            checked={mgrModules.exclusions}
                                            onChange={(e) => setMgrModules({ ...mgrModules, exclusions: e.target.checked })}
                                        />
                                        <span>{t('reports.includes.exclusions_active')}</span>
                                    </label>
                                    <label className={styles.checkboxLabel}>
                                        <input 
                                            type="checkbox" 
                                            checked={mgrModules.compliance}
                                            onChange={(e) => setMgrModules({ ...mgrModules, compliance: e.target.checked })}
                                        />
                                        <span>Compliance Snapshot (Tunisian SME Audit)</span>
                                    </label>
                                </div>

                                <p className={styles.fieldLabel}>{t('reports.field_format')}</p>
                                <div className={styles.buttonGroup}>
                                    <button 
                                        className={`${styles.toggleButton} ${mgrFormat === 'PDF' ? styles.toggleButtonActive : ''}`}
                                        onClick={() => setMgrFormat('PDF')}
                                    >
                                        {t('reports.formats.pdf')}
                                    </button>
                                    <button 
                                        className={`${styles.toggleButton} ${mgrFormat === 'Word' ? styles.toggleButtonActive : ''}`}
                                        onClick={() => setMgrFormat('Word')}
                                    >
                                        {t('reports.formats.word')}
                                    </button>
                                </div>

                                <button 
                                    className={styles.actionButton}
                                    onClick={handleGenerateMgrReport}
                                    disabled={isGenerating}
                                >
                                    <Download size={14} />
                                    {isGenerating ? t('reports.buttons.generating') : t('reports.buttons.generate_and_download')}
                                </button>
                            </div>

                            {/* Weekly email report Card */}
                            <div className={styles.cardPanel}>
                                <p className={styles.panelTitle}>{t('reports.weekly_email.title')}</p>
                                <p className={styles.panelSubtitle}>{t('reports.weekly_email.subtitle')}</p>

                                <div className={styles.statusRow}>
                                    <span className={styles.statusLabel}>{t('reports.weekly_email.schedule_label')}</span>
                                    <span className={styles.statusValueSuccess}>
                                        <Check size={13} />
                                        {t('reports.weekly_email.active_monday')}
                                    </span>
                                </div>

                                <p className={styles.fieldLabel}>{t('reports.recipients_label')}</p>
                                <div className={styles.recipientsList}>
                                    {recipients.length === 0 ? (
                                        <div className={styles.recipientItem}>
                                            <span className={styles.recipientEmail}>{t('reports.no_recipients_configured')}</span>
                                        </div>
                                    ) : (
                                        recipients.map(email => (
                                            <div className={styles.recipientItem} key={email}>
                                                <span className={styles.recipientEmail}>{email}</span>
                                                <button 
                                                    className={styles.removeButton}
                                                    onClick={() => handleRemoveRecipient(email)}
                                                >
                                                    {t('reports.buttons.remove')}
                                                </button>
                                            </div>
                                        ))
                                    )}
                                </div>

                                <div className={styles.addInputRow}>
                                    <input 
                                        type="text" 
                                        placeholder={t('reports.placeholders.add_email')} 
                                        className={styles.addInput}
                                        value={newRecipient}
                                        onChange={(e) => setNewRecipient(e.target.value)}
                                        onKeyDown={(e) => { if (e.key === 'Enter') handleAddRecipient(); }}
                                    />
                                    <button 
                                        className={styles.addButton}
                                        onClick={handleAddRecipient}
                                    >
                                        {t('reports.buttons.add')}
                                    </button>
                                </div>
                            </div>
                        </div>

                        {/* Right Column widgets */}
                        <div className={styles.cardPanel}>
                            <p className={styles.panelTitle}>{t('reports.previous_reports_title')}</p>
                            <div className={styles.reportsList}>
                                {mgrReports.length === 0 ? (
                                    <div className={styles.reportItem}>
                                        <p className={styles.reportItemSubtext}>{t('reports.no_previous_reports')}</p>
                                    </div>
                                ) : (
                                    mgrReports.map(report => (
                                        <div className={styles.reportItem} key={report.id}>
                                            <div className={styles.reportItemHeader}>
                                                <span className={styles.reportItemTitle}>{report.title}</span>
                                                <span className={styles.reportItemDate}>{report.date}</span>
                                            </div>
                                            <p className={styles.reportItemSubtext}>
                                                {report.period} , {report.format} , {report.type}
                                            </p>
                                            {report.modules && (
                                                <p className={styles.reportItemModules}>{report.modules}</p>
                                            )}
                                            <button 
                                                className={styles.downloadButton}
                                                onClick={() => handleDownloadExistingReport(report)}
                                            >
                                                <Download size={12} />
                                                {t('reports.buttons.download')}
                                            </button>
                                        </div>
                                    ))
                                )}
                            </div>
                        </div>
                    </div>
                </div>
            )}

            {/* ──────────────────────────────────────────────────────────────────────── */}
            {/* Tab 2: Analyst View (Report builder) */}
            {/* ──────────────────────────────────────────────────────────────────────── */}
            {activeTab === 'analyst' && (
                <div id="analyst-view">
                    {/* KPI Cards Row */}
                    <div className={styles.statsGrid}>
                        <div className={styles.statCard}>
                            <p className={styles.statTitle}>{t('reports.stats.reports_generated')}</p>
                            <p className={styles.statValue}>
                                {stats?.alerts?.total || (analystReports.length + mgrReports.length)}
                            </p>
                            <p className={styles.statMeta}>{t('reports.stats.last_30_days_manual', { count: 3 })}</p>
                        </div>
                        <div className={styles.statCard}>
                            <p className={styles.statTitle}>{t('reports.stats.scheduled_reports')}</p>
                            <p className={styles.statValue}>
                                {scheduledReports.filter(r => r.active).length}
                            </p>
                            <p className={styles.statMeta}>{t('reports.stats.active_next_monday', { time: '07:00' })}</p>
                        </div>
                        <div className={styles.statCard}>
                            <p className={styles.statTitle}>{t('reports.stats.export_formats_used')}</p>
                            <p className={styles.statValue}>{t('reports.stats.formats_pdf_csv') || 'PDF, CSV'}</p>
                            <p className={styles.statMeta}>{t('reports.stats.json_available')}</p>
                        </div>
                    </div>

                    {/* Double Column Grid */}
                    <div className={styles.layoutGrid}>
                        {/* Left Column widgets */}
                        <div className={styles.leftColumn}>
                            {/* Build a custom report Card */}
                            <div className={styles.cardPanel}>
                                <p className={styles.panelTitle}>{t('reports.build_custom_title')}</p>
                                <p className={styles.panelSubtitle}>{t('reports.build_custom_subtitle')}</p>

                                <p className={styles.fieldLabel}>{t('reports.field_time_range')}</p>
                                <div className={styles.dateRangeRow}>
                                    <input 
                                        type="text" 
                                        placeholder={t('reports.placeholders.from')} 
                                        className={styles.dateInput}
                                        value={customFrom}
                                        onChange={(e) => setCustomFrom(e.target.value)}
                                    />
                                    <input 
                                        type="text" 
                                        placeholder={t('reports.placeholders.to')} 
                                        className={styles.dateInput}
                                        value={customTo}
                                        onChange={(e) => setCustomTo(e.target.value)}
                                    />
                                </div>

                                <p className={styles.fieldLabel}>{t('reports.field_scope')}</p>
                                <div className={styles.buttonGroup}>
                                    <button 
                                        className={`${styles.toggleButton} ${scope === 'all' ? styles.toggleButtonActive : ''}`}
                                        onClick={() => { setScope('all'); setScopeDetail(''); }}
                                    >
                                        {t('reports.scope_buttons.all_devices')}
                                    </button>
                                    <button 
                                        className={`${styles.toggleButton} ${scope === 'device' ? styles.toggleButtonActive : ''}`}
                                        onClick={() => { setScope('device'); setScopeDetail(''); }}
                                    >
                                        {t('reports.scope_buttons.specific_device')}
                                    </button>
                                    <button 
                                        className={`${styles.toggleButton} ${scope === 'threat' ? styles.toggleButtonActive : ''}`}
                                        onClick={() => { setScope('threat'); setScopeDetail(''); }}
                                    >
                                        {t('reports.scope_buttons.by_threat_type')}
                                    </button>
                                    <button 
                                        className={`${styles.toggleButton} ${scope === 'analyst' ? styles.toggleButtonActive : ''}`}
                                        onClick={() => { setScope('analyst'); setScopeDetail(''); }}
                                    >
                                        {t('reports.scope_buttons.by_analyst')}
                                    </button>
                                </div>

                                {/* Dynamic scope details input for enhanced UX */}
                                {scope !== 'all' && (
                                    <div style={{ marginBottom: '10px' }}>
                                        <input 
                                            type="text" 
                                            placeholder={getScopePlaceholder()} 
                                            className={styles.addInput}
                                            value={scopeDetail}
                                            onChange={(e) => setScopeDetail(e.target.value)}
                                            style={{ width: '100%' }}
                                        />
                                    </div>
                                )}

                                <p className={styles.fieldLabel}>{t('reports.field_data_modules')}</p>
                                <div className={styles.checkboxGroup}>
                                    <label className={styles.checkboxLabel}>
                                        <input 
                                            type="checkbox" 
                                            checked={analystModules.alerts}
                                            onChange={(e) => setAnalystModules({ ...analystModules, alerts: e.target.checked })}
                                        />
                                        <span>{t('reports.modules.alert_volume')}</span>
                                    </label>
                                    <label className={styles.checkboxLabel}>
                                        <input 
                                            type="checkbox" 
                                            checked={analystModules.mttr}
                                            onChange={(e) => setAnalystModules({ ...analystModules, mttr: e.target.checked })}
                                        />
                                        <span>{t('reports.modules.mttr_trend')}</span>
                                    </label>
                                    <label className={styles.checkboxLabel}>
                                        <input 
                                            type="checkbox" 
                                            checked={analystModules.containment}
                                            onChange={(e) => setAnalystModules({ ...analystModules, containment: e.target.checked })}
                                        />
                                        <span>{t('reports.modules.containment_actions')}</span>
                                    </label>
                                    <label className={styles.checkboxLabel}>
                                        <input 
                                            type="checkbox" 
                                            checked={analystModules.exclusions}
                                            onChange={(e) => setAnalystModules({ ...analystModules, exclusions: e.target.checked })}
                                        />
                                        <span>{t('reports.modules.exclusion_changes')}</span>
                                    </label>
                                    <label className={styles.checkboxLabel}>
                                        <input 
                                            type="checkbox" 
                                            checked={analystModules.topIps}
                                            onChange={(e) => setAnalystModules({ ...analystModules, topIps: e.target.checked })}
                                        />
                                        <span>{t('reports.modules.top_ips')}</span>
                                    </label>
                                    <label className={styles.checkboxLabel}>
                                        <input 
                                            type="checkbox" 
                                            checked={analystModules.falsePositives}
                                            onChange={(e) => setAnalystModules({ ...analystModules, falsePositives: e.target.checked })}
                                        />
                                        <span>{t('reports.modules.false_positives')}</span>
                                    </label>
                                    <label className={styles.checkboxLabel}>
                                        <input 
                                            type="checkbox" 
                                            checked={analystModules.rawLogs}
                                            onChange={(e) => setAnalystModules({ ...analystModules, rawLogs: e.target.checked })}
                                        />
                                        <span>{t('reports.modules.raw_event_log')}</span>
                                    </label>
                                </div>

                                <p className={styles.fieldLabel}>{t('reports.field_compare_previous')}</p>
                                <div className={styles.buttonGroup}>
                                    <button 
                                        className={`${styles.toggleButton} ${comparePeriod ? styles.toggleButtonActive : ''}`}
                                        onClick={() => setComparePeriod(true)}
                                    >
                                        {t('reports.buttons.yes_deltas')}
                                    </button>
                                    <button 
                                        className={`${styles.toggleButton} ${!comparePeriod ? styles.toggleButtonActive : ''}`}
                                        onClick={() => setComparePeriod(false)}
                                    >
                                        {t('reports.buttons.no')}
                                    </button>
                                </div>

                                <p className={styles.fieldLabel}>{t('reports.field_export_format')}</p>
                                <div className={styles.buttonGroup}>
                                    <button 
                                        className={`${styles.toggleButton} ${exportFormat === 'PDF' ? styles.toggleButtonActive : ''}`}
                                        onClick={() => setExportFormat('PDF')}
                                    >
                                        {t('reports.formats.pdf')}
                                    </button>
                                    <button 
                                        className={`${styles.toggleButton} ${exportFormat === 'CSV' ? styles.toggleButtonActive : ''}`}
                                        onClick={() => setExportFormat('CSV')}
                                    >
                                        {t('reports.formats.csv')}
                                    </button>
                                    <button 
                                        className={`${styles.toggleButton} ${exportFormat === 'JSON' ? styles.toggleButtonActive : ''}`}
                                        onClick={() => setExportFormat('JSON')}
                                    >
                                        {t('reports.formats.json')}
                                    </button>
                                </div>

                                <button 
                                    className={styles.actionButton}
                                    onClick={handleGenerateAnalystReport}
                                    disabled={isGenerating}
                                >
                                    <Download size={14} />
                                    {isGenerating ? t('reports.buttons.generating') : t('reports.buttons.generate_and_download')}
                                </button>
                            </div>

                            {/* Scheduled reports Card */}
                            <div className={styles.cardPanel}>
                                <p className={styles.panelTitle}>{t('reports.scheduled_reports_title')}</p>
                                <p className={styles.panelSubtitle}>{t('reports.scheduled_reports_subtitle')}</p>

                                <div className={styles.scheduledList}>
                                    {scheduledReports.length === 0 ? (
                                        <div className={styles.scheduleCard}>
                                            <p className={styles.scheduleSubtext}>{t('reports.no_automated_schedules')}</p>
                                        </div>
                                    ) : (
                                        scheduledReports.map(sched => (
                                            <div className={styles.scheduleCard} key={sched.id}>
                                                <div className={styles.scheduleHeader}>
                                                    <span className={styles.scheduleTitle}>
                                                        {sched.title.startsWith('Custom compliance export') 
                                                            ? t('reports.custom_compliance_export', { num: sched.title.replace('Custom compliance export ', '') }) 
                                                            : sched.title}
                                                    </span>
                                                    <span className={sched.active ? styles.scheduleStatusActive : styles.scheduleStatusInactive}>
                                                        {sched.active ? t('reports.status_active') : t('reports.status_disabled')}
                                                    </span>
                                                </div>
                                                <p className={styles.scheduleSubtext}>
                                                    {sched.schedule === 'Every Friday 17:00' ? t('reports.every_friday_17') : sched.schedule} , {sched.format} , {sched.recipients.includes('recipient') ? t('reports.recipient_count', { count: parseInt(sched.recipients) || 1 }) : sched.recipients}
                                                </p>
                                                <div className={styles.scheduleActions}>
                                                    <button className={styles.scheduleButton}>{t('reports.buttons.edit')}</button>
                                                    <button 
                                                        className={sched.active ? styles.scheduleButtonDanger : styles.scheduleButton}
                                                        onClick={() => handleToggleSchedule(sched.id)}
                                                    >
                                                        {sched.active ? t('reports.buttons.disable') : t('reports.buttons.enable')}
                                                    </button>
                                                </div>
                                            </div>
                                        ))
                                    )}
                                </div>

                                <button 
                                    className={styles.addButtonSecondary}
                                    onClick={handleAddScheduledReport}
                                >
                                    <Plus size={13} />
                                    {t('reports.buttons.add_scheduled_report')}
                                </button>
                            </div>
                        </div>

                        {/* Right Column widgets */}
                        <div className={styles.cardPanel}>
                            <p className={styles.panelTitle}>{t('reports.previous_reports_title')}</p>
                            <div className={styles.reportsList}>
                                {analystReports.length === 0 ? (
                                    <div className={styles.reportItem}>
                                        <p className={styles.reportItemSubtext}>{t('reports.no_previous_reports')}</p>
                                    </div>
                                ) : (
                                    analystReports.map(report => (
                                        <div className={styles.reportItem} key={report.id}>
                                            <div className={styles.reportItemHeader}>
                                                <span className={styles.reportItemTitle}>{report.title}</span>
                                                <span className={styles.reportItemDate}>{report.date}</span>
                                            </div>
                                            <p className={styles.reportItemSubtext}>
                                                {report.period} , {report.format} , {report.recipient}
                                            </p>
                                            {report.modules && (
                                                <p className={styles.reportItemModules}>{report.modules}</p>
                                            )}
                                            <button 
                                                className={styles.downloadButton}
                                                onClick={() => handleDownloadExistingReport(report)}
                                            >
                                                <Download size={12} />
                                                {t('reports.buttons.download')}
                                            </button>
                                        </div>
                                    ))
                                )}
                            </div>
                        </div>
                    </div>
                </div>
            )}
        </div>
    );
}
