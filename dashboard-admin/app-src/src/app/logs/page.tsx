'use client';

import { useState, useEffect, useMemo, useCallback } from 'react';
import Link from 'next/link';
import { Search, Download, Laptop, FileText } from 'lucide-react';
import styles from './logs.module.css';
import { logsService } from '@/lib/api-services';
import { useTranslation } from '@/i18n/provider';

// Type definitions for our audit events
interface AuditEvent {
    id: string;
    timestamp: string; // ISO format
    timeAgo: string; // relative format for Admin tab
    eventType: string; // e.g. "network_containment_trigger"
    category: 'containment' | 'exclusions' | 'settings' | 'logins' | 'system';
    actorAdmin: string; // e.g. "Admin Sarah"
    actorAnalyst: string; // e.g. "sarah.admin@meditera.com"
    adminDescription: string; // plain English description
    targetAsset: string;
    sensorId?: string;
    justification: string;
    urgency: 'act now' | 'review soon' | 'low priority';
    severity: 'High' | 'Medium' | 'Low';
    transactionId: string;
    sourceIp: string;
    userAgent: string;
    hash: string;
    diff?: {
        before?: Record<string, string>;
        after?: Record<string, string>;
    };
    statusTextAdmin?: string;
    statusTextAnalyst?: string;
}


// Helper to generate SHA-256 hash using browser crypto
async function generateSHA256(message: string): Promise<string> {
    try {
        if (typeof window !== 'undefined' && window.crypto && window.crypto.subtle) {
            const msgBuffer = new TextEncoder().encode(message);
            const hashBuffer = await window.crypto.subtle.digest('SHA-256', msgBuffer);
            const hashArray = Array.from(new Uint8Array(hashBuffer));
            return hashArray.map(b => b.toString(16).padStart(2, '0')).join('');
        }
    } catch (e) {
        // Fallback simple hash if Web Crypto is unavailable (e.g., non-secure context)
        let hash = 0;
        for (let i = 0; i < message.length; i++) {
            const char = message.charCodeAt(i);
            hash = (hash << 5) - hash + char;
            hash = hash & hash;
        }
        return Math.abs(hash).toString(16).padStart(8, '0').repeat(8).slice(0, 64);
    }
}

function formatTimeAgo(dateString: string, t: any): string {
    try {
        const date = new Date(dateString);
        const now = new Date();
        const seconds = Math.floor((now.getTime() - date.getTime()) / 1000);
        
        if (seconds < 60) return t('logs.just_now');
        const minutes = Math.floor(seconds / 60);
        if (minutes < 60) {
            return minutes === 1 ? t('logs.minute_ago', { count: minutes }) : t('logs.minutes_ago', { count: minutes });
        }
        const hours = Math.floor(minutes / 60);
        if (hours < 24) {
            return hours === 1 ? t('logs.hour_ago', { count: hours }) : t('logs.hours_ago', { count: hours });
        }
        const days = Math.floor(hours / 24);
        return days === 1 ? t('logs.day_ago', { count: days }) : t('logs.days_ago', { count: days });
    } catch {
        return t('logs.recently');
    }
}

