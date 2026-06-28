'use client';

import { useState, useEffect } from 'react';
import { Shield, Save, Check, RefreshCw, AlertTriangle, Play, X, ChevronDown, ChevronUp } from 'lucide-react';
import { sensorsService } from '@/lib/api-services';
import { getUser } from '@/lib/api-client';
import styles from './AgentConfigPanel.module.css';

interface AgentConfigPanelProps {
    sensor: any;
    commandFeedback: { text: string; type: 'success' | 'error' } | null;
    setCommandFeedback: (feedback: { text: string; type: 'success' | 'error' } | null) => void;
}

export default function AgentConfigPanel({ sensor, commandFeedback, setCommandFeedback }: AgentConfigPanelProps) {
    const [loading, setLoading] = useState(true);
    const [config, setConfig] = useState<any>(null);
    const [originalConfig, setOriginalConfig] = useState<any>(null);
    const [proposedConfig, setProposedConfig] = useState<any>(null);
    const [user, setUser] = useState<any>(null);
    const [expandedSections, setExpandedSections] = useState<Record<string, boolean>>({
        mqtt: true,
        batching: true,
        collectors: false,
        analyzers: false,
        alerts: false,
        features: false,
        logging: false
    });
    const [saving, setSaving] = useState(false);

    const isAdmin = user?.roles?.includes('admin') || user?.roles?.includes('super_admin');

    const fetchConfig = async () => {
        setLoading(true);
        try {
            const agentId = sensor.serialNumber.replace('pulse-agent-', '');
            const effective = await sensorsService.getAgentConfig(agentId);
            const proposed = await sensorsService.getProposedAgentConfig(agentId);
            
            setConfig(effective);
            setOriginalConfig(JSON.parse(JSON.stringify(effective)));
            setProposedConfig(proposed);
        } catch (err: any) {
            console.error('Failed to load agent configuration:', err);
            setCommandFeedback({ text: 'Failed to load agent configuration.', type: 'error' });
        } finally {
            setLoading(false);
        }
    };

    useEffect(() => {
        setUser(getUser());
        fetchConfig();
    }, [sensor]);

    const toggleSection = (section: string) => {
        setExpandedSections(prev => ({ ...prev, [section]: !prev[section] }));
    };

    const handleFieldChange = (category: string, field: string, value: any, subCategory?: string) => {
        setConfig((prev: any) => {
            const updated = JSON.parse(JSON.stringify(prev));
            if (subCategory) {
                if (!updated[category]) updated[category] = {};
                if (!updated[category][subCategory]) updated[category][subCategory] = {};
                updated[category][subCategory][field] = value;
            } else {
                if (!updated[category]) updated[category] = {};
                updated[category][field] = value;
            }
            return updated;
        });
    };

    const handleSave = async (directApply: boolean) => {
        setSaving(true);
        setCommandFeedback(null);
        try {
            const agentId = sensor.serialNumber.replace('pulse-agent-', '');
            // Calculate actual diff/overrides to send to backend
            const overrides = getOverrides(originalConfig, config);
            
            if (directApply) {
                await sensorsService.updateAgentConfig(agentId, overrides);
                setCommandFeedback({ text: 'Configuration overrides applied and pushed to agent successfully.', type: 'success' });
            } else {
                await sensorsService.proposeAgentConfig(agentId, overrides);
                setCommandFeedback({ text: 'Configuration changes proposed successfully. Pending administrator approval.', type: 'success' });
            }
            await fetchConfig();
        } catch (err: any) {
            setCommandFeedback({ text: err.response?.data?.message || 'Failed to update configuration.', type: 'error' });
        } finally {
            setSaving(false);
        }
    };

    const handleApprove = async () => {
        setSaving(true);
        setCommandFeedback(null);
        try {
            const agentId = sensor.serialNumber.replace('pulse-agent-', '');
            await sensorsService.approveAgentConfig(agentId);
            setCommandFeedback({ text: 'Proposed configuration approved and applied successfully.', type: 'success' });
            await fetchConfig();
        } catch (err: any) {
            setCommandFeedback({ text: err.response?.data?.message || 'Failed to approve configuration.', type: 'error' });
        } finally {
            setSaving(false);
        }
    };

    const handleReject = async () => {
        setSaving(true);
        setCommandFeedback(null);
        try {
            const agentId = sensor.serialNumber.replace('pulse-agent-', '');
            // Proposing empty clears the proposal
            await sensorsService.proposeAgentConfig(agentId, {});
            setCommandFeedback({ text: 'Proposed configuration changes rejected and cleared.', type: 'success' });
            await fetchConfig();
        } catch (err: any) {
            setCommandFeedback({ text: 'Failed to reject proposed configuration.', type: 'error' });
        } finally {
            setSaving(false);
        }
    };

    const handleReset = () => {
        setConfig(JSON.parse(JSON.stringify(originalConfig)));
    };

    // Calculate overrides by comparing target with base config (only keep overrides)
    const getOverrides = (base: any, target: any) => {
        const overrides: any = {};
        for (const cat in target) {
            if (typeof target[cat] === 'object' && target[cat] !== null) {
                for (const field in target[cat]) {
                    if (typeof target[cat][field] === 'object' && target[cat][field] !== null) {
                        for (const subField in target[cat][field]) {
                            if (JSON.stringify(target[cat][field][subField]) !== JSON.stringify(base[cat]?.[field]?.[subField])) {
                                if (!overrides[cat]) overrides[cat] = {};
                                if (!overrides[cat][field]) overrides[cat][field] = {};
                                overrides[cat][field][subField] = target[cat][field][subField];
                            }
                        }
                    } else if (JSON.stringify(target[cat][field]) !== JSON.stringify(base[cat]?.[field])) {
                        if (!overrides[cat]) overrides[cat] = {};
                        overrides[cat][field] = target[cat][field];
                    }
                }
            }
        }
        return overrides;
    };

    if (loading) {
        return (
            <div className={styles.loadingContainer}>
                <RefreshCw className={styles.spinning} size={24} />
                <span>Loading configuration...</span>
            </div>
        );
    }

    const hasChanges = JSON.stringify(config) !== JSON.stringify(originalConfig);

    return (
        <div className={styles.panelContainer}>
            {/* Status alerts */}
            {proposedConfig && Object.keys(proposedConfig).length > 0 && (
                <div className={styles.proposalBanner}>
                    <div style={{ display: 'flex', gap: '8px', alignItems: 'flex-start' }}>
                        <AlertTriangle size={18} style={{ color: 'var(--status-high)', flexShrink: 0, marginTop: '2px' }} />
                        <div>
                            <strong>Pending Changes Proposed</strong>
                            <p style={{ fontSize: '12px', opacity: 0.8, marginTop: '4px' }}>
                                A proposed configuration override is waiting for review.
                            </p>
                            <pre className={styles.proposalDiff}>
                                {JSON.stringify(proposedConfig, null, 2)}
                            </pre>
                        </div>
                    </div>
                    {isAdmin && (
                        <div className={styles.proposalActions}>
                            <button className={styles.approveBtn} onClick={handleApprove} disabled={saving}>
                                Approve & Apply
                            </button>
                            <button className={styles.rejectBtn} onClick={handleReject} disabled={saving}>
                                Reject
                            </button>
                        </div>
                    )}
                </div>
            )}

            {/* Accordions */}

            {/* MQTT Section */}
            <div className={styles.sectionCard}>
                <button className={styles.sectionHeader} onClick={() => toggleSection('mqtt')}>
                    <h3>📡 MQTT & Connectivity</h3>
                    {expandedSections.mqtt ? <ChevronUp size={16} /> : <ChevronDown size={16} />}
                </button>
                {expandedSections.mqtt && (
                    <div className={styles.sectionContent}>
                        <div className={styles.formRow}>
                            <div className={styles.formLabel}>
                                <label>Keep Alive Interval (seconds)</label>
                                <span>Time interval between MQTT heartbeat connection pings</span>
                            </div>
                            <input
                                type="number"
                                min={15}
                                max={300}
                                value={config?.mqtt?.keep_alive_seconds || 60}
                                onChange={(e) => handleFieldChange('mqtt', 'keep_alive_seconds', parseInt(e.target.value, 10))}
                            />
                        </div>
                        <div className={styles.formRow}>
                            <div className={styles.formLabel}>
                                <label>Reconnect Interval (seconds)</label>
                                <span>Base interval for exponential connection retry backoff</span>
                            </div>
                            <input
                                type="number"
                                min={1}
                                max={60}
                                value={config?.mqtt?.reconnect_interval_seconds || 5}
                                onChange={(e) => handleFieldChange('mqtt', 'reconnect_interval_seconds', parseInt(e.target.value, 10))}
                            />
                        </div>
                        <div className={styles.formRow}>
                            <div className={styles.formLabel}>
                                <label>QoS Level</label>
                                <span>Quality of Service level for MQTT message delivery</span>
                            </div>
                            <select
                                value={config?.mqtt?.qos !== undefined ? config.mqtt.qos : 1}
                                onChange={(e) => handleFieldChange('mqtt', 'qos', parseInt(e.target.value, 10))}
                            >
                                <option value={0}>QoS 0 (Fire and forget)</option>
                                <option value={1}>QoS 1 (At least once)</option>
                                <option value={2}>QoS 2 (Exactly once)</option>
                            </select>
                        </div>
                    </div>
                )}
            </div>

            {/* Batching & Performance */}
            <div className={styles.sectionCard}>
                <button className={styles.sectionHeader} onClick={() => toggleSection('batching')}>
                    <h3>📦 Batching & Performance</h3>
                    {expandedSections.batching ? <ChevronUp size={16} /> : <ChevronDown size={16} />}
                </button>
                {expandedSections.batching && (
                    <div className={styles.sectionContent}>
                        <div className={styles.formRow}>
                            <div className={styles.formLabel}>
                                <label>Batching Interval (seconds)</label>
                                <span>Frequency at which queued events are flushed to broker</span>
                            </div>
                            <input
                                type="number"
                                min={5}
                                max={300}
                                value={config?.batching?.interval_seconds || 30}
                                onChange={(e) => handleFieldChange('batching', 'interval_seconds', parseInt(e.target.value, 10))}
                            />
                        </div>
                        <div className={styles.formRow}>
                            <div className={styles.formLabel}>
                                <label>Max Events Per Batch</label>
                                <span>Maximum events packed into a single telemetry payload</span>
                            </div>
                            <input
                                type="number"
                                min={100}
                                max={5000}
                                value={config?.batching?.max_events_per_batch || 1000}
                                onChange={(e) => handleFieldChange('batching', 'max_events_per_batch', parseInt(e.target.value, 10))}
                            />
                        </div>
                        <div className={styles.formRow}>
                            <div className={styles.formLabel}>
                                <label>Payload Compression</label>
                                <span>Enable zlib compression on batch payloads</span>
                            </div>
                            <input
                                type="checkbox"
                                className={styles.checkbox}
                                checked={config?.compression?.enabled || false}
                                onChange={(e) => handleFieldChange('compression', 'enabled', e.target.checked)}
                            />
                        </div>
                        <div className={styles.formRow}>
                            <div className={styles.formLabel}>
                                <label>Compression Level (zlib)</label>
                                <span>Level of compression (0: None, 1: Fastest, 9: Maximum)</span>
                            </div>
                            <input
                                type="range"
                                min={0}
                                max={9}
                                value={config?.compression?.level !== undefined ? config.compression.level : 6}
                                onChange={(e) => handleFieldChange('compression', 'level', parseInt(e.target.value, 10))}
                            />
                            <span style={{ minWidth: '24px', textAlign: 'right' }}>{config?.compression?.level !== undefined ? config.compression.level : 6}</span>
                        </div>
                    </div>
                )}
            </div>

            {/* Host Collectors */}
            <div className={styles.sectionCard}>
                <button className={styles.sectionHeader} onClick={() => toggleSection('collectors')}>
                    <h3>🔍 Host Collectors</h3>
                    {expandedSections.collectors ? <ChevronUp size={16} /> : <ChevronDown size={16} />}
                </button>
                {expandedSections.collectors && (
                    <div className={styles.sectionContent}>
                        <div className={styles.formRow}>
                            <div className={styles.formLabel}>
                                <label>Process Monitoring</label>
                                <span>Monitor process creation, launch options, and exits</span>
                            </div>
                            <input
                                type="checkbox"
                                className={styles.checkbox}
                                checked={config?.host_collectors?.process_monitoring?.enabled || false}
                                onChange={(e) => handleFieldChange('host_collectors', 'enabled', e.target.checked, 'process_monitoring')}
                            />
                        </div>
                        <div className={styles.formRow}>
                            <div className={styles.formLabel}>
                                <label>File System Monitoring</label>
                                <span>Monitor changes in system file directories</span>
                            </div>
                            <input
                                type="checkbox"
                                className={styles.checkbox}
                                checked={config?.host_collectors?.file_monitoring?.enabled || false}
                                onChange={(e) => handleFieldChange('host_collectors', 'enabled', e.target.checked, 'file_monitoring')}
                            />
                        </div>
                        <div className={styles.formRow}>
                            <div className={styles.formLabel}>
                                <label>Network Connection Polling</label>
                                <span>Monitor active sockets and connection requests</span>
                            </div>
                            <input
                                type="checkbox"
                                className={styles.checkbox}
                                checked={config?.host_collectors?.network_monitoring?.enabled || false}
                                onChange={(e) => handleFieldChange('host_collectors', 'enabled', e.target.checked, 'network_monitoring')}
                            />
                        </div>
                        <div className={styles.formRow}>
                            <div className={styles.formLabel}>
                                <label>Network Polling Interval (seconds)</label>
                                <span>How frequently network socket connection tables are polled</span>
                            </div>
                            <input
                                type="number"
                                min={1}
                                max={60}
                                value={config?.host_collectors?.network_monitoring?.polling_interval_seconds || 5}
                                onChange={(e) => handleFieldChange('host_collectors', 'polling_interval_seconds', parseInt(e.target.value, 10), 'network_monitoring')}
                            />
                        </div>
                    </div>
                )}
            </div>

            {/* Network Analyzers */}
            <div className={styles.sectionCard}>
                <button className={styles.sectionHeader} onClick={() => toggleSection('analyzers')}>
                    <h3>🌐 Network Analyzers</h3>
                    {expandedSections.analyzers ? <ChevronUp size={16} /> : <ChevronDown size={16} />}
                </button>
                {expandedSections.analyzers && (
                    <div className={styles.sectionContent}>
                        <div className={styles.formRow}>
                            <div className={styles.formLabel}>
                                <label>DNS Query Collector</label>
                                <span>Intercept outbound queries and compare with Bloom filter</span>
                            </div>
                            <input
                                type="checkbox"
                                className={styles.checkbox}
                                checked={config?.network_analyzers?.dns_collector?.enabled || false}
                                onChange={(e) => handleFieldChange('network_analyzers', 'enabled', e.target.checked, 'dns_collector')}
                            />
                        </div>
                        <div className={styles.formRow}>
                            <div className={styles.formLabel}>
                                <label>TCP Packet Analyzer</label>
                                <span>Perform passive TCP connection inspection</span>
                            </div>
                            <input
                                type="checkbox"
                                className={styles.checkbox}
                                checked={config?.network_analyzers?.tcp_analyzer?.enabled || false}
                                onChange={(e) => handleFieldChange('network_analyzers', 'enabled', e.target.checked, 'tcp_analyzer')}
                            />
                        </div>
                        <div className={styles.formRow}>
                            <div className={styles.formLabel}>
                                <label>UDP Packet Analyzer</label>
                                <span>Perform passive UDP traffic inspection</span>
                            </div>
                            <input
                                type="checkbox"
                                className={styles.checkbox}
                                checked={config?.network_analyzers?.udp_analyzer?.enabled || false}
                                onChange={(e) => handleFieldChange('network_analyzers', 'enabled', e.target.checked, 'udp_analyzer')}
                            />
                        </div>
                    </div>
                )}
            </div>

            {/* Alert Policy */}
            <div className={styles.sectionCard}>
                <button className={styles.sectionHeader} onClick={() => toggleSection('alerts')}>
                    <h3>🚨 Alert & Detection Policy</h3>
                    {expandedSections.alerts ? <ChevronUp size={16} /> : <ChevronDown size={16} />}
                </button>
                {expandedSections.alerts && (
                    <div className={styles.sectionContent}>
                        <div className={styles.formRow}>
                            <div className={styles.formLabel}>
                                <label>Suppress Low Severity Alerts</label>
                                <span>Do not send low-severity alarms to dashboard (saves noise)</span>
                            </div>
                            <input
                                type="checkbox"
                                className={styles.checkbox}
                                checked={config?.alert_policy?.suppress_low || false}
                                onChange={(e) => handleFieldChange('alert_policy', 'suppress_low', e.target.checked)}
                            />
                        </div>
                        <div className={styles.formRow}>
                            <div className={styles.formLabel}>
                                <label>Escalate Critical Instantly</label>
                                <span>Publish critical events instantly, bypassing queue timers</span>
                            </div>
                            <input
                                type="checkbox"
                                className={styles.checkbox}
                                checked={config?.alert_policy?.escalate_critical_immediately || false}
                                onChange={(e) => handleFieldChange('alert_policy', 'escalate_critical_immediately', e.target.checked)}
                            />
                        </div>
                    </div>
                )}
            </div>

            {/* Feature Flags */}
            <div className={styles.sectionCard}>
                <button className={styles.sectionHeader} onClick={() => toggleSection('features')}>
                    <h3>🛡️ Feature Flags & Modules</h3>
                    {expandedSections.features ? <ChevronUp size={16} /> : <ChevronDown size={16} />}
                </button>
                {expandedSections.features && (
                    <div className={styles.sectionContent}>
                        <div className={styles.formRow}>
                            <div className={styles.formLabel}>
                                <label>Deception Engine (Honeytokens)</label>
                                <span>Create decoys to intercept credential/path snooping</span>
                            </div>
                            <input
                                type="checkbox"
                                className={styles.checkbox}
                                checked={config?.feature_flags?.deception_manager || false}
                                onChange={(e) => handleFieldChange('feature_flags', 'deception_manager', e.target.checked)}
                            />
                        </div>
                        <div className={styles.formRow}>
                            <div className={styles.formLabel}>
                                <label>Deception Auto Containment</label>
                                <span>Automatically isolate device if a decoy/honeytoken is touched</span>
                            </div>
                            <input
                                type="checkbox"
                                className={styles.checkbox}
                                checked={config?.feature_flags?.deception_auto_respond || false}
                                onChange={(e) => handleFieldChange('feature_flags', 'deception_auto_respond', e.target.checked)}
                            />
                        </div>
                        <div className={styles.formRow}>
                            <div className={styles.formLabel}>
                                <label>Threat Intel Bloom Filter Sync</label>
                                <span>Sync malicious domains and IPs from backend delta cache</span>
                            </div>
                            <input
                                type="checkbox"
                                className={styles.checkbox}
                                checked={config?.feature_flags?.threat_intel_sync || false}
                                onChange={(e) => handleFieldChange('feature_flags', 'threat_intel_sync', e.target.checked)}
                            />
                        </div>
                    </div>
                )}
            </div>

            {/* Logging */}
            <div className={styles.sectionCard}>
                <button className={styles.sectionHeader} onClick={() => toggleSection('logging')}>
                    <h3>📝 Agent Logging Settings</h3>
                    {expandedSections.logging ? <ChevronUp size={16} /> : <ChevronDown size={16} />}
                </button>
                {expandedSections.logging && (
                    <div className={styles.sectionContent}>
                        <div className={styles.formRow}>
                            <div className={styles.formLabel}>
                                <label>Log Verbosity Level</label>
                                <span>Level of log outputs stored in the agent logs</span>
                            </div>
                            <select
                                value={config?.logging?.level || 'WARNING'}
                                onChange={(e) => handleFieldChange('logging', 'level', e.target.value)}
                            >
                                <option value="DEBUG">DEBUG (All details)</option>
                                <option value="INFO">INFO (Informational & warnings)</option>
                                <option value="WARNING">WARNING (Only alerts & warnings)</option>
                                <option value="ERROR">ERROR (Only critical failures)</option>
                            </select>
                        </div>
                        <div className={styles.formRow}>
                            <div className={styles.formLabel}>
                                <label>Max Log File Size (MB)</label>
                                <span>Maximum size of agent log file before rotation</span>
                            </div>
                            <input
                                type="number"
                                min={1}
                                max={100}
                                value={config?.logging?.max_file_size_mb || 10}
                                onChange={(e) => handleFieldChange('logging', 'max_file_size_mb', parseInt(e.target.value, 10))}
                            />
                        </div>
                    </div>
                )}
            </div>

            {/* Agent Runtime Settings */}
            <div className={styles.sectionCard}>
                <div className={styles.sectionHeader} style={{ cursor: 'default' }}>
                    <h3>⏰ Runtime Controls</h3>
                </div>
                <div className={styles.sectionContent}>
                    <div className={styles.formRow}>
                        <div className={styles.formLabel}>
                            <label>Heartbeat Sync Interval (seconds)</label>
                            <span>Frequency of keep-alive signals and health stats sends</span>
                        </div>
                        <input
                            type="number"
                            min={5}
                            max={3600}
                            value={config?.runtime?.heartbeat_interval_seconds || 15}
                            onChange={(e) => handleFieldChange('runtime', 'heartbeat_interval_seconds', parseInt(e.target.value, 10))}
                        />
                    </div>
                </div>
            </div>

            {/* Save Buttons panel */}
            <div className={styles.buttonPanel}>
                <button className={styles.resetBtn} onClick={handleReset} disabled={!hasChanges || saving}>
                    Reset Changes
                </button>
                {isAdmin ? (
                    <button className={styles.applyBtn} onClick={() => handleSave(true)} disabled={!hasChanges || saving}>
                        {saving ? <RefreshCw className={styles.spinning} size={14} /> : <Save size={14} />}
                        Save & Apply Directly
                    </button>
                ) : (
                    <button className={styles.applyBtn} onClick={() => handleSave(false)} disabled={!hasChanges || saving}>
                        {saving ? <RefreshCw className={styles.spinning} size={14} /> : <Play size={14} />}
                        Propose Configuration Changes
                    </button>
                )}
            </div>
        </div>
    );
}
