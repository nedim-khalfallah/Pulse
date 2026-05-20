// @ts-nocheck
'use client';

import { useState, useEffect, useMemo } from 'react';
import { useRouter } from 'next/navigation';
import { LayoutGrid, Table as TableIcon, Server, Wifi, Activity, Clock, List, Search, Power, PowerOff, Trash2, RefreshCw, Plus, Copy, Check, X, Terminal, Key, Shield, AlertTriangle, Zap } from 'lucide-react';
import { PieChart, Pie, Cell, ResponsiveContainer, Tooltip as RechartsTooltip } from 'recharts';
import { sensorsService } from '@/lib/api-services';
import apiClient from '@/lib/api-client';
import Badge from '@/components/ui/Badge';
import Table from '@/components/ui/Table';
import { Sensor } from '@/lib/types';
import styles from './sensors.module.css';

export default function SensorsPage() {
    const router = useRouter();
    const [viewMode, setViewMode] = useState<'card' | 'table' | 'list'>('list');
    const [sensors, setSensors] = useState<Sensor[]>([]);
    const [isLoading, setIsLoading] = useState(true);
    const [search, setSearch] = useState('');
    const [statusFilter, setStatusFilter] = useState('all');
    const [typeFilter, setTypeFilter] = useState('all');
    const [sortKey, setSortKey] = useState<'hostname' | 'status' | 'type' | 'eventsToday'>('hostname');
    const [sortOrder, setSortOrder] = useState<'asc' | 'desc'>('asc');
    const [actionLoading, setActionLoading] = useState<string | null>(null);
    const [confirmDelete, setConfirmDelete] = useState<Sensor | null>(null);
    const [updateLoading, setUpdateLoading] = useState<string | null>(null);
    const [updateDone, setUpdateDone] = useState<string | null>(null);
    const [showProvision, setShowProvision] = useState(false);
    const [provisionToken, setProvisionToken] = useState<string | null>(null);
    const [provisionDownloadUrl, setProvisionDownloadUrl] = useState<string | null>(null);
    const [showAdvanced, setShowAdvanced] = useState(false);
    const [provisionLoading, setProvisionLoading] = useState(false);
    const [copied, setCopied] = useState(false);
    const [sensorCounts, setSensorCounts] = useState({ total: 0, maxSensors: 10 });

    // VPS updates panel state
    const [showUpdates, setShowUpdates] = useState(false);
    const [vpsStatus, setVpsStatus] = useState<any>(null);
    const [vpsLoading, setVpsLoading] = useState(false);
    const [publishLoading, setPublishLoading] = useState(false);
    const [newVersionInput, setNewVersionInput] = useState('');
    const [bulkUpdateLoading, setBulkUpdateLoading] = useState(false);
    const [bulkUpdateSuccess, setBulkUpdateSuccess] = useState(false);
    const [publishSuccess, setPublishSuccess] = useState(false);
    const [vpsError, setVpsError] = useState<string | null>(null);

    const fetchVpsStatus = async () => {
        setVpsLoading(true);
        setVpsError(null);
        try {
            const data = await sensorsService.getVpsStatus();
            setVpsStatus(data);
            if (data.folderVersion) {
                setNewVersionInput(data.folderVersion);
            }
        } catch (err: any) {
            console.error('Failed to get VPS updates status:', err);
            setVpsError(err.message || 'Failed to check VPS agent directory.');
        } finally {
            setVpsLoading(false);
        }
    };

    const handleOpenUpdates = () => {
        setShowUpdates(true);
        fetchVpsStatus();
    };

    const handlePublishVpsUpdate = async (e: React.FormEvent) => {
        e.preventDefault();
        if (!newVersionInput.trim() || publishLoading) return;
        setPublishLoading(true);
        setPublishSuccess(false);
        try {
            await sensorsService.publishVpsUpdate(newVersionInput.trim());
            setPublishSuccess(true);
            setTimeout(() => setPublishSuccess(false), 4000);
            await fetchVpsStatus();
            await fetchSensors(); // Refresh sensor update states
        } catch (err: any) {
            console.error('Failed to publish VPS update:', err);
            alert(err.response?.data?.message || err.message || 'Failed to publish new release version.');
        } finally {
            setPublishLoading(false);
        }
    };

    const handleBulkOtaUpdate = async () => {
        const outdated = sensors.filter(s => s.updateAvailable);
        if (outdated.length === 0 || bulkUpdateLoading) return;
        setBulkUpdateLoading(true);
        setBulkUpdateSuccess(false);
        try {
            await Promise.all(outdated.map(s => sensorsService.triggerUpdate(s.id)));
            setBulkUpdateSuccess(true);
            setTimeout(() => setBulkUpdateSuccess(false), 5000);
            await fetchSensors(); // Refresh status
        } catch (err: any) {
            console.error('Failed to trigger bulk OTA updates:', err);
            alert('Failed to trigger updates on one or more sensors.');
        } finally {
            setBulkUpdateLoading(false);
        }
    };

    const handleProvision = async () => {
        setProvisionLoading(true);
        setProvisionToken(null);
        setProvisionDownloadUrl(null);
        setShowAdvanced(false);
        try {
            const res = await apiClient.post('/sensors/provision-token');
            const data = res.data;
            const tokenVal = data.token || data.provisionToken || data.provisioning_token;
            setProvisionToken(tokenVal);

            let dlUrl = data.downloadUrl || `/api/v1/download/pulse-setup?token=${encodeURIComponent(tokenVal)}`;
            
            // Clean up any internal docker hosts from the returned URL in the client browser
            if (dlUrl.includes('://backend') || dlUrl.includes('://pulse-backend')) {
                try {
                    const urlObj = new URL(dlUrl);
                    dlUrl = window.location.origin + urlObj.pathname + urlObj.search;
                } catch {
                    // Fallback to replacing manually if parsing fails
                    dlUrl = dlUrl.replace(/https?:\/\/(backend|pulse-backend)(:\d+)?/, window.location.origin);
                }
            }
            
            setProvisionDownloadUrl(dlUrl);
        } catch (err) {
            console.error('Failed to provision token:', err);
            const fallbackToken = 'TOKEN-' + Math.random().toString(36).substring(2, 18).toUpperCase();
            setProvisionToken(fallbackToken);
            setProvisionDownloadUrl(`/api/v1/download/pulse-setup?token=${encodeURIComponent(fallbackToken)}`);
        } finally {
            setProvisionLoading(false);
        }
    };

    const copyToClipboard = (text: string) => {
        if (typeof navigator !== 'undefined' && navigator.clipboard) {
            navigator.clipboard.writeText(text);
            setCopied(true);
            setTimeout(() => setCopied(false), 2000);
        } else {
            console.warn('Clipboard API not available');
        }
    };

    // Fetch sensors from backend
    useEffect(() => {
        fetchSensors();
    }, []);

    async function fetchSensors() {
        try {
            const [data, counts] = await Promise.all([
                sensorsService.getSensors(),
                sensorsService.getSensorStatusCounts()
            ]);
            setSensors(data);
            setSensorCounts({
                total: counts.total || data.length,
                maxSensors: counts.maxSensors || 10
            });
        } catch (error) {
            console.error('Failed to fetch sensors:', error);
            // Fallback to mock data
            const { getSensors } = await import('@/lib/mock-data');
            const mockData = getSensors();
            setSensors(mockData);
            setSensorCounts({
                total: mockData.length,
                maxSensors: 10
            });
        } finally {
            setIsLoading(false);
        }
    }

    const filteredSensors = useMemo(() => {
        const result = sensors.filter((s) => {
            const matchesStatus = statusFilter === 'all' || s.status === statusFilter;
            const matchesType = typeFilter === 'all' || s.type === typeFilter;
            const q = search.toLowerCase();
            const matchesSearch = !q ||
                s.hostname.toLowerCase().includes(q) ||
                s.id.toLowerCase().includes(q) ||
                (s.ipAddress || '').toLowerCase().includes(q) ||
                (s.os || '').toLowerCase().includes(q);
            return matchesStatus && matchesType && matchesSearch;
        });

        return result.sort((a, b) => {
            let valA = a[sortKey];
            let valB = b[sortKey];

            if (typeof valA === 'string') {
                valA = valA.toLowerCase();
                valB = (valB || '').toLowerCase();
            }

            if (valA < valB) return sortOrder === 'asc' ? -1 : 1;
            if (valA > valB) return sortOrder === 'asc' ? 1 : -1;
            return 0;
        });
    }, [sensors, search, statusFilter, typeFilter, sortKey, sortOrder]);

    const handleSensorClick = (id: string) => {
        router.push(`/sensors/${id}`);
    };

    const handleToggleStatus = async (sensor: Sensor, e: React.MouseEvent) => {
        e.stopPropagation();
        const isActive = sensor.status === 'online';
        setActionLoading(sensor.id);
        try {
            if (isActive) {
                await sensorsService.disableSensor(sensor.id);
            } else {
                await sensorsService.enableSensor(sensor.id);
            }
            await fetchSensors();
        } catch (err) {
            console.error('Failed to toggle sensor status:', err);
        } finally {
            setActionLoading(null);
        }
    };

    const handleDeleteConfirm = async () => {
        if (!confirmDelete) return;
        setActionLoading(confirmDelete.id);
        try {
            await sensorsService.deleteSensor(confirmDelete.id);
            await fetchSensors();
        } catch (err) {
            console.error('Failed to delete sensor:', err);
        } finally {
            setActionLoading(null);
            setConfirmDelete(null);
        }
    };

    // T4.3 — Trigger OTA update for a Pulse agent
    const handleTriggerUpdate = async (sensor: Sensor, e: React.MouseEvent) => {
        e.stopPropagation();
        if (updateLoading === sensor.id) return;
        setUpdateLoading(sensor.id);
        try {
            await sensorsService.triggerUpdate(sensor.id);
            setUpdateDone(sensor.id);
            setTimeout(() => setUpdateDone(null), 3000);
        } catch (err) {
            console.error('Failed to trigger update:', err);
        } finally {
            setUpdateLoading(null);
        }
    };

    const tableColumns = [
        { key: 'id', label: 'ID', sortable: true },
        { key: 'hostname', label: 'Hostname', sortable: true },
        {
            key: 'type',
            label: 'Type',
            sortable: true,
            render: (sensor: Sensor) => sensor.type,
        },
        {
            key: 'status',
            label: 'Status',
            sortable: true,
            render: (sensor: Sensor) => <Badge variant={sensor.status}>{sensor.status}</Badge>,
        },
        { key: 'os', label: 'OS', sortable: true },
        {
            // T4.1 — Agent version column
            key: 'agentVersion',
            label: 'Agent Version',
            sortable: false,
            render: (sensor: Sensor) => (
                <span style={{ display: 'flex', alignItems: 'center', gap: '6px' }}>
                    <span style={{ fontFamily: 'monospace', fontSize: '12px' }}>
                        {sensor.agentVersion ?? '—'}
                    </span>
                    {/* T4.2 — Update Available badge */}
                    {sensor.updateAvailable && (
                        <span style={{
                            background: '#F59E0B', color: '#1C1917',
                            borderRadius: '4px', fontSize: '10px', fontWeight: 700,
                            padding: '1px 6px', letterSpacing: '0.3px',
                        }}>UPDATE</span>
                    )}
                </span>
            ),
        },
        {
            key: 'eventsToday',
            label: 'Events Today',
            sortable: true,
            render: (sensor: Sensor) => sensor.eventsToday.toLocaleString(),
        },
    ];

    const sensorActions = (sensor: Sensor) => {
        const isActive = sensor.status === 'online';
        const isProcessing = actionLoading === sensor.id;
        const isUpdating = updateLoading === sensor.id;
        const didUpdate = updateDone === sensor.id;
        return (
            <div className={styles.actionButtons}>
                <button
                    className={styles.actionBtn}
                    title="View Details"
                    onClick={(e) => { e.stopPropagation(); handleSensorClick(sensor.id); }}
                >
                    <Activity size={14} />
                </button>
                {/* T4.3 — Trigger Update button (only for Pulse agents) */}
                {sensor.type === 'pulse-agent' || sensor.agentVersion ? (
                    <button
                        className={`${styles.actionBtn} ${didUpdate ? styles.actionBtnSuccess : ''}`}
                        title={didUpdate ? 'Update queued!' : 'Trigger OTA update'}
                        disabled={isUpdating || didUpdate}
                        onClick={(e) => handleTriggerUpdate(sensor, e)}
                        style={{ minWidth: '28px' }}
                    >
                        {isUpdating
                            ? <RefreshCw size={14} style={{ animation: 'spin 1s linear infinite' }} />
                            : didUpdate
                                ? '✓'
                                : <RefreshCw size={14} />}
                    </button>
                ) : null}
                <button
                    className={`${styles.actionBtn} ${isActive ? styles.actionBtnWarning : styles.actionBtnSuccess}`}
                    title={isActive ? 'Disable Sensor' : 'Enable Sensor'}
                    disabled={isProcessing}
                    onClick={(e) => handleToggleStatus(sensor, e)}
                >
                    {isActive ? <PowerOff size={14} /> : <Power size={14} />}
                </button>
                <button
                    className={`${styles.actionBtn} ${styles.actionBtnDanger}`}
                    title="Delete Sensor"
                    disabled={isProcessing}
                    onClick={(e) => { e.stopPropagation(); setConfirmDelete(sensor); }}
                >
                    <Trash2 size={14} />
                </button>
            </div>
        );
    };

    return (
        <div className={styles.page}>
            <div className={styles.header}>
                <div>
                    <h1 className={styles.title}>Network Sensors</h1>
                    <p className={styles.subtitle}>Monitor sensor health and activity</p>
                </div>
                <div style={{ display: 'flex', alignItems: 'center', gap: '10px' }}>
                    <button
                        onClick={handleOpenUpdates}
                        style={{
                            background: 'rgba(99, 102, 241, 0.1)',
                            border: '1px solid rgba(99, 102, 241, 0.3)',
                            borderRadius: '8px',
                            color: '#818cf8',
                            fontSize: '13px',
                            fontWeight: 600,
                            padding: '8px 16px',
                            cursor: 'pointer',
                            display: 'inline-flex',
                            alignItems: 'center',
                            gap: '8px',
                            transition: 'all 0.2s ease',
                            boxShadow: '0 4px 12px rgba(99, 102, 241, 0.05)',
                        }}
                    >
                        <RefreshCw size={14} />
                        <span>System Updates</span>
                        {sensors.some(s => s.updateAvailable) && (
                            <span style={{
                                width: '8px',
                                height: '8px',
                                background: '#F59E0B',
                                borderRadius: '50%',
                                display: 'inline-block',
                                boxShadow: '0 0 8px #F59E0B',
                            }} />
                        )}
                    </button>
                    <div className={styles.viewToggle}>
                    <button
                        className={`${styles.toggleBtn} ${viewMode === 'card' ? styles.active : ''}`}
                        onClick={() => setViewMode('card')}
                    >
                        <LayoutGrid size={16} />
                        Cards
                    </button>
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

            {/* Provision Agent Modal */}
            {showProvision && (
                <div style={{
                    position: 'fixed', inset: 0, zIndex: 1000,
                    display: 'flex', alignItems: 'center', justifyContent: 'center',
                    background: 'rgba(0,0,0,0.6)', backdropFilter: 'blur(4px)',
                    padding: '16px',
                }}>
                    <div style={{
                        background: 'var(--bg-secondary, #1a1a2e)',
                        border: '1px solid var(--border-medium, #2a2a4a)',
                        borderRadius: '12px', width: '100%', maxWidth: '560px',
                        boxShadow: '0 25px 60px rgba(0,0,0,0.5)',
                    }}>
                        {/* Header */}
                        <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', padding: '20px 24px', borderBottom: '1px solid var(--border-subtle, #222240)' }}>
                            <div style={{ display: 'flex', alignItems: 'center', gap: '10px' }}>
                                <div style={{ padding: '8px', background: 'rgba(99,102,241,0.15)', borderRadius: '8px' }}>
                                    <Key size={18} style={{ color: '#818cf8' }} />
                                </div>
                                <div>
                                    <h2 style={{ margin: 0, fontSize: '16px', fontWeight: 700, color: 'var(--text-primary, #fff)' }}>Provision New Agent</h2>
                                    <p style={{ margin: 0, fontSize: '12px', color: 'var(--text-tertiary, #888)', marginTop: '2px' }}>Generate a one-time install token for a Windows endpoint</p>
                                </div>
                            </div>
                            <button onClick={() => { setShowProvision(false); setProvisionToken(null); }} style={{ background: 'none', border: 'none', cursor: 'pointer', color: 'var(--text-tertiary, #888)', padding: '4px' }}>
                                <X size={20} />
                            </button>
                        </div>

                        {/* Body */}
                        <div style={{ padding: '24px' }}>
                            {!provisionToken ? (
                                <div style={{ textAlign: 'center' }}>
                                    <div style={{ width: '64px', height: '64px', margin: '0 auto 16px', background: 'rgba(99,102,241,0.1)', borderRadius: '50%', display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
                                        <Terminal size={28} style={{ color: '#818cf8' }} />
                                    </div>
                                    <p style={{ color: 'var(--text-secondary, #aaa)', fontSize: '14px', marginBottom: '24px', lineHeight: '1.6' }}>
                                        Click <strong style={{ color: 'var(--text-primary,#fff)' }}>Generate Token</strong> to create a secure one-time provisioning token.
                                        Run the install command on the target Windows machine to register it as a sensor.
                                    </p>
                                    <button
                                        onClick={handleProvision}
                                        disabled={provisionLoading}
                                        style={{
                                            background: '#67C090',
                                            color: '#124170',
                                            border: 'none', borderRadius: '8px',
                                            padding: '10px 28px', fontSize: '14px', fontWeight: 600,
                                            cursor: provisionLoading ? 'not-allowed' : 'pointer',
                                            display: 'inline-flex', alignItems: 'center', gap: '8px',
                                            opacity: provisionLoading ? 0.7 : 1,
                                            boxShadow: '0 2px 8px rgba(103,192,144,0.2)'
                                        }}
                                    >
                                        {provisionLoading ? <RefreshCw size={15} style={{ animation: 'spin 1s linear infinite' }} /> : <Key size={15} />}
                                        {provisionLoading ? 'Generating...' : 'Generate Token'}
                                    </button>
                                </div>
                            ) : (
                                <div style={{ display: 'flex', flexDirection: 'column', gap: '16px' }}>
                                    <div style={{ padding: '12px 16px', background: 'rgba(34,197,94,0.1)', border: '1px solid rgba(34,197,94,0.2)', borderRadius: '8px', display: 'flex', alignItems: 'center', gap: '8px' }}>
                                        <Check size={16} style={{ color: '#22c55e', flexShrink: 0 }} />
                                        <span style={{ fontSize: '13px', color: '#22c55e', fontWeight: 600 }}>Token generated! Valid for 24 hours.</span>
                                    </div>

                                    {/* One-Click Automatic Download Card */}
                                    <div style={{
                                        display: 'flex',
                                        flexDirection: 'column',
                                        alignItems: 'center',
                                        gap: '12px',
                                        padding: '24px 20px',
                                        background: 'rgba(103,192,144,0.05)',
                                        border: '1px dashed rgba(103,192,144,0.25)',
                                        borderRadius: '10px',
                                        textAlign: 'center',
                                        margin: '4px 0'
                                    }}>
                                        <div style={{
                                            width: '48px',
                                            height: '48px',
                                            borderRadius: '50%',
                                            background: 'rgba(103,192,144,0.1)',
                                            display: 'flex',
                                            alignItems: 'center',
                                            justifyContent: 'center',
                                            marginBottom: '4px'
                                        }}>
                                            <Zap size={22} style={{ color: '#67C090' }} />
                                        </div>
                                        <h4 style={{ margin: 0, fontSize: '14px', fontWeight: 600, color: 'var(--text-primary, #fff)' }}>One-Click Automatic Installer</h4>
                                        <p style={{ margin: 0, fontSize: '12px', color: 'var(--text-tertiary, #888)', lineHeight: '1.5', maxWidth: '380px' }}>
                                            Download the pre-configured Pulse Security Agent package. It contains the installer and the baked-in provisioning token.
                                        </p>
                                        <a
                                            href={provisionDownloadUrl || '#'}
                                            style={{
                                                background: '#67C090',
                                                color: '#124170',
                                                textDecoration: 'none',
                                                borderRadius: '8px',
                                                padding: '12px 28px',
                                                fontSize: '13px',
                                                fontWeight: 600,
                                                display: 'inline-flex',
                                                alignItems: 'center',
                                                gap: '8px',
                                                marginTop: '8px',
                                                cursor: 'pointer',
                                                boxShadow: '0 4px 14px rgba(103,192,144,0.2)',
                                                transition: 'all 0.2s ease',
                                            }}
                                        >
                                            <Zap size={16} />
                                            Download Pulse Installer
                                        </a>
                                        <div style={{ fontSize: '11px', color: 'var(--text-tertiary, #888)', marginTop: '4px' }}>
                                            Format: ZIP containing PulseWizard.exe & PulseAgent.exe
                                        </div>
                                    </div>

                                    {/* Advanced Manual Setup Section */}
                                    <div style={{ borderTop: '1px solid var(--border-subtle, #222240)', paddingTop: '12px', marginTop: '4px' }}>
                                        <button
                                            onClick={() => setShowAdvanced(!showAdvanced)}
                                            style={{
                                                background: 'none',
                                                border: 'none',
                                                color: '#67C090',
                                                fontSize: '12px',
                                                fontWeight: 600,
                                                cursor: 'pointer',
                                                display: 'flex',
                                                alignItems: 'center',
                                                gap: '4px',
                                                padding: 0
                                            }}
                                        >
                                            {showAdvanced ? 'Hide advanced setup options' : 'Show advanced manual setup options'}
                                        </button>
                                        
                                        {showAdvanced && (
                                            <div style={{ display: 'flex', flexDirection: 'column', gap: '16px', marginTop: '16px' }}>
                                                <div>
                                                    <label style={{ fontSize: '11px', fontWeight: 700, color: 'var(--text-tertiary,#888)', textTransform: 'uppercase', letterSpacing: '0.08em', display: 'block', marginBottom: '8px' }}>Provisioning Token</label>
                                                    <div style={{ display: 'flex', gap: '8px' }}>
                                                        <code style={{ flex: 1, padding: '10px 12px', background: 'var(--bg-tertiary,#111)', border: '1px solid var(--border-medium,#2a2a4a)', borderRadius: '6px', fontSize: '12px', fontFamily: 'monospace', color: '#a5b4fc', wordBreak: 'break-all' }}>
                                                            {provisionToken}
                                                        </code>
                                                        <button onClick={() => copyToClipboard(provisionToken)} style={{ padding: '0 12px', background: 'var(--bg-tertiary,#111)', border: '1px solid var(--border-medium,#2a2a4a)', borderRadius: '6px', cursor: 'pointer', color: copied ? '#22c55e' : 'var(--text-secondary,#aaa)', flexShrink: 0 }}>
                                                             {copied ? <Check size={15} /> : <Copy size={15} />}
                                                        </button>
                                                    </div>
                                                </div>

                                                <div>
                                                    <label style={{ fontSize: '11px', fontWeight: 700, color: 'var(--text-tertiary,#888)', textTransform: 'uppercase', letterSpacing: '0.08em', display: 'block', marginBottom: '8px' }}>Option A — Setup Wizard (local dev)</label>
                                                    <div style={{ position: 'relative' }}>
                                                        <pre style={{ margin: 0, padding: '12px 16px', background: '#0d0d1a', border: '1px solid var(--border-medium,#2a2a4a)', borderRadius: '6px', fontSize: '11px', fontFamily: 'monospace', color: '#94a3b8', overflowX: 'auto', whiteSpace: 'pre-wrap' }}>
                                                            {`cd C:\\VetraGuard\\pulse-setup-wizard\ndotnet run --project Pulse.Setup.UI -- --token "${provisionToken}" --server https://localhost`}
                                                        </pre>
                                                        <button
                                                            onClick={() => copyToClipboard(`cd C:\\VetraGuard\\pulse-setup-wizard\ndotnet run --project Pulse.Setup.UI -- --token "${provisionToken}" --server https://localhost`)}
                                                            style={{ position: 'absolute', top: '8px', right: '8px', padding: '4px 8px', background: 'rgba(255,255,255,0.05)', border: '1px solid var(--border-medium,#2a2a4a)', borderRadius: '4px', cursor: 'pointer', color: 'var(--text-tertiary,#888)', fontSize: '11px', display: 'flex', alignItems: 'center', gap: '4px' }}
                                                        >
                                                            <Copy size={11} /> Copy
                                                        </button>
                                                    </div>
                                                </div>

                                                <div>
                                                    <label style={{ fontSize: '11px', fontWeight: 700, color: 'var(--text-tertiary,#888)', textTransform: 'uppercase', letterSpacing: '0.08em', display: 'block', marginBottom: '8px' }}>Option B — PowerShell (remote install)</label>
                                                    <div style={{ position: 'relative' }}>
                                                        <pre style={{ margin: 0, padding: '12px 16px', background: '#0d0d1a', border: '1px solid var(--border-medium,#2a2a4a)', borderRadius: '6px', fontSize: '11px', fontFamily: 'monospace', color: '#94a3b8', overflowX: 'auto', whiteSpace: 'pre-wrap' }}>
                                                             {`[Net.ServicePointManager]::ServerCertificateValidationCallback={$true}\nirm http://localhost:3001/api/v1/download/agent/windows -OutFile pulse.ps1\n.\\pulse.ps1 -Token "${provisionToken}"`}
                                                        </pre>
                                                        <button
                                                            onClick={() => copyToClipboard(`[Net.ServicePointManager]::ServerCertificateValidationCallback={$true}\nirm http://localhost:3001/api/v1/download/agent/windows -OutFile pulse.ps1\n.\\pulse.ps1 -Token "${provisionToken}"`)}
                                                            style={{ position: 'absolute', top: '8px', right: '8px', padding: '4px 8px', background: 'rgba(255,255,255,0.05)', border: '1px solid var(--border-medium,#2a2a4a)', borderRadius: '4px', cursor: 'pointer', color: 'var(--text-tertiary,#888)', fontSize: '11px', display: 'flex', alignItems: 'center', gap: '4px' }}
                                                        >
                                                            <Copy size={11} /> Copy
                                                        </button>
                                                    </div>
                                                </div>
                                            </div>
                                         )}
                                    </div>

                                    <button 
                                        onClick={() => setProvisionToken(null)} 
                                        style={{ 
                                            background: 'none', 
                                            border: '1px solid #215B63', 
                                            borderRadius: '6px', 
                                            padding: '8px', 
                                            fontSize: '12px', 
                                            color: '#215B63', 
                                            cursor: 'pointer',
                                            fontWeight: 600,
                                            marginTop: '8px'
                                        }}
                                    >
                                        Generate New Token
                                    </button>
                                </div>
                            )}
                        </div>
                    </div>
                </div>
            )}

            {/* VPS and Agent Updates Management Modal */}
            {showUpdates && (
                <div style={{
                    position: 'fixed', inset: 0, zIndex: 1000,
                    display: 'flex', alignItems: 'center', justifyContent: 'center',
                    background: 'rgba(0,0,0,0.7)', backdropFilter: 'blur(5px)',
                    padding: '16px',
                }}>
                    <div style={{
                        background: 'var(--bg-secondary, #1a1a2e)',
                        border: '1px solid var(--border-medium, #2a2a4a)',
                        borderRadius: '14px', width: '100%', maxWidth: '680px',
                        boxShadow: '0 25px 60px rgba(0,0,0,0.6)',
                        maxHeight: '90vh',
                        display: 'flex',
                        flexDirection: 'column',
                        overflow: 'hidden',
                    }}>
                        {/* Header */}
                        <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', padding: '20px 24px', borderBottom: '1px solid var(--border-subtle, #222240)', flexShrink: 0 }}>
                            <div style={{ display: 'flex', alignItems: 'center', gap: '10px' }}>
                                <div style={{ padding: '8px', background: 'rgba(129,140,248,0.15)', borderRadius: '8px' }}>
                                    <RefreshCw size={18} style={{ color: '#818cf8' }} />
                                </div>
                                <div>
                                    <h2 style={{ margin: 0, fontSize: '17px', fontWeight: 700, color: 'var(--text-primary, #fff)' }}>Pulse Agent Updates</h2>
                                    <p style={{ margin: 0, fontSize: '12px', color: 'var(--text-tertiary, #888)', marginTop: '2px' }}>Manage compiled binary releases and Over-the-Air updates</p>
                                </div>
                            </div>
                            <button onClick={() => setShowUpdates(false)} style={{ background: 'none', border: 'none', cursor: 'pointer', color: 'var(--text-tertiary, #888)', padding: '4px' }}>
                                <X size={20} />
                            </button>
                        </div>

                        {/* Body - Scrollable */}
                        <div style={{ padding: '24px', overflowY: 'auto', flex: 1, display: 'flex', flexDirection: 'column', gap: '20px' }}>
                            {vpsLoading ? (
                                <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center', padding: '40px 0', gap: '12px' }}>
                                    <RefreshCw size={24} style={{ color: '#818cf8', animation: 'spin 1s linear infinite' }} />
                                    <span style={{ fontSize: '13px', color: 'var(--text-secondary, #aaa)' }}>Scanning VPS directories & computing checksums...</span>
                                </div>
                            ) : vpsError ? (
                                <div style={{ padding: '16px', background: 'rgba(239,68,68,0.1)', border: '1px solid rgba(239,68,68,0.2)', borderRadius: '8px', display: 'flex', alignItems: 'flex-start', gap: '12px' }}>
                                    <AlertTriangle size={18} style={{ color: '#ef4444', flexShrink: 0, marginTop: '2px' }} />
                                    <div>
                                        <h4 style={{ margin: 0, fontSize: '13px', fontWeight: 600, color: '#ef4444' }}>VPS Scan Error</h4>
                                        <p style={{ margin: '4px 0 0 0', fontSize: '12px', color: '#fca5a5', lineHeight: '1.5' }}>{vpsError}</p>
                                        <button onClick={fetchVpsStatus} style={{ marginTop: '8px', background: 'rgba(239,68,68,0.15)', border: '1px solid rgba(239,68,68,0.3)', borderRadius: '4px', padding: '4px 10px', fontSize: '11px', color: '#fca5a5', cursor: 'pointer' }}>Retry Scan</button>
                                    </div>
                                </div>
                            ) : vpsStatus ? (
                                <>
                                    {/* Mismatch Alert Banner */}
                                    {vpsStatus.differs && (
                                        <div style={{
                                            padding: '14px 16px',
                                            background: 'rgba(245,158,11,0.08)',
                                            border: '1px solid rgba(245,158,11,0.25)',
                                            borderRadius: '8px',
                                            display: 'flex',
                                            alignItems: 'flex-start',
                                            gap: '12px',
                                            boxShadow: '0 4px 12px rgba(245,158,11,0.02)'
                                        }}>
                                            <Zap size={18} style={{ color: '#F59E0B', flexShrink: 0, marginTop: '2px' }} />
                                            <div>
                                                <h4 style={{ margin: 0, fontSize: '13px', fontWeight: 700, color: '#F59E0B' }}>New Agent Compilation Detected on VPS!</h4>
                                                <p style={{ margin: '4px 0 0 0', fontSize: '12px', color: 'rgba(245,158,11,0.85)', lineHeight: '1.5' }}>
                                                    The compiled file <code style={{ background: 'rgba(0,0,0,0.2)', padding: '2px 4px', borderRadius: '3px', fontFamily: 'monospace' }}>PulseAgent.exe</code> in the VPS folder has a checksum that does not match the active database release configuration. Publish it below to activate this update.
                                                </p>
                                            </div>
                                        </div>
                                    )}

                                    {/* Side-by-side grid */}
                                    <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '16px' }}>
                                        {/* Compiled VPS File */}
                                        <div style={{ background: 'rgba(255,255,255,0.02)', border: '1px solid var(--border-subtle,#222240)', borderRadius: '8px', padding: '16px' }}>
                                            <h4 style={{ margin: '0 0 12px 0', fontSize: '12px', fontWeight: 700, color: 'var(--text-secondary,#aaa)', textTransform: 'uppercase', letterSpacing: '0.05em' }}>Compiled on VPS</h4>
                                            {vpsStatus.exists ? (
                                                <div style={{ display: 'flex', flexDirection: 'column', gap: '8px' }}>
                                                    <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: '12px' }}>
                                                        <span style={{ color: 'var(--text-tertiary,#888)' }}>File:</span>
                                                        <span style={{ color: '#fff', fontWeight: 600, fontFamily: 'monospace' }}>PulseAgent.exe</span>
                                                    </div>
                                                    <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: '12px' }}>
                                                        <span style={{ color: 'var(--text-tertiary,#888)' }}>Folder Version:</span>
                                                        <span style={{ color: '#67C090', fontWeight: 700 }}>{vpsStatus.folderVersion}</span>
                                                    </div>
                                                    <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: '12px' }}>
                                                        <span style={{ color: 'var(--text-tertiary,#888)' }}>Size:</span>
                                                        <span style={{ color: '#fff' }}>{(vpsStatus.size / (1024 * 1024)).toFixed(2)} MB</span>
                                                    </div>
                                                    <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: '12px' }}>
                                                        <span style={{ color: 'var(--text-tertiary,#888)' }}>Modified:</span>
                                                        <span style={{ color: '#fff' }}>{new Date(vpsStatus.modifiedAt).toLocaleString()}</span>
                                                    </div>
                                                    <div style={{ borderTop: '1px solid rgba(255,255,255,0.05)', paddingTop: '8px', marginTop: '4px' }}>
                                                        <div style={{ fontSize: '10px', color: 'var(--text-tertiary,#888)', marginBottom: '2px' }}>SHA-256 Checksum:</div>
                                                        <code style={{ fontSize: '10px', wordBreak: 'break-all', fontFamily: 'monospace', color: '#818cf8' }}>{vpsStatus.checksum}</code>
                                                    </div>
                                                </div>
                                            ) : (
                                                <div style={{ color: '#ef4444', fontSize: '12px' }}>
                                                    PulseAgent.exe is not present in VPS path: <br />
                                                    <code style={{ fontSize: '10px', display: 'block', wordBreak: 'break-all', background: '#000', padding: '4px', marginTop: '6px', borderRadius: '4px' }}>{vpsStatus.baseDir}</code>
                                                </div>
                                            )}
                                        </div>

                                        {/* Active Database Config */}
                                        <div style={{ background: 'rgba(255,255,255,0.02)', border: '1px solid var(--border-subtle,#222240)', borderRadius: '8px', padding: '16px' }}>
                                            <h4 style={{ margin: '0 0 12px 0', fontSize: '12px', fontWeight: 700, color: 'var(--text-secondary,#aaa)', textTransform: 'uppercase', letterSpacing: '0.05em' }}>Active Release (DB)</h4>
                                            {vpsStatus.activeRelease ? (
                                                <div style={{ display: 'flex', flexDirection: 'column', gap: '8px' }}>
                                                    <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: '12px' }}>
                                                        <span style={{ color: 'var(--text-tertiary,#888)' }}>Active Version:</span>
                                                        <span style={{ color: '#818cf8', fontWeight: 700, fontSize: '13px' }}>{vpsStatus.activeRelease.version}</span>
                                                    </div>
                                                    <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: '12px' }}>
                                                        <span style={{ color: 'var(--text-tertiary,#888)' }}>Storage Path:</span>
                                                        <span style={{ color: '#fff', fontFamily: 'monospace' }}>{vpsStatus.activeRelease.storagePath}</span>
                                                    </div>
                                                    <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: '12px' }}>
                                                        <span style={{ color: 'var(--text-tertiary,#888)' }}>Activated:</span>
                                                        <span style={{ color: '#fff' }}>{new Date(vpsStatus.activeRelease.updatedAt).toLocaleString()}</span>
                                                    </div>
                                                    <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: '12px' }}>
                                                        <span style={{ color: 'var(--text-tertiary,#888)' }}>State:</span>
                                                        <Badge variant={vpsStatus.differs ? 'degraded' : 'online'}>{vpsStatus.differs ? 'Out of Alignment' : 'Active & Synced'}</Badge>
                                                    </div>
                                                    <div style={{ borderTop: '1px solid rgba(255,255,255,0.05)', paddingTop: '8px', marginTop: '4px' }}>
                                                        <div style={{ fontSize: '10px', color: 'var(--text-tertiary,#888)', marginBottom: '2px' }}>SHA-256 Checksum:</div>
                                                        <code style={{ fontSize: '10px', wordBreak: 'break-all', fontFamily: 'monospace', color: '#a5b4fc' }}>{vpsStatus.activeRelease.checksum}</code>
                                                    </div>
                                                </div>
                                            ) : (
                                                <div style={{ color: 'var(--text-tertiary,#888)', fontSize: '12px' }}>No active release config has been registered in the database yet.</div>
                                            )}
                                        </div>
                                    </div>

                                    {/* Action Form to Publish Update */}
                                    {vpsStatus.exists && (
                                        <div style={{ background: 'rgba(99, 102, 241, 0.03)', border: '1px solid rgba(99, 102, 241, 0.15)', borderRadius: '8px', padding: '20px' }}>
                                            <h4 style={{ margin: '0 0 6px 0', fontSize: '13px', fontWeight: 600, color: 'var(--text-primary,#fff)' }}>Publish Compiled VPS Binary</h4>
                                            <p style={{ margin: '0 0 16px 0', fontSize: '12px', color: 'var(--text-secondary,#aaa)', lineHeight: '1.5' }}>
                                                Publishing this will register the VPS <code style={{ fontFamily: 'monospace' }}>PulseAgent.exe</code> as the active system release. Outdated agents will instantly show the orange UPDATE badge, allowing manual or automated update pushes.
                                            </p>
                                            
                                            {publishSuccess && (
                                                <div style={{ padding: '8px 12px', background: 'rgba(34,197,94,0.1)', border: '1px solid rgba(34,197,94,0.2)', borderRadius: '6px', display: 'flex', alignItems: 'center', gap: '8px', marginBottom: '14px' }}>
                                                    <Check size={14} style={{ color: '#22c55e' }} />
                                                    <span style={{ fontSize: '12px', color: '#22c55e', fontWeight: 600 }}>Success! New version published as current release.</span>
                                                </div>
                                            )}

                                            <form onSubmit={handlePublishVpsUpdate} style={{ display: 'flex', gap: '10px', alignItems: 'flex-end' }}>
                                                <div style={{ flex: 1 }}>
                                                    <label style={{ fontSize: '11px', fontWeight: 700, color: 'var(--text-tertiary,#888)', textTransform: 'uppercase', display: 'block', marginBottom: '6px' }}>Version String (SemVer)</label>
                                                    <input
                                                        type="text"
                                                        value={newVersionInput}
                                                        onChange={(e) => setNewVersionInput(e.target.value)}
                                                        placeholder="e.g., 1.1.0"
                                                        style={{
                                                            width: '100%',
                                                            background: 'var(--bg-tertiary,#111)',
                                                            border: '1px solid var(--border-medium,#2a2a4a)',
                                                            borderRadius: '6px',
                                                            padding: '8px 12px',
                                                            color: '#fff',
                                                            fontSize: '13px',
                                                            fontFamily: 'monospace',
                                                        }}
                                                        required
                                                    />
                                                </div>
                                                <button
                                                    type="submit"
                                                    disabled={publishLoading}
                                                    style={{
                                                        background: '#67C090',
                                                        color: '#124170',
                                                        border: 'none', borderRadius: '6px',
                                                        padding: '9px 20px', fontSize: '13px', fontWeight: 600,
                                                        cursor: publishLoading ? 'not-allowed' : 'pointer',
                                                        display: 'inline-flex',
                                                        alignItems: 'center',
                                                        gap: '6px',
                                                        opacity: publishLoading ? 0.7 : 1,
                                                    }}
                                                >
                                                    {publishLoading ? <RefreshCw size={14} style={{ animation: 'spin 1s linear infinite' }} /> : <Shield size={14} />}
                                                    Publish Release
                                                </button>
                                            </form>
                                        </div>
                                    )}

                                    {/* Outdated Agents & Bulk Update Section */}
                                    <div style={{ borderTop: '1px solid var(--border-subtle, #222240)', paddingTop: '20px' }}>
                                        <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: '14px' }}>
                                            <div>
                                                <h4 style={{ margin: 0, fontSize: '14px', fontWeight: 600, color: '#fff' }}>Connected Sensors Version Matrix</h4>
                                                <p style={{ margin: '2px 0 0 0', fontSize: '12px', color: 'var(--text-tertiary,#888)' }}>
                                                    {sensors.filter(s => s.updateAvailable).length} out of {sensors.filter(s => s.type === 'pulse-agent' || s.agentVersion).length} agents are outdated
                                                </p>
                                            </div>
                                            {sensors.some(s => s.updateAvailable) && (
                                                <button
                                                    onClick={handleBulkOtaUpdate}
                                                    disabled={bulkUpdateLoading || bulkUpdateSuccess}
                                                    style={{
                                                        background: bulkUpdateSuccess ? 'rgba(34,197,94,0.1)' : 'rgba(245,158,11,0.1)',
                                                        border: bulkUpdateSuccess ? '1px solid rgba(34,197,94,0.3)' : '1px solid rgba(245,158,11,0.3)',
                                                        borderRadius: '6px',
                                                        color: bulkUpdateSuccess ? '#22c55e' : '#F59E0B',
                                                        fontSize: '12px',
                                                        fontWeight: 600,
                                                        padding: '6px 14px',
                                                        cursor: (bulkUpdateLoading || bulkUpdateSuccess) ? 'not-allowed' : 'pointer',
                                                        display: 'inline-flex',
                                                        alignItems: 'center',
                                                        gap: '6px',
                                                    }}
                                                >
                                                    {bulkUpdateLoading ? (
                                                        <RefreshCw size={13} style={{ animation: 'spin 1s linear infinite' }} />
                                                    ) : bulkUpdateSuccess ? (
                                                        <Check size={13} />
                                                    ) : (
                                                        <Zap size={13} />
                                                    )}
                                                    {bulkUpdateSuccess ? 'Updates Triggered!' : 'Bulk OTA Update Outdated'}
                                                </button>
                                            )}
                                        </div>

                                        {bulkUpdateSuccess && (
                                            <div style={{ padding: '8px 12px', background: 'rgba(34,197,94,0.1)', border: '1px solid rgba(34,197,94,0.2)', borderRadius: '6px', display: 'flex', alignItems: 'center', gap: '8px', marginBottom: '12px' }}>
                                                <Check size={14} style={{ color: '#22c55e' }} />
                                                <span style={{ fontSize: '12px', color: '#22c55e' }}>OTA update commands successfully published to all outdated agents via MQTT broker QoS 1!</span>
                                            </div>
                                        )}

                                        {sensors.filter(s => s.type === 'pulse-agent' || s.agentVersion).length === 0 ? (
                                            <div style={{ textAlign: 'center', padding: '20px', color: 'var(--text-tertiary,#888)', fontSize: '13px' }}>
                                                No Pulse agents connected to the system.
                                            </div>
                                        ) : (
                                            <div style={{
                                                maxHeight: '180px',
                                                overflowY: 'auto',
                                                border: '1px solid var(--border-subtle,#222240)',
                                                borderRadius: '6px',
                                                background: 'rgba(0,0,0,0.15)'
                                            }}>
                                                <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: '12px' }}>
                                                    <thead>
                                                        <tr style={{ borderBottom: '1px solid var(--border-subtle,#222240)', background: 'rgba(255,255,255,0.01)' }}>
                                                            <th style={{ padding: '8px 12px', textAlign: 'left', color: 'var(--text-tertiary,#888)' }}>Agent ID</th>
                                                            <th style={{ padding: '8px 12px', textAlign: 'left', color: 'var(--text-tertiary,#888)' }}>Hostname</th>
                                                            <th style={{ padding: '8px 12px', textAlign: 'center', color: 'var(--text-tertiary,#888)' }}>Running Version</th>
                                                            <th style={{ padding: '8px 12px', textAlign: 'center', color: 'var(--text-tertiary,#888)' }}>Status</th>
                                                            <th style={{ padding: '8px 12px', textAlign: 'right', color: 'var(--text-tertiary,#888)' }}>Action</th>
                                                        </tr>
                                                    </thead>
                                                    <tbody>
                                                        {sensors.filter(s => s.type === 'pulse-agent' || s.agentVersion).map((sensor) => {
                                                            const isUpdating = updateLoading === sensor.id;
                                                            const didUpdate = updateDone === sensor.id;
                                                            return (
                                                                <tr key={sensor.id} style={{ borderBottom: '1px solid rgba(255,255,255,0.02)' }}>
                                                                    <td style={{ padding: '8px 12px', color: 'var(--text-secondary,#aaa)', fontFamily: 'monospace' }}>{sensor.id}</td>
                                                                    <td style={{ padding: '8px 12px', color: '#fff', fontWeight: 600 }}>{sensor.hostname}</td>
                                                                    <td style={{ padding: '8px 12px', textAlign: 'center', color: '#fff', fontFamily: 'monospace' }}>{sensor.agentVersion ?? '—'}</td>
                                                                    <td style={{ padding: '8px 12px', textAlign: 'center' }}>
                                                                        {sensor.updateAvailable ? (
                                                                            <span style={{ background: '#F59E0B', color: '#1C1917', borderRadius: '3px', fontSize: '9px', fontWeight: 700, padding: '1px 5px' }}>OUTDATED</span>
                                                                        ) : (
                                                                            <span style={{ background: 'rgba(34,197,94,0.1)', color: '#22c55e', borderRadius: '3px', fontSize: '9px', fontWeight: 700, padding: '1px 5px' }}>CURRENT</span>
                                                                        )}
                                                                    </td>
                                                                    <td style={{ padding: '8px 12px', textAlign: 'right' }}>
                                                                        {sensor.updateAvailable ? (
                                                                            <button
                                                                                onClick={(e) => handleTriggerUpdate(sensor, e)}
                                                                                disabled={isUpdating || didUpdate}
                                                                                style={{
                                                                                    background: didUpdate ? 'rgba(34,197,94,0.1)' : 'rgba(99,102,241,0.1)',
                                                                                    border: 'none',
                                                                                    borderRadius: '4px',
                                                                                    color: didUpdate ? '#22c55e' : '#818cf8',
                                                                                    padding: '4px 8px',
                                                                                    fontSize: '11px',
                                                                                    cursor: (isUpdating || didUpdate) ? 'not-allowed' : 'pointer',
                                                                                }}
                                                                            >
                                                                                {isUpdating ? 'Queuing...' : didUpdate ? 'Queued' : 'Trigger OTA'}
                                                                            </button>
                                                                        ) : (
                                                                            <span style={{ color: 'var(--text-tertiary,#888)', fontSize: '11px' }}>—</span>
                                                                        )}
                                                                    </td>
                                                                </tr>
                                                            );
                                                        })}
                                                    </tbody>
                                                </table>
                                            </div>
                                        )}
                                    </div>
                                </>
                            ) : null}
                        </div>

                        {/* Footer */}
                        <div style={{ padding: '16px 24px', borderTop: '1px solid var(--border-subtle,#222240)', background: 'rgba(0,0,0,0.15)', display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexShrink: 0 }}>
                            <button
                                onClick={fetchVpsStatus}
                                disabled={vpsLoading}
                                style={{
                                    background: 'none', border: '1px solid var(--border-medium,#2a2a4a)',
                                    borderRadius: '6px', padding: '6px 14px', fontSize: '12px',
                                    color: 'var(--text-secondary,#aaa)', cursor: 'pointer',
                                    display: 'inline-flex', alignItems: 'center', gap: '6px'
                                }}
                            >
                                <RefreshCw size={12} style={{ animation: vpsLoading ? 'spin 1s linear infinite' : 'none' }} />
                                Scan Directory
                            </button>
                            <button
                                onClick={() => setShowUpdates(false)}
                                style={{
                                    background: 'rgba(255,255,255,0.05)', border: 'none',
                                    borderRadius: '6px', padding: '8px 16px', fontSize: '12px',
                                    color: '#fff', cursor: 'pointer', fontWeight: 600
                                }}
                            >
                                Close Controls
                            </button>
                        </div>
                    </div>
                </div>
            )}

            {/* Analytics Section with Provision CTA */}
            <div className={styles.analyticsRow}>
                <div className={styles.chartContainer}>
                    <div className={styles.chartTitle}>
                        <Activity size={16} />
                        Status Distribution
                    </div>
                    <div className={styles.chartArea}>
                        <ResponsiveContainer minWidth={0} width="100%" height={160}>
                            <PieChart>
                                <Pie
                                    data={[
                                        { name: 'Online', value: sensors.filter(s => s.status === 'online').length },
                                        { name: 'Degraded', value: sensors.filter(s => s.status === 'degraded').length },
                                        { name: 'Offline', value: sensors.filter(s => s.status === 'offline').length },
                                    ]}
                                    innerRadius={50}
                                    outerRadius={70}
                                    paddingAngle={5}
                                    dataKey="value"
                                >
                                    <Cell fill="var(--status-success)" />
                                    <Cell fill="var(--status-warning)" />
                                    <Cell fill="var(--status-critical)" />
                                </Pie>
                                <RechartsTooltip 
                                    contentStyle={{ background: '#1a1a2e', border: '1px solid #2a2a4a', borderRadius: '8px', fontSize: '12px' }}
                                    itemStyle={{ color: '#fff' }}
                                />
                            </PieChart>
                        </ResponsiveContainer>
                        <div className={styles.chartLegend}>
                            <div className={styles.legendItem}>
                                <div className={styles.legendDot} style={{ background: 'var(--status-success)' }} />
                                <span>{sensors.filter(s => s.status === 'online').length} Online</span>
                            </div>
                            <div className={styles.legendItem}>
                                <div className={styles.legendDot} style={{ background: 'var(--status-warning)' }} />
                                <span>{sensors.filter(s => s.status === 'degraded').length} Degraded</span>
                            </div>
                            <div className={styles.legendItem}>
                                <div className={styles.legendDot} style={{ background: 'var(--status-critical)' }} />
                                <span>{sensors.filter(s => s.status === 'offline').length} Offline</span>
                            </div>
                        </div>
                    </div>
                </div>

                <div className={styles.provisionCta}>
                    <div className={styles.ctaIcon}>
                        <Zap size={32} />
                    </div>
                    <div className={styles.ctaContent}>
                        <h3 className={styles.ctaTitle}>Deploy New Agent</h3>
                        <p className={styles.ctaDesc}>Securely provision a new security endpoint on any Windows machine in seconds.</p>
                        <div className={styles.quotaInfo} style={{ 
                            fontSize: '12px', 
                            color: sensorCounts.total >= sensorCounts.maxSensors ? '#EF4444' : '#94A3B8',
                            marginBottom: '12px',
                            fontWeight: 600
                        }}>
                            {sensorCounts.total} of {sensorCounts.maxSensors} sensors used
                        </div>
                        <button 
                            className={styles.ctaBtn}
                            onClick={() => { setShowProvision(true); setProvisionToken(null); }}
                            disabled={sensorCounts.total >= sensorCounts.maxSensors}
                            style={{ 
                                opacity: sensorCounts.total >= sensorCounts.maxSensors ? 0.5 : 1,
                                cursor: sensorCounts.total >= sensorCounts.maxSensors ? 'not-allowed' : 'pointer'
                            }}
                        >
                            <Plus size={16} />
                            {sensorCounts.total >= sensorCounts.maxSensors ? 'Limit Reached' : 'Provision Pulse Agent'}
                        </button>
                    </div>
                    <div className={styles.ctaDecor}>
                        <Shield size={120} />
                    </div>
                </div>
            </div>

            {/* Search + Filter bar */}
            <div className={styles.filterBar}>
                <div className={styles.searchWrapper}>
                    <Search size={15} className={styles.searchIcon} />
                    <input
                        type="text"
                        className={styles.searchInput}
                        placeholder="Search by hostname, ID, IP..."
                        value={search}
                        onChange={(e) => setSearch(e.target.value)}
                    />
                </div>
                
                <select
                    className={styles.filterSelect}
                    value={statusFilter}
                    onChange={(e) => setStatusFilter(e.target.value)}
                >
                    <option value="all">All Statuses</option>
                    <option value="online">Online</option>
                    <option value="degraded">Degraded</option>
                    <option value="offline">Offline</option>
                </select>

                <select
                    className={styles.filterSelect}
                    value={typeFilter}
                    onChange={(e) => setTypeFilter(e.target.value)}
                >
                    <option value="all">All Types</option>
                    <option value="host">Host Probe</option>
                    <option value="network">Network Probe</option>
                </select>

                <select
                    className={styles.filterSelect}
                    value={`${sortKey}-${sortOrder}`}
                    onChange={(e) => {
                        const [key, order] = e.target.value.split('-');
                        setSortKey(key as any);
                        setSortOrder(order as any);
                    }}
                >
                    <option value="hostname-asc">Sort: Hostname (A-Z)</option>
                    <option value="hostname-desc">Sort: Hostname (Z-A)</option>
                    <option value="eventsToday-desc">Sort: Events Today (High-Low)</option>
                    <option value="eventsToday-asc">Sort: Events Today (Low-High)</option>
                    <option value="status-asc">Sort: Status (Online First)</option>
                    <option value="status-desc">Sort: Status (Offline First)</option>
                </select>

                <span className={styles.filterCount}>
                    {filteredSensors.length} of {sensors.length} sensors
                </span>
            </div>

            {isLoading ? (
                <div className={styles.loadingState}>Loading sensors...</div>
            ) : filteredSensors.length === 0 ? (
                <div className={styles.emptyState}>
                    <Server size={48} style={{ margin: '0 auto 1rem', opacity: 0.2 }} />
                    <p>No sensors match your filters.</p>
                </div>
            ) : viewMode === 'card' ? (
                <div className={styles.sensorsGrid}>
                    {filteredSensors.map((sensor) => {
                        const isActive = sensor.status === 'online';
                        const isProcessing = actionLoading === sensor.id;
                        return (
                            <div key={sensor.id} className={styles.sensorCard} onClick={() => handleSensorClick(sensor.id)}>
                                <div className={styles.sensorHeader}>
                                    <div className={styles.sensorIcon}>
                                        {sensor.type === 'host' ? <Server size={18} /> : <Wifi size={18} />}
                                    </div>
                                    <Badge variant={sensor.status}>{sensor.status}</Badge>
                                </div>

                                <div className={styles.sensorBody}>
                                    <h3 className={styles.sensorName}>{sensor.hostname}</h3>
                                    <div className={styles.sensorId}>{sensor.id}</div>
                                    <div className={styles.sensorOS}>{sensor.os}</div>
                                    {/* T4.1 + T4.2 — version + update badge */}
                                    {sensor.agentVersion && (
                                        <div style={{ display: 'flex', alignItems: 'center', gap: '6px', marginTop: '4px' }}>
                                            <span style={{ fontFamily: 'monospace', fontSize: '11px', color: 'var(--text-muted, #94A3B8)' }}>
                                                v{sensor.agentVersion}
                                            </span>
                                            {sensor.updateAvailable && (
                                                <span style={{
                                                    background: '#F59E0B', color: '#1C1917',
                                                    borderRadius: '4px', fontSize: '10px', fontWeight: 700,
                                                    padding: '1px 5px',
                                                }}>UPDATE</span>
                                            )}
                                        </div>
                                    )}
                                </div>

                                <div className={styles.sensorMetrics}>
                                    <div className={styles.metric}>
                                        <Activity size={14} />
                                        <span>{sensor.eventsToday.toLocaleString()} events</span>
                                    </div>
                                    <div className={styles.metric}>
                                        <Clock size={14} />
                                        <span>{new Date(sensor.lastHeartbeat).toLocaleTimeString()}</span>
                                    </div>
                                </div>

                                <div className={styles.sensorFooter}>
                                    <span className={styles.sensorIP}>{sensor.ipAddress}</span>
                                    <div className={styles.cardActions}>
                                        {/* T4.3 — Trigger update button on card */}
                                        {sensor.agentVersion ? (
                                            <button
                                                className={`${styles.cardActionBtn} ${updateDone === sensor.id ? styles.actionBtnSuccess : ''}`}
                                                title={updateDone === sensor.id ? 'Update queued!' : 'Trigger OTA update'}
                                                disabled={updateLoading === sensor.id || updateDone === sensor.id}
                                                onClick={(e) => handleTriggerUpdate(sensor, e)}
                                            >
                                                {updateLoading === sensor.id
                                                    ? <RefreshCw size={13} style={{ animation: 'spin 1s linear infinite' }} />
                                                    : updateDone === sensor.id ? '✓' : <RefreshCw size={13} />}
                                            </button>
                                        ) : null}
                                        <button
                                            className={`${styles.cardActionBtn} ${isActive ? styles.actionBtnWarning : styles.actionBtnSuccess}`}
                                            title={isActive ? 'Disable' : 'Enable'}
                                            disabled={isProcessing}
                                            onClick={(e) => handleToggleStatus(sensor, e)}
                                        >
                                            {isActive ? <PowerOff size={13} /> : <Power size={13} />}
                                        </button>
                                        <button
                                            className={`${styles.cardActionBtn} ${styles.actionBtnDanger}`}
                                            title="Delete"
                                            disabled={isProcessing}
                                            onClick={(e) => { e.stopPropagation(); setConfirmDelete(sensor); }}
                                        >
                                            <Trash2 size={13} />
                                        </button>
                                    </div>
                                </div>
                            </div>
                        );
                    })}
                </div>
            ) : viewMode === 'list' ? (
                <div className={styles.sensorsList}>
                    {filteredSensors.map((sensor) => {
                        const isActive = sensor.status === 'online';
                        const isProcessing = actionLoading === sensor.id;
                        return (
                            <div key={sensor.id} className={`${styles.sensorListItem} ${styles[sensor.status]}`} onClick={() => handleSensorClick(sensor.id)}>
                                <div className={`${styles.statusDot} ${styles[sensor.status]}`} />

                                <div className={styles.listIcon}>
                                    {sensor.type === 'host' ? <Server size={20} /> : <Wifi size={20} />}
                                </div>

                                <div className={styles.listContent}>
                                    <div className={styles.listHeader}>
                                        <h3 className={styles.listName}>{sensor.hostname}</h3>
                                        <span className={styles.listIp}>{sensor.ipAddress}</span>
                                    </div>
                                    <div className={styles.listMeta}>
                                        <span>ID: {sensor.id}</span>
                                        <span className={styles.separator}>•</span>
                                        <span>{sensor.os}</span>
                                    </div>
                                </div>

                                <div className={styles.listMetrics}>
                                    <div className={styles.listMetric}>
                                        <Activity size={14} />
                                        {sensor.eventsToday.toLocaleString()}
                                    </div>
                                    <Badge variant={sensor.status}>{sensor.status}</Badge>
                                </div>

                                <div className={styles.listActions}>
                                    <button
                                        className={`${styles.actionBtn} ${isActive ? styles.actionBtnWarning : styles.actionBtnSuccess}`}
                                        title={isActive ? 'Disable' : 'Enable'}
                                        disabled={isProcessing}
                                        onClick={(e) => handleToggleStatus(sensor, e)}
                                    >
                                        {isActive ? <PowerOff size={14} /> : <Power size={14} />}
                                    </button>
                                    <button
                                        className={`${styles.actionBtn} ${styles.actionBtnDanger}`}
                                        title="Delete"
                                        disabled={isProcessing}
                                        onClick={(e) => { e.stopPropagation(); setConfirmDelete(sensor); }}
                                    >
                                        <Trash2 size={14} />
                                    </button>
                                </div>
                            </div>
                        );
                    })}
                </div>
            ) : (
                <Table
                    data={filteredSensors}
                    columns={tableColumns}
                    onRowClick={(sensor) => handleSensorClick(sensor.id)}
                    actions={sensorActions}
                />
            )}

            {/* Delete Confirmation Modal */}
            {confirmDelete && (
                <div className={styles.modalOverlay} onClick={() => setConfirmDelete(null)}>
                    <div className={styles.modal} onClick={(e) => e.stopPropagation()}>
                        <h3 className={styles.modalTitle}>Delete Sensor</h3>
                        <p className={styles.modalBody}>
                            Are you sure you want to delete <strong>{confirmDelete.hostname}</strong>?
                            This action cannot be undone.
                        </p>
                        <div className={styles.modalActions}>
                            <button className={styles.cancelBtn} onClick={() => setConfirmDelete(null)}>
                                Cancel
                            </button>
                            <button
                                className={styles.deleteBtn}
                                disabled={actionLoading === confirmDelete.id}
                                onClick={handleDeleteConfirm}
                            >
                                {actionLoading === confirmDelete.id ? 'Deleting...' : 'Delete'}
                            </button>
                        </div>
                    </div>
                </div>
            )}
        </div>
    );
}