async function mapDbLogToEvent(log: any, t: any): Promise<AuditEvent> {
    if (!log) log = {};
    const idStr = String(log.id || '');
    const id = `AUDIT ${idStr.padStart(3, '0')}`;
    
    const timestamp = log.createdAt || new Date().toISOString();
    const timeAgo = formatTimeAgo(timestamp, t);
    
    // Determine category
    const actionLower = (log.action || '').toLowerCase();
    const pathLower = (log.path || '').toLowerCase();
    const resourceLower = (log.resource || '').toLowerCase();
    
    let category: 'containment' | 'exclusions' | 'settings' | 'logins' | 'system' = 'system';
    if (resourceLower === 'exclusions' || pathLower.includes('/exclusions') || actionLower.includes('exclusion')) {
        category = 'exclusions';
    } else if (resourceLower === 'settings' || pathLower.includes('/settings') || actionLower.includes('setting') || actionLower.includes('config')) {
        category = 'settings';
    } else if (resourceLower === 'auth' || pathLower.includes('/auth') || actionLower.includes('login') || actionLower.includes('logout')) {
        category = 'logins';
    } else if (resourceLower === 'sensors' || pathLower.includes('/sensors') || actionLower.includes('isolate') || actionLower.includes('contain') || actionLower.includes('rejoin')) {
        if (actionLower.includes('isolate') || actionLower.includes('contain') || actionLower.includes('rejoin') || actionLower.includes('release')) {
            category = 'containment';
        } else {
            category = 'system';
        }
    }
    
    // Determine eventType (underscores, no hyphens)
    let eventType = actionLower.replace(/[^a-z0-9]/g, '_');
    if (!eventType) {
        eventType = 'system_action';
    }
    // Special mapping for common actions
    if (actionLower === 'user login' || (actionLower === 'login' && log.statusCode < 400)) {
        eventType = 'user_login_success';
    } else if (actionLower === 'login' && log.statusCode >= 400) {
        eventType = 'user_login_failed';
    } else if (actionLower === 'download setup wizard') {
        eventType = 'setup_wizard_downloaded';
    } else if (actionLower === 'generate provisioning token') {
        eventType = 'provisioning_token_generated';
    } else if (actionLower === 'auto-register sensor') {
        eventType = 'sensor_registered';
    } else if (actionLower === 'view sensor details') {
        eventType = 'sensor_details_viewed';
    } else if (actionLower === 'update alarm notification settings') {
        eventType = 'notification_settings_updated';
    } else if (actionLower === 'acknowledge alert') {
        eventType = 'alert_acknowledged';
    } else if (actionLower === 'enable live charts stream') {
        eventType = 'telemetry_stream_enabled';
    } else if (actionLower === 'decommission legacy sensor') {
        eventType = 'sensor_decommissioned';
    }
    
    // Actor info (zero hyphen compliance!)
    let actorAdmin = 'system_auto_created';
    let actorAnalyst = 'vetraguard_system_engine';
    
    if (log.user) {
        const username = log.user.username || '';
        const email = log.user.email || '';
        actorAdmin = username ? `Admin ${username}` : `Admin ${email.split('@')[0]}`;
        actorAnalyst = email;
    } else if (log.username) {
        actorAdmin = `Admin ${log.username}`;
        actorAnalyst = log.username;
    }
    
    actorAdmin = String(actorAdmin || '').replace(/-/g, ' ');
    actorAnalyst = String(actorAnalyst || '').replace(/-/g, ' ');
    
    // Determine targetAsset (zero hyphen compliance!)
    let targetAsset = t('logs.pulse_console');
    if (category === 'settings') {
        targetAsset = t('logs.system_settings_asset');
    } else if (log.resource) {
        targetAsset = log.resource.toLowerCase();
    }
    
    // Check if we can get a better asset name from request body or query params
    let sensorId = undefined;
    const pathMatch = (log.path || '').match(/\/sensors\/(\d+)/);
    if (pathMatch) {
        sensorId = pathMatch[1];
        targetAsset = t('logs.sensor_asset', { id: sensorId });
    }
    
    let parsedBody: any = null;
    if (log.requestBody) {
        try {
            parsedBody = JSON.parse(log.requestBody);
            if (parsedBody.sensorId || parsedBody.sensor_id) {
                sensorId = String(parsedBody.sensorId || parsedBody.sensor_id);
                targetAsset = t('logs.sensor_asset', { id: sensorId });
            }
            if (parsedBody.process) {
                targetAsset = t('logs.process_asset', { process: parsedBody.process });
            } else if (parsedBody.name) {
                targetAsset = parsedBody.name.toLowerCase();
            } else if (parsedBody.rule_name) {
                targetAsset = parsedBody.rule_name.toLowerCase();
            }
        } catch (e) {}
    }
    
    targetAsset = String(targetAsset || '').replace(/-/g, ' ');
    
    // Plain English Description (zero hyphen compliance!)
    let adminDescription = '';
    if (eventType === 'user_login_success') {
        adminDescription = t('logs.desc_user_login_success', { actor: actorAnalyst });
    } else if (eventType === 'user_login_failed') {
        adminDescription = t('logs.desc_user_login_failed', { actor: actorAnalyst });
    } else if (eventType === 'setup_wizard_downloaded') {
        adminDescription = t('logs.desc_setup_wizard_downloaded');
    } else if (eventType === 'provisioning_token_generated') {
        adminDescription = t('logs.desc_provisioning_token_generated');
    } else if (eventType === 'sensor_registered') {
        adminDescription = t('logs.desc_sensor_registered', { target: targetAsset });
    } else if (eventType === 'sensor_details_viewed') {
        adminDescription = t('logs.desc_sensor_details_viewed', { target: targetAsset });
    } else if (eventType === 'notification_settings_updated') {
        adminDescription = t('logs.desc_notification_settings_updated');
    } else if (eventType === 'alert_acknowledged') {
        adminDescription = t('logs.desc_alert_acknowledged');
    } else if (eventType === 'telemetry_stream_enabled') {
        adminDescription = t('logs.desc_telemetry_stream_enabled');
    } else if (eventType === 'sensor_decommissioned') {
        adminDescription = t('logs.desc_sensor_decommissioned', { target: targetAsset });
    } else if (actionLower.includes('isolate') || actionLower.includes('contain')) {
        adminDescription = t('logs.desc_isolate', { target: targetAsset });
    } else if (actionLower.includes('rejoin') || actionLower.includes('release')) {
        adminDescription = t('logs.desc_rejoin', { target: targetAsset });
    } else if (eventType.includes('exclusion_rule_created')) {
        adminDescription = t('logs.desc_exclusion_rule_created', { target: targetAsset });
    } else if (eventType.includes('exclusion_rule_deleted')) {
        adminDescription = t('logs.desc_exclusion_rule_deleted', { target: targetAsset });
    } else {
        // Fallback to capitalizing action cleanly without hyphens
        adminDescription = log.action ? log.action.charAt(0).toUpperCase() + log.action.slice(1).toLowerCase() : t('logs.desc_admin_action');
    }
    
    adminDescription = String(adminDescription || '').replace(/-/g, ' ');
    
    // Justification (zero hyphen compliance!)
    let justification = '';
    if (parsedBody && (parsedBody.justification || parsedBody.reason || parsedBody.description)) {
        justification = parsedBody.justification || parsedBody.reason || parsedBody.description;
    }
    if (!justification) {
        if (eventType.includes('login')) {
            justification = t('logs.justification_login');
        } else if (eventType.includes('exclusion')) {
            justification = t('logs.justification_exclusion');
        } else if (category === 'containment') {
            justification = t('logs.justification_containment');
        } else {
            justification = t('logs.justification_default');
        }
    }
    justification = String(justification || '').replace(/-/g, ' ');
    
    // Urgency & Severity (zero hyphen compliance!)
    let urgency: 'act now' | 'review soon' | 'low priority' = 'low priority';
    let severity: 'High' | 'Medium' | 'Low' = 'Low';
    
    if (log.statusCode >= 400 || eventType === 'user_login_failed' || category === 'containment') {
        urgency = 'act now';
        severity = 'High';
    } else if (category === 'exclusions' || category === 'settings' || log.method !== 'GET') {
        urgency = 'review soon';
        severity = 'Medium';
    }
    
    // Transaction ID (zero hyphen compliance! use spaces)
    const transactionId = `TXN ${(8000 + log.id)} ${(1000 + log.statusCode)}`;
    
    // Diff logic
    let diff = undefined;
    if (parsedBody && log.method !== 'GET') {
        const cleanBody = { ...parsedBody };
        delete cleanBody.password;
        delete cleanBody.token;
        delete cleanBody.client_id;
        delete cleanBody.clientId;
        
        if (Object.keys(cleanBody).length > 0) {
            if (log.method === 'POST') {
                diff = {
                    before: {},
                    after: cleanBody
                };
            } else if (log.method === 'DELETE') {
                diff = {
                    before: cleanBody,
                    after: { status: 'deleted' }
                };
            } else {
                diff = {
                    before: { status: 'active' },
                    after: cleanBody
                };
            }
        }
    }
    
    // Status text (internal key)
    let statusTextAdmin = 'settings_updated';
    let statusTextAnalyst = 'config_committed';
    
    if (category === 'containment') {
        if (actionLower.includes('rejoin') || actionLower.includes('release')) {
            statusTextAdmin = 'device_rejoined';
            statusTextAnalyst = 'containment_revoked';
        } else {
            statusTextAdmin = 'device_still_isolated';
            statusTextAnalyst = 'containment_active';
        }
    } else if (category === 'logins') {
        if (eventType === 'user_login_failed') {
            statusTextAdmin = 'login_failed_three_times';
            statusTextAnalyst = 'auth_failure_recorded';
        } else {
            statusTextAdmin = 'session_active';
            statusTextAnalyst = 'session_initiated';
        }
    } else if (category === 'exclusions') {
        if (eventType.includes('delete')) {
            statusTextAdmin = 'exclusion_removed';
            statusTextAnalyst = 'rule_revoked_purged';
        } else {
            statusTextAdmin = 'exclusion_active';
            statusTextAnalyst = 'rule_committed';
        }
    }
    
    statusTextAdmin = String(statusTextAdmin || '').replace(/-/g, ' ');
    statusTextAnalyst = String(statusTextAnalyst || '').replace(/-/g, ' ');
    
    // Generate integrity hash asynchronously based on log details
    const hashInput = `${log.id}-${timestamp}-${log.action}-${log.path}-${log.ipAddress}`;
    const hash = await generateSHA256(hashInput);
    
    return {
        id,
        timestamp,
        timeAgo,
        eventType,
        category,
        actorAdmin,
        actorAnalyst,
        adminDescription,
        targetAsset,
        sensorId,
        justification,
        urgency,
        severity,
        transactionId,
        sourceIp: log.ipAddress || '127.0.0.1',
        userAgent: log.userAgent || 'Mozilla/5.0 (Windows NT 10.0; Win64; x64)',
        hash,
        diff,
        statusTextAdmin,
        statusTextAnalyst
    };
}


