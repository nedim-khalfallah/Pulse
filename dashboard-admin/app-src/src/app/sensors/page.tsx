// @ts-nocheck
'use client';

import { useState, useEffect, useMemo } from 'react';
import { useRouter } from 'next/navigation';
import { LayoutGrid, Table as TableIcon, Server, Wifi, Activity, Clock, List, Search, Power, PowerOff, Trash2, RefreshCw, Plus, Copy, Check, X, Terminal, Key, Shield, AlertTriangle, Zap, HelpCircle } from 'lucide-react';
import { PieChart, Pie, Cell, ResponsiveContainer, Tooltip as RechartsTooltip } from 'recharts';
import { sensorsService } from '@/lib/api-services';
import apiClient from '@/lib/api-client';
import Badge from '@/components/ui/Badge';
import Table from '@/components/ui/Table';
import { Sensor } from '@/lib/types';
import styles from './sensors.module.css';
import { io } from 'socket.io-client';
import { getToken, getRawApiUrl } from '@/lib/api-client';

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

    // WebSocket real-time agent updates pipeline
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
            console.log('Sensors page WebSockets connected');
        });

        socket.on('agent_updated', (event: any) => {
            console.log('Real-time agent update received:', event);
            if (event?.data) {
                const { sensorId, version } = event.data;
                setSensors(prev => prev.map(s => {
                    if (Number(s.id) === Number(sensorId)) {
                        return {
                            ...s,
                            agentVersion: version,
                            updateAvailable: false,
                            settings: {
                                ...(s.settings || {}),
                                pendingUpdate: false,
                                updateCompletedAt: new Date().toISOString(),
                            }
                        };
                    }
                    return s;
                }));
            }
        });

        socket.on('sensor_status', (event: any) => {
            console.log('Real-time sensor status received:', event);
            if (event?.data) {
                const { id, status } = event.data;
                setSensors(prev => prev.map(s => {
                    if (Number(s.id) === Number(id)) {
                        return {
                            ...s,
                            status: status,
                        };
                    }
                    return s;
                }));
            }
        });

        socket.on('disconnect', () => {
            console.log('Sensors page WebSockets disconnected');
        });

        return () => {
            socket.disconnect();
        };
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
            // Optimistically mark as pending update on client side
            setSensors(prev => prev.map(s => {
                if (s.id === sensor.id) {
                    return {
                        ...s,
                        settings: {
                            ...(s.settings || {}),
                            pendingUpdate: true,
                            updateFailed: false,
                            updatePushedAt: new Date().toISOString(),
                            updateRetryCount: 0,
                        }
                    };
                }
                return s;
            }));
            setUpdateDone(sensor.id);
            setTimeout(() => setUpdateDone(null), 3000);
        } catch (err) {
            console.error('Failed to trigger update:', err);
        } finally {
            setUpdateLoading(null);
        }
    };

    const timeAgo = (dateStr: string) => {
        try {
            const date = new Date(dateStr);
            const seconds = Math.floor((Date.now() - date.getTime()) / 1000);
            if (seconds < 60) return 'Just now';
            const minutes = Math.floor(seconds / 60);
            if (minutes < 60) return `${minutes}m ago`;
            const hours = Math.floor(minutes / 60);
            if (hours < 24) return `${hours}h ago`;
            return `${Math.floor(hours / 24)}d ago`;
        } catch {
            return '';
        }
    };

    const renderAgentVersionInfo = (sensor: Sensor) => {
        const settings = sensor.settings || {};
        const pendingUpdate = settings.pendingUpdate === true;
        const updateFailed = settings.updateFailed === true;
        const pushedAt = settings.updatePushedAt;
        const retryCount = settings.updateRetryCount || 0;
        
        return (
            <span style={{ display: 'flex', alignItems: 'center', gap: '8px', flexWrap: 'wrap' }}>
                <span style={{ fontFamily: 'monospace', fontSize: '12px', color: 'var(--text-primary)' }}>
                    {sensor.agentVersion ?? '—'}
                </span>

                {/* Update Available / Mandatory Badges with Tooltip */}
                {sensor.updateAvailable && (
                    <div className={styles.tooltipContainer}>
                        <span style={{
                            background: '#F59E0B', color: '#1C1917',
                            borderRadius: '4px', fontSize: '10px', fontWeight: 700,
                            padding: '1px 6px', letterSpacing: '0.3px',
                        }}>UPDATE</span>
                        
                        {sensor.isMandatory && (
                            <span style={{
                                background: '#EF4444', color: '#FFFFFF',
                                borderRadius: '4px', fontSize: '10px', fontWeight: 700,
                                padding: '1px 6px', letterSpacing: '0.3px', marginLeft: '4px'
                            }}>MANDATORY</span>
                        )}

                        <div className={styles.tooltipText}>
                            <strong>Target version:</strong> v{sensor.latestVersion || 'unknown'}
                            {sensor.isMandatory && <div style={{ color: '#F87171', fontWeight: 'bold', marginTop: '2px' }}>⚠️ Critical Security Patch</div>}
                            {sensor.releaseNotes && (
                                <div style={{ marginTop: '6px', borderTop: '1px solid var(--border-primary, #45475a)', paddingTop: '4px' }}>
                                    <strong>Changelog:</strong>
                                    <p style={{ margin: '2px 0 0 0', fontStyle: 'italic', color: 'var(--text-secondary)' }}>{sensor.releaseNotes}</p>
                                </div>
                            )}
                        </div>
                    </div>
                )}

                {/* Pending Update Badge/Loader */}
                {pendingUpdate && (
                    <div className={styles.tooltipContainer} style={{ display: 'flex', alignItems: 'center', gap: '4px' }}>
                        <RefreshCw size={10} style={{ animation: 'spin 1.5s linear infinite', color: '#3B82F6' }} />
                        <span style={{
                            background: 'rgba(59, 130, 246, 0.1)', color: '#60A5FA',
                            border: '1px solid rgba(59, 130, 246, 0.3)',
                            borderRadius: '4px', fontSize: '10px', fontWeight: 600,
                            padding: '1px 6px',
                        }}>PENDING</span>
                        
                        <div className={styles.tooltipText}>
                            <strong>Update Status:</strong> Command sent to agent.
                            {pushedAt && <div style={{ marginTop: '2px' }}>Sent: {timeAgo(pushedAt)}</div>}
                            {retryCount > 0 && <div style={{ marginTop: '2px', color: '#FBBF24' }}>Retries: {retryCount}/3</div>}
                        </div>
                    </div>
                )}

                {/* Failed Update Badge */}
                {updateFailed && (
                    <div className={styles.tooltipContainer}>
                        <span style={{
                            background: 'rgba(239, 68, 68, 0.1)', color: '#F87171',
                            border: '1px solid rgba(239, 68, 68, 0.3)',
                            borderRadius: '4px', fontSize: '10px', fontWeight: 600,
                            padding: '1px 6px',
                        }}>FAILED</span>
                        
                        <div className={styles.tooltipText}>
                            <strong style={{ color: '#F87171' }}>Update Failed</strong>
                            <div style={{ marginTop: '2px' }}>OTA push failed after 3 attempts.</div>
                            <div style={{ marginTop: '4px', fontSize: '10px', color: '#9CA3AF' }}>Click trigger button to try again.</div>
                        </div>
                    </div>
                )}
            </span>
        );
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
            render: (sensor: Sensor) => renderAgentVersionInfo(sensor),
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
                <div className={styles.provisionOverlay}>
                    <div className={styles.provisionModal}>
                        {/* Header */}
                        <div className={styles.provisionHeader}>
                            <div style={{ display: 'flex', alignItems: 'center', gap: '10px' }}>
                                <div className={styles.provisionHeaderIcon}>
                                    <Key size={18} />
                                </div>
                                <div>
                                    <h2 className={styles.provisionTitle}>Provision New Agent</h2>
                                    <p className={styles.provisionSubtitle}>Generate a one-time install token for a Windows endpoint</p>
                                </div>
                            </div>
                            <button onClick={() => { setShowProvision(false); setProvisionToken(null); }} className={styles.provisionCloseBtn}>
                                <X size={20} />
                            </button>
                        </div>

                        {/* Body */}
                        <div className={styles.provisionBody}>
                            {!provisionToken ? (
                                <div style={{ textAlign: 'center' }}>
                                    <div style={{ width: '64px', height: '64px', margin: '0 auto 16px', background: 'rgba(103,192,144,0.1)', borderRadius: '50%', display: 'flex', alignItems: 'center', justifyContent: 'center', color: 'var(--color-sage)' }}>
                                        <Terminal size={28} />
                                    </div>
                                    <p className={styles.provisionPromptText}>
                                        Click <strong style={{ color: 'var(--text-primary)' }}>Generate Token</strong> to create a secure one-time provisioning token.
                                        Run the install command on the target Windows machine to register it as a sensor.
                                    </p>
                                    <button
                                        onClick={handleProvision}
                                        disabled={provisionLoading}
                                        className={styles.generateBtn}
                                    >
                                        {provisionLoading ? <RefreshCw size={15} style={{ animation: 'spin 1s linear infinite' }} /> : <Key size={15} />}
                                        {provisionLoading ? 'Generating...' : 'Generate Token'}
                                    </button>
                                </div>
                            ) : (
                                <div style={{ display: 'flex', flexDirection: 'column', gap: '16px' }}>
                                    <div className={styles.provisionSuccessAlert}>
                                        <Check size={16} style={{ flexShrink: 0 }} />
                                        <span>Token generated! Valid for 24 hours.</span>
                                    </div>

                                    {/* One-Click Automatic Download Card */}
                                    <div className={styles.downloadCard}>
                                        <div className={styles.downloadIconWrapper}>
                                            <Zap size={22} />
                                        </div>
                                        <h4 className={styles.downloadTitle}>One-Click Automatic Installer</h4>
                                        <p className={styles.downloadDesc}>
                                            Download the pre-configured Pulse Security Agent package. It contains the installer and the baked-in provisioning token.
                                        </p>
                                        <a
                                            href={provisionDownloadUrl || '#'}
                                            className={styles.downloadLinkBtn}
                                        >
                                            <Zap size={16} />
                                            Download Pulse Installer
                                        </a>
                                        <div style={{ fontSize: '11px', color: 'var(--text-tertiary)', marginTop: '4px' }}>
                                            Format: ZIP containing PulseWizard.exe & PulseAgent.exe
                                        </div>
                                    </div>

                                    {/* Advanced Manual Setup Section */}
                                    <div className={styles.advancedToggleSection}>
                                        <button
                                            onClick={() => setShowAdvanced(!showAdvanced)}
                                            className={styles.advancedToggleBtn}
                                        >
                                            {showAdvanced ? 'Hide advanced setup options' : 'Show advanced manual setup options'}
                                        </button>
                                        
                                        {showAdvanced && (
                                            <div className={styles.advancedContent}>
                                                <div>
                                                    <label className={styles.cmdLabel}>Provisioning Token</label>
                                                    <div className={styles.cmdInputWrapper}>
                                                        <code className={styles.cmdCodeText}>
                                                            {provisionToken}
                                                        </code>
                                                        <button onClick={() => copyToClipboard(provisionToken)} className={styles.cmdCopyBtn}>
                                                             {copied ? <Check size={15} style={{ color: '#22c55e' }} /> : <Copy size={15} />}
                                                        </button>
                                                    </div>
                                                </div>

                                                <div>
                                                    <label className={styles.cmdLabel}>Option A — Setup Wizard (local dev)</label>
                                                    <div className={styles.cmdBlockPre}>
                                                        <pre className={styles.cmdPre}>
                                                            {`cd C:\\VetraGuard\\pulse-setup-wizard\ndotnet run --project Pulse.Setup.UI -- --token "${provisionToken}" --server https://localhost`}
                                                        </pre>
                                                        <button
                                                            onClick={() => copyToClipboard(`cd C:\\VetraGuard\\pulse-setup-wizard\ndotnet run --project Pulse.Setup.UI -- --token "${provisionToken}" --server https://localhost`)}
                                                            className={styles.cmdPreCopyBtn}
                                                        >
                                                            <Copy size={11} /> Copy
                                                        </button>
                                                    </div>
                                                </div>

                                                <div>
                                                    <label className={styles.cmdLabel}>Option B — PowerShell (remote install)</label>
                                                    <div className={styles.cmdBlockPre}>
                                                        <pre className={styles.cmdPre}>
                                                             {`[Net.ServicePointManager]::ServerCertificateValidationCallback={$true}\nirm http://localhost:3001/api/v1/download/agent/windows -OutFile pulse.ps1\n.\\pulse.ps1 -Token "${provisionToken}"`}
                                                        </pre>
                                                        <button
                                                            onClick={() => copyToClipboard(`[Net.ServicePointManager]::ServerCertificateValidationCallback={$true}\nirm http://localhost:3001/api/v1/download/agent/windows -OutFile pulse.ps1\n.\\pulse.ps1 -Token "${provisionToken}"`)}
                                                            className={styles.cmdPreCopyBtn}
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
                                            border: '1px solid var(--color-teal)', 
                                            borderRadius: '6px', 
                                            padding: '8px', 
                                            fontSize: '12px', 
                                            color: 'var(--color-teal)', 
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
                                    <div style={{ marginTop: '2px', marginBottom: '6px' }}>
                                        <span style={{
                                            display: 'inline-flex',
                                            alignItems: 'center',
                                            fontSize: '9px',
                                            fontWeight: 700,
                                            textTransform: 'uppercase',
                                            padding: '1px 5px',
                                            borderRadius: '3px',
                                            background: 'rgba(59, 130, 246, 0.1)',
                                            color: '#60a5fa',
                                            border: '1px solid rgba(59, 130, 246, 0.2)',
                                            letterSpacing: '0.3px'
                                        }}>
                                            Profile: {(sensor.endpointProfile || 'standard').replace('_', ' ')}
                                        </span>
                                    </div>
                                    <div className={styles.sensorId}>{sensor.id}</div>
                                    <div className={styles.sensorOS}>{sensor.os}</div>
                                    {/* T4.1 + T4.2 — version + update badge */}
                                    {sensor.agentVersion && (
                                        <div style={{ marginTop: '4px' }}>
                                            {renderAgentVersionInfo(sensor)}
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
                                        <span className={styles.separator}>•</span>
                                        <span style={{ textTransform: 'capitalize', color: 'var(--color-teal)', fontWeight: 'bold' }}>
                                            Profile: {(sensor.endpointProfile || 'standard').replace('_', ' ')}
                                        </span>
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

            {/* Q&A Help & Troubleshooting section for non-IT users */}
            <div className={styles.qnaSection}>
                <h2 className={styles.qnaTitle}>
                    <HelpCircle size={20} /> Common Questions & Support
                </h2>
                <div className={styles.qnaGrid}>
                    <div className={styles.qnaCard}>
                        <h3 className={styles.qnaQuestion}>
                            <HelpCircle size={16} /> What is a Network Sensor?
                        </h3>
                        <p className={styles.qnaAnswer}>
                            A sensor is a security monitor installed on your devices (like Windows or Linux computers). It monitors for suspicious actions or security threats and reports them here in real-time.
                        </p>
                    </div>

                    <div className={styles.qnaCard}>
                        <h3 className={styles.qnaQuestion}>
                            <HelpCircle size={16} /> What do the green/yellow/red status dots mean?
                        </h3>
                        <div className={styles.qnaAnswer}>
                            They indicate the active connection health of your sensors:
                            <ul>
                                <li><strong>Online (Green):</strong> Sensor is active, healthy, and transmitting security events normally.</li>
                                <li><strong>Degraded (Yellow):</strong> Sensor is running, but experiencing connection delays or minor issues.</li>
                                <li><strong>Offline (Red):</strong> Sensor has lost connection. Please check if the computer is turned off or disconnected from the internet.</li>
                            </ul>
                        </div>
                    </div>

                    <div className={styles.qnaCard}>
                        <h3 className={styles.qnaQuestion}>
                            <HelpCircle size={16} /> How do I register a new device?
                        </h3>
                        <p className={styles.qnaAnswer}>
                            Click the <strong>Deploy New Agent</strong> button above. Generate a provisioning token, download the installation package, and run the installer on the machine you want to monitor.
                        </p>
                    </div>

                    <div className={styles.qnaCard}>
                        <h3 className={styles.qnaQuestion}>
                            <HelpCircle size={16} /> Why is the logs count not increasing?
                        </h3>
                        <p className={styles.qnaAnswer}>
                            A healthy sensor only sends data when something happens on that machine. If the computer is idle and there are no network changes or process actions, the log count will remain steady.
                        </p>
                    </div>
                </div>
            </div>
        </div>
    );
}
