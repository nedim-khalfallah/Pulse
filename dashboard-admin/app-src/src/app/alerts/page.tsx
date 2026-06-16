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
    Activity 
} from 'lucide-react';
import { io } from 'socket.io-client';
import { getToken, getRawApiUrl } from '@/lib/api-client';
import { alertsService } from '@/lib/api-services';
import Badge from '@/components/ui/Badge';
import Table from '@/components/ui/Table';
import AlertModal from '@/components/ui/AlertModal';
import ExclusionDetailModal from '@/components/ui/ExclusionDetailModal';
import { Alert } from '@/lib/types';
import { useTranslation } from '@/i18n/provider';
import styles from './alerts.module.css';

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

export default function AlertsPage() {
    const [severityFilter, setSeverityFilter] = useState<string>('all');
    const [statusFilter, setStatusFilter] = useState<string>('all');
    const [searchQuery, setSearchQuery] = useState<string>('');
    const [viewMode, setViewMode] = useState<'card' | 'table'>('card');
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
    const { t } = useTranslation();

    const fetchAlerts = useCallback(async () => {
        try {
            setIsLoading(true);
            const response = await alertsService.getAlerts();
            setAlerts(response.alerts);
            setTotal(response.total);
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
    }, []);

    useEffect(() => {
        fetchAlerts();
    }, [fetchAlerts]);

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

    // Client-side search and filters
    const filteredAlerts = useMemo(() => {
        return alerts.filter(alert => {
            if (searchQuery) {
                const q = searchQuery.toLowerCase();
                const tags = alert.context?.tags || [];
                const matchesSearch = (
                    alert.ruleName?.toLowerCase().includes(q) ||
                    alert.ruleDescription?.toLowerCase().includes(q) ||
                    String(alert.sensorId)?.toLowerCase().includes(q) ||
                    tags.some((t: any) => String(t).toLowerCase().includes(q))
                );
                if (!matchesSearch) return false;
            }

            if (severityFilter !== 'all' && alert.severity !== severityFilter) {
                return false;
            }

            if (statusFilter !== 'all' && alert.status !== statusFilter) {
                return false;
            }

            return true;
        });
    }, [alerts, searchQuery, severityFilter, statusFilter]);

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
                className={`${styles.actionBtn} ${styles.actionBtnDelete}`}
                onClick={(e) => handleDelete(alert.id, e)}
                title="Delete Alert"
                disabled={actionLoading === alert.id}
            >
                <Trash2 size={14} />
            </button>
        </div>
    );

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
                    <div className={styles.viewToggle}>
                        <button
                            className={`${styles.toggleBtn} ${viewMode === 'card' ? styles.active : ''}`}
                            onClick={() => setViewMode('card')}
                        >
                            <LayoutGrid size={16} />
                            {t('alerts.viewCards')}
                        </button>
                        <button
                            className={`${styles.toggleBtn} ${viewMode === 'table' ? styles.active : ''}`}
                            onClick={() => setViewMode('table')}
                        >
                            <TableIcon size={16} />
                            {t('alerts.viewTable')}
                        </button>
                    </div>
                </div>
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
                        value={searchQuery}
                        onChange={(e) => setSearchQuery(e.target.value)}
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
                    <option value="acknowledged">{t('alerts.status.acknowledged')}</option>
                    <option value="investigating">In Progress</option>
                    <option value="resolved">Resolved</option>
                    <option value="false_positive">{t('alerts.status.dismissed')}</option>
                </select>

                <div className={styles.count}>
                    {t('alerts.count', { count: filteredAlerts.length.toString(), total: total.toString() })}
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

            {/* Main content grid or table */}
            {isLoading ? (
                <div className={styles.loadingState}>Loading alerts...</div>
            ) : filteredAlerts.length === 0 ? (
                <div className={styles.emptyState}>
                    <ShieldAlert size={48} style={{ margin: '0 auto 1rem', opacity: 0.15, color: 'var(--color-sage)' }} />
                    <h3 className={styles.emptyStateTitle}>No alerts found</h3>
                    <p>Try refining your search keyword or changing your selected filters.</p>
                </div>
            ) : viewMode === 'card' ? (
                <div className={styles.alertsGrid}>
                    {/* Select all row */}
                    {selectableAlerts.length > 0 && (
                        <div className={styles.selectAllRow}>
                            <label className={styles.selectAllLabel}>
                                <input
                                    type="checkbox"
                                    checked={allSelected}
                                    onChange={toggleSelectAll}
                                    className={styles.checkbox}
                                />
                                Select all visible ({selectableAlerts.length})
                            </label>
                        </div>
                    )}
                    
                    {/* Card grid feed */}
                    {filteredAlerts.map((alert) => (
                        <div
                            key={alert.id}
                            className={`${styles.alertCard} ${selectedIds.has(alert.id) ? styles.alertCardSelected : ''}`}
                            onClick={() => setSelectedAlert(alert)}
                            data-severity={alert.severity}
                        >
                            <div className={styles.alertHeader}>
                                <div className={styles.alertHeaderLeft}>
                                    <input
                                        type="checkbox"
                                        className={styles.checkbox}
                                        checked={selectedIds.has(alert.id)}
                                        onChange={() => toggleSelect(alert.id)}
                                        onClick={(e) => e.stopPropagation()}
                                    />
                                    {getSeverityIcon(alert.severity)}
                                    <Badge variant={alert.severity}>{alert.severity}</Badge>
                                </div>
                                <div className={styles.alertTime}>
                                    <Clock size={12} />
                                    {new Date(alert.timestamp).toLocaleTimeString()}
                                </div>
                            </div>
                            <div className={styles.alertBody}>
                                <h3 className={styles.alertTitle}>{alert.ruleName}</h3>
                                <p className={styles.alertDescription}>{getCleanPreviewText(alert.ruleDescription)}</p>
                                {alert.context?._shadow_filter_candidate && (
                                    <div
                                        onClick={(e) => {
                                            e.stopPropagation();
                                            setDetailExclusionName(alert.context._shadow_filter_candidate);
                                            setShowDetailModal(true);
                                        }}
                                        style={{
                                            marginTop: '8px',
                                            fontSize: '0.75rem',
                                            color: '#9ca3af',
                                            backgroundColor: '#1b2a47',
                                            border: '1px dashed #3b82f6',
                                            borderRadius: '6px',
                                            padding: '4px 8px',
                                            display: 'inline-flex',
                                            alignItems: 'center',
                                            gap: '6px',
                                            cursor: 'pointer'
                                        }}
                                    >
                                        <span style={{ color: '#f59e0b' }}>🟤</span>
                                        Would be filtered by: <strong style={{ color: '#ffffff' }}>{alert.context._shadow_filter_candidate}</strong>
                                    </div>
                                )}
                            </div>
                            <div className={styles.alertFooter}>
                                <div className={styles.alertSensorRow}>
                                    <Activity size={12} style={{ color: 'var(--color-sage)' }} />
                                    <span>Sensor {alert.sensorId}</span>
                                </div>
                                <span className={`${styles.alertStatusBadge} ${styles[alert.status]} ${styles.alertStatus}`}>
                                    {alert.status}
                                </span>
                            </div>
                            {/* Card action buttons */}
                            <div className={styles.cardActions} onClick={(e) => e.stopPropagation()}>
                                <button
                                    className={`${styles.cardActionBtn} ${alert.status === 'acknowledged' ? styles.actionBtnDone : ''}`}
                                    onClick={(e) => handleAcknowledge(alert, e)}
                                    disabled={actionLoading === alert.id || alert.status === 'acknowledged'}
                                    title="Acknowledge Alert"
                                >
                                    <Check size={13} />
                                </button>
                                <button
                                    className={`${styles.cardActionBtn} ${alert.status === 'dismissed' ? styles.actionBtnDone : ''}`}
                                    onClick={(e) => handleDismiss(alert, e)}
                                    disabled={actionLoading === alert.id || alert.status === 'dismissed'}
                                    title="Dismiss Alert"
                                >
                                    <XIcon size={13} />
                                </button>
                                <button
                                    className={`${styles.cardActionBtn} ${styles.actionBtnDelete}`}
                                    onClick={(e) => handleDelete(alert.id, e)}
                                    disabled={actionLoading === alert.id}
                                    title="Delete Alert"
                                >
                                    <Trash2 size={13} />
                                </button>
                            </div>
                        </div>
                    ))}
                </div>
            ) : (
                <Table
                    data={filteredAlerts}
                    columns={tableColumns}
                    onRowClick={(alert) => setSelectedAlert(alert)}
                    actions={renderActions}
                />
            )}

            {/* Analyst investigation details modal */}
            <AlertModal
                alert={selectedAlert!}
                isOpen={!!selectedAlert}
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
        </div>
    );
}
