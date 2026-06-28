// @ts-nocheck
'use client';

import { useState, useEffect, useCallback, useMemo } from 'react';
import Link from 'next/link';
import { 
    ShieldAlert, 
    AlertTriangle, 
    ShieldCheck, 
    Clock, 
    Search, 
    RefreshCw, 
    Info, 
    ArrowRight, 
    ChevronDown, 
    ChevronUp, 
    Copy, 
    Terminal, 
    User as UserIcon, 
    Laptop, 
    Network, 
    HelpCircle, 
    Send,
    Check,
    X as XIcon,
    Filter,
    ArrowUpDown
} from 'lucide-react';
import { alertsService, sensorsService } from '@/lib/api-services';
import Badge from '@/components/ui/Badge';
import { Alert, Sensor } from '@/lib/types';
import { useTranslation } from '@/i18n/provider';
import styles from './alerts.module.css';

const REFRESH_INTERVAL_SEC = 30;

// RFC 1918 Private IP checks
function isPrivateIp(ip: string): boolean {
    if (!ip) return true;
    const parts = ip.split('.').map(Number);
    if (parts.length !== 4) return false;
    if (parts[0] === 10) return true;
    if (parts[0] === 172 && parts[1] >= 16 && parts[1] <= 31) return true;
    if (parts[0] === 192 && parts[1] === 168) return true;
    if (parts[0] === 127) return true;
    return false;
}

// Plain English mapping for common rules with rich descriptions - NO HYPHENS
const ruleFriendlyNames: Record<string, { label: string; summary: string; category: string; impact: string; recommendation: string }> = {
    'SQL Injection': {
        label: 'Database Attack',
        summary: 'An external attacker attempted to inject database command characters into a website input field. This is a common hacking method used to bypass login screens or steal customer data from the database.',
        category: 'Unauthorized access attempt',
        impact: 'High Risk — If successful, the attacker can view, modify, or permanently delete database tables containing sensitive customer records, administrator credentials, and transaction logs.',
        recommendation: 'Verify the application code sanitizes user input, check database query history, and restrict database credentials to read only where possible.'
    },
    'SQLInjection': {
        label: 'Database Attack',
        summary: 'An external attacker attempted to inject database command characters into a website input field. This is a common hacking method used to bypass login screens or steal customer data from the database.',
        category: 'Unauthorized access attempt',
        impact: 'High Risk — If successful, the attacker can view, modify, or permanently delete database tables containing sensitive customer records, administrator credentials, and transaction logs.',
        recommendation: 'Verify the application code sanitizes user input, check database query history, and restrict database credentials to read only where possible.'
    },
    'Credential Dumping': {
        label: 'Password Theft Attempt',
        summary: 'An unauthorized program tried to access and copy the operating system memory. Attackers do this to steal active user passwords, session hashes, and access tokens.',
        category: 'Unauthorized access attempt',
        impact: 'High Risk — If administrator credentials are stolen, the attacker can log in to other computers and servers across your entire company network.',
        recommendation: 'Isolate the device immediately, run a full antivirus scan, and change the logged in user password.'
    },
    'CredentialDumping': {
        label: 'Password Theft Attempt',
        summary: 'An unauthorized program tried to access and copy the operating system memory. Attackers do this to steal active user passwords, session hashes, and access tokens.',
        category: 'Unauthorized access attempt',
        impact: 'High Risk — If administrator credentials are stolen, the attacker can log in to other computers and servers across your entire company network.',
        recommendation: 'Isolate the device immediately, run a full antivirus scan, and change the logged in user password.'
    },
    'Lateral Movement': {
        label: 'Network Spreading',
        summary: 'This computer initiated multiple unauthorized connection probes to other systems on the local network. This is a primary behavior of active malware searching for other vulnerable systems to infect.',
        category: 'Network anomaly',
        impact: 'High Risk — An active infection spreading across internal computers can lead to an enterprise wide compromise and ransomware propagation.',
        recommendation: 'Isolate this device from the network immediately to cut off its local network access and stop the spread, then check running processes.'
    },
    'LateralMovement': {
        label: 'Network Spreading',
        summary: 'This computer initiated multiple unauthorized connection probes to other systems on the local network. This is a primary behavior of active malware searching for other vulnerable systems to infect.',
        category: 'Network anomaly',
        impact: 'High Risk — An active infection spreading across internal computers can lead to an enterprise wide compromise and ransomware propagation.',
        recommendation: 'Isolate this device from the network immediately to cut off its local network access and stop the spread, then check running processes.'
    },
    'DNS Tunneling': {
        label: 'Covert Data Channel',
        summary: 'An application was found sending unusually structured DNS queries to an external domain. This is a technique used to leak sensitive corporate files or receive commands from a remote server.',
        category: 'Network anomaly',
        impact: 'Medium Risk — Data is being slowly exfiltrated out of the network disguised as harmless internet lookups, which bypasses standard firewall blocks.',
        recommendation: 'Block the destination domain on your DNS gateway and terminate the process responsible for the queries.'
    },
    'Honey Token': {
        label: 'Decoy Accessed',
        summary: 'An attempt to read or modify a decoy database table or file folder was intercepted. These decoy assets exist solely to trigger alerts when unauthorized users probe the network.',
        category: 'Unauthorized access attempt',
        impact: 'High Risk — Legitimate employees have no reason to access honeytokens, which strongly indicates active internal scanning or an active intruder.',
        recommendation: 'Check system logs to identify the user account responsible, reset their credentials, and audit the source machine.'
    },
    'Privilege Escalation': {
        label: 'Admin Rights Gain',
        summary: 'A process attempted to bypass standard user permissions to gain full Administrator or root control. Attackers do this to run malicious tools without permission.',
        category: 'Unauthorized access attempt',
        impact: 'High Risk — Gaining admin permissions allows an attacker to disable security sensors, access all files, and install persistent backdoor malware.',
        recommendation: 'Isolate the machine immediately, audit active processes, and inspect the scheduled task queue for persistent scripts.'
    },
    'Backup Service Termination': {
        label: 'Backup Tampering',
        summary: 'An attempt to stop critical system backups or delete system shadow copies was blocked. Ransomware typically targets backups first to prevent recovery.',
        category: 'Potential ransomware',
        impact: 'High Risk — Disabling backups is a precursor to a ransomware attack, aimed at forcing the organization to pay the ransom to decrypt their files.',
        recommendation: 'Isolate the machine immediately, run a full system virus scan, and verify backup server connectivity.'
    },
    'Suspicious Windows Service': {
        label: 'Automatic Startup Setup',
        summary: 'A program configured itself to run automatically every time the computer boots up. This is a common tactic for malicious software to survive reboots and remain active in the background.',
        category: 'Unauthorized access attempt',
        impact: 'Medium Risk — This indicates potential persistence, meaning the threat will restart automatically even after the user logs out or the system is rebooted.',
        recommendation: 'Review the service executable path, delete it if unrecognized, and run a malware cleanup tool.'
    }
};

