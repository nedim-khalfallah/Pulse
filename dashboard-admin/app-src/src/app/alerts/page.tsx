'use client';

import { useState, useEffect, useCallback, useMemo } from 'react';
import { 
    LayoutGrid, 
    Table as TableIcon, 
    Clock, 
    Eye, 
    Check, 
    X as XIcon, 
    Download, 
    Search, 
    Trash2, 
    ShieldAlert, 
    AlertTriangle, 
    Shield, 
    Activity,
    Copy,
    Terminal,
    BookOpen,
    Cpu
} from 'lucide-react';
import { io } from 'socket.io-client';
import { getToken, getRawApiUrl } from '@/lib/api-client';
import { alertsService, sensorsService } from '@/lib/api-services';
import Badge from '@/components/ui/Badge';
import Table from '@/components/ui/Table';
import AlertModal from '@/components/ui/AlertModal';
import ExclusionDetailModal from '@/components/ui/ExclusionDetailModal';
import ExclusionDraftModal from '@/components/ui/ExclusionDraftModal';
import { Alert } from '@/lib/types';
import { useTranslation } from '@/i18n/provider';
import styles from './alerts.module.css';
import { ChevronDown, ChevronUp } from 'lucide-react';

const getCleanPreviewText = (text: string) => {
    if (!text) return '';
    const lines = text.split('\n');
    
    for (const line of lines) {
        if (line.includes('Incident Details**:') || line.includes('Analyst Context**:') || line.includes('Incident Details:') || line.includes('Analyst Context:')) {
            const parts = line.split(':');
            parts.shift();
            const part = parts.join(':').trim();
            return part.replace(/\*\*|`|\*/g, '').trim();
        }
    }
    
    const cleanLines = lines
        .filter(l => !l.trim().startsWith('#') && !l.trim().startsWith('---') && !l.trim().startsWith('```') && l.trim().length > 0)
        .map(l => l.replace(/\*\*|`|\*|\[NETWORK\]/g, '').trim());
        
    return cleanLines[0] || text;
};

const getSeverityIcon = (severity: string) => {
    switch (severity) {
        case 'critical':
            return <ShieldAlert style={{ color: 'var(--status-critical)' }} size={16} />;
        case 'high':
            return <AlertTriangle style={{ color: 'var(--status-high)' }} size={16} />;
        case 'medium':
            return <AlertTriangle style={{ color: 'var(--status-medium)' }} size={16} />;
        default:
            return <Shield style={{ color: 'var(--status-low)' }} size={16} />;
    }
};

const getEasyDescription = (alert: Alert) => {
    if (!alert) return '';
    const title = (alert.ruleName || '').toLowerCase();
    
    if (title.includes('sqlinjection') || title.includes('sql injection')) {
        return 'A potential database hacking attempt (SQL Injection) was detected. An attacker might be trying to run unauthorized database commands via text inputs.';
    }
    if (title.includes('lateralmovement') || title.includes('lateral movement')) {
        return 'Suspicious network activity resembling lateral movement. This happens when a computer on your network tries to access other computers without permission, which is how malware spreads.';
    }
    if (title.includes('credentialdumping') || title.includes('credential dumping')) {
        return 'An attempt to steal passwords or credentials directly from system memory was detected. This is a critical security event.';
    }
    if (title.includes('dns tunneling')) {
        return 'An anomaly in network communication. A program is using standard DNS lookups (like a phonebook directory) to secretly send or receive files from an external server.';
    }
    if (title.includes('honey token') || title.includes('decoy')) {
        return 'A decoy file or honeytoken resource was accessed. These resources exist purely to catch intruders, so this is a strong indicator of unauthorized scanning.';
    }
    if (title.includes('privilege escalation') || title.includes('escalation chain')) {
        return 'A program or user has successfully elevated their privileges to Administrator or System level after executing suspicious commands.';
    }
    if (title.includes('service creation') || title.includes('suspicious windows service')) {
        return 'A new system service was registered on Windows. Malware often installs itself as a service to ensure it runs automatically every time the computer boots up.';
    }
    if (title.includes('tamper') || title.includes('backup service termination')) {
        return 'An attempt to stop critical system backups or disable security sensors was blocked. Attackers do this to cover their tracks and prevent recovery.';
    }
    
    // Check command line keywords if process information is present
    const cmdLine = (alert.context?.raw_event?.command_line || alert.context?.raw_event?.CommandLine || '').toLowerCase();
    if (cmdLine.includes('schtasks') && cmdLine.includes('office')) {
        return 'A scheduled task for Microsoft Office was created with unusual arguments. This is a common way files or scripts are configured to run silently in the background.';
    }
    if (cmdLine.includes('powershell') && cmdLine.includes('antigravity')) {
        return 'An administrative PowerShell scripting command was run containing specific search parameters. This was likely triggered during validation testing.';
    }

    return getCleanPreviewText(alert.ruleDescription || '');
};

const formatCompactDate = (dateStr: string) => {
    try {
        const d = new Date(dateStr);
        const now = new Date();
        const isSameYear = d.getFullYear() === now.getFullYear();
        return d.toLocaleString(undefined, {
            month: 'short',
            day: 'numeric',
            ...(isSameYear ? {} : { year: 'numeric' }),
            hour: '2-digit',
            minute: '2-digit',
            hour12: false
        });
    } catch (e) {
        return dateStr;
    }
};

export default function AlertsPage() {
    const [severityFilter, setSeverityFilter] = useState<string>('all');
    const [statusFilter, setStatusFilter] = useState<string>('all');
    const [stateCounts, setStateCounts] = useState<{ new: number; needs_review: number; acknowledged: number; resolved: number; dismissed: number } | null>(null);
    const [searchInput, setSearchInput] = useState<string>('');
    const [searchQuery, setSearchQuery] = useState<string>('');
    const [activeTab, setActiveTab] = useState<'master-detail' | 'timeline' | 'graph' | 'kanban'>('master-detail');
    const [selectedAlert, setSelectedAlert] = useState<Alert | null>(null);
    const [alerts, setAlerts] = useState<Alert[]>([]);
    const [total, setTotal] = useState(0);
    const [isLoading, setIsLoading] = useState(true);
    const [isExporting, setIsExporting] = useState(false);
    const [actionLoading, setActionLoading] = useState<string | null>(null); // alert id being actioned
    const [selectedIds, setSelectedIds] = useState<Set<string>>(new Set());
    const [isBulkLoading, setIsBulkLoading] = useState(false);
    const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);
    const [detailExclusionName, setDetailExclusionName] = useState<string | null>(null);
    const [showDetailModal, setShowDetailModal] = useState(false);

    // Pagination, Sorting, Date Range, Grouping, Suppress states
    const [page, setPage] = useState<number>(1);
    const [limit, setLimit] = useState<number>(25);
    const [sortBy, setSortBy] = useState<string>('timestamp');
    const [sortOrder, setSortOrder] = useState<'ASC' | 'DESC'>('DESC');
    const [startDate, setStartDate] = useState<string>('');
    const [endDate, setEndDate] = useState<string>('');
    const [groupSimilar, setGroupSimilar] = useState<boolean>(false);
    const [expandedGroups, setExpandedGroups] = useState<Set<string>>(new Set());
    const [exclusionAlertId, setExclusionAlertId] = useState<string | number | null>(null);

    const [detailTab, setDetailTab] = useState<'overview' | 'forensics'>('overview');
    const [sensorData, setSensorData] = useState<any | null>(null);
    const [edrStatus, setEdrStatus] = useState<Record<string, 'idle' | 'pending' | 'success' | 'failed'>>({});
    const [edrMessage, setEdrMessage] = useState<Record<string, string>>({});
    const [copiedId, setCopiedId] = useState<string | null>(null);

    // Reset tab and fetch sensor details on alert change
    useEffect(() => {
        setDetailTab('overview');
    }, [selectedAlert?.id]);

    useEffect(() => {
        if (!selectedAlert?.sensorId) {
            setSensorData(null);
            return;
        }
        let isMounted = true;
        sensorsService.getSensorById(selectedAlert.sensorId)
            .then(data => {
                if (isMounted) setSensorData(data);
            })
            .catch(err => {
                console.error('Failed to fetch sensor details in split screen:', err);
            });
        return () => {
            isMounted = false;
        };
    }, [selectedAlert?.sensorId]);

    const { t } = useTranslation();


    // Search input debouncer
    useEffect(() => {
        const handler = setTimeout(() => {
            setSearchQuery(searchInput);
        }, 400);
        return () => clearTimeout(handler);
    }, [searchInput]);

    // Reset to page 1 when filters or search query change
    useEffect(() => {
        setPage(1);
    }, [severityFilter, statusFilter, searchQuery, startDate, endDate]);

    const fetchAlerts = useCallback(async () => {
        try {
            setIsLoading(true);
            const params: any = {
                page,
                limit,
                sortBy,
                sortOrder,
            };
            if (severityFilter !== 'all') {
                params.severity = severityFilter;
            }
            if (statusFilter !== 'all') {
                params.state = statusFilter;
            }
            if (searchQuery) {
                params.search = searchQuery;
            }
            if (startDate) {
                params.startDate = new Date(startDate).toISOString();
            }
            if (endDate) {
                params.endDate = new Date(endDate).toISOString();
            }

            const response = await alertsService.getAlerts(params);
            setAlerts(response.alerts);
            setTotal(response.total);

            // Fetch state counts for tabs
            try {
                const counts = await alertsService.getStateCounts();
                setStateCounts(counts as any);
            } catch (err) {
                console.error('Failed to fetch state counts:', err);
            }
        } catch (error) {
            console.error('Failed to fetch alerts, using fallback mock data:', error);
            // Fallback to mock data
            const { getAlerts } = await import('@/lib/mock-data');
            const mockData = getAlerts({ severity: 'all', status: 'all' });
            setAlerts(mockData.alerts);
            setTotal(mockData.total);
        } finally {
            setIsLoading(false);
        }
    }, [page, limit, sortBy, sortOrder, severityFilter, statusFilter, searchQuery, startDate, endDate]);

    useEffect(() => {
        fetchAlerts();
    }, [fetchAlerts]);

    useEffect(() => {
        if (typeof window !== 'undefined') {
            const handleRefresh = () => {
                fetchAlerts();
            };
            window.addEventListener('refresh_alerts', handleRefresh);
            return () => {
                window.removeEventListener('refresh_alerts', handleRefresh);
            };
        }
    }, [fetchAlerts]);

    // Auto-select first alert on Master-Detail tab if no alert is selected or if the selected alert is not on the current page
    useEffect(() => {
        if (activeTab === 'master-detail' && alerts.length > 0) {
            const isSelectedAlertOnPage = selectedAlert && alerts.some(a => a.id === selectedAlert.id);
            if (!isSelectedAlertOnPage) {
                setSelectedAlert(alerts[0]);
            }
        }
    }, [activeTab, alerts, selectedAlert]);

    // Read initial status filter from URL on mount
    useEffect(() => {
        if (typeof window !== 'undefined') {
            const urlParams = new URLSearchParams(window.location.search);
            const stateParam = urlParams.get('state');
            if (stateParam) {
                setStatusFilter(stateParam);
            }
        }
    }, []);

    const handleTabChange = (stateFilter: string | undefined) => {
        setStatusFilter(stateFilter || 'all');
        if (typeof window !== 'undefined') {
            const urlParams = new URLSearchParams(window.location.search);
            if (stateFilter) {
                urlParams.set('state', stateFilter);
            } else {
                urlParams.delete('state');
            }
            const cleanParams = urlParams.toString();
            const cleanUrl = window.location.pathname + (cleanParams ? `?${cleanParams}` : '') + window.location.hash;
            window.history.pushState({}, document.title, cleanUrl);
        }
    };

    // Handle routing to a specific alert detail on load
    useEffect(() => {
        if (isLoading || alerts.length === 0) return;
        const urlParams = new URLSearchParams(window.location.search);
        const alertIdParam = urlParams.get('alertId') || urlParams.get('id');
        if (alertIdParam) {
            const cleanUpUrl = () => {
                urlParams.delete('alertId');
                urlParams.delete('id');
                const cleanParams = urlParams.toString();
                const cleanUrl = window.location.pathname + (cleanParams ? `?${cleanParams}` : '') + window.location.hash;
                window.history.replaceState({}, document.title, cleanUrl);
            };

            const matched = alerts.find(a => String(a.id) === alertIdParam);
            if (matched) {
                setSelectedAlert(matched);
                cleanUpUrl();
            } else {
                // If it's not in the loaded list, fetch it by ID
                alertsService.getAlertById(alertIdParam).then(fetchedAlert => {
                    if (fetchedAlert) {
                        setAlerts(prev => [fetchedAlert, ...prev]);
                        setSelectedAlert(fetchedAlert);
                    }
                    cleanUpUrl();
                }).catch(err => {
                    console.error('Failed to fetch specific alert:', err);
                    cleanUpUrl();
                });
            }
        }
    }, [isLoading, alerts]);


    // WebSocket real-time alerts pipeline
    useEffect(() => {
        const token = getToken();
        if (!token) return;

        const rawApiUrl = getRawApiUrl();
        const baseUrl = rawApiUrl.replace(/\/api\/v1\/?$/, '');

        const socket = io(`${baseUrl}/notifications`, {
            transports: ['websocket'],
            auth: { token },
            query: { token }
        });

        socket.on('connect', () => {
            console.log('Alerts page WebSockets connected');
            socket.emit('subscribe_alerts', { severities: ['critical', 'high', 'medium', 'low'] });
        });

        socket.on('new_alert', async (event: any) => {
            console.log('Real-time new alert received:', event);
            if (event?.data) {
                try {
                    const { adaptAlert } = await import('@/lib/api-types');
                    const adapted = adaptAlert(event.data);
                    
                    setAlerts(prev => {
                        // Prevent duplicates
                        if (prev.some(a => a.id === adapted.id)) return prev;
                        return [adapted, ...prev];
                    });
                    setTotal(prev => prev + 1);
                } catch (err) {
                    console.error('Failed to process real-time alert:', err);
                }
            }
        });

        socket.on('disconnect', () => {
            console.log('Alerts page WebSockets disconnected');
        });

        return () => {
            socket.disconnect();
        };
    }, []);

    const handleIsolateHost = async (alert: Alert) => {
        if (!alert.sensorId) return;
        const key = `isolate-${alert.id}`;
        setEdrStatus(prev => ({ ...prev, [key]: 'pending' }));
        setEdrMessage(prev => ({ ...prev, [key]: '' }));
        try {
            await sensorsService.controlAgent(alert.sensorId, 'isolate', { enabled: true });
            setEdrStatus(prev => ({ ...prev, [key]: 'success' }));
            setEdrMessage(prev => ({ ...prev, [key]: 'Host isolation command successfully sent to agent.' }));
        } catch (err: any) {
            console.error('Failed to isolate host:', err);
            setEdrStatus(prev => ({ ...prev, [key]: 'failed' }));
            setEdrMessage(prev => ({ ...prev, [key]: err.message || 'Failed to dispatch isolation command.' }));
        }
    };

    const handleQuarantineFile = async (alert: Alert) => {
        if (!alert.sensorId) return;
        const filePath = alert.matchedEvent?.filePath || alert.matchedEvent?.processPath || '';
        if (!filePath) return;
        const key = `quarantine-${alert.id}`;
        setEdrStatus(prev => ({ ...prev, [key]: 'pending' }));
        setEdrMessage(prev => ({ ...prev, [key]: '' }));
        try {
            await sensorsService.controlAgent(alert.sensorId, 'quarantine', { filePath });
            setEdrStatus(prev => ({ ...prev, [key]: 'success' }));
            setEdrMessage(prev => ({ ...prev, [key]: `Quarantine request sent for: ${filePath}` }));
        } catch (err: any) {
            console.error('Failed to quarantine file:', err);
            setEdrStatus(prev => ({ ...prev, [key]: 'failed' }));
            setEdrMessage(prev => ({ ...prev, [key]: err.message || 'Failed to dispatch quarantine command.' }));
        }
    };

    // Acknowledge a single alert
    const handleAcknowledge = async (alert: Alert, e?: React.MouseEvent) => {
        if (e && typeof e.stopPropagation === 'function') {
            e.stopPropagation();
        }
        if (actionLoading || alert.status === 'acknowledged') return;
        setActionLoading(alert.id);
        try {
            await alertsService.updateAlertStatus(alert.id, 'acknowledged');
            setAlerts(prev =>
                prev.map(a => a.id === alert.id ? { ...a, status: 'acknowledged' as const } : a)
            );
            if (selectedAlert?.id === alert.id) {
                setSelectedAlert(prev => prev ? { ...prev, status: 'acknowledged' as const } : null);
            }
        } catch (error) {
            console.error('Failed to acknowledge alert:', error);
        } finally {
            setActionLoading(null);
        }
    };

    // Dismiss a single alert
    const handleDismiss = async (alert: Alert, e?: React.MouseEvent) => {
        if (e && typeof e.stopPropagation === 'function') {
            e.stopPropagation();
        }
        if (actionLoading || alert.status === 'dismissed') return;
        setActionLoading(alert.id);
        try {
            await alertsService.updateAlertStatus(alert.id, 'false_positive');
            setAlerts(prev =>
                prev.map(a => a.id === alert.id ? { ...a, status: 'dismissed' as const } : a)
            );
            if (selectedAlert?.id === alert.id) {
                setSelectedAlert(prev => prev ? { ...prev, status: 'dismissed' as const } : null);
            }
        } catch (error) {
            console.error('Failed to dismiss alert:', error);
        } finally {
            setActionLoading(null);
        }
    };

    // Bulk acknowledge selected alerts
    const handleBulkAcknowledge = async () => {
        if (isBulkLoading || selectedIds.size === 0) return;
        setIsBulkLoading(true);
        const ids = Array.from(selectedIds);
        const idsToAck = ids.filter(id => {
            const a = alerts.find(x => x.id === id);
            return a && a.status === 'new';
        });
        try {
            if (idsToAck.length > 0) {
                await Promise.all(
                    idsToAck.map(id => alertsService.updateAlertStatus(id, 'acknowledged'))
                );
            }
            setAlerts(prev =>
                prev.map(a => selectedIds.has(a.id) ? { ...a, status: 'acknowledged' as const } : a)
            );
            setSelectedIds(new Set());
        } catch (error) {
            console.error('Bulk acknowledge failed:', error);
        } finally {
            setIsBulkLoading(false);
        }
    };

    // Bulk delete selected alerts
    const handleBulkDelete = async () => {
        if (isBulkLoading || selectedIds.size === 0) return;
        if (!window.confirm(`Are you sure you want to permanently delete the ${selectedIds.size} selected alerts?`)) return;
        setIsBulkLoading(true);
        const ids = Array.from(selectedIds);
        try {
            await alertsService.bulkDelete(ids);
            setAlerts(prev => prev.filter(a => !selectedIds.has(a.id)));
            setTotal(prev => Math.max(0, prev - selectedIds.size));
            setSelectedIds(new Set());
        } catch (error) {
            console.error('Bulk delete failed:', error);
        } finally {
            setIsBulkLoading(false);
        }
    };

    const toggleSelect = (id: string) => {
        setSelectedIds(prev => {
            const next = new Set(prev);
            if (next.has(id)) next.delete(id); else next.add(id);
            return next;
        });
    };

    const handleDelete = async (id: string, e: React.MouseEvent) => {
        e.stopPropagation();
        setConfirmDeleteId(id);
    };

    const handleDeleteConfirm = async () => {
        if (!confirmDeleteId) return;
        setActionLoading(confirmDeleteId);
        try {
            await alertsService.deleteAlert(confirmDeleteId);
            setAlerts(prev => prev.filter(a => a.id !== confirmDeleteId));
            setTotal(prev => Math.max(0, prev - 1));
        } catch (err) {
            console.error('Failed to delete alert:', err);
        } finally {
            setActionLoading(null);
            setConfirmDeleteId(null);
        }
    };

    // Client-side search and filters (now handled server-side, returning raw alerts array)
    const filteredAlerts = alerts;

    const groupedAlerts = useMemo(() => {
        if (!groupSimilar) {
            return filteredAlerts.map(alert => ({
                key: alert.id,
                parent: alert,
                children: [] as Alert[]
            }));
        }

        const groups: Record<string, { parent: Alert; children: Alert[] }> = {};
        
        filteredAlerts.forEach(alert => {
            const processName = alert.matchedEvent?.processName || alert.context?.raw_event?.process_name || 'system';
            const groupKey = `${alert.ruleName}-${processName}`;
            
            if (!groups[groupKey]) {
                groups[groupKey] = {
                    parent: alert,
                    children: []
                };
            } else {
                groups[groupKey].children.push(alert);
            }
        });

        return Object.values(groups).map(g => ({
            key: `${g.parent.ruleName}-${g.parent.matchedEvent?.processName || g.parent.context?.raw_event?.process_name || 'system'}`,
            parent: g.parent,
            children: g.children
        }));
    }, [filteredAlerts, groupSimilar]);

    const toggleGroupExpand = (key: string, e: React.MouseEvent) => {
        e.stopPropagation();
        setExpandedGroups(prev => {
            const next = new Set(prev);
            if (next.has(key)) {
                next.delete(key);
            } else {
                next.add(key);
            }
            return next;
        });
    };

    // Acknowledge a group of alerts
    const handleGroupAcknowledge = async (group: { parent: Alert; children: Alert[] }, e: React.MouseEvent) => {
        e.stopPropagation();
        const ids = [group.parent.id, ...group.children.map(c => c.id)];
        const idsToAck = ids.filter(id => {
            const a = alerts.find(x => x.id === id);
            return a && a.status === 'new';
        });
        if (idsToAck.length === 0) return;
        
        setActionLoading(group.parent.id);
        try {
            await Promise.all(
                idsToAck.map(id => alertsService.updateAlertStatus(id, 'acknowledged'))
            );
            setAlerts(prev =>
                prev.map(a => ids.includes(a.id) ? { ...a, status: 'acknowledged' as const } : a)
            );
        } catch (error) {
            console.error('Group acknowledge failed:', error);
        } finally {
            setActionLoading(null);
        }
    };

    // Dismiss a group of alerts
    const handleGroupDismiss = async (group: { parent: Alert; children: Alert[] }, e: React.MouseEvent) => {
        e.stopPropagation();
        const ids = [group.parent.id, ...group.children.map(c => c.id)];
        const idsToDismiss = ids.filter(id => {
            const a = alerts.find(x => x.id === id);
            return a && a.status !== 'dismissed';
        });
        if (idsToDismiss.length === 0) return;

        setActionLoading(group.parent.id);
        try {
            await Promise.all(
                idsToDismiss.map(id => alertsService.updateAlertStatus(id, 'false_positive'))
            );
            setAlerts(prev =>
                prev.map(a => ids.includes(a.id) ? { ...a, status: 'dismissed' as const } : a)
            );
        } catch (error) {
            console.error('Group dismiss failed:', error);
        } finally {
            setActionLoading(null);
        }
    };

    // Delete a group of alerts
    const handleGroupDelete = async (group: { parent: Alert; children: Alert[] }, e: React.MouseEvent) => {
        e.stopPropagation();
        const ids = [group.parent.id, ...group.children.map(c => c.id)];
        if (!window.confirm(`Are you sure you want to permanently delete the ${ids.length} alerts in this group?`)) return;

        setActionLoading(group.parent.id);
        try {
            await alertsService.bulkDelete(ids);
            setAlerts(prev => prev.filter(a => !ids.includes(a.id)));
            setTotal(prev => Math.max(0, prev - ids.length));
        } catch (error) {
            console.error('Group delete failed:', error);
        } finally {
            setActionLoading(null);
        }
    };

    // Severity metrics calculation for interactive banner cards
    const getSeverityCounts = useCallback((severity: string) => {
        const totalCount = alerts.filter(a => a.severity === severity).length;
        const newCount = alerts.filter(a => a.severity === severity && a.status === 'new').length;
        return { total: totalCount, newCount };
    }, [alerts]);

    const selectableAlerts = filteredAlerts;
    const allSelected = selectableAlerts.length > 0 && selectableAlerts.every(a => selectedIds.has(a.id));

    const toggleSelectAll = () => {
        if (allSelected) {
            setSelectedIds(new Set());
        } else {
            setSelectedIds(new Set(selectableAlerts.map(a => a.id)));
        }
    };

    const handleExportCSV = () => {
        try {
            setIsExporting(true);
            const header = ['ID', 'Rule Name', 'Severity', 'Status', 'Sensor ID', 'Timestamp', 'Description'];
            const rows = filteredAlerts.map(a => [
                a.id,
                `"${a.ruleName?.replace(/"/g, '""') ?? ''}"`,
                a.severity,
                a.status,
                a.sensorId ?? '',
                new Date(a.timestamp).toISOString(),
                `"${a.ruleDescription?.replace(/"/g, '""') ?? ''}"`,
            ]);
            const csv = [header, ...rows].map(r => r.join(',')).join('\n');
            const blob = new Blob([csv], { type: 'text/csv' });

            const url = window.URL.createObjectURL(blob);
            const link = document.createElement('a');
            link.href = url;
            link.download = `alerts-export-${new Date().toISOString().split('T')[0]}.csv`;
            document.body.appendChild(link);
            link.click();
            document.body.removeChild(link);
            window.URL.revokeObjectURL(url);
        } catch (error) {
            console.error('Failed to export alerts:', error);
        } finally {
            setIsExporting(false);
        }
    };

    const tableColumns = [
        {
            key: 'timestamp',
            label: t('alerts.table.time'),
            sortable: true,
            render: (alert: Alert) => new Date(alert.timestamp).toLocaleString(),
        },
        {
            key: 'severity',
            label: t('alerts.table.severity'),
            sortable: true,
            render: (alert: Alert) => <Badge variant={alert.severity}>{t(`alerts.severity.${alert.severity}`)}</Badge>,
        },
        {
            key: 'ruleName',
            label: t('alerts.table.rule'),
            sortable: true,
            render: (alert: Alert) => (
                <div>
                    <div>{alert.ruleName}</div>
                    {alert.context?._shadow_filter_candidate && (
                        <div
                            onClick={(e) => {
                                e.stopPropagation();
                                setDetailExclusionName(alert.context._shadow_filter_candidate);
                                setShowDetailModal(true);
                            }}
                            style={{
                                display: 'inline-flex',
                                alignItems: 'center',
                                gap: '4px',
                                fontSize: '0.75rem',
                                color: '#9ca3af',
                                backgroundColor: '#1b2a47',
                                border: '1px dashed #3b82f6',
                                borderRadius: '4px',
                                padding: '2px 6px',
                                marginTop: '4px',
                                cursor: 'pointer'
                            }}
                        >
                            <span style={{ color: '#f59e0b' }}>🟤</span>
                            Would be filtered by: <strong style={{ color: '#ffffff' }}>{alert.context._shadow_filter_candidate}</strong>
                        </div>
                    )}
                </div>
            )
        },
        {
            key: 'sensorId',
            label: t('alerts.table.sensor'),
            sortable: true,
        },
        {
            key: 'status',
            label: t('alerts.table.status'),
            sortable: true,
            render: (alert: Alert) => <Badge variant={alert.status}>{t(`alerts.status.${alert.status}`)}</Badge>,
        },
    ];

    const renderActions = (alert: Alert) => (
        <div className={styles.actionButtons}>
            <button
                className={styles.actionBtn}
                onClick={(e) => { e.stopPropagation(); setSelectedAlert(alert); }}
                title={t('alerts.actions.viewDetails')}
            >
                <Eye size={14} />
            </button>
            <button
                className={`${styles.actionBtn} ${alert.status === 'acknowledged' ? styles.actionBtnDone : ''}`}
                onClick={(e) => handleAcknowledge(alert, e)}
                title={t('alerts.actions.acknowledge')}
                disabled={actionLoading === alert.id || alert.status === 'acknowledged'}
            >
                <Check size={14} />
            </button>
            <button
                className={`${styles.actionBtn} ${alert.status === 'dismissed' ? styles.actionBtnDone : ''}`}
                onClick={(e) => handleDismiss(alert, e)}
                title={t('alerts.actions.dismiss')}
                disabled={actionLoading === alert.id || alert.status === 'dismissed'}
            >
                <XIcon size={14} />
            </button>
            <button
                className={styles.actionBtn}
                onClick={(e) => { e.stopPropagation(); setExclusionAlertId(alert.id); }}
                title="Suppress Alert (Create Exclusion)"
                disabled={alert.status === 'dismissed'}
                style={{ color: 'var(--color-teal)' }}
            >
                <Shield size={14} />
            </button>
            <button
                className={`${styles.actionBtn} ${styles.actionBtnDelete}`}
                onClick={(e) => handleDelete(alert.id, e)}
                title="Delete Alert"
                disabled={actionLoading === alert.id}
            >
                <Trash2 size={14} />
            </button>
        </div>
    );

    const renderMasterDetail = () => {
        const ctx = (selectedAlert?.context || {}) as any;
        const rawEvent = (ctx.raw_event || {}) as any;
        const matchedEvent = (selectedAlert?.matchedEvent || {}) as any;

        const hostname = (typeof matchedEvent.hostname === 'string' ? matchedEvent.hostname : null) || (typeof rawEvent.hostname === 'string' ? rawEvent.hostname : null) || sensorData?.hostname || 'Unknown Host';
        const rawOs = (typeof rawEvent.os === 'string' ? rawEvent.os : null) || (typeof sensorData?.os === 'string' ? sensorData.os : null) || 'Linux';
        const displayOs = (rawOs && typeof rawOs === 'string' && rawOs.length > 0) ? (rawOs.charAt(0).toUpperCase() + rawOs.slice(1)) : 'Linux';
        const username = (typeof matchedEvent.username === 'string' ? matchedEvent.username : null) || (typeof rawEvent.username === 'string' ? rawEvent.username : null) || 'System/Network';
        const processName = (typeof matchedEvent.processName === 'string' ? matchedEvent.processName : null) || (typeof rawEvent.process_name === 'string' ? rawEvent.process_name : null) || 'System Process';
        const commandLine = (typeof matchedEvent.commandLine === 'string' ? matchedEvent.commandLine : null) || (typeof rawEvent.command_line === 'string' ? rawEvent.command_line : null) || 'N/A';
        const filePath = matchedEvent.filePath || matchedEvent.processPath || '';
        const parentProcess = ctx.raw_event?.parent_process_name || ctx.raw_event?.ParentImage || 'explorer.exe';

        const getConfidenceScore = (a: any) => {
            if (!a) return 0;
            if (a.context?.confidence !== undefined) {
                return parseFloat(a.context.confidence);
            }
            if (a.context?.ml_confidence !== undefined) {
                return parseFloat(a.context.ml_confidence) * 100;
            }
            if (a.severity === 'critical') return 95;
            if (a.severity === 'high') return 85;
            if (a.severity === 'medium') return 65;
            return 40;
        };

        const confidence = selectedAlert ? getConfidenceScore(selectedAlert) : 0;

        const getRecommendedActions = (a: Alert) => {
            if (a.context?.recommended_actions && Array.isArray(a.context.recommended_actions) && a.context.recommended_actions.length > 0) {
                return a.context.recommended_actions;
            }
            
            const list = [
                `Verify if this execution on host "${hostname}" was authorized by IT operations.`,
            ];

            if (processName !== 'System Process') {
                list.push(`Terminate the active process ID associated with "${processName}".`);
                list.push(`Inspect the directory path where "${processName}" executed.`);
            }

            if (username !== 'System/Network' && username !== 'NT AUTHORITY\\SYSTEM') {
                list.push(`Contact user "${username}" to confirm they ran this command.`);
                list.push(`Temporarily freeze/reset active sessions for "${username}" if compromise is suspected.`);
            }

            if (a.severity === 'critical' || a.severity === 'high') {
                list.push(`Isolate host "${hostname}" from the internal network to prevent lateral movement.`);
            }

            list.push(`Mark this alert as Acknowledged to notify the response team.`);
            return list;
        };

        return (
            <div className={styles.masterDetailContainer}>
                {/* Left compact list */}
                <div className={styles.masterListColumn}>
                    {alerts.map((alert) => {
                        const isSelected = selectedAlert?.id === alert.id;
                        const cardProcessName = alert.matchedEvent?.processName || alert.context?.raw_event?.process_name || 'system';
                        const cardHostname = alert.matchedEvent?.hostname || alert.context?.raw_event?.hostname || 'Unknown Host';
                        const previewText = getEasyDescription(alert) || getCleanPreviewText(alert.ruleDescription);
                        return (
                            <div
                                key={alert.id}
                                className={`${styles.compactCard} ${isSelected ? styles.compactCardSelected : ''}`}
                                onClick={() => setSelectedAlert(alert)}
                                data-severity={alert.severity}
                            >
                                <div className={styles.compactCardHeader}>
                                    <div style={{ display: 'flex', alignItems: 'center', gap: '8px', flexShrink: 0 }}>
                                        <input
                                            type="checkbox"
                                            className={styles.checkbox}
                                            checked={selectedIds.has(alert.id)}
                                            onChange={() => toggleSelect(alert.id)}
                                            onClick={(e) => e.stopPropagation()}
                                            style={{ width: '14px', height: '14px', margin: 0, cursor: 'pointer' }}
                                        />
                                        {getSeverityIcon(alert.severity)}
                                        <Badge variant={alert.severity}>{alert.severity}</Badge>
                                    </div>
                                    <div className={styles.compactCardMeta}>
                                        <Clock size={11} />
                                        <span>{formatCompactDate(alert.timestamp)}</span>
                                    </div>
                                </div>
                                <h4 className={styles.compactCardTitle} title={alert.ruleName}>{alert.ruleName}</h4>
                                <div className={styles.compactCardProcess}>
                                    Process: <span className={styles.compactCardProcessName}>{cardProcessName}</span>
                                </div>
                                <p className={styles.compactCardDescription}>{previewText}</p>
                                <div className={styles.compactCardMetaRow}>
                                    <span>Host: <strong style={{ color: 'var(--text-secondary)' }}>{cardHostname}</strong></span>
                                    <span>Sensor: <strong style={{ color: 'var(--text-secondary)' }}>{alert.sensorId}</strong></span>
                                    <Badge variant={alert.status}>{alert.status}</Badge>
                                </div>
                            </div>
                        );
                    })}
                </div>

                {/* Right detailed inspection panel */}
                <div className={styles.masterDetailColumn}>
                    {!selectedAlert ? (
                        <div className={styles.detailPlaceholder}>
                            <Shield size={48} style={{ opacity: 0.2, color: 'var(--color-sage)' }} />
                            <h3 style={{ margin: 0, color: 'var(--text-primary)' }}>No Alert Selected</h3>
                            <p className={styles.detailPlaceholderText}>
                                Select an alert from the left sidebar to view a plain-English explanation, threat analysis, and recommended mitigation actions.
                            </p>
                        </div>
                    ) : (
                        <div className={styles.detailCard} data-severity={selectedAlert.severity}>
                            <div className={styles.detailHeader}>
                                <div>
                                    <Badge variant={selectedAlert.severity}>{selectedAlert.severity} severity</Badge>
                                    <h3 className={styles.detailTitle}>{selectedAlert.ruleName}</h3>
                                    <span style={{ fontSize: '0.75rem', opacity: 0.6 }}>Alert ID: #{selectedAlert.id}</span>
                                </div>
                                <button
                                    onClick={() => setSelectedAlert(null)}
                                    style={{ background: 'transparent', border: 'none', color: 'var(--text-muted)', cursor: 'pointer' }}
                                    title="Close panel"
                                >
                                    <XIcon size={18} />
                                </button>
                            </div>

                            {/* Sub-Header Tabs */}
                            <div className={styles.detailTabContainer}>
                                <button 
                                    className={`${styles.detailTabBtn} ${detailTab === 'overview' ? styles.detailTabActive : ''}`}
                                    onClick={() => setDetailTab('overview')}
                                >
                                    <BookOpen size={16} />
                                    Overview & Action
                                </button>
                                <button 
                                    className={`${styles.detailTabBtn} ${detailTab === 'forensics' ? styles.detailTabActive : ''}`}
                                    onClick={() => setDetailTab('forensics')}
                                >
                                    <Terminal size={16} />
                                    Forensic Audit
                                </button>
                            </div>
                            <div className={styles.detailCardBody}>
                                {detailTab === 'overview' ? (
                                    <>
                                        <div className={styles.detailSection}>
                                            <div className={styles.detailSectionTitle}>Simplified Explanation</div>
                                            <div className={styles.plainEnglishBox}>
                                                <div className={styles.plainEnglishBoxTitle}>
                                                    <Shield size={16} />
                                                    <span>What this means in plain English</span>
                                                </div>
                                                <div className={styles.plainEnglishText}>
                                                    {getEasyDescription(selectedAlert)}
                                                </div>
                                            </div>
                                        </div>

                                        {/* EDR Action Card */}
                                        <div className={`${styles.card} ${styles.edrCard}`}>
                                            <div className={styles.edrHeader}>
                                                <ShieldAlert className={styles.cardIconTeal} size={16} style={{ color: 'var(--status-critical)' }} />
                                                <span className={styles.edrTitle}>Guarded Manual EDR Containment</span>
                                                <span style={{ marginLeft: 'auto', fontSize: '0.75rem', opacity: 0.8 }}>
                                                    {confidence.toFixed(0)}% Confidence Threat
                                                </span>
                                            </div>
                                            <div className={styles.cardBody} style={{ marginTop: '0.5rem' }}>
                                                <p style={{ fontSize: '0.8rem', color: 'var(--text-muted)', margin: '0 0 0.75rem 0', lineHeight: 1.4 }}>
                                                    You can execute immediate containment actions on the active host or trigger process:
                                                </p>
                                                
                                                <div className={styles.edrActionsGrid}>
                                                    <button
                                                        className={`${styles.edrBtn} ${styles.isolateBtn}`}
                                                        onClick={() => handleIsolateHost(selectedAlert)}
                                                        disabled={edrStatus[`isolate-${selectedAlert.id}`] === 'pending' || edrStatus[`isolate-${selectedAlert.id}`] === 'success'}
                                                    >
                                                        <ShieldAlert size={14} />
                                                        {edrStatus[`isolate-${selectedAlert.id}`] === 'pending' ? 'Isolating Host...' : edrStatus[`isolate-${selectedAlert.id}`] === 'success' ? 'Host Isolated ✓' : 'Isolate Host'}
                                                    </button>

                                                    <button
                                                        className={`${styles.edrBtn} ${styles.quarantineBtn}`}
                                                        onClick={() => handleQuarantineFile(selectedAlert)}
                                                        disabled={edrStatus[`quarantine-${selectedAlert.id}`] === 'pending' || edrStatus[`quarantine-${selectedAlert.id}`] === 'success' || !filePath}
                                                        title={!filePath ? 'No file path associated with this alert' : ''}
                                                    >
                                                        <XIcon size={14} />
                                                        {edrStatus[`quarantine-${selectedAlert.id}`] === 'pending' ? 'Quarantining...' : edrStatus[`quarantine-${selectedAlert.id}`] === 'success' ? 'File Quarantined ✓' : 'Quarantine File'}
                                                    </button>
                                                </div>

                                                {(edrMessage[`isolate-${selectedAlert.id}`] || edrMessage[`quarantine-${selectedAlert.id}`]) && (
                                                    <div className={`${styles.edrFeedback} ${
                                                        edrStatus[`isolate-${selectedAlert.id}`] === 'failed' || edrStatus[`quarantine-${selectedAlert.id}`] === 'failed'
                                                            ? styles.edrFeedbackError 
                                                            : styles.edrFeedbackSuccess
                                                    }`}>
                                                        {edrMessage[`isolate-${selectedAlert.id}`] || edrMessage[`quarantine-${selectedAlert.id}`]}
                                                    </div>
                                                )}
                                            </div>
                                        </div>

                                        <div className={styles.detailSection}>
                                            <div className={styles.detailSectionTitle}>Triage Information</div>
                                            <div className={styles.detailMetaList}>
                                                <div className={styles.detailMetaRow}>
                                                    <span className={styles.metaLabel}>Detected At</span>
                                                    <span className={styles.metaValue}>
                                                        {new Date(selectedAlert.timestamp).toLocaleString()}
                                                    </span>
                                                </div>
                                                <div className={styles.detailMetaRow}>
                                                    <span className={styles.metaLabel}>Triage Status</span>
                                                    <span className={styles.metaValue} style={{ textTransform: 'capitalize' }}>{selectedAlert.status}</span>
                                                </div>
                                                <div className={styles.detailMetaRow}>
                                                    <span className={styles.metaLabel}>Target Host</span>
                                                    <span className={styles.metaValue}>{hostname}</span>
                                                </div>
                                                <div className={styles.detailMetaRow}>
                                                    <span className={styles.metaLabel}>Endpoint (Sensor)</span>
                                                    <span className={styles.metaValue}>Sensor {selectedAlert.sensorId} ({displayOs})</span>
                                                </div>
                                                <div className={styles.detailMetaRow}>
                                                    <span className={styles.metaLabel}>Trigger Process</span>
                                                    <span className={styles.metaValue} style={{ color: 'var(--color-teal)', fontWeight: 600 }}>
                                                        {processName}
                                                    </span>
                                                </div>
                                            </div>
                                        </div>

                                        <div className={styles.detailSection}>
                                            <div className={styles.detailSectionTitle}>Recommended Action Plan</div>
                                            <div className={styles.plainEnglishBox} style={{ background: 'rgba(16, 185, 129, 0.04)', borderColor: 'rgba(16, 185, 129, 0.15)' }}>
                                                <p style={{ fontSize: '0.8rem', color: 'var(--text-muted)', margin: '0 0 0.75rem 0' }}>
                                                    Follow these concrete steps to contain and audit this threat:
                                                </p>
                                                <div className={styles.remediationChecklist}>
                                                    {getRecommendedActions(selectedAlert).map((action: string, idx: number) => (
                                                        <label key={idx} className={styles.checklistLabel}>
                                                            <input type="checkbox" className={styles.checkboxInput} />
                                                            <span className={styles.checklistText}>{action}</span>
                                                        </label>
                                                    ))}
                                                </div>
                                            </div>
                                        </div>
                                    </>
                                ) : (
                                    <>
                                        <div className={styles.detailSection}>
                                            <div className={styles.detailSectionTitle}>Process Context</div>
                                            <div className={styles.detailMetaList}>
                                                <div className={styles.detailMetaRow}>
                                                    <span className={styles.metaLabel}>Binary Path</span>
                                                    <span className={styles.metaValue} style={{ wordBreak: 'break-all', fontFamily: 'monospace', fontSize: '0.8rem' }}>
                                                        <code>{selectedAlert.matchedEvent?.processPath || selectedAlert.context?.raw_event?.process_path || 'N/A'}</code>
                                                    </span>
                                                </div>
                                                <div className={styles.detailMetaRow}>
                                                    <span className={styles.metaLabel}>Parent Process</span>
                                                    <span className={styles.metaValue} style={{ wordBreak: 'break-all', fontFamily: 'monospace', fontSize: '0.8rem' }}>
                                                        <code>{parentProcess}</code>
                                                    </span>
                                                </div>
                                                <div className={styles.detailMetaRow}>
                                                    <span className={styles.metaLabel}>Trigger User</span>
                                                    <span className={styles.metaValue}><code>{username}</code></span>
                                                </div>
                                            </div>
                                        </div>

                                        <div className={styles.detailSection}>
                                            <div className={styles.cliHeader}>
                                                <span className={styles.detailSectionTitle}>Command Line Arguments</span>
                                                <button 
                                                    className={styles.cliCopyBtn} 
                                                    onClick={() => {
                                                        navigator.clipboard.writeText(commandLine);
                                                        setCopiedId(`cli-${selectedAlert.id}`);
                                                        setTimeout(() => setCopiedId(null), 2000);
                                                    }}
                                                >
                                                    <Copy size={12} />
                                                    {copiedId === `cli-${selectedAlert.id}` ? 'Copied!' : 'Copy CMD'}
                                                </button>
                                            </div>
                                            <pre className={styles.technicalDetailsBox} style={{ fontFamily: 'monospace', background: '#090f1a', color: '#67c090' }}>
                                                <code>{commandLine}</code>
                                            </pre>
                                        </div>

                                        <div className={styles.detailSection}>
                                            <div className={styles.detailSectionTitle}>Security Intelligence & ML Verdict</div>
                                            <div className={styles.mitreGrid}>
                                                <div className={styles.mitreItem}>
                                                    <span className={styles.mitreLabel}>Engine ML Class</span>
                                                    <span className={styles.mitreBadgeText} style={{ fontWeight: 700 }}>
                                                        {selectedAlert.context?.ml_class || 'System Rule Verification'}
                                                    </span>
                                                </div>
                                                <div className={styles.mitreItem}>
                                                    <span className={styles.mitreLabel}>ML Confidence</span>
                                                    <span className={styles.mitreBadgeText}>
                                                        {selectedAlert.context?.ml_confidence ? `${(parseFloat(selectedAlert.context.ml_confidence) * 100).toFixed(1)}%` : 'Rule-Based Verify'}
                                                    </span>
                                                </div>
                                                <div className={styles.mitreItem}>
                                                    <span className={styles.mitreLabel}>Detection Source</span>
                                                    <span className={styles.mitreBadgeText} style={{ textTransform: 'capitalize' }}>
                                                        {selectedAlert.context?.detection_source || 'Static Signature Match'}
                                                    </span>
                                                </div>
                                            </div>
                                        </div>

                                        {selectedAlert.context?.mitre_attack && (selectedAlert.context.mitre_attack.tactic || selectedAlert.context.mitre_attack.technique_id) && (
                                            <div className={styles.detailSection}>
                                                <div className={styles.detailSectionTitle}>MITRE ATT&CK Mapping</div>
                                                <div className={styles.mitreGrid}>
                                                    {selectedAlert.context.mitre_attack.tactic && (
                                                        <div className={styles.mitreItem}>
                                                            <span className={styles.mitreLabel}>Tactic</span>
                                                            <span className={styles.mitreBadge}>{selectedAlert.context.mitre_attack.tactic}</span>
                                                        </div>
                                                    )}
                                                    {selectedAlert.context.mitre_attack.technique_id && (
                                                        <div className={styles.mitreItem}>
                                                            <span className={styles.mitreLabel}>Technique ID</span>
                                                            <span className={styles.mitreBadgeRed}>{selectedAlert.context.mitre_attack.technique_id}</span>
                                                        </div>
                                                    )}
                                                    {selectedAlert.context.mitre_attack.technique && (
                                                        <div className={styles.mitreItem} style={{ flex: 2 }}>
                                                            <span className={styles.mitreLabel}>Technique Name</span>
                                                            <span className={styles.mitreBadgeText}>{selectedAlert.context.mitre_attack.technique}</span>
                                                        </div>
                                                    )}
                                                </div>
                                            </div>
                                        )}

                                        <div className={styles.detailSection}>
                                            <div className={styles.detailSectionTitle}>Incident Audit History</div>
                                            <div className={styles.detailMetaList}>
                                                <div style={{ display: 'flex', gap: '8px', fontSize: '0.75rem', color: 'var(--text-muted)', alignItems: 'center' }}>
                                                    <span style={{ width: '6px', height: '6px', borderRadius: '50%', background: 'var(--status-critical)' }} />
                                                    <span>Incident Detected & Logged: {new Date(selectedAlert.timestamp).toLocaleString()}</span>
                                                </div>
                                                {selectedAlert.acknowledgedBy && (
                                                    <div style={{ display: 'flex', gap: '8px', fontSize: '0.75rem', color: 'var(--status-success)', alignItems: 'center' }}>
                                                        <span style={{ width: '6px', height: '6px', borderRadius: '50%', background: 'var(--status-success)' }} />
                                                        <span>Acknowledged by {selectedAlert.acknowledgedBy} {selectedAlert.acknowledgedAt ? `at ${new Date(selectedAlert.acknowledgedAt).toLocaleString()}` : ''}</span>
                                                    </div>
                                                )}
                                                {selectedAlert.dismissedBy && (
                                                    <div style={{ display: 'flex', gap: '8px', fontSize: '0.75rem', color: 'var(--status-high)', alignItems: 'center' }}>
                                                        <span style={{ width: '6px', height: '6px', borderRadius: '50%', background: 'var(--status-high)' }} />
                                                        <span>Dismissed by {selectedAlert.dismissedBy} {selectedAlert.dismissedAt ? `at ${new Date(selectedAlert.dismissedAt).toLocaleString()}` : ''}</span>
                                                    </div>
                                                )}
                                            </div>
                                        </div>

                                        <div className={styles.detailSection}>
                                            <details className={styles.technicalDetailsDropdown}>
                                                <summary className={styles.technicalDetailsSummary}>
                                                    Show Technical Developer Logs (Advanced Raw JSON)
                                                </summary>
                                                <pre className={styles.technicalDetailsBox}>
                                                    {JSON.stringify(selectedAlert.context, null, 2)}
                                                </pre>
                                            </details>
                                        </div>
                                    </>
                                )}
                            </div>

                            <div className={styles.detailActionsBar}>
                                <button
                                    className={`${styles.detailActionBtn} ${styles.detailActionBtnAck}`}
                                    onClick={(e) => handleAcknowledge(selectedAlert, e)}
                                    disabled={actionLoading === selectedAlert.id || selectedAlert.status === 'acknowledged'}
                                >
                                    <Check size={14} />
                                    <span>Acknowledge</span>
                                </button>
                                <button
                                    className={`${styles.detailActionBtn} ${styles.detailActionBtnDismiss}`}
                                    onClick={(e) => handleDismiss(selectedAlert, e)}
                                    disabled={actionLoading === selectedAlert.id || selectedAlert.status === 'dismissed'}
                                >
                                    <XIcon size={14} />
                                    <span>False Positive</span>
                                </button>
                                <button
                                    className={`${styles.detailActionBtn} ${styles.detailActionBtnSuppress}`}
                                    onClick={(e) => { e.stopPropagation(); setExclusionAlertId(selectedAlert.id); }}
                                    disabled={selectedAlert.status === 'dismissed'}
                                >
                                    <Shield size={14} />
                                    <span>Suppress Alert</span>
                                </button>
                                <button
                                    className={`${styles.detailActionBtn} ${styles.detailActionBtnDelete}`}
                                    onClick={(e) => handleDelete(selectedAlert.id, e)}
                                    disabled={actionLoading === selectedAlert.id}
                                >
                                    <Trash2 size={14} />
                                    <span>Delete</span>
                                </button>
                            </div>
                        </div>
                    )}
                </div>
            </div>
        );
    };

    const renderTimeline = () => {
        return (
            <div className={styles.timelineContainer}>
                <div className={styles.timelineLine} />
                {alerts.map((alert) => {
                    const processName = alert.matchedEvent?.processName || alert.context?.raw_event?.process_name || 'System';
                    return (
                        <div
                            key={alert.id}
                            className={styles.timelineItem}
                            data-severity={alert.severity}
                        >
                            <div className={styles.timelineNode} title={`Severity: ${alert.severity}`} />
                            <div className={styles.timelineContent}>
                                <div className={styles.timelineHeader}>
                                    <div className={styles.timelineTime}>
                                        <Clock size={12} />
                                        <span>{new Date(alert.timestamp).toLocaleString()}</span>
                                    </div>
                                    <Badge variant={alert.severity}>{alert.severity}</Badge>
                                </div>
                                <div className={styles.timelineNarrative}>
                                    On <strong style={{ color: 'var(--color-teal)' }}>Sensor {alert.sensorId} (NEDIEM)</strong>, a potential threat of type <strong>{alert.ruleName}</strong> occurred.
                                </div>
                                <div style={{ fontSize: '0.85rem', color: 'var(--text-secondary)' }}>
                                    <strong>Simplified Translation:</strong> {getEasyDescription(alert)}
                                </div>
                                <div className={styles.timelineFooter}>
                                    <span style={{ fontSize: '0.75rem', color: 'var(--text-muted)' }}>
                                        Triggered by process: <code style={{ color: 'var(--color-teal)' }}>{processName}</code>
                                    </span>
                                    <div style={{ display: 'flex', gap: '8px' }}>
                                        <button
                                            className={styles.actionBtn}
                                            onClick={(e) => { e.stopPropagation(); setSelectedAlert(alert); }}
                                            title="Inspect Details"
                                        >
                                            <Eye size={12} />
                                        </button>
                                        <button
                                            className={styles.actionBtn}
                                            onClick={(e) => { e.stopPropagation(); setExclusionAlertId(alert.id); }}
                                            disabled={alert.status === 'dismissed'}
                                            title="Suppress Alert"
                                            style={{ color: '#f59e0b' }}
                                        >
                                            <Shield size={12} />
                                        </button>
                                    </div>
                                </div>
                            </div>
                        </div>
                    );
                })}
            </div>
        );
    };

    const renderAttackGraph = () => {
        const graphAlert = selectedAlert || alerts[0];
        if (!graphAlert) return null;

        const sensorName = "NEDIEM Machine (Client 4)";
        const parentProcess = graphAlert.context?.raw_event?.parent_process_name || 
                              graphAlert.context?.raw_event?.ParentImage?.split('\\').pop() || 
                              "explorer.exe";
        const currentProcess = graphAlert.matchedEvent?.processName || 
                               graphAlert.context?.raw_event?.process_name || 
                               graphAlert.context?.raw_event?.Image?.split('\\').pop() || 
                               "System Process";
        const ruleName = graphAlert.ruleName;
        const targetIp = graphAlert.context?.raw_event?.dst_ip || 
                         graphAlert.context?.raw_event?.destination_ip || 
                         graphAlert.context?.raw_event?.src_ip || 
                         "Local FileSystem";

        return (
            <div className={styles.graphContainer}>
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                    <h3 style={{ margin: 0, fontSize: '1.1rem', color: 'var(--text-primary)' }}>
                        Interactive Attack Chain: <span style={{ color: 'var(--color-teal)' }}>{ruleName}</span>
                    </h3>
                    <div style={{ fontSize: '0.8rem', color: 'var(--text-muted)' }}>
                        Showing sequence flow for Alert #{graphAlert.id} (select any alert to view its graph)
                    </div>
                </div>

                <svg className={styles.graphSvg} width="100%" height="240" viewBox="0 0 900 240">
                    <defs>
                        <marker id="arrow" viewBox="0 0 10 10" refX="6" refY="5" markerWidth="6" markerHeight="6" orient="auto-start-reverse">
                            <path d="M 0 0 L 10 5 L 0 10 z" fill="#2d4a6b" />
                        </marker>
                    </defs>

                    {/* Connecting Arrows */}
                    <line x1="140" y1="120" x2="210" y2="120" stroke="#2d4a6b" strokeWidth="2" markerEnd="url(#arrow)" />
                    <line x1="330" y1="120" x2="400" y2="120" stroke="#2d4a6b" strokeWidth="2" markerEnd="url(#arrow)" />
                    <line x1="520" y1="120" x2="590" y2="120" stroke="#2d4a6b" strokeWidth="2" markerEnd="url(#arrow)" />
                    <line x1="710" y1="120" x2="780" y2="120" stroke="#2d4a6b" strokeWidth="2" markerEnd="url(#arrow)" />

                    {/* Node 1: Sensor/Machine */}
                    <g transform="translate(30, 80)">
                        <rect width="110" height="80" rx="8" fill="#111827" stroke="#3b82f6" strokeWidth="2" />
                        <text x="55" y="35" className={styles.nodeText}>[Endpoint]</text>
                        <text x="55" y="55" className={styles.nodeSubtext}>{sensorName}</text>
                    </g>

                    {/* Node 2: Parent Process */}
                    <g transform="translate(220, 80)">
                        <rect width="110" height="80" rx="8" fill="#111827" stroke="#10b981" strokeWidth="2" />
                        <text x="55" y="35" className={styles.nodeText}>[Parent Process]</text>
                        <text x="55" y="55" className={styles.nodeSubtext}>{parentProcess}</text>
                    </g>

                    {/* Node 3: Current Process */}
                    <g transform="translate(410, 80)">
                        <rect width="110" height="80" rx="8" fill="#111827" stroke="#14b8a6" strokeWidth="3" />
                        <text x="55" y="35" className={styles.nodeText}>[Trigger Process]</text>
                        <text x="55" y="55" className={styles.nodeSubtext} fill="var(--color-teal)">{currentProcess}</text>
                    </g>

                    {/* Node 4: Alert Event */}
                    <g transform="translate(600, 80)">
                        <rect
                            width="110"
                            height="80"
                            rx="8"
                            fill="#111827"
                            stroke={graphAlert.severity === 'critical' || graphAlert.severity === 'high' ? '#ef4444' : '#f59e0b'}
                            strokeWidth="3"
                        />
                        <text x="55" y="35" className={styles.nodeText}>[Alert Triggered]</text>
                        <text x="55" y="55" className={styles.nodeSubtext} style={{ fontSize: '8px' }}>{ruleName}</text>
                    </g>

                    {/* Node 5: Destination vector */}
                    <g transform="translate(790, 80)">
                        <rect width="100" height="80" rx="8" fill="#111827" stroke="#6b7280" strokeWidth="2" />
                        <text x="50" y="35" className={styles.nodeText}>[Target Vector]</text>
                        <text x="50" y="55" className={styles.nodeSubtext} style={{ fontSize: '8px' }}>{targetIp}</text>
                    </g>
                </svg>

                <div className={styles.graphInstructions}>
                    This diagram shows how the alert was triggered. The machine <strong>{sensorName}</strong> ran a background process called <strong>{parentProcess}</strong>, which started <strong>{currentProcess}</strong>. This process executed commands that triggered the <strong>{ruleName}</strong> threat detection alert targeting <strong>{targetIp}</strong>.
                </div>

                <div style={{ display: 'flex', gap: '10px', flexWrap: 'wrap', justifyContent: 'center', marginTop: '0.5rem' }}>
                    <span style={{ fontSize: '0.75rem', color: 'var(--text-muted)' }}>Select another alert to visualize:</span>
                    {alerts.slice(0, 5).map((a) => (
                        <button
                            key={a.id}
                            onClick={() => setSelectedAlert(a)}
                            style={{
                                background: graphAlert.id === a.id ? 'var(--color-teal)' : 'var(--bg-secondary)',
                                color: '#ffffff',
                                border: '1px solid var(--border-secondary)',
                                padding: '3px 8px',
                                borderRadius: '4px',
                                fontSize: '0.75rem',
                                cursor: 'pointer'
                            }}
                        >
                            Alert #{a.id} ({a.ruleName})
                        </button>
                    ))}
                </div>
            </div>
        );
    };

    const renderKanbanBoard = () => {
        const columns = {
            new: {
                title: "Needs Review (New)",
                badgeColor: "var(--status-critical)",
                alerts: alerts.filter(a => a.status === 'new')
            },
            investigating: {
                title: "In Progress (Investigating)",
                badgeColor: "var(--status-medium)",
                alerts: alerts.filter(a => a.status === 'acknowledged')
            },
            closed: {
                title: "Closed (Resolved / Suppressed)",
                badgeColor: "var(--color-sage)",
                alerts: alerts.filter(a => a.status === 'dismissed')
            }
        };

        const moveStatus = async (alert: Alert, newStatus: 'acknowledged' | 'false_positive') => {
            setActionLoading(alert.id);
            try {
                await alertsService.updateAlertStatus(alert.id, newStatus);
                setAlerts(prev =>
                    prev.map(a => a.id === alert.id ? { ...a, status: newStatus === 'acknowledged' ? 'acknowledged' as const : 'dismissed' as const } : a)
                );
            } catch (err) {
                console.error("Failed to transition Kanban card state:", err);
            } finally {
                setActionLoading(null);
            }
        };

        return (
            <div className={styles.kanbanContainer}>
                {Object.entries(columns).map(([colKey, col]) => (
                    <div key={colKey} className={styles.kanbanColumn}>
                        <div className={styles.kanbanColumnHeader}>
                            <div className={styles.kanbanColumnTitle}>
                                <span style={{ width: '8px', height: '8px', borderRadius: '50%', backgroundColor: col.badgeColor }} />
                                <span>{col.title}</span>
                            </div>
                            <span className={styles.kanbanColumnBadge}>{col.alerts.length}</span>
                        </div>

                        <div className={styles.kanbanList}>
                            {col.alerts.length === 0 ? (
                                <div style={{ textAlign: 'center', padding: '2rem 1rem', color: 'var(--text-muted)', fontSize: '0.8rem', border: '1px dashed var(--border-secondary)', borderRadius: '6px' }}>
                                    No alerts in this category
                                </div>
                            ) : (
                                col.alerts.map((alert) => {
                                    const processName = alert.matchedEvent?.processName || alert.context?.raw_event?.process_name || 'System';
                                    return (
                                        <div
                                            key={alert.id}
                                            className={styles.kanbanCard}
                                            onClick={() => setSelectedAlert(alert)}
                                            data-severity={alert.severity}
                                        >
                                            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start' }}>
                                                <Badge variant={alert.severity}>{alert.severity}</Badge>
                                                <span style={{ fontSize: '0.7rem', color: 'var(--text-muted)' }}>
                                                    {new Date(alert.timestamp).toLocaleString(undefined, {
                                                        month: 'short',
                                                        day: 'numeric',
                                                        hour: '2-digit',
                                                        minute: '2-digit'
                                                    })}
                                                </span>
                                            </div>
                                            <h4 className={styles.kanbanCardTitle}>{alert.ruleName}</h4>
                                            <div className={styles.kanbanCardBody}>
                                                Process: <code style={{ color: 'var(--color-teal)' }}>{processName}</code>
                                            </div>

                                            <div className={styles.kanbanCardFooter}>
                                                <span style={{ fontSize: '0.75rem', opacity: 0.5 }}>ID: #{alert.id}</span>
                                                <div className={styles.kanbanActions} onClick={(e) => e.stopPropagation()}>
                                                    {colKey === 'new' && (
                                                        <button
                                                            className={styles.kanbanActionBtn}
                                                            onClick={() => moveStatus(alert, 'acknowledged')}
                                                            title="Start investigating this alert"
                                                            disabled={actionLoading === alert.id}
                                                        >
                                                            <Check size={12} />
                                                        </button>
                                                    )}
                                                    {colKey !== 'closed' && (
                                                        <>
                                                            <button
                                                                className={styles.kanbanActionBtn}
                                                                onClick={() => moveStatus(alert, 'false_positive')}
                                                                title="Mark as false positive (Dismiss)"
                                                                disabled={actionLoading === alert.id}
                                                            >
                                                                <XIcon size={12} />
                                                            </button>
                                                            <button
                                                                className={styles.kanbanActionBtn}
                                                                onClick={() => setExclusionAlertId(alert.id)}
                                                                title="Create suppression rule"
                                                                style={{ color: '#f59e0b' }}
                                                            >
                                                                <Shield size={12} />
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
                ))}
            </div>
        );
    };

    return (
        <div className={styles.page}>
            {/* Header section */}
            <div className={styles.header}>
                <div>
                    <h1 className={styles.title}>{t('alerts.title')}</h1>
                    <p className={styles.subtitle}>{t('alerts.subtitle')}</p>
                </div>
                <div className={styles.headerActions}>
                    <button
                        className={styles.exportBtn}
                        onClick={handleExportCSV}
                        disabled={isExporting || alerts.length === 0}
                        title="Export to CSV"
                    >
                        <Download size={16} />
                        {isExporting ? 'Exporting...' : 'Export CSV'}
                    </button>
                </div>
            </div>

            {/* Alert State Filter Tabs */}
            <div className={styles.stateTabs}>
                {[
                    { key: 'active', label: 'Active Alerts', stateFilter: undefined, badgeCount: (stateCounts?.new || 0) + (stateCounts?.acknowledged || 0) + (stateCounts?.in_progress || 0), colorClass: styles.tabActiveAlerts },
                    { key: 'needs_review', label: 'Review Queue', stateFilter: 'needs_review', badgeCount: stateCounts?.needs_review || 0, colorClass: styles.tabNeedsReview },
                    { key: 'resolved', label: 'Resolved', stateFilter: 'resolved', badgeCount: stateCounts?.resolved || 0, colorClass: styles.tabResolved },
                ].map((tab) => {
                    const isTabActive = (tab.stateFilter === undefined && statusFilter === 'all') || (statusFilter === tab.stateFilter);
                    return (
                        <button
                            key={tab.key}
                            className={`${styles.stateTab} ${isTabActive ? `${styles.stateTabActive} ${tab.colorClass}` : ''}`}
                            onClick={() => handleTabChange(tab.stateFilter)}
                        >
                            <span>{tab.label}</span>
                            {tab.badgeCount !== undefined && (
                                <span className={styles.tabBadge}>{tab.badgeCount}</span>
                            )}
                        </button>
                    );
                })}
            </div>



            {/* Minimalist Status Ticker */}
            <div className={styles.statusTicker}>
                <span className={styles.tickerLabel}>Filter Severity:</span>
                {[
                    { key: 'critical', label: t('alerts.severity.critical'), dotColor: 'var(--status-critical)', count: getSeverityCounts('critical') },
                    { key: 'high', label: t('alerts.severity.high'), dotColor: 'var(--status-high)', count: getSeverityCounts('high') },
                    { key: 'medium', label: t('alerts.severity.medium'), dotColor: 'var(--status-medium)', count: getSeverityCounts('medium') },
                    { key: 'low', label: t('alerts.severity.low'), dotColor: 'var(--status-low)', count: getSeverityCounts('low') },
                ].map((stat) => {
                    const isActive = severityFilter === stat.key;
                    return (
                        <button
                            key={stat.key}
                            className={`${styles.tickerItem} ${isActive ? styles.tickerActive : ''}`}
                            onClick={() => setSeverityFilter(severityFilter === stat.key ? 'all' : stat.key)}
                        >
                            <span className={styles.tickerDot} style={{ backgroundColor: stat.dotColor }} />
                            <span className={styles.tickerName}>{stat.label}</span>
                            <span className={styles.tickerCount}>({stat.count.total})</span>
                            {stat.count.newCount > 0 && (
                                <span className={styles.tickerNewBadge}>{stat.count.newCount} new</span>
                            )}
                        </button>
                    );
                })}
            </div>

            {/* Glassmorphism Filters */}
            <div className={styles.filters}>
                <div className={styles.searchWrapper}>
                    <Search size={14} className={styles.searchIcon} />
                    <input
                        type="text"
                        className={styles.searchInput}
                        placeholder="Search by rule, sensor ID, keyword..."
                        value={searchInput}
                        onChange={(e) => setSearchInput(e.target.value)}
                    />
                </div>

                <div className={styles.dateFilterWrapper}>
                    <span className={styles.dateLabel}>From</span>
                    <input
                        type="date"
                        className={styles.dateInput}
                        value={startDate}
                        onChange={(e) => setStartDate(e.target.value)}
                    />
                    <span className={styles.dateLabel}>To</span>
                    <input
                        type="date"
                        className={styles.dateInput}
                        value={endDate}
                        onChange={(e) => setEndDate(e.target.value)}
                    />
                </div>

                <select
                    value={severityFilter}
                    onChange={(e) => setSeverityFilter(e.target.value)}
                    className={styles.filter}
                >
                    <option value="all">{t('alerts.allSeverities')}</option>
                    <option value="critical">{t('alerts.severity.critical')}</option>
                    <option value="high">{t('alerts.severity.high')}</option>
                    <option value="medium">{t('alerts.severity.medium')}</option>
                    <option value="low">{t('alerts.severity.low')}</option>
                </select>

                <select
                    value={statusFilter}
                    onChange={(e) => setStatusFilter(e.target.value)}
                    className={styles.filter}
                >
                    <option value="all">{t('alerts.allStatuses')}</option>
                    <option value="new">{t('alerts.status.new')}</option>
                    <option value="needs_review">{t('alerts.status.needs_review')}</option>
                    <option value="acknowledged">{t('alerts.status.acknowledged')}</option>
                    <option value="investigating">In Progress</option>
                    <option value="resolved">Resolved</option>
                    <option value="false_positive">{t('alerts.status.dismissed')}</option>
                </select>

                <div className={styles.sortFilterGroup}>
                    <select
                        value={sortBy}
                        onChange={(e) => setSortBy(e.target.value)}
                        className={styles.filter}
                        title="Sort By"
                    >
                        <option value="timestamp">Sort: Time</option>
                        <option value="severity">Sort: Severity</option>
                        <option value="ruleName">Sort: Rule</option>
                        <option value="status">Sort: Status</option>
                    </select>
                    <select
                        value={sortOrder}
                        onChange={(e) => setSortOrder(e.target.value as 'ASC' | 'DESC')}
                        className={styles.filter}
                        title="Sort Order"
                    >
                        <option value="DESC">Descending</option>
                        <option value="ASC">Ascending</option>
                    </select>
                </div>

                <button
                    className={`${styles.groupSimilarToggle} ${groupSimilar ? styles.groupSimilarActive : ''}`}
                    onClick={() => setGroupSimilar(!groupSimilar)}
                >
                    <input
                        type="checkbox"
                        checked={groupSimilar}
                        onChange={() => {}}
                        className={styles.toggleCheckbox}
                    />
                    Group Similar
                </button>

                <div className={styles.count}>
                    {t('alerts.count', { count: alerts.length.toString(), total: total.toString() })}
                </div>
            </div>

            {/* Bulk action toolbar */}
            {selectedIds.size > 0 && (
                <div className={styles.bulkBar}>
                    <span className={styles.bulkCount}>{selectedIds.size} selected</span>
                    <button
                        className={styles.bulkAckBtn}
                        onClick={handleBulkAcknowledge}
                        disabled={isBulkLoading}
                    >
                        <Check size={14} />
                        {isBulkLoading ? 'Acknowledging...' : 'Acknowledge Selected'}
                    </button>
                    <button
                        className={styles.bulkAckBtn}
                        onClick={handleBulkDelete}
                        disabled={isBulkLoading}
                        style={{ background: 'var(--status-critical)' }}
                    >
                        <Trash2 size={14} />
                        {isBulkLoading ? 'Deleting...' : 'Delete Selected'}
                    </button>
                    <button
                        className={styles.bulkClearBtn}
                        onClick={() => setSelectedIds(new Set())}
                    >
                        Clear
                    </button>
                </div>
            )}

            {/* Main content according to activeTab */}
            {isLoading ? (
                <div className={styles.loadingState}>Loading alerts...</div>
            ) : filteredAlerts.length === 0 ? (
                <div className={styles.emptyState}>
                    <ShieldAlert size={48} style={{ margin: '0 auto 1rem', opacity: 0.15, color: 'var(--color-sage)' }} />
                    <h3 className={styles.emptyStateTitle}>No alerts found</h3>
                    <p>Try refining your search keyword or changing your selected filters.</p>
                </div>
            ) : (
                renderMasterDetail()
            )}

            {/* Pagination Footer */}
            {total > 0 && (
                <div className={styles.pagination}>
                    <div className={styles.paginationInfo}>
                        Showing {Math.min((page - 1) * limit + 1, total)} to {Math.min(page * limit, total)} of {total} alerts
                    </div>
                    <div className={styles.paginationControls}>
                        <button
                            className={styles.paginationBtn}
                            onClick={() => setPage(p => Math.max(1, p - 1))}
                            disabled={page === 1}
                            title="Previous Page"
                        >
                            &lt;
                        </button>
                        {Array.from({ length: Math.min(5, Math.ceil(total / limit)) }, (_, i) => {
                            const totalPages = Math.ceil(total / limit);
                            let targetPage = i + 1;
                            if (page > 3 && totalPages > 5) {
                                if (page + 2 > totalPages) {
                                    targetPage = totalPages - 4 + i;
                                } else {
                                    targetPage = page - 2 + i;
                                }
                            }
                            return (
                                <button
                                    key={targetPage}
                                    className={`${styles.paginationBtn} ${page === targetPage ? styles.paginationBtnActive : ''}`}
                                    onClick={() => setPage(targetPage)}
                                >
                                    {targetPage}
                                </button>
                            );
                        })}
                        <button
                            className={styles.paginationBtn}
                            onClick={() => setPage(p => Math.min(Math.ceil(total / limit), p + 1))}
                            disabled={page >= Math.ceil(total / limit)}
                            title="Next Page"
                        >
                            &gt;
                        </button>
                    </div>
                    <div className={styles.paginationSizeSelector}>
                        <span className={styles.paginationInfo}>Show:</span>
                        <select
                            value={limit}
                            onChange={(e) => {
                                setLimit(Number(e.target.value));
                                setPage(1);
                            }}
                            className={styles.paginationSelect}
                        >
                            <option value={10}>10</option>
                            <option value={25}>25</option>
                            <option value={50}>50</option>
                            <option value={100}>100</option>
                        </select>
                    </div>
                </div>
            )}

            {/* Analyst investigation details modal */}
            <AlertModal
                alert={selectedAlert!}
                isOpen={!!selectedAlert && activeTab !== 'master-detail'}
                onClose={() => setSelectedAlert(null)}
                onAcknowledge={handleAcknowledge}
                onDismiss={handleDismiss}
                onDelete={(alert) => {
                    setSelectedAlert(null);
                    setConfirmDeleteId(alert.id);
                }}
                actionLoading={actionLoading}
            />

            {/* Single alert delete confirmation dialog */}
            {confirmDeleteId && (
                <div className={styles.modalOverlay} onClick={() => setConfirmDeleteId(null)}>
                    <div className={styles.modal} onClick={(e) => e.stopPropagation()}>
                        <h3 className={styles.modalTitle}>Delete Alert</h3>
                        <p className={styles.modalBody}>
                            Are you sure you want to permanently delete this alert? This action is irreversible.
                        </p>
                        <div className={styles.modalActions}>
                            <button className={styles.cancelBtn} onClick={() => setConfirmDeleteId(null)}>Cancel</button>
                            <button
                                className={styles.deleteBtn}
                                disabled={actionLoading === confirmDeleteId}
                                onClick={handleDeleteConfirm}
                            >
                                {actionLoading === confirmDeleteId ? 'Deleting...' : 'Delete'}
                            </button>
                        </div>
                    </div>
                </div>
            )}

            {/* Exclusion Detail Modal */}
            <ExclusionDetailModal
                exclusionName={detailExclusionName || ''}
                isOpen={showDetailModal}
                onClose={() => {
                    setShowDetailModal(false);
                    setDetailExclusionName(null);
                }}
                onChanged={fetchAlerts}
            />

            {/* Exclusion Draft Modal */}
            {exclusionAlertId && (
                <ExclusionDraftModal
                    alertId={exclusionAlertId}
                    isOpen={!!exclusionAlertId}
                    onClose={() => setExclusionAlertId(null)}
                    onConfirm={fetchAlerts}
                />
            )}
        </div>
    );
}