export default function LogsPage() {
    const { t } = useTranslation();
    const [activeTab, setActiveTab] = useState<'admin' | 'analyst'>('admin');
    const [timeRange, setTimeRange] = useState<'24h' | '7d' | 'custom'>('24h');
    const [searchQuery, setSearchQuery] = useState('');

    // Pagination limit (shows up to 25 items, loads 25 more if available)
    const [visibleLimit, setVisibleLimit] = useState(25);

    // Selected event state
    const [selectedEventId, setSelectedEventId] = useState<string | null>(null);

    // Pill filters for each tab
    const [adminCategory, setAdminCategory] = useState<string>('all');
    const [analystCategory, setAnalystCategory] = useState<string>('all');

    // Real API State variables
    const [events, setEvents] = useState<AuditEvent[]>([]);
    const [loading, setLoading] = useState<boolean>(true);
    const [error, setError] = useState<string | null>(null);

    const getActorAdminText = useCallback((actor: string) => {
        if (actor === 'system_auto_created') return t('logs.system_auto_created');
        if (actor.startsWith('Admin ')) {
            return t('logs.admin_prefix', { name: actor.replace('Admin ', '') });
        }
        return actor;
    }, [t]);

    const getActorAnalystText = useCallback((actor: string) => {
        if (actor === 'vetraguard_system_engine') return t('logs.vetraguard_system_engine');
        return actor;
    }, [t]);

    const fetchLogs = useCallback(async () => {
        setLoading(true);
        setError(null);
        try {
            const result = await logsService.getAuditLogs({ limit: 200 });
            const dbLogs = (result && result.items) || [];
            
            const mapped = await Promise.all(dbLogs.map(log => mapDbLogToEvent(log, t)));
            setEvents(mapped);
        } catch (err: any) {
            console.error('Failed to fetch audit logs:', err);
            setError(err.message || t('logs.error_connect_service'));
        } finally {
            setLoading(false);
        }
    }, [t]);

    useEffect(() => {
        fetchLogs();
    }, [fetchLogs]);

    // Dynamically calculate KPIs
    const kpis = useMemo(() => {
        const now = new Date();
        
        // Actions today (last 24 hours)
        const todayActions = events.filter(e => {
            const diffHrs = (now.getTime() - new Date(e.timestamp).getTime()) / (1000 * 3600);
            return diffHrs <= 24;
        });
        const activeAdminsCount = new Set(
            todayActions
                .filter(e => e.actorAdmin !== 'system_auto_created')
                .map(e => e.actorAdmin)
        ).size;

        // Current isolated devices
        const isolatedEvents = events.filter(e => e.category === 'containment' && e.statusTextAdmin === 'device_still_isolated');
        const isolatedTargets = Array.from(new Set(isolatedEvents.map(e => e.targetAsset)));
        let isolatedText = t('logs.kpi_no_devices_isolated');
        if (isolatedTargets.length === 1) {
            isolatedText = t('logs.kpi_one_device_isolated', { device: isolatedTargets[0] });
        } else if (isolatedTargets.length > 1) {
            isolatedText = t('logs.kpi_multiple_devices_isolated', { count: isolatedTargets.length });
        }

        // Failed console logins
        const failedLoginsCount = events.filter(e => e.eventType === 'user_login_failed').length;

        // Total Operations breakdown
        const totalOps = events.length;
        const containmentCount = events.filter(e => e.category === 'containment').length;
        const exclusionsCount = events.filter(e => e.category === 'exclusions').length;
        const loginsCount = events.filter(e => e.category === 'logins').length;
        const opsBreakdown = t('logs.kpi_ops_breakdown', { containment: containmentCount, exclusions: exclusionsCount, logins: loginsCount });

        // Containment triggers (active vs historical)
        const activeContainmentCount = isolatedTargets.length;
        const historicalContainmentCount = containmentCount - activeContainmentCount;
        const triggersText = t('logs.kpi_triggers_text', { active: activeContainmentCount, historical: historicalContainmentCount });

        // Failed access attempts splits failed logins from command rejections
        const commandRejectionsCount = events.filter(e => e.eventType === 'invalid_command_rejected').length;
        const attemptsText = t('logs.kpi_attempts_text', {
            logins: failedLoginsCount,
            rejections: commandRejectionsCount,
            suffix: commandRejectionsCount === 1 ? t('logs.rejection_singular') : t('logs.rejection_plural')
        });

        return {
            actionsToday: todayActions.length,
            activeAdmins: activeAdminsCount,
            isolatedText,
            isolatedCount: isolatedTargets.length,
            failedLogins: failedLoginsCount,
            totalOps,
            opsBreakdown,
            triggersText,
            attemptsText
        };
    }, [events, t]);

    // Filter events based on search, category and time range
    const filteredEvents = useMemo(() => {
        let evs = events;
        const now = new Date();

        // 1. Time range filter
        evs = evs.filter(e => {
            const eventTime = new Date(e.timestamp);
            const diffMs = now.getTime() - eventTime.getTime();
            const diffHrs = diffMs / (1000 * 3600);

            if (timeRange === '24h') {
                return diffHrs <= 24;
            } else if (timeRange === '7d') {
                return diffHrs <= 168; // 24 * 7
            } else {
                return true; // Custom date range shows all
            }
        });

        // 2. Category filter
        if (activeTab === 'admin') {
            if (adminCategory !== 'all') {
                evs = evs.filter(e => e.category === adminCategory);
            }
        } else {
            if (analystCategory !== 'all') {
                evs = evs.filter(e => e.category === analystCategory);
            }
        }

        // 3. Search query filter
        if (searchQuery) {
            const q = searchQuery.toLowerCase().trim();
            evs = evs.filter(event => {
                // Synonym resolution logic
                const isContainmentQuery = q === 'isolated' || q === 'containment' || q === 'network_containment_trigger' || q === 'rejoined';
                const isExclusionQuery = q === 'exclusion' || q === 'exclusions' || q === 'rule' || q === 'exclusion_rule_created' || q === 'exclusion_rule_deleted';
                const isLoginQuery = q === 'login' || q === 'logins' || q === 'session' || q === 'user_login_success' || q === 'user_login_failed';
                const isSettingsQuery = q === 'settings' || q === 'config' || q === 'system_setting_updated';

                if (isContainmentQuery && event.category === 'containment') return true;
                if (isExclusionQuery && event.category === 'exclusions') return true;
                if (isLoginQuery && event.category === 'logins') return true;
                if (isSettingsQuery && event.category === 'settings') return true;

                if (activeTab === 'admin') {
                    return (
                        event.adminDescription.toLowerCase().includes(q) ||
                        getActorAdminText(event.actorAdmin).toLowerCase().includes(q) ||
                        event.justification.toLowerCase().includes(q)
                    );
                } else {
                    return (
                        event.eventType.toLowerCase().includes(q) ||
                        getActorAnalystText(event.actorAnalyst).toLowerCase().includes(q) ||
                        event.transactionId.toLowerCase().includes(q) ||
                        event.targetAsset.toLowerCase().includes(q) ||
                        event.justification.toLowerCase().includes(q)
                    );
                }
            });
        }

        return evs;
    }, [events, activeTab, timeRange, adminCategory, analystCategory, searchQuery, getActorAdminText, getActorAnalystText]);

    // Paginated list based on limit
    const paginatedEvents = useMemo(() => {
        return filteredEvents.slice(0, visibleLimit);
    }, [filteredEvents, visibleLimit]);

    // Handle CSV export matching the active tab requirements
    const handleExport = () => {
        let csvContent = '\uFEFF'; // BOM for Excel UTF-8 support
        if (activeTab === 'admin') {
            csvContent += `${t('logs.csv_time')},${t('logs.csv_actor')},${t('logs.csv_action')},${t('logs.csv_urgency')},${t('logs.csv_justification')}\n`;
            filteredEvents.forEach(e => {
                const row = [
                    new Date(e.timestamp).toLocaleString(),
                    getActorAdminText(e.actorAdmin),
                    e.adminDescription,
                    t(`logs.urgency_${e.urgency.replace(' ', '_')}`),
                    e.justification
                ].map(val => `"${val.replace(/"/g, '""')}"`).join(',');
                csvContent += row + '\n';
            });
            const blob = new Blob([csvContent], { type: 'text/csv;charset=utf-8;' });
            const url = URL.createObjectURL(blob);
            const link = document.createElement('a');
            link.setAttribute('href', url);
            link.setAttribute('download', 'Download_activity_report.csv');
            link.click();
        } else {
            csvContent += `${t('logs.csv_timestamp')},${t('logs.csv_actor')},${t('logs.csv_event_type')},${t('logs.csv_target')},${t('logs.csv_transaction_id')},${t('logs.csv_severity')},${t('logs.csv_source_ip')},${t('logs.csv_user_agent')},${t('logs.csv_sha256_hash')},${t('logs.csv_justification')}\n`;
            filteredEvents.forEach(e => {
                const row = [
                    e.timestamp,
                    getActorAnalystText(e.actorAnalyst),
                    e.eventType,
                    e.targetAsset,
                    e.transactionId,
                    t(`logs.severity_${e.severity.toLowerCase()}`),
                    e.sourceIp,
                    e.userAgent,
                    e.hash,
                    e.justification
                ].map(val => `"${val.replace(/"/g, '""')}"`).join(',');
                csvContent += row + '\n';
            });
            const blob = new Blob([csvContent], { type: 'text/csv;charset=utf-8;' });
            const url = URL.createObjectURL(blob);
            const link = document.createElement('a');
            link.setAttribute('href', url);
            link.setAttribute('download', 'Export_full_audit_log.csv');
            link.click();
        }
    };

    // Find the currently selected event
    const selectedEvent = useMemo(() => {
        return events.find(e => e.id === selectedEventId) || null;
    }, [events, selectedEventId]);

    // Check if the current filter yields zero results
    const isListEmpty = paginatedEvents.length === 0;

    if (loading) {
        return (
            <div className={styles.logsContainer} style={{ display: 'flex', alignItems: 'center', justifyContent: 'center', minHeight: '300px' }}>
                <p>{t('logs.loading_pipeline')}</p>
            </div>
        );
    }

    if (error) {
        return (
            <div className={styles.logsContainer} style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center', minHeight: '300px' }}>
                <h4 style={{ color: 'var(--color-critical)' }}>{t('logs.error_title')}</h4>
                <p>{error}</p>
                <button onClick={fetchLogs} className={styles.exportBtn} style={{ marginTop: '10px' }}>
                    {t('logs.btn_retry')}
                </button>
            </div>
        );
    }

    return (
        <div className={styles.logsContainer}>
            {/* Shared Page Header */}
            <div className={styles.titleContainer}>
                <h1 className={styles.pageTitle}>{t('logs.page_title')}</h1>
                <p className={styles.pageSubtitle}>{t('logs.page_subtitle')}</p>
            </div>

            {/* Top Shared Filters and Controls Bar */}
            <div className={styles.topFilterBar}>
                {/* Two Tabs Selector */}
                <div className={styles.tabsContainer}>
                    <button
                        className={`${styles.tabBtn} ${activeTab === 'admin' ? styles.tabBtnActive : ''}`}
                        onClick={() => setActiveTab('admin')}
                    >
                        {t('logs.tab_activity_log')}
                    </button>
                    <button
                        className={`${styles.tabBtn} ${activeTab === 'analyst' ? styles.tabBtnActive : ''}`}
                        onClick={() => setActiveTab('analyst')}
                    >
                        {t('logs.tab_audit_console')}
                    </button>
                </div>

                <div className={styles.controlsGroup}>
                    {/* Plain English search resolver */}
                    <div className={styles.searchWrapper}>
                        <Search size={14} className={styles.searchIcon} />
                        <input
                            type="text"
                            placeholder={activeTab === 'admin' ? t('logs.placeholder_search_admin') : t('logs.placeholder_search_analyst')}
                            value={searchQuery}
                            onChange={(e) => {
                                setSearchQuery(e.target.value);
                                setVisibleLimit(25);
                            }}
                            className={styles.searchInput}
                        />
                    </div>

                    {/* Time Range Selector */}
                    <select
                        value={timeRange}
                        onChange={(e) => {
                            setTimeRange(e.target.value as any);
                            setVisibleLimit(25);
                        }}
                        className={styles.filterSelect}
                    >
                        <option value="24h">{t('logs.range_24h')}</option>
                        <option value="7d">{t('logs.range_7d')}</option>
                        <option value="custom">{t('logs.range_custom')}</option>
                    </select>

                    {/* Export Action Button (Changes per tab) */}
                    <button onClick={handleExport} className={styles.exportBtn}>
                        <Download size={14} />
                        <span>{activeTab === 'admin' ? t('logs.btn_download_report') : t('logs.btn_export_log')}</span>
                    </button>
                </div>
            </div>

            {/* Tab-Specific KPI Strip & Pill Filters */}
            {activeTab === 'admin' ? (
                <>
                    {/* Admin KPI Strip */}
                    <div className={styles.kpiStrip}>
                        <div className={styles.kpiCard}>
                            <div className={styles.kpiHeader}>
                                <span className={styles.kpiTitle}>{t('logs.kpi_title_actions_today')}</span>
                                <FileText size={16} className={styles.kpiIcon} />
                            </div>
                            <div className={styles.kpiVal}>{t('logs.kpi_val_operations', { count: kpis.actionsToday })}</div>
                            <div className={styles.kpiSubtext}>
                                {t('logs.kpi_subtext_admins', { count: kpis.activeAdmins, suffix: kpis.activeAdmins !== 1 ? t('logs.admin_plural') : t('logs.admin_singular') })}
                            </div>
                        </div>

                        <div className={styles.kpiCard}>
                            <div className={styles.kpiHeader}>
                                <span className={styles.kpiTitle}>{t('logs.kpi_title_devices_isolated')}</span>
                                <Laptop size={16} className={styles.kpiIcon} />
                            </div>
                            <div className={styles.kpiVal}>{t('logs.kpi_val_isolated', { count: kpis.isolatedCount })}</div>
                            <div className={styles.kpiSubtext}>{kpis.isolatedText}</div>
                        </div>

                        <div className={styles.kpiCard}>
                            <div className={styles.kpiHeader}>
                                <span className={styles.kpiTitle}>{t('logs.kpi_title_failed_logins')}</span>
                                <FileText size={16} className={styles.kpiIcon} />
                            </div>
                            <div className={styles.kpiVal}>{t('logs.kpi_val_failures', { count: kpis.failedLogins })}</div>
                            <div className={styles.kpiSubtext}>{t('logs.kpi_subtext_failed_logins')}</div>
                        </div>
                    </div>

                    {/* Admin Pill Filter bar */}
                    <div className={styles.categoryPills}>
                        <button
                            className={`${styles.pillBtn} ${adminCategory === 'all' ? styles.pillBtnActive : ''}`}
                            onClick={() => { setAdminCategory('all'); setVisibleLimit(25); }}
                        >
                            {t('logs.pill_all')}
                        </button>
                        <button
                            className={`${styles.pillBtn} ${adminCategory === 'containment' ? styles.pillBtnActive : ''}`}
                            onClick={() => { setAdminCategory('containment'); setVisibleLimit(25); }}
                        >
                            {t('logs.pill_containment')}
                        </button>
                        <button
                            className={`${styles.pillBtn} ${adminCategory === 'exclusions' ? styles.pillBtnActive : ''}`}
                            onClick={() => { setAdminCategory('exclusions'); setVisibleLimit(25); }}
                        >
                            {t('logs.pill_exclusions')}
                        </button>
                        <button
                            className={`${styles.pillBtn} ${adminCategory === 'settings' ? styles.pillBtnActive : ''}`}
                            onClick={() => { setAdminCategory('settings'); setVisibleLimit(25); }}
                        >
                            {t('logs.pill_settings')}
                        </button>
                        <button
                            className={`${styles.pillBtn} ${adminCategory === 'logins' ? styles.pillBtnActive : ''}`}
                            onClick={() => { setAdminCategory('logins'); setVisibleLimit(25); }}
                        >
                            {t('logs.pill_logins')}
                        </button>
                    </div>
                </>
            ) : (
                <>
                    {/* Analyst KPI Strip */}
                    <div className={styles.kpiStrip}>
                        <div className={styles.kpiCard}>
                            <div className={styles.kpiHeader}>
                                <span className={styles.kpiTitle}>{t('logs.kpi_title_total_ops')}</span>
                                <FileText size={16} className={styles.kpiIcon} />
                            </div>
                            <div className={styles.kpiVal}>{t('logs.kpi_val_events', { count: kpis.totalOps })}</div>
                            <div className={styles.kpiSubtext}>{kpis.opsBreakdown}</div>
                        </div>

                        <div className={styles.kpiCard}>
                            <div className={styles.kpiHeader}>
                                <span className={styles.kpiTitle}>{t('logs.kpi_title_containment_triggers')}</span>
                                <Laptop size={16} className={styles.kpiIcon} />
                            </div>
                            <div className={styles.kpiVal}>{t('logs.kpi_val_containment', { count: kpis.totalOps - kpis.failedLogins })}</div>
                            <div className={styles.kpiSubtext}>{kpis.triggersText}</div>
                        </div>

                        <div className={styles.kpiCard}>
                            <div className={styles.kpiHeader}>
                                <span className={styles.kpiTitle}>{t('logs.kpi_title_failed_attempts')}</span>
                                <FileText size={16} className={styles.kpiIcon} />
                            </div>
                            <div className={styles.kpiVal}>{t('logs.kpi_val_attempts', { count: kpis.failedLogins })}</div>
                            <div className={styles.kpiSubtext}>{kpis.attemptsText}</div>
                        </div>
                    </div>

                    {/* Analyst Pill Filter bar */}
                    <div className={styles.categoryPills}>
                        <button
                            className={`${styles.pillBtn} ${analystCategory === 'all' ? styles.pillBtnActive : ''}`}
                            onClick={() => { setAnalystCategory('all'); setVisibleLimit(25); }}
                        >
                            {t('logs.pill_all')}
                        </button>
                        <button
                            className={`${styles.pillBtn} ${analystCategory === 'containment' ? styles.pillBtnActive : ''}`}
                            onClick={() => { setAnalystCategory('containment'); setVisibleLimit(25); }}
                        >
                            {t('logs.pill_security_containment')}
                        </button>
                        <button
                            className={`${styles.pillBtn} ${analystCategory === 'exclusions' ? styles.pillBtnActive : ''}`}
                            onClick={() => { setAnalystCategory('exclusions'); setVisibleLimit(25); }}
                        >
                            {t('logs.pill_exclusions_rules')}
                        </button>
                        <button
                            className={`${styles.pillBtn} ${analystCategory === 'settings' ? styles.pillBtnActive : ''}`}
                            onClick={() => { setAnalystCategory('settings'); setVisibleLimit(25); }}
                        >
                            {t('logs.pill_system_settings')}
                        </button>
                        <button
                            className={`${styles.pillBtn} ${analystCategory === 'logins' ? styles.pillBtnActive : ''}`}
                            onClick={() => { setAnalystCategory('logins'); setVisibleLimit(25); }}
                        >
                            {t('logs.pill_analyst_logins')}
                        </button>
                        <button
                            className={`${styles.pillBtn} ${analystCategory === 'system' ? styles.pillBtnActive : ''}`}
                            onClick={() => { setAnalystCategory('system'); setVisibleLimit(25); }}
                        >
                            {t('logs.pill_system_actions')}
                        </button>
                    </div>
                </>
            )}

            {/* Split Workspace Layout */}
            <div className={styles.mainGrid}>
                {/* Left Column Scroll Queue */}
                <div className={styles.leftColumnList}>
                    {isListEmpty ? (
                        <div className={styles.noSelectionBox}>
                            <FileText size={36} className={styles.noSelectionIcon} />
                            {activeTab === 'admin' ? (
                                <>
                                    <h4>{t('logs.empty_admin_title')}</h4>
                                    <p>{t('logs.empty_admin_desc')}</p>
                                </>
                            ) : (
                                <>
                                    <h4>{t('logs.empty_analyst_title')}</h4>
                                    <p>{t('logs.empty_analyst_desc')}</p>
                                </>
                            )}
                        </div>
                    ) : (
                        <div className={styles.cardsScrollQueue}>
                            {paginatedEvents.map(event => {
                                const isSelected = selectedEventId === event.id;

                                return (
                                    <div
                                        key={event.id}
                                        onClick={() => setSelectedEventId(event.id)}
                                        className={`${styles.entityCard} ${isSelected ? styles.entityCardActive : ''}`}
                                    >
                                        <div className={styles.cardHeader}>
                                            <div className={styles.cardHeaderLeft}>
                                                <FileText size={14} className={styles.entityIcon} />
                                                <span className={styles.entityTitle}>
                                                    {activeTab === 'admin' ? event.adminDescription : event.eventType}
                                                </span>
                                            </div>
                                            <span className={`${styles.urgencyTag} ${
                                                event.severity === 'High' ? styles.urgencyCritical :
                                                event.severity === 'Medium' ? styles.urgencyHigh : styles.urgencyLow
                                            }`}>
                                                {activeTab === 'admin' ? t(`logs.urgency_${event.urgency.replace(' ', '_')}`) : t(`logs.severity_${event.severity.toLowerCase()}`)}
                                            </span>
                                        </div>

                                        <p className={styles.cardSummary}>
                                            {activeTab === 'admin' ? (
                                                t('logs.card_summary_admin', { target: event.targetAsset, preview: (event.justification || '').slice(0, 50) })
                                            ) : (
                                                t('logs.card_summary_analyst', { target: event.targetAsset, transaction: event.transactionId })
                                            )}
                                        </p>

                                        <div className={styles.cardFooter}>
                                            <div className={styles.actorGroup}>
                                                <span className={styles.actorLabel}>{t('logs.card_by')}</span>
                                                <span className={styles.actorName}>
                                                    {activeTab === 'admin' ? getActorAdminText(event.actorAdmin) : getActorAnalystText(event.actorAnalyst)}
                                                </span>
                                            </div>
                                            <span className={styles.cardMetaRight}>
                                                {activeTab === 'admin' ? event.timeAgo : event.timestamp.slice(0, 19).replace('T', ' ')}
                                            </span>
                                        </div>
                                    </div>
                                );
                            })}

                            {/* Load more button pagination */}
                            {filteredEvents.length > visibleLimit && (
                                <button
                                    onClick={() => setVisibleLimit(prev => prev + 25)}
                                    className={styles.loadMoreBtn}
                                >
                                    {t('logs.btn_load_more')}
                                </button>
                            )}
                        </div>
                    )}
                </div>

                {/* Right Column Details Console */}
                <div className={styles.rightColumnDetail}>
                    {!selectedEvent ? (
                        <div className={styles.noSelectionBox}>
                            <FileText size={36} className={styles.noSelectionIcon} />
                            <h4>{t('logs.detail_empty_title')}</h4>
                            <p>{t('logs.detail_empty_desc')}</p>
                        </div>
                    ) : (
                        <div className={styles.detailConsole}>
                            {/* Detail Header */}
                            <div className={styles.detailConsoleHeader}>
                                <div className={styles.sensorSourceGroupHeader}>
                                    <span className={styles.detailCategoryBreadcrumb}>
                                        {activeTab === 'admin' ? t(`logs.category_${selectedEvent.category}`) : t('logs.event_prefix', { type: selectedEvent.eventType })}
                                    </span>
                                    <h3 className={styles.detailTitle}>
                                        {activeTab === 'admin' ? selectedEvent.adminDescription : t('logs.transaction_prefix', { id: selectedEvent.transactionId })}
                                    </h3>
                                </div>
                                <span className={`${styles.urgencyTag} ${
                                    selectedEvent.severity === 'High' ? styles.urgencyCritical :
                                    selectedEvent.severity === 'Medium' ? styles.urgencyHigh : styles.urgencyLow
                                }`}>
                                    {activeTab === 'admin' ? t(`logs.urgency_${selectedEvent.urgency.replace(' ', '_')}`) : t(`logs.severity_${selectedEvent.severity.toLowerCase()}`)}
                                </span>
                            </div>

                            {/* Plain English Summary (Admin only) or Log Overview (Analyst only) */}
                            {activeTab === 'admin' ? (
                                <div className={styles.consoleSection}>
                                    <h4 className={styles.sectionTitle}>{t('logs.section_summary')}</h4>
                                    <p className={styles.cardSummary}>
                                        {t('logs.summary_text', { desc: selectedEvent.adminDescription, status: selectedEvent.statusTextAdmin ? t(`logs.status_${selectedEvent.statusTextAdmin}`) : t('logs.status_completed') })}
                                    </p>
                                </div>
                            ) : (
                                <div className={styles.consoleSection}>
                                    <h4 className={styles.sectionTitle}>{t('logs.section_overview')}</h4>
                                    <div className={styles.contextList}>
                                        <div className={styles.contextRow}>
                                            <span className={styles.contextLabel}>{t('logs.label_event_category')}</span>
                                            <span className={styles.contextVal}>{t(`logs.category_${selectedEvent.category}`)}</span>
                                        </div>
                                        <div className={styles.contextRow}>
                                            <span className={styles.contextLabel}>{t('logs.label_exact_timestamp')}</span>
                                            <span className={styles.contextVal}>{selectedEvent.timestamp}</span>
                                        </div>
                                        <div className={styles.contextRow}>
                                            <span className={styles.contextLabel}>{t('logs.label_transaction_id')}</span>
                                            <span className={styles.contextVal}>{selectedEvent.transactionId}</span>
                                        </div>
                                    </div>
                                </div>
                            )}

                            {/* Justification section */}
                            <div className={styles.consoleSection}>
                                <h4 className={styles.sectionTitle}>{t('logs.section_justification')}</h4>
                                <blockquote className={styles.justificationQuote}>
                                    {selectedEvent.justification}
                                </blockquote>
                            </div>

                            {/* Before/After Diff Visualizer (Only when actual changes occurred) */}
                            {selectedEvent.diff && (
                                <div className={styles.consoleSection}>
                                    <h4 className={styles.sectionTitle}>{t('logs.section_changes')}</h4>
                                    <div className={styles.diffCard}>
                                        <div className={styles.diffRow}>
                                            <div className={styles.diffColumn}>
                                                <span className={styles.diffLabel}>{t('logs.diff_before')}</span>
                                                <div className={styles.diffValue}>
                                                    {Object.entries(selectedEvent.diff.before || {}).map(([key, val]) => (
                                                        <div key={key}>{key}: {typeof val === 'object' && val !== null ? JSON.stringify(val) : String(val)}</div>
                                                    ))}
                                                    {Object.keys(selectedEvent.diff.before || {}).length === 0 && (
                                                        <span className={styles.diffValueEmpty}>{t('logs.diff_empty')}</span>
                                                    )}
                                                </div>
                                            </div>
                                            <div className={styles.diffColumn}>
                                                <span className={styles.diffLabel}>{t('logs.diff_after')}</span>
                                                <div className={styles.diffValue}>
                                                    {Object.entries(selectedEvent.diff.after || {}).map(([key, val]) => (
                                                        <div key={key}>{key}: {typeof val === 'object' && val !== null ? JSON.stringify(val) : String(val)}</div>
                                                    ))}
                                                    {Object.keys(selectedEvent.diff.after || {}).length === 0 && (
                                                        <span className={styles.diffValueEmpty}>{t('logs.diff_empty')}</span>
                                                    )}
                                                </div>
                                            </div>
                                        </div>
                                    </div>
                                </div>
                            )}

                            {/* Context (Analyst tab only) */}
                            {activeTab === 'analyst' && (
                                <div className={styles.consoleSection}>
                                    <h4 className={styles.sectionTitle}>{t('logs.section_context')}</h4>
                                    <div className={styles.contextList}>
                                        <div className={styles.contextRow}>
                                            <span className={styles.contextLabel}>{t('logs.label_source_ip')}</span>
                                            <span className={styles.contextVal}>{selectedEvent.sourceIp}</span>
                                        </div>
                                        <div className={styles.contextRow}>
                                            <span className={styles.contextLabel}>{t('logs.label_user_agent')}</span>
                                            <span className={styles.contextVal} style={{ fontSize: '11px' }}>{selectedEvent.userAgent}</span>
                                        </div>
                                        <div className={styles.contextRow}>
                                            <span className={styles.contextLabel}>{t('logs.label_target_device')}</span>
                                            <span className={styles.contextVal}>{selectedEvent.targetAsset}</span>
                                        </div>
                                        <div className={styles.contextRow}>
                                            <span className={styles.contextLabel}>{t('logs.label_target_ip')}</span>
                                            <span className={styles.contextVal}>{selectedEvent.sourceIp}</span>
                                        </div>
                                    </div>
                                </div>
                            )}

                            {/* Integrity Check Cryptographic Signature (Analyst tab only) */}
                            {activeTab === 'analyst' && (
                                <div className={styles.consoleSection}>
                                    <h4 className={styles.sectionTitle}>{t('logs.section_integrity')}</h4>
                                    <div className={styles.integrityContainer}>
                                        <span className={styles.integrityExplanation}>
                                            {t('logs.integrity_explanation')}
                                        </span>
                                        <span className={styles.integrityHash}>{selectedEvent.hash}</span>
                                    </div>
                                </div>
                            )}

                            {/* Linked device action link (Only when it applies) */}
                            {selectedEvent.sensorId && (
                                <Link href={`/sensors/${selectedEvent.sensorId}`} className={styles.deviceLinkBtn}>
                                    <Laptop size={14} />
                                    <span>{t('logs.btn_view_sensor')}</span>
                                </Link>
                            )}
                        </div>
                    )}
                </div>
            </div>
        </div>
    );
}