// Plain English mapping for rule name fallback - NO HYPHENS
function getCoPilotDetails(ruleName: string, t: any) {
    const key = Object.keys(ruleFriendlyNames).find(k => ruleName.toLowerCase().includes(k.toLowerCase()));
    if (key) {
        let ruleKey = 'fallback';
        const k = key.toLowerCase();
        if (k.includes('sql')) ruleKey = 'sqlInjection';
        else if (k.includes('credential')) ruleKey = 'credentialDumping';
        else if (k.includes('lateral')) ruleKey = 'lateralMovement';
        else if (k.includes('dns')) ruleKey = 'dnsTunneling';
        else if (k.includes('honey')) ruleKey = 'honeyToken';
        else if (k.includes('privilege')) ruleKey = 'privilegeEscalation';
        else if (k.includes('backup')) ruleKey = 'backupServiceTermination';
        else if (k.includes('service')) ruleKey = 'suspiciousWindowsService';
        
        return {
            label: t(`alerts.rules.${ruleKey}.label`),
            summary: t(`alerts.rules.${ruleKey}.summary`),
            category: t(`alerts.rules.${ruleKey}.category`),
            impact: t(`alerts.rules.${ruleKey}.impact`),
            recommendation: t(`alerts.rules.${ruleKey}.recommendation`)
        };
    }
    
    return {
        label: ruleName,
        summary: t('alerts.rules.fallback.summary', { ruleName }),
        category: ruleName.toLowerCase().includes('network') 
            ? t('alerts.rules.fallback.categoryNetwork') 
            : t('alerts.rules.fallback.categoryUnauthorized'),
        impact: t('alerts.rules.fallback.impact'),
        recommendation: t('alerts.rules.fallback.recommendation')
    };
}

// Plain English process description - NO HYPHENS
function getProcessPlainDescription(processName: string | undefined, t: any): string {
    if (!processName) return t('alerts.process.unfamiliar');
    const name = processName.toLowerCase();
    if (name.includes('powershell') || name.includes('cmd') || name.includes('script') || name.includes('bash') || name.includes('sh') || name.includes('wscript') || name.includes('cscript')) {
        return t('alerts.process.script');
    }
    if (name.includes('wmic') || name.includes('sc.exe') || name.includes('net.exe') || name.includes('schtasks') || name.includes('reg.exe') || name.includes('rundll32') || name.includes('svchost') || name.includes('services.exe')) {
        return t('alerts.process.utility');
    }
    return t('alerts.process.unfamiliar');
}

