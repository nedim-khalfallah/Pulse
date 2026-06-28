'use client';

import { useEffect, useState, useCallback } from 'react';
import {
    Search,
    ShieldAlert,
    ShieldCheck,
    Clock,
    Power,
    Check,
    Trash2,
    ChevronDown,
    ChevronUp,
    Info,
    AlertTriangle,
    Plus,
    Shield,
    Activity,
    FileText,
    X
} from 'lucide-react';
import { exclusionsService, sensorsService, logsService } from '@/lib/api-services';
import styles from './exclusions.module.css';
import { useTranslation } from '@/i18n/provider';

interface Exclusion {
    id: number;
    name: string;
    description: string;
    conditions: any;
    source: string;
    isEnabled: boolean;
    hitCount: number;
    lastHitAt?: string;
    revalidateAfter?: string;
    expiresAt?: string;
    sensorId?: number | null;
    createdBy?: number | null;
    autoApproved?: boolean;
}

interface Sensor {
    id: any;
    hostname?: string;
    name?: string;
}

interface AuditLogEntry {
    id: string;
    timestamp: string;
    action: string;
    userId: number;
    userEmail: string;
    details: any;
    ipAddress: string;
    origin?: string;
    message: string;
    justification?: string;
}

export default function AdminExclusionsPage() {
    const { t } = useTranslation();
    const [loading, setLoading] = useState(true);
    const [exclusions, setExclusions] = useState<Exclusion[]>([]);
    const [sensors, setSensors] = useState<Sensor[]>([]);
    const [auditLogs, setAuditLogs] = useState<AuditLogEntry[]>([]);
    const [submitting, setSubmitting] = useState(false);

    // Search and filters
    const [searchQuery, setSearchQuery] = useState('');
    const [scopeFilter, setScopeFilter] = useState<'all' | 'device' | 'global'>('all');

    // Wizard state
    const [wizardStep, setWizardStep] = useState(1);
    const [wizardScope, setWizardScope] = useState<'device' | 'global'>('device');
    const [wizardSensorId, setWizardSensorId] = useState<number | null>(null);
    const [wizardType, setWizardType] = useState<'path' | 'process' | 'cmdline'>('process');
    const [wizardValue, setWizardValue] = useState('');
    const [wizardExpiration, setWizardExpiration] = useState<'1' | '7' | '30'>('7');
    const [wizardJustification, setWizardJustification] = useState('');

    // Collapsible audit log state
    const [auditExpanded, setAuditExpanded] = useState(false);
    const [auditLoading, setAuditLoading] = useState(false);

    // Details modal state
    const [selectedExclusion, setSelectedExclusion] = useState<Exclusion | null>(null);

    // Custom dialog confirmations
    const [confirmOpen, setConfirmOpen] = useState(false);
    const [confirmType, setConfirmType] = useState<'enable' | 'delete'>('enable');
    const [confirmTarget, setConfirmTarget] = useState<Exclusion | null>(null);

    // Helper: detect if a rule is orphaned
    const isOrphaned = useCallback((rule: Exclusion) => {
        if (rule.sensorId === null || rule.sensorId === undefined) return false;
        return !sensors.some(s => Number(s.id) === Number(rule.sensorId));
    }, [sensors]);

    // Format criteria conditions in plain English
    const getPlainEnglishExplanation = (rule: Exclusion): string => {
        const cond = rule.conditions;
        if (!cond) return t('exclusions.plainEnglish.default');

        const parseCondition = (c: any) => {
            let field = c.field || '';
            let val = c.value || '';
            if (field === 'process_name') return t('exclusions.plainEnglish.process', { value: val });
            if (field === 'process_path') return t('exclusions.plainEnglish.path', { value: val });
            if (field === 'command_line') return t('exclusions.plainEnglish.cmdline', { value: val });
            if (field === 'process_hash') return t('exclusions.plainEnglish.hash', { value: val });
            return t('exclusions.plainEnglish.fallback', { field, value: val });
        };

        if (cond.operator && ['and', 'or'].includes(cond.operator.toLowerCase()) && Array.isArray(cond.conditions)) {
            const parts = cond.conditions.map(parseCondition);
            return t('exclusions.plainEnglish.multiple', { parts: parts.join(` ${t('common.and')} `) });
        }

        if (cond.field) {
            return t('exclusions.plainEnglish.single', { condition: parseCondition(cond) });
        }

        return t('exclusions.plainEnglish.default');
    };

    // Extract raw match conditions from conditions JSON tree structure
    const getConditionsList = (rule: Exclusion) => {
        if (!rule?.conditions) return [];
        const leaves: any[] = [];
        const extract = (c: any) => {
            if (!c) return;
            if (c.operator && ['and', 'or', 'not'].includes(c.operator.toLowerCase()) && Array.isArray(c.conditions)) {
                c.conditions.forEach(extract);
            } else if (c.field) {
                leaves.push(c);
            }
        };
        extract(rule.conditions);
        return leaves;
    };

    // Calculate countdown metrics
    const getExpirationCountdown = (rule: Exclusion) => {
        const targetDate = rule.expiresAt || rule.revalidateAfter;
        if (!targetDate) {
            return {
                text: t('exclusions.expiration.noExpiration'),
                isPermanent: true,
                isExpiringSoon: false
            };
        }

        const diffTime = new Date(targetDate).getTime() - new Date().getTime();
        const diffDays = Math.ceil(diffTime / (1000 * 60 * 60 * 24));

        if (diffDays <= 0) {
            return {
                text: t('exclusions.expiration.expired'),
                isPermanent: false,
                isExpiringSoon: false,
                isExpired: true
            };
        }

        return {
            text: t('exclusions.expiration.expiresIn', { time: t(diffDays === 1 ? 'common.day' : 'common.day_plural', { count: diffDays }) }),
            isPermanent: false,
            isExpiringSoon: diffDays <= 7
        };
    };

    const getCreatorName = (rule: Exclusion) => {
        if (rule.source === 'from_alert') return t('exclusions.creator.fromAlert');
        if (rule.source === 'api_circl') return t('exclusions.creator.circl');
        if (rule.source === 'api_virustotal') return t('exclusions.creator.virustotal');
        if (rule.createdBy !== undefined && rule.createdBy !== null) {
            return t('exclusions.creator.adminWithId', { id: rule.createdBy });
        }
        return t('exclusions.creator.admin');
    };

    // Load page data
    const fetchData = useCallback(async (silent = false) => {
        if (!silent) setLoading(true);
        try {
            const [exclusionsData, sensorsData] = await Promise.all([
                exclusionsService.getExclusions(),
                sensorsService.getSensors()
            ]);

            setExclusions(exclusionsData || []);
            setSensors(sensorsData || []);

            // Set default wizard sensor if list exists
            if (sensorsData && sensorsData.length > 0 && !wizardSensorId) {
                setWizardSensorId(Number(sensorsData[0].id));
            }
        } catch (error) {
            console.error(t('exclusions.console.loadFailed'), error);
        } finally {
            if (!silent) setLoading(false);
        }
    }, [wizardSensorId, t]);

    // Load Audit Logs
    const fetchAuditLogs = useCallback(async () => {
        setAuditLoading(true);
        try {
            const result = await logsService.getAuditLogs({ limit: 100 });
            const items = result.items || [];

            // Filter for exclusion events and map cleanly
            const exclusionLogs = items
                .filter((log: any) => log.path?.includes('/exclusions') || log.resource === 'exclusions')
                .map((log: any) => {
                    let requestData: any = {};
                    try {
                        if (log.requestBody) {
                            requestData = JSON.parse(log.requestBody);
                        }
                    } catch (e) {}

                    let activityText = '';
                    let justification = requestData.description || requestData.reviewNotes || '';

                    if (log.action === 'create' || log.method === 'POST') {
                        if (log.path?.includes('/approve-from-alert')) {
                            activityText = t('exclusions.audit.activity.approvedEnabledFromAlert');
                        } else {
                            activityText = t('exclusions.audit.activity.createdRule', { name: requestData.name || t('exclusions.audit.activity.newRule') });
                        }
                    } else if (log.action === 'update' || log.method === 'PATCH') {
                        if (requestData.isEnabled === false) {
                            activityText = t('exclusions.audit.activity.disabled');
                        } else if (requestData.isEnabled === true) {
                            activityText = t('exclusions.audit.activity.reEnabled');
                        } else {
                            activityText = t('exclusions.audit.activity.updated');
                        }
                    } else if (log.action === 'delete' || log.method === 'DELETE') {
                        activityText = t('exclusions.audit.activity.deleted');
                    } else {
                        activityText = t('exclusions.audit.activity.adminAction', { action: log.action || log.method });
                    }

                    // Check if it has alert source
                    let originLabel = '';
                    if (requestData.source === 'from_alert' || log.path?.includes('from-alert') || log.path?.includes('approve-from-alert')) {
                        const targetSensor = sensors.find(s => Number(s.id) === Number(requestData.sensorId));
                        originLabel = t('exclusions.audit.origin.autoCreated', { device: targetSensor?.hostname || targetSensor?.name || t('exclusions.audit.origin.deviceFallback') });
                    }

                    return {
                        id: log.id?.toString() || Math.random().toString(),
                        timestamp: log.createdAt || log.timestamp,
                        action: log.action || log.method,
                        userId: log.userId,
                        userEmail: log.user?.email || log.userEmail || 'admin@pulse.local',
                        details: requestData,
                        ipAddress: log.ipAddress || 'internal',
                        message: activityText,
                        origin: originLabel,
                        justification: justification
                    };
                });

            setAuditLogs(exclusionLogs);
        } catch (e) {
            console.error(t('exclusions.console.loadAuditLogsFailed'), e);
        } finally {
            setAuditLoading(false);
        }
    }, [sensors, t]);

    useEffect(() => {
        fetchData();
    }, [fetchData]);

    useEffect(() => {
        if (auditExpanded) {
            fetchAuditLogs();
        }
    }, [auditExpanded, fetchAuditLogs]);

    // Handle Inline Actions
    const handleDisable = async (rule: Exclusion) => {
        setSubmitting(true);
        try {
            await exclusionsService.updateExclusion(rule.id, { isEnabled: false });
            
            // Sync selected exclusion details if details modal is open
            if (selectedExclusion && selectedExclusion.id === rule.id) {
                setSelectedExclusion(prev => prev ? { ...prev, isEnabled: false } : null);
            }

            await fetchData(silentUpdate());
        } catch (e) {
            console.error(t('exclusions.console.disableFailed'), e);
            alert(t('exclusions.errors.updateState'));
        } finally {
            setSubmitting(false);
        }
    };

    const triggerConfirmReEnable = (rule: Exclusion) => {
        setConfirmTarget(rule);
        setConfirmType('enable');
        setConfirmOpen(true);
    };

    const handleTryDelete = (rule: Exclusion) => {
        if (Number(rule.hitCount || 0) > 0) {
            setConfirmTarget(rule);
            setConfirmType('delete');
            setConfirmOpen(true);
        } else {
            executeDelete(rule);
        }
    };

    const executeDelete = async (rule: Exclusion) => {
        setSubmitting(true);
        try {
            await exclusionsService.deleteExclusion(rule.id);
            if (selectedExclusion && selectedExclusion.id === rule.id) {
                setSelectedExclusion(null);
            }
            await fetchData();
        } catch (e) {
            console.error(t('exclusions.console.deleteFailed'), e);
            alert(t('exclusions.errors.deleteRule'));
        } finally {
            setSubmitting(false);
        }
    };

    const handleConfirmAction = async () => {
        if (!confirmTarget) return;
        setConfirmOpen(false);

        if (confirmType === 'enable') {
            setSubmitting(true);
            try {
                if (confirmTarget.source === 'from_alert' && !confirmTarget.autoApproved) {
                    await exclusionsService.approveFromAlert(confirmTarget.id);
                } else {
                    await exclusionsService.updateExclusion(confirmTarget.id, { isEnabled: true });
                }
                
                if (selectedExclusion && selectedExclusion.id === confirmTarget.id) {
                    setSelectedExclusion(prev => prev ? { ...prev, isEnabled: true } : null);
                }

                await fetchData(silentUpdate());
            } catch (e) {
                console.error(t('exclusions.console.enableFailed'), e);
                alert(t('exclusions.errors.enableExclusion'));
            } finally {
                setSubmitting(false);
            }
        } else if (confirmType === 'delete') {
            executeDelete(confirmTarget);
        }
    };

    const silentUpdate = () => {
        return true;
    };

    // Wizard validation helpers
    const isStep1Valid = () => {
        if (wizardScope === 'device') {
            return wizardSensorId !== null && wizardSensorId !== undefined;
        }
        return true;
    };

    const isStep2Valid = () => {
        return wizardValue.trim().length >= 3;
    };

    const isStep3Valid = () => {
        return wizardExpiration !== undefined;
    };

    const isStep4Valid = () => {
        return wizardJustification.trim().length > 0;
    };

    const isWizardValid = () => {
        return isStep1Valid() && isStep2Valid() && isStep3Valid() && isStep4Valid();
    };

    const handleWizardNext = () => {
        if (wizardStep === 1 && isStep1Valid()) setWizardStep(2);
        else if (wizardStep === 2 && isStep2Valid()) setWizardStep(3);
        else if (wizardStep === 3 && isStep3Valid()) setWizardStep(4);
    };

    const handleWizardPrev = () => {
        if (wizardStep > 1) setWizardStep(wizardStep - 1);
    };

    const handleCreateExclusion = async () => {
        if (!isWizardValid()) return;
        setSubmitting(true);

        const fieldMap = {
            path: 'process_path',
            process: 'process_name',
            cmdline: 'command_line'
        };

        const conditions = {
            field: fieldMap[wizardType],
            operator: 'equals',
            value: wizardValue.trim()
        };

        const expirationDays = Number(wizardExpiration);
        const expiresAtDate = new Date();
        expiresAtDate.setDate(expiresAtDate.getDate() + expirationDays);

        const payload = {
            name: `Exclusion for ${wizardValue.trim()}`,
            description: wizardJustification.trim(),
            conditions: conditions,
            sensorId: wizardScope === 'device' ? wizardSensorId : null,
            source: 'manual',
            expiresAt: expiresAtDate.toISOString()
        };

        try {
            await exclusionsService.createExclusion(payload);
            
            // Reset Wizard
            setWizardStep(1);
            setWizardValue('');
            setWizardJustification('');
            setWizardScope('device');
            if (sensors.length > 0) {
                setWizardSensorId(Number(sensors[0].id));
            }

            await fetchData();
        } catch (e: any) {
            console.error(t('exclusions.console.createFailed'), e);
            const msg = e.response?.data?.message || 'Error occurred';
            alert(t('exclusions.errors.saveFailed', { error: msg }));
        } finally {
            setSubmitting(false);
        }
    };

    // Calculate KPIs
    const activeExclusions = exclusions.filter(r => r.isEnabled && (!r.expiresAt || new Date(r.expiresAt) > new Date()));
    const activeCount = activeExclusions.length;
    const permanentCount = activeExclusions.filter(r => !r.expiresAt).length;

    const expiringSoonCount = exclusions.filter(r => {
        if (!r.expiresAt) return false;
        const daysLeft = (new Date(r.expiresAt).getTime() - new Date().getTime()) / (1000 * 60 * 60 * 24);
        return daysLeft > 0 && daysLeft <= 7;
    }).length;

    const totalSuppressed = exclusions.reduce((sum, r) => sum + Number(r.hitCount || 0), 0);
    const sortedByHits = [...exclusions].sort((a, b) => Number(b.hitCount || 0) - Number(a.hitCount || 0));
    const topRule = sortedByHits[0] && Number(sortedByHits[0].hitCount) > 0 ? sortedByHits[0] : null;

    const orphanedCount = exclusions.filter(isOrphaned).length;

    // Filter rules
    const filteredRules = exclusions.filter(rule => {
        const matchesSearch =
            rule.name.toLowerCase().includes(searchQuery.toLowerCase()) ||
            (rule.description && rule.description.toLowerCase().includes(searchQuery.toLowerCase())) ||
            getPlainEnglishExplanation(rule).toLowerCase().includes(searchQuery.toLowerCase());

        const matchesScope =
            scopeFilter === 'all' ||
            (scopeFilter === 'device' && rule.sensorId !== null && rule.sensorId !== undefined) ||
            (scopeFilter === 'global' && (rule.sensorId === null || rule.sensorId === undefined));

        return matchesSearch && matchesScope;
    });

    // Dynamic Contextual Advice Box logic
    const getContextualAdvice = () => {
        const globalCount = exclusions.filter(r => r.isEnabled && (r.sensorId === null || r.sensorId === undefined)).length;

        if (wizardScope === 'global') {
            return {
                title: t('exclusions.advice.highScopeWarning.title'),
                text: t('exclusions.advice.highScopeWarning.text', { count: globalCount }),
                critical: true
            };
        }

        const lolbasList = ['cmd.exe', 'powershell.exe', 'pwsh.exe', 'wscript.exe', 'cscript.exe', 'mshta.exe', 'rundll32.exe', 'regsvr32.exe', 'bitsadmin.exe', 'certutil.exe'];
        const isLolbas = wizardType === 'process' && lolbasList.includes(wizardValue.toLowerCase().trim());

        if (isLolbas) {
            return {
                title: t('exclusions.advice.riskyProcess.title'),
                text: t('exclusions.advice.riskyProcess.text', { value: wizardValue.trim() }),
                critical: true
            };
        }

        return {
            title: t('exclusions.advice.exclusionAdvice.title'),
            text: t('exclusions.advice.exclusionAdvice.text'),
            critical: false
        };
    };

    const advice = getContextualAdvice();

    if (loading) {
        return (
            <div className="flex items-center justify-center min-h-[60vh]">
                <div className="text-lg text-text-secondary animate-pulse">{t('exclusions.loading')}</div>
            </div>
        );
    }

    return (
        <div className={styles.page}>
            {/* Header */}
            <div className={styles.header}>
                <h1 className={styles.title}>{t('exclusions.title')}</h1>
                <p className={styles.subtitle}>{t('exclusions.subtitle')}</p>
            </div>

            {/* Quick Stats Strip */}
            <div className={styles.statsStrip}>
                <div className={styles.statCard}>
                    <div className={styles.statHeader}>
                        <span>{t('exclusions.stats.activeTitle')}</span>
                        <Shield size={16} />
                    </div>
                    <div className={styles.statValue}>{activeCount}</div>
                    <div className={styles.statContext}>
                        {permanentCount > 0 
                            ? t('exclusions.stats.permanentReview', { count: permanentCount })
                            : t('exclusions.stats.allTemporary')}
                    </div>
                </div>

                <div className={styles.statCard}>
                    <div className={styles.statHeader}>
                        <span>{t('exclusions.stats.expiringTitle')}</span>
                        <Clock size={16} />
                    </div>
                    <div className={styles.statValue}>{expiringSoonCount}</div>
                    <div className={styles.statContext}>
                        {t('exclusions.stats.expiringContext')}
                    </div>
                </div>

                <div className={styles.statCard}>
                    <div className={styles.statHeader}>
                        <span>{t('exclusions.stats.suppressedTitle')}</span>
                        <Activity size={16} />
                    </div>
                    <div className={styles.statValue}>{totalSuppressed}</div>
                    <div className={styles.statContext}>
                        {topRule 
                            ? t('exclusions.stats.suppressedContextWithRule', { name: topRule.name })
                            : t('exclusions.stats.suppressedContextEmpty')}
                    </div>
                </div>

                <div className={styles.statCard}>
                    <div className={styles.statHeader}>
                        <span>{t('exclusions.stats.orphanedTitle')}</span>
                        <ShieldAlert size={16} />
                    </div>
                    <div className={styles.statValue}>{orphanedCount}</div>
                    <div className={styles.statContext}>
                        {orphanedCount > 0 
                            ? t('exclusions.stats.orphanedContextWithRules')
                            : t('exclusions.stats.orphanedContextEmpty')}
                    </div>
                </div>
            </div>

            {/* Main Workspace Layout */}
            <div className={styles.workspace}>
                {/* Left Column: Active Rules Directory */}
                <div className={styles.leftColumn}>
                    <div className={styles.controlsBar}>
                        <div className={styles.searchBox}>
                            <Search className={styles.searchIcon} size={16} />
                            <input
                                type="text"
                                placeholder={t('exclusions.searchPlaceholder')}
                                className={styles.searchInput}
                                value={searchQuery}
                                onChange={(e) => setSearchQuery(e.target.value)}
                            />
                        </div>
                        <div className={styles.filterGroup}>
                            <button
                                onClick={() => setScopeFilter('all')}
                                className={`${styles.filterBtn} ${scopeFilter === 'all' ? styles.filterBtnActive : ''}`}
                            >
                                {t('exclusions.scopes.all')}
                            </button>
                            <button
                                onClick={() => setScopeFilter('device')}
                                className={`${styles.filterBtn} ${scopeFilter === 'device' ? styles.filterBtnActive : ''}`}
                            >
                                {t('exclusions.scopes.deviceSpecific')}
                            </button>
                            <button
                                onClick={() => setScopeFilter('global')}
                                className={`${styles.filterBtn} ${scopeFilter === 'global' ? styles.filterBtnActive : ''}`}
                            >
                                {t('exclusions.scopes.global')}
                            </button>
                        </div>
                    </div>

                    <div className={styles.rulesList}>
                        {filteredRules.length === 0 ? (
                            <div style={{ textAlign: 'center', padding: '3rem 1rem', background: 'var(--bg-secondary)', border: '1px solid var(--border-primary)', borderRadius: '16px' }}>
                                <ShieldAlert style={{ width: '48px', height: '48px', margin: '0 auto 12px', opacity: 0.2 }} />
                                <h4 style={{ fontWeight: 700, color: 'var(--text-primary)', marginBottom: '4px' }}>{t('exclusions.list.emptyTitle')}</h4>
                                <p style={{ fontSize: '13px', color: 'var(--text-secondary)' }}>{t('exclusions.list.emptySubtitle')}</p>
                            </div>
                        ) : (
                            filteredRules.map((rule) => {
                                const isOrphan = isOrphaned(rule);
                                const countdown = getExpirationCountdown(rule);
                                const targetSensor = sensors.find(s => Number(s.id) === Number(rule.sensorId));

                                return (
                                    <div 
                                        key={rule.id} 
                                        className={`${styles.ruleCard} ${!rule.isEnabled ? styles.ruleCardDisabled : ''}`}
                                        onClick={() => setSelectedExclusion(rule)}
                                    >
                                        <div className={styles.ruleHeader}>
                                            <div className={styles.ruleIconTitleBlock}>
                                                <Shield className={styles.ruleIcon} size={18} />
                                                <div className={styles.ruleTitleText}>
                                                    <h4 className={styles.ruleTitle}>{rule.name}</h4>
                                                    <p className={styles.rulePlainEnglish}>
                                                        {getPlainEnglishExplanation(rule)}
                                                    </p>
                                                </div>
                                            </div>
                                            <div className={styles.ruleStatusBadgeGroup}>
                                                {isOrphan && (
                                                    <span className={`${styles.badge} ${styles.badgeOrphaned}`} onClick={(e) => e.stopPropagation()}>
                                                        {t('exclusions.list.badgeOrphaned')}
                                                    </span>
                                                )}
                                                <span className={`${styles.badge} ${rule.sensorId ? styles.badgeDevice : styles.badgeGlobal}`} onClick={(e) => e.stopPropagation()}>
                                                    {rule.sensorId ? (targetSensor?.hostname || targetSensor?.name || t('exclusions.list.deviceId', { id: rule.sensorId })) : t('exclusions.list.badgeGlobal')}
                                                </span>
                                                {!rule.isEnabled && (
                                                    <span className={`${styles.badge} ${styles.badgeDisabled}`} onClick={(e) => e.stopPropagation()}>
                                                        {t('exclusions.list.badgeDisabled')}
                                                    </span>
                                                )}
                                            </div>
                                        </div>

                                        <div className={styles.ruleCardFooter}>
                                            <button 
                                                className={styles.viewDetailsLink} 
                                                onClick={(e) => { e.stopPropagation(); setSelectedExclusion(rule); }}
                                            >
                                                {t('exclusions.list.viewDetails')}
                                            </button>
                                            
                                            <div className={styles.actionButtonRow} onClick={(e) => e.stopPropagation()}>
                                                {isOrphan ? (
                                                    <button
                                                        onClick={() => handleTryDelete(rule)}
                                                        className={styles.destructiveBtn}
                                                        disabled={submitting}
                                                    >
                                                        {t('exclusions.list.deleteOrphanedRule')}
                                                    </button>
                                                ) : (
                                                    <>
                                                        {rule.isEnabled ? (
                                                            <button
                                                                onClick={() => handleDisable(rule)}
                                                                className={styles.secondaryBtn}
                                                                disabled={submitting}
                                                            >
                                                                {t('exclusions.list.disable')}
                                                            </button>
                                                        ) : (
                                                            <button
                                                                onClick={() => triggerConfirmReEnable(rule)}
                                                                className={styles.primaryBtn}
                                                                disabled={submitting}
                                                            >
                                                                {t('exclusions.list.reEnable')}
                                                            </button>
                                                        )}
                                                        <button
                                                            onClick={() => handleTryDelete(rule)}
                                                            className={styles.destructiveBtn}
                                                            disabled={submitting}
                                                        >
                                                            {t('common.delete')}
                                                        </button>
                                                    </>
                                                )}
                                            </div>
                                        </div>
                                    </div>
                                );
                            })
                        )}
                    </div>
                </div>

                {/* Right Column: Add Exclusion Guided Wizard */}
                <div className={styles.rightColumn}>
                    <div className={styles.wizardCard}>
                        <div className={styles.wizardHeader}>
                            <h3 className={styles.wizardTitle}>{t('exclusions.wizard.title')}</h3>
                            <p className={styles.wizardSubtitle}>{t('exclusions.wizard.subtitle')}</p>
                        </div>

                        {/* Steps Progress Bar */}
                        <div className={styles.stepsIndicator}>
                            <div className={styles.stepsLine}></div>
                            <div className={`${styles.stepDot} ${wizardStep >= 1 ? styles.stepDotActive : ''}`}>1</div>
                            <div className={`${styles.stepDot} ${wizardStep >= 2 ? (wizardStep === 2 ? styles.stepDotActive : styles.stepDotCompleted) : ''}`}>2</div>
                            <div className={`${styles.stepDot} ${wizardStep >= 3 ? (wizardStep === 3 ? styles.stepDotActive : styles.stepDotCompleted) : ''}`}>3</div>
                            <div className={`${styles.stepDot} ${wizardStep >= 4 ? (wizardStep === 4 ? styles.stepDotActive : styles.stepDotCompleted) : ''}`}>4</div>
                        </div>

                        {/* Step Contents */}
                        <div className={styles.stepContent}>
                            {wizardStep === 1 && (
                                <div style={{ display: 'flex', flexDirection: 'column', gap: '1rem' }}>
                                    <label className={styles.formLabel}>{t('exclusions.wizard.step1.header')}</label>
                                    <div className={styles.scopeSelector}>
                                        <div 
                                            className={`${styles.scopeCard} ${wizardScope === 'device' ? styles.scopeCardActive : ''}`}
                                            onClick={() => setWizardScope('device')}
                                        >
                                            <span className={styles.scopeCardTitle}>{t('exclusions.wizard.step1.specificDevice')}</span>
                                            <span className={styles.scopeCardDesc}>{t('exclusions.wizard.step1.specificDeviceDesc')}</span>
                                        </div>
                                        <div 
                                            className={`${styles.scopeCard} ${wizardScope === 'global' ? styles.scopeCardActive : ''}`}
                                            onClick={() => setWizardScope('global')}
                                        >
                                            <span className={styles.scopeCardTitle}>{t('exclusions.wizard.step1.globalScope')}</span>
                                            <span className={styles.scopeCardDesc}>{t('exclusions.wizard.step1.globalScopeDesc')}</span>
                                        </div>
                                    </div>

                                    {wizardScope === 'device' && (
                                        <div className={styles.formGroup}>
                                            <label className={styles.formLabel}>{t('exclusions.wizard.step1.targetSystem')}</label>
                                            <select
                                                value={wizardSensorId || ''}
                                                onChange={(e) => setWizardSensorId(Number(e.target.value))}
                                                className={styles.formSelect}
                                            >
                                                {sensors.map(s => (
                                                    <option key={s.id} value={s.id}>
                                                        {s.hostname || s.name || t('exclusions.list.deviceId', { id: s.id })}
                                                    </option>
                                                ))}
                                            </select>
                                        </div>
                                    )}
                                </div>
                            )}

                            {wizardStep === 2 && (
                                <div style={{ display: 'flex', flexDirection: 'column', gap: '1rem' }}>
                                    <label className={styles.formLabel}>{t('exclusions.wizard.step2.header')}</label>
                                    <div className={styles.formGroup}>
                                        <label className={styles.formLabel}>{t('exclusions.wizard.step2.selectorType')}</label>
                                        <select
                                            value={wizardType}
                                            onChange={(e) => {
                                                setWizardType(e.target.value as any);
                                                setWizardValue('');
                                            }}
                                            className={styles.formSelect}
                                        >
                                            <option value="process">{t('exclusions.wizard.step2.optionProcess')}</option>
                                            <option value="path">{t('exclusions.wizard.step2.optionPath')}</option>
                                            <option value="cmdline">{t('exclusions.wizard.step2.optionCmdLine')}</option>
                                        </select>
                                    </div>

                                    <div className={styles.formGroup}>
                                        <label className={styles.formLabel}>
                                            {wizardType === 'process' ? t('exclusions.wizard.step2.optionProcess') : wizardType === 'path' ? t('exclusions.wizard.step2.optionPath') : t('exclusions.wizard.step2.cmdLineArguments')}
                                        </label>
                                        <input
                                            type="text"
                                            className={styles.formInput}
                                            value={wizardValue}
                                            onChange={(e) => setWizardValue(e.target.value)}
                                            placeholder={
                                                wizardType === 'process' 
                                                    ? t('exclusions.wizard.step2.placeholderProcess') 
                                                    : wizardType === 'path' 
                                                    ? t('exclusions.wizard.step2.placeholderPath') 
                                                    : t('exclusions.wizard.step2.placeholderCmdLine')
                                            }
                                        />
                                        <span style={{ fontSize: '11px', color: 'var(--text-tertiary)' }}>{t('exclusions.wizard.step2.minLengthWarning')}</span>
                                    </div>
                                </div>
                            )}

                            {wizardStep === 3 && (
                                <div style={{ display: 'flex', flexDirection: 'column', gap: '1rem' }}>
                                    <label className={styles.formLabel}>{t('exclusions.wizard.step3.header')}</label>
                                    <div className={styles.formGroup}>
                                        <label className={styles.formLabel}>{t('exclusions.wizard.step3.interval')}</label>
                                        <select
                                            value={wizardExpiration}
                                            onChange={(e) => setWizardExpiration(e.target.value as any)}
                                            className={styles.formSelect}
                                        >
                                            <option value="1">{t('exclusions.wizard.step3.option1Day')}</option>
                                            <option value="7">{t('exclusions.wizard.step3.option1Week')}</option>
                                            <option value="30">{t('exclusions.wizard.step3.option30Days')}</option>
                                        </select>
                                    </div>
                                    <p style={{ fontSize: '12px', color: 'var(--text-secondary)', margin: 0 }}>
                                        {t('exclusions.wizard.step3.expirationNotice')}
                                    </p>
                                </div>
                            )}

                            {wizardStep === 4 && (
                                <div style={{ display: 'flex', flexDirection: 'column', gap: '1rem' }}>
                                    <label className={styles.formLabel}>{t('exclusions.wizard.step4.header')}</label>
                                    <div className={styles.formGroup}>
                                        <label className={styles.formLabel}>{t('exclusions.wizard.step4.justificationLabel')}</label>
                                        <textarea
                                            className={styles.formTextarea}
                                            value={wizardJustification}
                                            onChange={(e) => setWizardJustification(e.target.value)}
                                            placeholder={t('exclusions.wizard.step4.placeholder')}
                                        />
                                    </div>
                                </div>
                            )}
                        </div>

                        {/* Advice Box Callout */}
                        <div className={`${styles.adviceBox} ${advice.critical ? styles.adviceBoxCritical : ''}`}>
                            <div style={{ flexShrink: 0, marginTop: '2px' }}>
                                <AlertTriangle className={`${styles.adviceIcon} ${advice.critical ? styles.adviceIconCritical : ''}`} size={14} />
                            </div>
                            <div className={styles.adviceContent}>
                                <span className={styles.adviceTitle}>{advice.title}</span>
                                <span className={styles.adviceText}>{advice.text}</span>
                            </div>
                        </div>

                        {/* Wizard Navigation Footer */}
                        <div className={styles.wizardFooter}>
                            {wizardStep > 1 && (
                                <button
                                    onClick={handleWizardPrev}
                                    className={styles.secondaryBtn}
                                    disabled={submitting}
                                >
                                    {t('exclusions.wizard.footer.previous')}
                                </button>
                            )}

                            {wizardStep < 4 ? (
                                <button
                                    onClick={handleWizardNext}
                                    className={styles.secondaryBtn}
                                    style={{ marginLeft: 'auto' }}
                                    disabled={
                                        (wizardStep === 1 && !isStep1Valid()) ||
                                        (wizardStep === 2 && !isStep2Valid()) ||
                                        (wizardStep === 3 && !isStep3Valid())
                                    }
                                >
                                    {t('exclusions.wizard.footer.next')}
                                </button>
                            ) : (
                                <button
                                    onClick={handleCreateExclusion}
                                    className={`${styles.primaryBtn} ${styles.btnCreate}`}
                                    disabled={submitting || !isStep4Valid()}
                                >
                                    {t('exclusions.wizard.footer.create')}
                                </button>
                            )}
                        </div>
                    </div>
                </div>
            </div>

            {/* Bottom Section: Collapsible Compliance Audit Trail */}
            <div className={styles.auditSection}>
                <div 
                    className={styles.auditHeader}
                    onClick={() => setAuditExpanded(!auditExpanded)}
                >
                    <div className={styles.auditTitleBlock}>
                        <FileText size={18} style={{ color: 'var(--color-teal)' }} />
                        <div>
                            <h3 className={styles.auditTitle}>{t('exclusions.audit.title')}</h3>
                            <span className={styles.auditSubtitle}>{t('exclusions.audit.subtitle')}</span>
                        </div>
                    </div>
                    {auditExpanded ? <ChevronUp size={16} /> : <ChevronDown size={16} />}
                </div>

                {auditExpanded && (
                    <div className={styles.auditContent}>
                        {auditLoading ? (
                            <div className={styles.auditEmpty}>{t('exclusions.audit.loading')}</div>
                        ) : auditLogs.length === 0 ? (
                            <div className={styles.auditEmpty}>{t('exclusions.audit.empty')}</div>
                        ) : (
                            auditLogs.map((log) => (
                                <div key={log.id} className={styles.auditRow}>
                                    <div className={styles.auditMeta}>
                                        <span className={styles.auditActor}>{log.userEmail}</span>
                                        <span>{new Date(log.timestamp).toLocaleString()}</span>
                                    </div>
                                    <div className={styles.auditMessageBlock}>
                                        <span className={`${styles.auditActionBadge} ${
                                            log.action === 'create' ? styles.badgeCreate :
                                            log.action === 'delete' ? styles.badgeDelete :
                                            log.message.includes('Disabled') ? styles.badgeDisable : styles.badgeEnable
                                        }`}>
                                            {log.action}
                                        </span>
                                        {log.message}
                                    </div>
                                    {log.origin && (
                                        <div style={{ fontSize: '11px', color: 'var(--color-teal)', fontWeight: 600, marginTop: '2px' }}>
                                            {t('exclusions.audit.originLabel', { origin: log.origin })}
                                        </div>
                                    )}
                                    {log.justification && (
                                        <div className={styles.auditJustification}>
                                            {t('exclusions.audit.justificationLabel', { justification: log.justification })}
                                        </div>
                                    )}
                                </div>
                            ))
                        )}
                    </div>
                )}
            </div>

            {/* Exclusion Details Modal Dialog */}
            {selectedExclusion && (
                <div className={styles.modalOverlay} onClick={() => setSelectedExclusion(null)}>
                    <div className={styles.modalContent} onClick={(e) => e.stopPropagation()} style={{ maxWidth: '640px' }}>
                        <div className={styles.wizardHeader}>
                            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                                <h3 className={styles.wizardTitle} style={{ fontSize: '18px' }}>{t('exclusions.details.title')}</h3>
                                <button 
                                    onClick={() => setSelectedExclusion(null)}
                                    style={{ background: 'none', border: 'none', cursor: 'pointer', color: 'var(--text-tertiary)' }}
                                >
                                    <X size={18} />
                                </button>
                            </div>
                        </div>

                        <div className={styles.stepContent} style={{ minHeight: 'auto' }}>
                            <div className={styles.detailGrid}>
                                <div className={styles.detailCard}>
                                    <span className={styles.detailCardLabel}>{t('exclusions.details.ruleName')}</span>
                                    <span className={styles.detailCardVal}>{selectedExclusion.name}</span>
                                </div>

                                <div className={styles.detailCard}>
                                    <span className={styles.detailCardLabel}>{t('exclusions.details.scopeConfig')}</span>
                                    <span className={styles.detailCardVal}>
                                        {selectedExclusion.sensorId 
                                            ? t('exclusions.details.deviceVal', { device: sensors.find(s => Number(s.id) === Number(selectedExclusion.sensorId))?.hostname || t('exclusions.details.idVal', { id: selectedExclusion.sensorId }) })
                                            : t('exclusions.details.globalScopeVal')}
                                    </span>
                                </div>

                                <div className={styles.detailCard}>
                                    <span className={styles.detailCardLabel}>{t('exclusions.details.createdBy')}</span>
                                    <span className={styles.detailCardVal}>{getCreatorName(selectedExclusion)}</span>
                                </div>

                                <div className={styles.detailCard}>
                                    <span className={styles.detailCardLabel}>{t('exclusions.details.suppressionMetric')}</span>
                                    <span className={styles.detailCardVal}>{t('exclusions.details.alertsSuppressedVal', { count: selectedExclusion.hitCount || 0 })}</span>
                                </div>

                                <div className={styles.detailCard} style={{ gridColumn: 'span 2' }}>
                                    <span className={styles.detailCardLabel}>{t('exclusions.details.lifespanStatus')}</span>
                                    <span className={`${styles.detailCardVal} ${
                                        getExpirationCountdown(selectedExclusion).isPermanent ? styles.ttlPermanent : getExpirationCountdown(selectedExclusion).isExpiringSoon ? styles.ttlExpiring : ''
                                    }`}>
                                        {getExpirationCountdown(selectedExclusion).text}
                                    </span>
                                </div>
                            </div>

                            {selectedExclusion.description && (
                                <div className={styles.detailSection}>
                                    <h4 className={styles.detailSectionTitle}>{t('exclusions.details.justificationTitle')}</h4>
                                    <p style={{ fontSize: '13px', color: 'var(--text-secondary)', margin: 0, lineHeight: 1.45 }}>
                                        {selectedExclusion.description}
                                    </p>
                                </div>
                            )}

                            <div className={styles.detailSection}>
                                <h4 className={styles.detailSectionTitle}>{t('exclusions.details.matchCriteria')}</h4>
                                <table className={styles.conditionsTable}>
                                    <thead>
                                        <tr>
                                            <th>{t('exclusions.details.tableField')}</th>
                                            <th>{t('exclusions.details.tableOperator')}</th>
                                            <th>{t('exclusions.details.tableValue')}</th>
                                        </tr>
                                    </thead>
                                    <tbody>
                                        {getConditionsList(selectedExclusion).map((c, idx) => (
                                            <tr key={idx}>
                                                <td><span className={styles.fieldTag}>{c.field}</span></td>
                                                <td><span className={styles.opTag}>{c.operator}</span></td>
                                                <td><span className={styles.valueTag}>{String(c.value)}</span></td>
                                            </tr>
                                        ))}
                                    </tbody>
                                </table>
                            </div>
                        </div>

                        <div className={styles.modalFooter}>
                            <button
                                onClick={() => setSelectedExclusion(null)}
                                className={styles.secondaryBtn}
                            >
                                {t('common.close')}
                            </button>
                            
                            <div className={styles.actionButtonRow}>
                                {isOrphaned(selectedExclusion) ? (
                                    <button
                                        onClick={() => handleTryDelete(selectedExclusion)}
                                        className={styles.destructiveBtn}
                                        disabled={submitting}
                                    >
                                        {t('exclusions.list.deleteOrphanedRule')}
                                    </button>
                                ) : (
                                    <>
                                        {selectedExclusion.isEnabled ? (
                                            <button
                                                onClick={() => handleDisable(selectedExclusion)}
                                                className={styles.secondaryBtn}
                                                disabled={submitting}
                                            >
                                                {t('exclusions.list.disable')}
                                            </button>
                                        ) : (
                                            <button
                                                onClick={() => triggerConfirmReEnable(selectedExclusion)}
                                                className={styles.primaryBtn}
                                                disabled={submitting}
                                            >
                                                {t('exclusions.list.reEnable')}
                                            </button>
                                        )}
                                        <button
                                            onClick={() => handleTryDelete(selectedExclusion)}
                                            className={styles.destructiveBtn}
                                            disabled={submitting}
                                        >
                                            {t('common.delete')}
                                        </button>
                                    </>
                                )}
                            </div>
                        </div>
                    </div>
                </div>
            )}

            {/* Custom Dialog Confirmation Modal Overlay */}
            {confirmOpen && confirmTarget && (
                <div className={styles.modalOverlay}>
                    <div className={styles.modalContent}>
                        <h4 className={styles.modalTitle}>
                            {confirmType === 'enable' ? t('exclusions.confirm.enable.title') : t('exclusions.confirm.delete.title')}
                        </h4>
                        <p className={styles.modalText}>
                            {confirmType === 'enable' 
                                ? t('exclusions.confirm.enable.text', { name: confirmTarget.name })
                                : t('exclusions.confirm.delete.text', { name: confirmTarget.name })}
                        </p>
                        <div className={styles.modalFooter}>
                            <button
                                onClick={() => setConfirmOpen(false)}
                                className={styles.secondaryBtn}
                                disabled={submitting}
                            >
                                {t('common.cancel')}
                            </button>
                            <button
                                onClick={handleConfirmAction}
                                className={confirmType === 'enable' ? styles.primaryBtn : styles.destructiveBtn}
                                disabled={submitting}
                            >
                                {t('exclusions.confirm.confirmBtn')}
                            </button>
                        </div>
                    </div>
                </div>
            )}
        </div>
    );
}
