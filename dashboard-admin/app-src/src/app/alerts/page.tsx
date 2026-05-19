'use client';

import { useState, useEffect, useCallback } from 'react';
import { LayoutGrid, Table as TableIcon, Clock, Eye, Check, X as XIcon, Download, Search, CheckSquare, Trash2, ShieldAlert } from 'lucide-react';
import { io } from 'socket.io-client';
import { getToken } from '@/lib/api-client';
import { alertsService, reportsService } from '@/lib/api-services';
import Badge from '@/components/ui/Badge';
import Table from '@/components/ui/Table';
import AlertModal from '@/components/ui/AlertModal';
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
    const { t } = useTranslation();

    const fetchAlerts = useCallback(async () => {
        try {
            setIsLoading(true);
            const response = await alertsService.getAlerts({
                severity: severityFilter !== 'all' ? severityFilter : undefined,
                state: statusFilter !== 'all' ? statusFilter : undefined,
            });
            setAlerts(response.alerts);
            setTotal(response.total);
        } catch (error) {
            console.error('Failed to fetch alerts:', error);
            // Fallback to mock data
            const { getAlerts } = await import('@/lib/mock-data');
            const mockData = getAlerts({ severity: severityFilter, status: statusFilter });
            setAlerts(mockData.alerts);
            setTotal(mockData.total);
        } finally {
            setIsLoading(false);
        }
    }, [severityFilter, statusFilter]);

    useEffect(() => {
        fetchAlerts();
    }, [fetchAlerts]);

    useEffect(() => {
        const token = getToken();
        if (!token) return;

        const rawApiUrl = process.env.NEXT_PUBLIC_API_URL || 'http://localhost:3001';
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
                        
                        // Apply active filters
                        if (severityFilter !== 'all' && adapted.severity !== severityFilter) return prev;
                        if (statusFilter !== 'all' && adapted.status !== statusFilter) return prev;
                        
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
    }, [severityFilter, statusFilter]);

    // Acknowledge a single alert
    const handleAcknowledge = async (alert: Alert, e?: React.MouseEvent) => {
        e?.stopPropagation();
        if (actionLoading || alert.status === 'acknowledged') return;
        setActionLoading(alert.id);
        try {
            await alertsService.updateAlertStatus(alert.id, 'acknowledged');
            // Optimistic update
            setAlerts(prev =>
                prev.map(a => a.id === alert.id ? { ...a, status: 'acknowledged' as const } : a)
            );
            // If this alert is open in the modal, update it too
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
        e?.stopPropagation();
        if (actionLoading || alert.status === 'dismissed') return;
        setActionLoading(alert.id);
        try {
            await alertsService.updateAlertStatus(alert.id, 'false_positive');
            // Optimistic update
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

    // Bulk acknowledge all selected alerts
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

    // Bulk delete all selected alerts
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

    // Client-side search filter
    const filteredAlerts = alerts.filter(alert => {
        if (!searchQuery) return true;
        const q = searchQuery.toLowerCase();
        return (
            alert.ruleName?.toLowerCase().includes(q) ||
            alert.ruleDescription?.toLowerCase().includes(q) ||
            String(alert.sensorId)?.toLowerCase().includes(q)
        );
    });

    const selectableAlerts = filteredAlerts;
    const allSelected = selectableAlerts.length > 0 && selectableAlerts.every(a => selectedIds.has(a.id));

    const toggleSelectAll = () => {
        if (allSelected) {
            setSelectedIds(new Set());
        } else {
            setSelectedIds(new Set(selectableAlerts.map(a => a.id)));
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

            <div className={styles.filters}>
                {/* Search */}
                <div className={styles.searchWrapper}>
                    <Search size={14} className={styles.searchIcon} />
                    <input
                        type="text"
                        className={styles.searchInput}
                        placeholder="Search by rule, sensor..."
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
                        style={{ background: '#ef4444', color: '#fff', border: '1px solid #ef4444' }}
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

            {isLoading ? (
                <div className={styles.loadingState}>Loading alerts...</div>
            ) : filteredAlerts.length === 0 ? (
                <div className={styles.emptyState}>
                    <ShieldAlert size={48} style={{ margin: '0 auto 1rem', opacity: 0.2 }} />
                    <p>No alerts match your filters.</p>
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
                                Select all ({selectableAlerts.length})
                            </label>
                        </div>
                    )}
                    {filteredAlerts.map((alert) => (
                        <div
                            key={alert.id}
                            className={`${styles.alertCard} ${selectedIds.has(alert.id) ? styles.alertCardSelected : ''}`}
                            onClick={() => setSelectedAlert(alert)}
                            data-severity={alert.severity}
                        >
                            <div className={styles.alertHeader}>
                                {/* Checkbox for selecting alerts */}
                                <input
                                    type="checkbox"
                                    className={styles.checkbox}
                                    checked={selectedIds.has(alert.id)}
                                    onChange={() => toggleSelect(alert.id)}
                                    onClick={(e) => e.stopPropagation()}
                                />
                                <Badge variant={alert.severity}>{alert.severity}</Badge>
                                <div className={styles.alertTime}>
                                    <Clock size={12} />
                                    {new Date(alert.timestamp).toLocaleTimeString()}
                                </div>
                            </div>
                            <div className={styles.alertBody}>
                                <h3 className={styles.alertTitle}>{alert.ruleName}</h3>
                                <p className={styles.alertDescription}>{getCleanPreviewText(alert.ruleDescription)}</p>
                            </div>
                            <div className={styles.alertFooter}>
                                <span className={styles.alertSensor}>{alert.sensorId}</span>
                                <span className={`${styles.alertStatus} ${styles[alert.status]}`}>
                                    {alert.status}
                                </span>
                            </div>
                            {/* Card action buttons */}
                            <div className={styles.cardActions} onClick={(e) => e.stopPropagation()}>
                                <button
                                    className={`${styles.cardActionBtn} ${alert.status === 'acknowledged' ? styles.actionBtnDone : ''}`}
                                    onClick={(e) => handleAcknowledge(alert, e)}
                                    disabled={actionLoading === alert.id || alert.status === 'acknowledged'}
                                    title="Acknowledge"
                                >
                                    <Check size={13} />
                                </button>
                                <button
                                    className={`${styles.cardActionBtn} ${alert.status === 'dismissed' ? styles.actionBtnDone : ''}`}
                                    onClick={(e) => handleDismiss(alert, e)}
                                    disabled={actionLoading === alert.id || alert.status === 'dismissed'}
                                    title="Dismiss"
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

            {/* Delete confirmation modal */}
            {confirmDeleteId && (
                <div className={styles.modalOverlay} onClick={() => setConfirmDeleteId(null)}>
                    <div className={styles.modal} onClick={(e) => e.stopPropagation()}>
                        <h3 className={styles.modalTitle}>Delete Alert</h3>
                        <p className={styles.modalBody}>
                            Are you sure you want to permanently delete this alert? This cannot be undone.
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
        </div>
    );
}