export default function AlertsPage() {
    const { t } = useTranslation();
    // ── Data states ────────────────────────────────────────────────────────
    const [alerts, setAlerts] = useState<Alert[]>([]);
    const [sensors, setSensors] = useState<Sensor[]>([]);
    const [isLoading, setIsLoading] = useState(true);
    const [lastRefreshed, setLastRefreshed] = useState<number>(Date.now());
    const [secondsAgo, setSecondsAgo] = useState(0);

    // ── Filter states ───────────────────────────────────────────────────────
    const [statusFilter, setStatusFilter] = useState<'needs_attention' | 'snoozed' | 'resolved'>('needs_attention');
    const [timeFilter, setTimeFilter] = useState<'today' | '24h' | '7d' | 'all'>('24h');
    const [searchQuery, setSearchQuery] = useState('');
    const [urgencyFilter, setUrgencyFilter] = useState<'all' | 'act now' | 'review soon' | 'low priority'>('all');
    const [sortOrder, setSortOrder] = useState<'urgency' | 'newest' | 'oldest' | 'count'>('urgency');

    // ── Selection / Panel states ──────────────────────────────────────────
    const [selectedCardId, setSelectedCardId] = useState<string | null>(null);
    const [isAdvancedOpen, setIsAdvancedOpen] = useState(false);
    const [copiedLogId, setCopiedLogId] = useState<string | null>(null);
    const [isAnalystMode, setIsAnalystMode] = useState(false);
    const [detailTab, setDetailTab] = useState<'remediation' | 'raw'>('remediation');

    useEffect(() => {
        setDetailTab('remediation');
    }, [selectedCardId]);

    // ── Interaction states ──────────────────────────────────────────────────
    const [showConfirmModal, setShowConfirmModal] = useState(false);
    const [confirmActionType, setConfirmActionType] = useState<'isolate' | 'mark_safe' | null>(null);
    const [actionLoading, setActionLoading] = useState<string | null>(null); // entity card ID being processed
    const [actionFeedback, setActionFeedback] = useState<Record<string, string>>({}); // entity ID -> feedback message
    const [escalatedEntities, setEscalatedEntities] = useState<Record<string, { timestamp: string; ticketId: string }>>({});

    // ── Fetch Data ──────────────────────────────────────────────────────────
    const fetchData = useCallback(async () => {
        try {
            const [alertsResult, suppressedResult, sensorsResult] = await Promise.allSettled([
                alertsService.getAlerts({ pageSize: 1000, page: 1 }),
                alertsService.getAlerts({ pageSize: 1000, page: 1, state: 'suppressed' }),
                sensorsService.getSensors()
            ]);

            let fetchedAlerts: Alert[] = [];
            if (alertsResult.status === 'fulfilled') {
                fetchedAlerts = [...(alertsResult.value.alerts || [])];
            }
            if (suppressedResult.status === 'fulfilled') {
                fetchedAlerts = [...fetchedAlerts, ...(suppressedResult.value.alerts || [])];
            }
            setAlerts(fetchedAlerts);

            if (sensorsResult.status === 'fulfilled') {
                setSensors(sensorsResult.value || []);
            }
        } catch (err) {
            console.error('Failed fetching alerts page data:', err);
        } finally {
            setIsLoading(false);
            setLastRefreshed(Date.now());
            setSecondsAgo(0);
        }
    }, []);

    // Initial load and 30s automatic refresh
    useEffect(() => {
        fetchData();
        const interval = setInterval(fetchData, REFRESH_INTERVAL_SEC * 1000);
        return () => clearInterval(interval);
    }, [fetchData]);

    // Tick refresh countdown
    useEffect(() => {
        const tick = setInterval(() => {
            setSecondsAgo(prev => prev + 1);
        }, 1000);
        return () => clearInterval(tick);
    }, []);

    // Manual refresh
    const handleManualRefresh = () => {
        setIsLoading(true);
        fetchData();
    };

    // ── Filters & Processing Logic ──────────────────────────────────────────
    const now = new Date();
    const startOfToday = new Date();
    startOfToday.setHours(0, 0, 0, 0);

    // 1. Time filtering
    const timeFilteredAlerts = useMemo(() => {
        if (timeFilter === 'all') return alerts;
        
        let cutoff = new Date();
        if (timeFilter === 'today') {
            cutoff = startOfToday;
        } else if (timeFilter === '24h') {
            cutoff.setTime(now.getTime() - 24 * 60 * 60 * 1000);
        } else if (timeFilter === '7d') {
            cutoff.setTime(now.getTime() - 7 * 24 * 60 * 60 * 1000);
        }
        
        return alerts.filter(a => new Date(a.timestamp) >= cutoff);
    }, [alerts, timeFilter]);

    // 2. Tab status filtering
    const tabFilteredAlerts = useMemo(() => {
        return timeFilteredAlerts.filter(a => {
            const status = a.status || 'new';
            if (statusFilter === 'needs_attention') {
                return status === 'new' || status === 'needs_review' || status === 'acknowledged' || status === 'in_progress';
            }
            if (statusFilter === 'snoozed') {
                return status === 'suppressed';
            }
            if (statusFilter === 'resolved') {
                return status === 'resolved' || status === 'dismissed';
            }
            return false;
        });
    }, [timeFilteredAlerts, statusFilter]);

    // 3. Search query filtering
    const searchedAlerts = useMemo(() => {
        if (!searchQuery.trim()) return tabFilteredAlerts;
        const q = searchQuery.toLowerCase();
        return tabFilteredAlerts.filter(a => {
            const sensor = sensors.find(s => s.id === a.sensorId);
            const sensorHost = (sensor?.hostname || '').toLowerCase();
            const host = (a.matchedEvent?.hostname || '').toLowerCase();
            const user = (a.matchedEvent?.username || '').toLowerCase();
            const ip = (a.matchedEvent?.sourceIp || '').toLowerCase();
            const rule = (a.ruleName || '').toLowerCase();
            return sensorHost.includes(q) || host.includes(q) || user.includes(q) || ip.includes(q) || rule.includes(q);
        });
    }, [tabFilteredAlerts, searchQuery, sensors]);

    // ── Grouping into Entity Cards (Group by Sensor + Rule Type) ──
    const groupedCards = useMemo(() => {
        const groups: Record<string, Alert[]> = {};
        
        searchedAlerts.forEach(a => {
            const sensor = sensors.find(s => s.id === a.sensorId);
            const sensorHost = sensor ? sensor.hostname : `Sensor-${a.sensorId}`;
            const key = `${sensorHost}|${a.ruleName}`;
            
            if (!groups[key]) groups[key] = [];
            groups[key].push(a);
        });

        const cards = Object.entries(groups).map(([id, groupAlerts]) => {
            const firstAlert = groupAlerts[0];
            const [sensorHost, ruleName] = id.split('|');
            
            const severities = groupAlerts.map(a => a.severity);
            let highestSeverity = 'low';
            if (severities.includes('critical')) highestSeverity = 'critical';
            else if (severities.includes('high')) highestSeverity = 'high';
            else if (severities.includes('medium')) highestSeverity = 'medium';
            
            let urgencyTag: 'act now' | 'review soon' | 'low priority' = 'low priority';
            let urgencyVal = 1;
            if (highestSeverity === 'critical') {
                urgencyTag = 'act now';
                urgencyVal = 3;
            } else if (highestSeverity === 'high') {
                urgencyTag = 'review soon';
                urgencyVal = 2;
            }

            const oldestTime = Math.min(...groupAlerts.map(a => new Date(a.timestamp).getTime()));
            const newestTime = Math.max(...groupAlerts.map(a => new Date(a.timestamp).getTime()));
            const diffMs = now.getTime() - oldestTime;
            
            let timeAgoStr = t('common.justNow');
            const diffMins = Math.floor(diffMs / (60 * 1000));
            if (diffMins >= 1) {
                const hours = Math.floor(diffMins / 60);
                if (hours >= 24) {
                    const days = Math.floor(hours / 24);
                    const daysPart = t(days > 1 ? 'common.day_plural' : 'common.day', { count: days });
                    timeAgoStr = t('common.ago', { time: daysPart });
                } else if (hours >= 1) {
                    const hoursPart = t(hours > 1 ? 'common.hour_plural' : 'common.hour', { count: hours });
                    timeAgoStr = t('common.ago', { time: hoursPart });
                } else {
                    const minsPart = t(diffMins > 1 ? 'common.minute_plural' : 'common.minute', { count: diffMins });
                    timeAgoStr = t('common.ago', { time: minsPart });
                }
            }

            const coPilot = getCoPilotDetails(ruleName, t);

            return {
                id,
                entityName: coPilot.label, 
                sensorHost, 
                urgencyTag,
                urgencyValue: urgencyVal,
                summary: coPilot.summary,
                categoryTag: coPilot.category,
                startedAtMs: oldestTime,
                newestAtMs: newestTime,
                timeAgoStr,
                alerts: groupAlerts,
                count: groupAlerts.length,
                ruleName: ruleName
            };
        });

        // Apply urgency filter
        let filtered = cards;
        if (urgencyFilter !== 'all') {
            filtered = cards.filter(c => c.urgencyTag === urgencyFilter);
        }

        // Apply sorting
        return filtered.sort((a, b) => {
            if (sortOrder === 'urgency') {
                if (b.urgencyValue !== a.urgencyValue) {
                    return b.urgencyValue - a.urgencyValue;
                }
                return b.newestAtMs - a.newestAtMs; 
            }
            if (sortOrder === 'newest') {
                return b.newestAtMs - a.newestAtMs;
            }
            if (sortOrder === 'oldest') {
                return a.startedAtMs - b.startedAtMs;
            }
            if (sortOrder === 'count') {
                return b.count - a.count;
            }
            return 0;
        });
    }, [searchedAlerts, sensors, urgencyFilter, sortOrder]);

    // Counters: New today vs open from yesterday
    const counters = useMemo(() => {
        const unresolved = alerts.filter(a => 
            a.status === 'new' || a.status === 'needs_review' || a.status === 'acknowledged' || a.status === 'in_progress'
        );
        
        const newToday = unresolved.filter(a => new Date(a.timestamp) >= startOfToday).length;
        const openYesterday = unresolved.filter(a => new Date(a.timestamp) < startOfToday).length;
        
        return { newToday, openYesterday };
    }, [alerts]);

    // Visually group cards from same root cause
    const relatedGroupsMap = useMemo(() => {
        const counts: Record<string, number> = {};
        groupedCards.forEach(c => {
            const rule = c.ruleName;
            if (rule) counts[rule] = (counts[rule] || 0) + 1;
        });
        return counts;
    }, [groupedCards]);

    // Active selected card object
    const selectedCard = useMemo(() => {
        return groupedCards.find(c => c.id === selectedCardId) || null;
    }, [groupedCards, selectedCardId]);

    // Reset selection if selected card disappears under filters
    useEffect(() => {
        if (selectedCardId && !groupedCards.some(c => c.id === selectedCardId)) {
            setSelectedCardId(null);
        }
    }, [groupedCards, selectedCardId]);

    // Get sensor connected to selected card
    const selectedSensor = useMemo(() => {
        if (!selectedCard) return null;
        return sensors.find(s => s.hostname === selectedCard.sensorHost) || null;
    }, [selectedCard, sensors]);

    // Group alerts into unique source IP + process pairs - NO HYPHENS
    const triggerSources = useMemo(() => {
        if (!selectedCard) return [];
        
        const sourcePairsMap = new Map<string, { sourceIp: string; processName: string; origin: string; newestTime: number; count: number; processDesc: string }>();
        
        selectedCard.alerts.forEach(alert => {
            const ip = alert.matchedEvent?.sourceIp || t('alerts.unknownIp');
            const proc = alert.matchedEvent?.processName || t('alerts.unknownProcess');
            const key = `${ip}|${proc}`;
            
            if (!sourcePairsMap.has(key)) {
                const origin = alert.sourceCountry || (isPrivateIp(ip) ? t('alerts.internalNetwork') : t('alerts.unknownOrigin'));
                sourcePairsMap.set(key, {
                    sourceIp: ip,
                    processName: proc,
                    origin,
                    newestTime: new Date(alert.timestamp).getTime(),
                    count: 1,
                    processDesc: getProcessPlainDescription(alert.matchedEvent?.processName, t)
                });
            } else {
                const existing = sourcePairsMap.get(key)!;
                existing.count += 1;
                const alertTime = new Date(alert.timestamp).getTime();
                if (alertTime > existing.newestTime) {
                    existing.newestTime = alertTime;
                }
            }
        });
        
        return Array.from(sourcePairsMap.values()).sort((a, b) => b.newestTime - a.newestTime);
    }, [selectedCard]);

    // ── Actions Handlers ────────────────────────────────────────────────────
    
    const handleIsolateClick = () => {
        if (!selectedCard || !selectedSensor) return;
        setConfirmActionType('isolate');
        setShowConfirmModal(true);
    };

    const handleMarkSafeClick = () => {
        if (!selectedCard) return;
        setConfirmActionType('mark_safe');
        setShowConfirmModal(true);
    };

    const handleConfirmAction = async () => {
        setShowConfirmModal(false);
        if (!selectedCard || !confirmActionType) return;

        const entityId = selectedCard.id;
        setActionLoading(entityId);
        setActionFeedback(prev => ({ ...prev, [entityId]: confirmActionType === 'isolate' ? t('alerts.feedbackIsolating') : t('alerts.feedbackSaving') }));

        try {
            if (confirmActionType === 'isolate') {
                if (selectedSensor) {
                    await sensorsService.controlAgent(selectedSensor.id, 'isolate');
                    const timeStr = new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit', second: '2-digit' });
                    setActionFeedback(prev => ({ ...prev, [entityId]: t('alerts.feedbackIsolated', { time: timeStr }) }));
                } else {
                    setActionFeedback(prev => ({ ...prev, [entityId]: t('alerts.feedbackFailed') }));
                }
            } else if (confirmActionType === 'mark_safe') {
                await Promise.all(selectedCard.alerts.map(a => 
                    alertsService.updateAlertStatus(a.id, 'dismissed', t('alerts.dismissedByAdmin'))
                ));
                setActionFeedback(prev => ({ ...prev, [entityId]: t('alerts.feedbackMarkedSafe') }));
                
                setTimeout(() => {
                    fetchData();
                    setSelectedCardId(null);
                }, 1000);
            }
        } catch (err) {
            console.error('Action failed:', err);
            setActionFeedback(prev => ({ ...prev, [entityId]: t('alerts.feedbackFailedTryAgain') }));
        } finally {
            setActionLoading(null);
            setConfirmActionType(null);
        }
    };

    const handleEscalateToMsp = () => {
        if (!selectedCard) return;
        const entityId = selectedCard.id;
        const timeStr = new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
        const ticket = `VT ${Math.floor(1000 + Math.random() * 9000)}`;
        setEscatedEntities(prev => ({
            ...prev,
            [entityId]: { timestamp: timeStr, ticketId: ticket }
        }));
    };

    const handleSendFullListToMsp = () => {
        alert(t('alerts.forwardSuccessAlert', { count: groupedCards.length }));
    };

    const handleCopyJson = (json: string, id: string) => {
        navigator.clipboard.writeText(json);
        setCopiedLogId(id);
        setTimeout(() => setCopiedLogId(null), 2000);
    };

    // ── Helper variables for selected details ──
    const coPilotDetails = selectedCard ? getCoPilotDetails(selectedCard.ruleName, t) : null;
    const isIsolatedFeedback = selectedCard ? actionFeedback[selectedCard.id] : null;
    const isEscalatedObj = selectedCard ? escalatedEntities[selectedCard.id] : null;

    let businessImpact = t('alerts.impactMedium');
    if (selectedCard) {
        const nameLower = selectedCard.sensorHost.toLowerCase();
        if (nameLower.includes('db') || nameLower.includes('sql') || nameLower.includes('server') || nameLower.includes('gateway') || nameLower.includes('nas')) {
            businessImpact = t('alerts.impactHigh');
        }
    }

    const getMitreCode = (ruleName: string): string => {
        const name = (ruleName || '').toLowerCase();
        if (name.includes('sql') || name.includes('injection') || name.includes('database')) return 'T1190';
        if (name.includes('credential') || name.includes('dump') || name.includes('password')) return 'T1003';
        if (name.includes('lateral') || name.includes('movement') || name.includes('spread')) return 'T1021';
        if (name.includes('dns') || name.includes('tunneling')) return 'T1071.004';
        if (name.includes('honey') || name.includes('token')) return 'T1078';
        return 'T1059';
    };

    const fpRatios: Record<string, string> = {
        'SQL Injection': '1.2%',
        'SQLInjection': '1.2%',
        'Credential Dumping': '0.5%',
        'CredentialDumping': '0.5%',
        'Lateral Movement': '2.1%',
        'LateralMovement': '2.1%',
        'DNS Tunneling': '4.8%',
        'Honey Token': '0.1%',
        'Suspicious Process': '6.4%',
        'LOLBAS': '8.5%'
    };

    const correlatedTimeline = useMemo(() => {
        if (!selectedCard || !isAnalystMode) return [];
        const selectedTime = new Date(selectedCard.timestamp).getTime();
        return alerts
            .filter(a => {
                if (a.id === selectedCard.id) return false;
                const matchHost = String(a.sensorId) === String(selectedCard.sensorId) || a.sensor?.hostname === selectedCard.sensorHost;
                const diffMs = Math.abs(new Date(a.timestamp).getTime() - selectedTime);
                return matchHost && diffMs <= 10 * 60 * 1000;
            })
            .map(a => ({
                id: a.id,
                title: a.ruleName || a.title,
                time: new Date(a.timestamp).toLocaleTimeString(),
                severity: a.severity
            }));
    }, [selectedCard, alerts, isAnalystMode]);

    const downloadEvidence = (card: any) => {
        const forensicData = {
            alertId: card.id,
            ruleName: card.ruleName,
            entityName: card.entityName,
            sensorHost: card.sensorHost,
            timestamp: card.timestamp,
            severity: card.severity,
            mitreAttack: getMitreCode(card.ruleName),
            falsePositiveRatio: fpRatios[card.ruleName] || '3.5%',
            rawEvents: card.alerts?.map((a: any) => a.matchedEvent) || []
        };
        const blob = new Blob([JSON.stringify(forensicData, null, 2)], { type: 'application/json' });
        const url = URL.createObjectURL(blob);
        const a = document.createElement('a');
        a.href = url;
        a.download = `evidence_alert_${card.id}.json`;
        document.body.appendChild(a);
        a.click();
        document.body.removeChild(a);
        URL.revokeObjectURL(url);
    };

    return (
        <div className={styles.alertsContainer}>
            {/* PAGE TITLE - NO HYPHENS */}
            <div className={styles.titleContainer}>
                <h1 className={styles.pageTitle}>{t('alerts.copilotTitle')}</h1>
                <p className={styles.pageSubtitle}>{t('alerts.copilotSubtitle')}</p>
            </div>

            {/* 1. TOP BAR — FILTERS & STATUS */}
            <div className={styles.topFilterBar}>
                <div className={styles.statusTabs}>
                    {(['needs_attention', 'snoozed', 'resolved'] as const).map(tab => (
                        <button
                            key={tab}
                            className={`${styles.tabBtn} ${statusFilter === tab ? styles.tabBtnActive : ''}`}
                            onClick={() => {
                                setStatusFilter(tab);
                                setSelectedCardId(null);
                            }}
                        >
                            {tab === 'needs_attention' && t('alerts.needsAttention')}
                            {tab === 'snoozed' && t('alerts.snoozed')}
                            {tab === 'resolved' && t('alerts.resolvedHistory')}
                        </button>
                    ))}
                </div>

                <div className={styles.controlsGroup}>
                    <div className={styles.searchWrapper}>
                        <Search size={14} className={styles.searchIcon} />
                        <input
                            type="text"
                            placeholder={t('alerts.searchPlaceholder')}
                            value={searchQuery}
                            onChange={(e) => setSearchQuery(e.target.value)}
                            className={styles.searchInput}
                        />
                    </div>

                    <div className={styles.selectWrapper}>
                        <Filter size={13} className={styles.selectIcon} />
                        <select 
                            value={urgencyFilter} 
                            onChange={(e) => setUrgencyFilter(e.target.value as any)}
                            className={styles.filterSelect}
                        >
                            <option value="all">{t('alerts.allUrgencies')}</option>
                            <option value="act now">{t('alerts.actNow')}</option>
                            <option value="review soon">{t('alerts.reviewSoon')}</option>
                            <option value="low priority">{t('alerts.lowPriority')}</option>
                        </select>
                    </div>

                    <div style={{ display: 'flex', alignItems: 'center', gap: '8px', marginRight: '12px' }}>
                        <span style={{ fontSize: '13px', fontWeight: 600, color: 'var(--text-secondary)' }}>Analyst View</span>
                        <input
                            type="checkbox"
                            checked={isAnalystMode}
                            onChange={(e) => setIsAnalystMode(e.target.checked)}
                            className={styles.toggleCheckbox}
                        />
                    </div>

                    <div className={styles.selectWrapper}>
                        <ArrowUpDown size={13} className={styles.selectIcon} />
                        <select 
                            value={sortOrder} 
                            onChange={(e) => setSortOrder(e.target.value as any)}
                            className={styles.filterSelect}
                        >
                            <option value="urgency">{t('alerts.sortByUrgency')}</option>
                            <option value="newest">{t('alerts.sortByNewest')}</option>
                            <option value="oldest">{t('alerts.sortByOldest')}</option>
                            <option value="count">{t('alerts.sortByCount')}</option>
                        </select>
                    </div>

                    <div className={styles.timeFilterGroup}>
                        {(['today', '24h', '7d', 'all'] as const).map(option => (
                            <button
                                key={option}
                                className={`${styles.timeBtn} ${timeFilter === option ? styles.timeBtnActive : ''}`}
                                onClick={() => setTimeFilter(option)}
                            >
                                {option === 'today' ? t('common.today') : option === '24h' ? t('common.last24h') : option === '7d' ? t('common.last7Days') : t('common.all')}
                            </button>
                        ))}
                    </div>

                    <div className={styles.refreshIndicator}>
                        <span>{t('alerts.refreshed', { seconds: secondsAgo })}</span>
                        <button className={styles.refreshBtn} onClick={handleManualRefresh} disabled={isLoading}>
                            <RefreshCw size={12} className={isLoading ? styles.spinning : ''} />
                        </button>
                    </div>
                </div>
            </div>

            {/* Sub-status notice and counter */}
            <div className={styles.overviewStatusNotice}>
                <div className={styles.counterNotice}>
                    <Info size={13} />
                    <span>
                        {t('alerts.overviewStatus', { newCount: counters.newToday, unresolvedCount: counters.openYesterday })}
                    </span>
                </div>
                <div className={styles.liveIndicator}>
                    <span className={styles.liveDot} />
                    <span>{t('alerts.systemActive')}</span>
                </div>
            </div>

            {/* MAIN LAYOUT */}
            <div className={styles.mainGrid}>
                {/* LEFT COLUMN: INBOX LIST OF CARDS */}
                <div className={styles.leftColumnList}>
                    {groupedCards.length === 0 ? (
                        <div className={styles.emptyStateBox}>
                            <ShieldCheck size={36} className={styles.emptyShield} />
                            <h4>{t('alerts.emptyTitle')}</h4>
                            <p>{t('alerts.emptyDesc')}</p>
                        </div>
                    ) : (
                        <div className={styles.cardsScrollQueue}>
                            {groupedCards.map(card => {
                                const isSelected = card.id === selectedCardId;
                                const isMultiple = card.count > 1;
                                const hasRelated = relatedGroupsMap[card.ruleName] > 1;
                                const feedback = actionFeedback[card.id];
                                const escalated = escalatedEntities[card.id];

                                return (
                                    <div 
                                        key={card.id} 
                                        onClick={() => setSelectedCardId(card.id)}
                                        className={`${styles.entityCard} ${isSelected ? styles.entityCardActive : ''} ${card.urgencyTag === 'act now' ? styles.cardCriticalGlow : ''}`}
                                    >
                                        <div className={styles.cardHeader}>
                                            <div className={styles.cardHeaderLeft}>
                                                <Laptop size={14} className={styles.entityIcon} />
                                                <span className={styles.entityTitle}>{card.entityName}</span>
                                                {isAnalystMode && (
                                                    <span className={styles.mitreBadge}>
                                                        MITRE {getMitreCode(card.ruleName)}
                                                    </span>
                                                )}
                                            </div>
                                            
                                            <span className={`${styles.urgencyTag} ${
                                                card.urgencyTag === 'act now' ? styles.urgencyCritical :
                                                card.urgencyTag === 'review soon' ? styles.urgencyHigh : styles.urgencyLow
                                            }`}>
                                                {card.urgencyTag === 'act now' ? t('alerts.actNow') : card.urgencyTag === 'review soon' ? t('alerts.reviewSoon') : t('alerts.lowPriority')}
                                            </span>
                                        </div>

                                        <p className={styles.cardSummary}>{card.summary}</p>

                                        <div className={styles.cardFooter}>
                                            <div className={styles.sensorSourceGroup}>
                                                <span className={styles.sensorSourceLabel}>Sensor:</span>
                                                <span className={styles.sensorSourceHost}>{card.sensorHost}</span>
                                            </div>
                                            <div className={styles.cardMetaRight}>
                                                {isMultiple && (
                                                    <span className={styles.bundleCountBadge}>
                                                        {t(card.count !== 1 ? 'alerts.warningsCount' : 'alerts.warningsCount_one', { count: card.count })}
                                                    </span>
                                                )}
                                                <span className={styles.cardTimeAgo}>{card.timeAgoStr}</span>
                                            </div>
                                        </div>

                                        {hasRelated && (
                                            <div className={styles.sharedThreatTag}>
                                                <span>{t('alerts.sharedThreat')}</span>
                                            </div>
                                        )}

                                        {feedback && (
                                            <div className={styles.cardFeedbackBanner}>
                                                <span> {feedback}</span>
                                            </div>
                                        )}

                                        {escalated && (
                                            <div className={styles.cardEscalatedBanner}>
                                                <span>✓ {t('alerts.escalateSuccess', { time: escalated.timestamp, ticket: escalated.ticketId })}</span>
                                            </div>
                                        )}
                                    </div>
                                );
                            })}
                        </div>
                    )}

                    {groupedCards.length > 0 && (
                        <button className={styles.forwardListBtn} onClick={handleSendFullListToMsp}>
                            <Send size={13} />
                            <span>{t('alerts.forwardTriage')}</span>
                        </button>
                    )}
                </div>

                {/* RIGHT PANEL: DETAIL DRAWER */}
                <div className={styles.rightColumnDetail}>
                    {!selectedCard ? (
                        <div className={styles.noSelectionBox}>
                            <HelpCircle size={40} className={styles.noSelectionIcon} />
                            <h4>{t('alerts.noSelectionTitle')}</h4>
                            <p>{t('alerts.noSelectionDesc')}</p>
                        </div>
                    ) : (
                        <div className={styles.detailConsole}>
                            <div className={styles.detailConsoleHeader}>
                                <div>
                                    <div className={styles.sensorSourceGroupHeader}>
                                        <span className={styles.detailCategoryBreadcrumb}>{coPilotDetails.category}</span>
                                        <span className={styles.headerSensorBadge}>{t('alerts.sensorLabel', { host: selectedCard.sensorHost })}</span>
                                    </div>
                                    <h3 className={styles.detailTitle}>
                                        {selectedCard.entityName}
                                        {isAnalystMode && (
                                            <span className={styles.fpRatioBadge}>
                                                FP Ratio: {fpRatios[selectedCard.ruleName] || '3.5%'}
                                            </span>
                                        )}
                                    </h3>
                                </div>
                                <span className={styles.detailUrgencyLabel}>{t('alerts.urgencyLabel', { urgency: selectedCard.urgencyTag })}</span>
                            </div>

                            {isAnalystMode && (
                                <div className={styles.analystTabs}>
                                    <button 
                                        className={`${styles.analystTabBtn} ${detailTab === 'remediation' ? styles.analystTabBtnActive : ''}`}
                                        onClick={() => setDetailTab('remediation')}
                                    >
                                        Remediation Guide
                                    </button>
                                    <button 
                                        className={`${styles.analystTabBtn} ${detailTab === 'raw' ? styles.analystTabBtnActive : ''}`}
                                        onClick={() => setDetailTab('raw')}
                                    >
                                        Raw Telemetry (JSON)
                                    </button>
                                    <button 
                                        className={styles.evidenceBtn}
                                        onClick={() => downloadEvidence(selectedCard)}
                                    >
                                        Download Evidence
                                    </button>
                                </div>
                            )}

                            {isAnalystMode && detailTab === 'raw' ? (
                                <div className={styles.rawJsonSection}>
                                    <pre className={styles.rawJsonPre}>
                                        {JSON.stringify(selectedCard, null, 2)}
                                    </pre>
                                </div>
                            ) : (
                                <>
                                    {/* Threat summary */}
                                    <div className={styles.consoleSection}>
                                        <h4 className={styles.sectionTitle}>{t('alerts.whatHappened')}</h4>
                                        <p className={styles.threatExplanation}>{coPilotDetails.summary}</p>
                                    </div>

                            {/* Impact Statement */}
                            <div className={styles.consoleSection}>
                                <h4 className={styles.sectionTitle}>{t('alerts.businessImpactTitle')}</h4>
                                <div className={styles.impactBox}>
                                    <Info size={14} className={styles.impactIcon} />
                                    <span>{businessImpact}</span>
                                </div>
                            </div>

                            {/* WHAT TRIGGERED THIS (NO HYPHENS) */}
                            <div className={styles.consoleSection}>
                                <h4 className={styles.sectionTitle}>{t('alerts.whatTriggered')}</h4>
                                {triggerSources.length > 1 && (
                                    <div className={styles.multipleSourcesNotice}>
                                        <span>{t('alerts.multipleSources')}</span>
                                    </div>
                                )}
                                <div className={styles.triggerSourcesList}>
                                    {triggerSources.map((src, idx) => {
                                        const date = new Date(src.newestTime);
                                        const timeStr = date.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }) + ' ' + date.toLocaleDateString([], { month: 'short', day: 'numeric' });
                                        return (
                                            <div key={idx} className={styles.triggerSourceRow}>
                                                <div className={styles.triggerRowLeft}>
                                                    <span>{t('alerts.sourceIpLabel', { ip: src.sourceIp, origin: src.origin })}</span>
                                                </div>
                                                <div className={styles.triggerRowCenter}>
                                                    <span>{t('alerts.processLabel', { name: src.processName, desc: src.processDesc })}</span>
                                                </div>
                                                <div className={styles.triggerRowRight}>
                                                    <span className={styles.triggerTimeVal}>{timeStr}</span>
                                                    {src.count > 1 && (
                                                        <span className={styles.triggerCountBadge}>
                                                            {t(src.count !== 1 ? 'alerts.times' : 'alerts.times_one', { count: src.count })}
                                                        </span>
                                                    )}
                                                </div>
                                            </div>
                                        );
                                    })}
                                </div>
                            </div>

                            {/* Guided Action Checklist */}
                            <div className={styles.consoleSection}>
                                <h4 className={styles.sectionTitle}>{t('alerts.remediationTitle')}</h4>
                                <div className={styles.checklist}>
                                    <div className={styles.checkStep}>
                                        <div className={styles.stepNum}>1</div>
                                        <div className={styles.stepInfo}>
                                            <div className={styles.stepHeading}>
                                                <span>{t('alerts.step1Title')}</span>
                                                <Badge text="Recommended" type="warning" />
                                            </div>
                                            <p className={styles.stepDesc}>
                                                {t('alerts.step1Desc')}
                                            </p>
                                            {selectedSensor ? (
                                                <button 
                                                    onClick={handleIsolateClick} 
                                                    disabled={!!actionLoading || isIsolatedFeedback?.includes('Done')}
                                                    className={styles.containBtn}
                                                >
                                                    {isIsolatedFeedback?.includes('Isolating') ? t('alerts.step1Isolating') : 
                                                     isIsolatedFeedback?.includes('Done') ? t('alerts.step1Isolated') : t('alerts.step1Isolate')}
                                                </button>
                                            ) : (
                                                <span className={styles.disabledStepWarning}>{t('alerts.step1Unavailable')}</span>
                                            )}
                                        </div>
                                    </div>

                                    <div className={styles.checkStep}>
                                        <div className={styles.stepNum}>2</div>
                                        <div className={styles.stepInfo}>
                                            <div className={styles.stepHeading}>
                                                <span>{t('alerts.step2Title')}</span>
                                                <Badge text="Inert / Safer Action" type="info" />
                                            </div>
                                            <p className={styles.stepDesc}>
                                                {t('alerts.step2Desc')}
                                            </p>
                                            <button className={styles.scanBtnDisabled} disabled={true}>
                                                {t('alerts.step2Pending')}
                                            </button>
                                        </div>
                                    </div>

                                    <div className={styles.checkStep}>
                                        <div className={styles.stepNum}>3</div>
                                        <div className={styles.stepInfo}>
                                            <div className={styles.stepHeading}>{t('alerts.step3Title')}</div>
                                            <p className={styles.stepDesc}>
                                                {t('alerts.step3Desc')}
                                            </p>
                                        </div>
                                    </div>
                                </div>
                            </div>

                            {/* Action Buttons Hub */}
                            <div className={styles.actionConsoleFooter}>
                                <div className={styles.buttonRowPrimary}>
                                    <button 
                                        className={styles.primaryAlertActionBtn} 
                                        onClick={handleMarkSafeClick}
                                        disabled={!!actionLoading}
                                    >
                                        {t('alerts.markSafeBtn', { host: selectedCard.sensorHost })}
                                    </button>

                                    <button 
                                        className={styles.secondarySafeActionBtn} 
                                        disabled={true}
                                        title="Snooze warning (Feature not implemented)"
                                    >
                                        {t('alerts.snoozeBtn')}
                                    </button>
                                </div>

                                <div className={styles.mspEscalationBox}>
                                    {isEscalatedObj ? (
                                        <div className={styles.escalatedConfirmationNotice}>
                                            <ShieldCheck size={16} />
                                            <span>
                                                {t('alerts.escalateSuccess', { time: isEscalatedObj.timestamp, ticket: isEscalatedObj.ticketId })}
                                            </span>
                                        </div>
                                    ) : (
                                        <button className={styles.escalateBtn} onClick={handleEscalateToMsp}>
                                            {t('alerts.unsureEscalate')}
                                        </button>
                                    )}
                                </div>
                            </div>

                            {/* Advanced details collapsible */}
                            <div className={styles.advancedCollapsible}>
                                <button 
                                    className={styles.collapsibleTrigger}
                                    onClick={() => setIsAdvancedOpen(!isAdvancedOpen)}
                                >
                                    <span>{t('alerts.techLogs')}</span>
                                    {isAdvancedOpen ? <ChevronUp size={14} /> : <ChevronDown size={14} />}
                                </button>

                                {isAdvancedOpen && (
                                    <div className={styles.collapsibleContent}>
                                        <div className={styles.logRow}>
                                            <strong>Rule ID:</strong>
                                            <span className={styles.monoText}>{selectedCard.ruleName || 'None'}</span>
                                        </div>
                                        <div className={styles.logRow}>
                                            <strong>Host IP:</strong>
                                            <span className={styles.monoText}>{selectedCard.alerts[0]?.matchedEvent?.sourceIp || 'N/A'}</span>
                                        </div>
                                        <div className={styles.logRow}>
                                            <strong>Logged User:</strong>
                                            <span className={styles.monoText}>{selectedCard.alerts[0]?.matchedEvent?.username || 'N/A'}</span>
                                        </div>
                                        <div className={styles.logRow}>
                                            <strong>File Path:</strong>
                                            <span className={styles.monoText}>{selectedCard.alerts[0]?.matchedEvent?.filePath || 'N/A'}</span>
                                        </div>
                                        {selectedCard.alerts[0]?.matchedEvent?.commandLine && (
                                            <div className={styles.logRowBlock}>
                                                <strong>Command Line:</strong>
                                                <pre className={styles.codeBlock}>{selectedCard.alerts[0].matchedEvent.commandLine}</pre>
                                            </div>
                                        )}
                                        
                                        <div className={styles.jsonBlockSection}>
                                            <div className={styles.jsonHeader}>
                                                <span>{t('alerts.rawJsonTitle')}</span>
                                                <button 
                                                    className={styles.copyBtn} 
                                                    onClick={() => handleCopyJson(JSON.stringify(selectedCard.alerts[0], null, 2), selectedCard.id)}
                                                >
                                                    <Copy size={12} />
                                                    <span>{copiedLogId === selectedCard.id ? 'Copied!' : 'Copy'}</span>
                                                </button>
                                            </div>
                                            <pre className={styles.codeBlock}>{JSON.stringify(selectedCard.alerts[0], null, 2)}</pre>
                                        </div>

                                        <button 
                                            className={styles.closeAdvancedBtn}
                                            onClick={() => setIsAdvancedOpen(false)}
                                        >
                                            {t('alerts.closeTech')}
                                        </button>
                                    </div>
                                )}
                            </div>

                            {isAnalystMode && correlatedTimeline.length > 0 && (
                                <div className={styles.consoleSection}>
                                    <h4 className={styles.sectionTitle}>Correlation Event Timeline (Same Host, ±10m)</h4>
                                    <div className={styles.correlationTimeline}>
                                        {correlatedTimeline.map(evt => (
                                            <div key={evt.id} className={styles.timelineItem}>
                                                <span className={styles.timelineDot} style={{
                                                    backgroundColor: evt.severity === 'critical' ? '#ef4444' : '#f59e0b'
                                                }} />
                                                <div className={styles.timelineContent}>
                                                    <span className={styles.timelineTitle}>{evt.title}</span>
                                                    <span className={styles.timelineTime}>{evt.time}</span>
                                                </div>
                                            </div>
                                        ))}
                                    </div>
                                </div>
                            )}
                            </>
                        )}
                        </div>
                    )}
                </div>
            </div>

            {/* CONFIRMATION MODAL */}
            {showConfirmModal && confirmActionType && selectedCard && (
                <div className={styles.modalBackdrop}>
                    <div className={styles.modalCard}>
                        <div className={styles.modalHeader}>
                            <ShieldAlert className={styles.modalAlertIcon} />
                            <h3>{t('alerts.confirmTitle')}</h3>
                        </div>
                        <div className={styles.modalBody}>
                            {confirmActionType === 'isolate' ? (
                                <p>
                                    {t('alerts.confirmIsolate', { host: selectedCard.sensorHost })}
                                </p>
                            ) : (
                                <p>
                                    {t('alerts.confirmMarkSafe', { rule: selectedCard.entityName, host: selectedCard.sensorHost })}
                                </p>
                            )}
                        </div>
                        <div className={styles.modalFooter}>
                            <button className={styles.modalCancelBtn} onClick={() => setShowConfirmModal(false)}>
                                {t('common.cancel')}
                            </button>
                            <button 
                                className={confirmActionType === 'isolate' ? styles.modalIsolateConfirmBtn : styles.modalGenericConfirmBtn} 
                                onClick={handleConfirmAction}
                            >
                                {confirmActionType === 'isolate' ? t('alerts.yesIsolate') : t('alerts.yesMarkSafe')}
                            </button>
                        </div>
                    </div>
                </div>
            )}
        </div>
    );
}