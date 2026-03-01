'use client';

import { useState, useEffect, useCallback } from 'react';
import { FileText, List, Table as TableIcon, ChevronDown, ChevronUp } from 'lucide-react';
import Table from '@/components/ui/Table';
import Badge from '@/components/ui/Badge';
import { SystemLog } from '@/lib/types';
import styles from './logs.module.css';

type LogTab = 'system' | 'audit';

interface AuditLog {
    id: string;
    timestamp: string;
    action: string;
    userId?: number;
    userEmail?: string;
    details?: string;
    ipAddress?: string;
}

export default function LogsPage() {
    const [activeTab, setActiveTab] = useState<LogTab>('system');
    const [viewMode, setViewMode] = useState<'list' | 'table'>('table');
    const [levelFilter, setLevelFilter] = useState<string>('all');
    const [componentFilter, setComponentFilter] = useState<string>('all');
    const [expandedLog, setExpandedLog] = useState<string | null>(null);

    // System logs state
    const [systemLogs, setSystemLogs] = useState<SystemLog[]>([]);
    const [systemTotal, setSystemTotal] = useState(0);
    const [systemLoading, setSystemLoading] = useState(false);

    // Audit logs state
    const [auditLogs, setAuditLogs] = useState<AuditLog[]>([]);
    const [auditTotal, setAuditTotal] = useState(0);
    const [auditLoading, setAuditLoading] = useState(false);

    const fetchSystemLogs = useCallback(async () => {
        setSystemLoading(true);
        try {
            const { logsService } = await import('@/lib/api-services');
            const result = await logsService.getSystemLogs({
                level: levelFilter !== 'all' ? levelFilter : undefined,
                component: componentFilter !== 'all' ? componentFilter : undefined,
                limit: 100,
            });

            const mappedLogs: SystemLog[] = result.items.map((log: any) => ({
                id: log.id.toString(),
                timestamp: log.createdAt,
                level: log.level,
                component: log.component,
                message: log.message,
                details: log.context ? JSON.stringify(log.context, null, 2) : log.stackTrace || '',
            }));

            setSystemLogs(mappedLogs);
            setSystemTotal(result.total);
        } catch (error) {
            console.error('Failed to fetch system logs:', error);
            // Fallback to mock data
            const { getLogs } = await import('@/lib/mock-data');
            const result = getLogs({ level: levelFilter, component: componentFilter, page: 1, pageSize: 50 });
            setSystemLogs(result.logs);
            setSystemTotal(result.total);
        } finally {
            setSystemLoading(false);
        }
    }, [levelFilter, componentFilter]);

    const fetchAuditLogs = useCallback(async () => {
        setAuditLoading(true);
        try {
            const { logsService } = await import('@/lib/api-services');
            const result = await logsService.getAuditLogs({ limit: 100 });
            const items = result.items || result || [];
            setAuditLogs(items.map((log: any) => ({
                id: log.id?.toString() || String(Math.random()),
                timestamp: log.createdAt || log.timestamp,
                action: log.action,
                userId: log.userId,
                userEmail: log.userEmail || log.user?.email,
                details: log.details ? JSON.stringify(log.details, null, 2) : '',
                ipAddress: log.ipAddress,
            })));
            setAuditTotal(result.total || items.length);
        } catch (error) {
            console.error('Failed to fetch audit logs:', error);
            setAuditLogs([]);
            setAuditTotal(0);
        } finally {
            setAuditLoading(false);
        }
    }, []);

    useEffect(() => {
        if (activeTab === 'system') {
            fetchSystemLogs();
        } else {
            fetchAuditLogs();
        }
    }, [activeTab, fetchSystemLogs, fetchAuditLogs]);

    const systemColumns = [
        {
            key: 'timestamp',
            label: 'Time',
            sortable: true,
            render: (log: SystemLog) => (
                <span className={styles.timestamp}>
                    {new Date(log.timestamp).toLocaleString()}
                </span>
            ),
        },
        {
            key: 'level',
            label: 'Level',
            sortable: true,
            render: (log: SystemLog) => {
                const variant = log.level === 'error' ? 'critical' : log.level === 'warn' ? 'medium' : 'default';
                return <Badge variant={variant}>{log.level}</Badge>;
            },
        },
        {
            key: 'component',
            label: 'Component',
            sortable: true,
            render: (log: SystemLog) => <span className={styles.component}>{log.component}</span>,
        },
        {
            key: 'message',
            label: 'Message',
            render: (log: SystemLog) => (
                <div className={styles.messageContent}>
                    <div className={styles.messageText}>{log.message}</div>
                    {log.details && <div className={styles.messageDetails}>{log.details}</div>}
                </div>
            ),
        },
    ];

    const auditColumns = [
        {
            key: 'timestamp',
            label: 'Time',
            sortable: true,
            render: (log: AuditLog) => (
                <span className={styles.timestamp}>{new Date(log.timestamp).toLocaleString()}</span>
            ),
        },
        {
            key: 'action',
            label: 'Action',
            sortable: true,
            render: (log: AuditLog) => <span className={styles.component}>{log.action}</span>,
        },
        {
            key: 'userEmail',
            label: 'User',
            render: (log: AuditLog) => <span>{log.userEmail || `User #${log.userId}` || 'System'}</span>,
        },
        {
            key: 'ipAddress',
            label: 'IP Address',
            render: (log: AuditLog) => <span className={styles.timestamp}>{log.ipAddress || '—'}</span>,
        },
        {
            key: 'details',
            label: 'Details',
            render: (log: AuditLog) => log.details ? (
                <div className={styles.messageDetails}>{log.details}</div>
            ) : <span className={styles.timestamp}>—</span>,
        },
    ];

    const isLoading = activeTab === 'system' ? systemLoading : auditLoading;
    const logs = activeTab === 'system' ? systemLogs : auditLogs;
    const total = activeTab === 'system' ? systemTotal : auditTotal;

    return (
        <div className={styles.page}>
            <div className={styles.header}>
                <div>
                    <h1 className={styles.title}>Logs</h1>
                    <p className={styles.subtitle}>System events and audit trail</p>
                </div>
                <div className={styles.headerControls}>
                    <div className={styles.count}>{logs.length} of {total} entries</div>
                    <div className={styles.viewToggle}>
                        <button
                            className={`${styles.toggleBtn} ${viewMode === 'list' ? styles.active : ''}`}
                            onClick={() => setViewMode('list')}
                        >
                            <List size={16} />
                            List
                        </button>
                        <button
                            className={`${styles.toggleBtn} ${viewMode === 'table' ? styles.active : ''}`}
                            onClick={() => setViewMode('table')}
                        >
                            <TableIcon size={16} />
                            Table
                        </button>
                    </div>
                </div>
            </div>

            {/* Tabs */}
            <div className={styles.tabs}>
                <button
                    className={`${styles.tab} ${activeTab === 'system' ? styles.tabActive : ''}`}
                    onClick={() => setActiveTab('system')}
                >
                    <FileText size={15} />
                    System Logs
                </button>
                <button
                    className={`${styles.tab} ${activeTab === 'audit' ? styles.tabActive : ''}`}
                    onClick={() => setActiveTab('audit')}
                >
                    <FileText size={15} />
                    Audit Logs
                </button>
            </div>

            {/* Filters — only for system logs */}
            {activeTab === 'system' && (
                <div className={styles.filters}>
                    <select
                        className={styles.filter}
                        value={levelFilter}
                        onChange={(e) => setLevelFilter(e.target.value)}
                    >
                        <option value="all">All Levels</option>
                        <option value="info">Info</option>
                        <option value="warn">Warning</option>
                        <option value="error">Error</option>
                    </select>

                    <select
                        className={styles.filter}
                        value={componentFilter}
                        onChange={(e) => setComponentFilter(e.target.value)}
                    >
                        <option value="all">All Components</option>
                        <option value="ingestion">Ingestion</option>
                        <option value="detection">Detection</option>
                        <option value="alerting">Alerting</option>
                        <option value="system">System</option>
                    </select>
                </div>
            )}

            {isLoading ? (
                <div className={styles.loadingState}>Loading logs...</div>
            ) : logs.length === 0 ? (
                <div className={styles.emptyState}>No logs found.</div>
            ) : viewMode === 'list' ? (
                <div className={styles.logsList}>
                    {(logs as any[]).map((log) => (
                        <div key={log.id} className={styles.logItem}>
                            <div className={`${styles.pulseDot} ${styles[log.level || 'info']}`} />
                            <div className={styles.logContent}>
                                <div className={styles.logHeader}>
                                    <span className={styles.logComponent}>
                                        {activeTab === 'system' ? log.component : log.action}
                                    </span>
                                    <span className={styles.logTime}>{new Date(log.timestamp).toLocaleString()}</span>
                                </div>
                                <div className={styles.logMessage}>
                                    {activeTab === 'system' ? log.message : (log.userEmail || `User #${log.userId}`)}
                                </div>
                                {log.details && (
                                    <>
                                        <button
                                            className={styles.expandBtn}
                                            onClick={() => setExpandedLog(expandedLog === log.id ? null : log.id)}
                                        >
                                            {expandedLog === log.id ? <ChevronUp size={12} /> : <ChevronDown size={12} />}
                                            {expandedLog === log.id ? 'Hide details' : 'View details'}
                                        </button>
                                        {expandedLog === log.id && (
                                            <div className={styles.logDetails}>{log.details}</div>
                                        )}
                                    </>
                                )}
                            </div>
                        </div>
                    ))}
                </div>
            ) : (
                <Table
                    data={logs as any[]}
                    columns={activeTab === 'system' ? systemColumns as any : auditColumns as any}
                />
            )}
        </div>
    );
}
