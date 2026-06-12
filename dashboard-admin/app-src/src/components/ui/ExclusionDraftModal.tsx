'use client';

import { useEffect, useState } from 'react';
import { X, Shield, Info, AlertTriangle, Play, HelpCircle } from 'lucide-react';
import styles from './ExclusionDraftModal.module.css';
import { exclusionsService, alertsService } from '@/lib/api-services';
import { Alert } from '@/lib/types';

interface ExclusionDraftModalProps {
    alertId: string | number;
    isOpen: boolean;
    onClose: () => void;
    onConfirm: () => void;
}

type ScopeType = 'hash' | 'process_sensor' | 'command_line';

export default function ExclusionDraftModal({ alertId, isOpen, onClose, onConfirm }: ExclusionDraftModalProps) {
    const [loading, setLoading] = useState(true);
    const [submitting, setSubmitting] = useState(false);
    const [name, setName] = useState('');
    const [description, setDescription] = useState('');
    const [alertData, setAlertData] = useState<Alert | null>(null);
    const [activeScope, setActiveScope] = useState<ScopeType>('hash');
    const [conditions, setConditions] = useState<any>(null);
    const [sensorScope, setSensorScope] = useState<'all' | 'specific'>('all');
    const [sensorScopeId, setSensorScopeId] = useState<number | null>(null);

    // Impact states
    const [impact, setImpact] = useState<{
        matched_events_7d: number;
        matched_alerts_7d: number;
        top_processes: string[];
        top_sensors: string[];
        warning: string | null;
    } | null>(null);
    const [impactLoading, setImpactLoading] = useState(false);

    // Validation messages
    const [validation, setValidation] = useState<{ valid: boolean; errors: string[]; warnings: string[] } | null>(null);

    useEffect(() => {
        if (isOpen && alertId) {
            loadInitialData();
        }
    }, [isOpen, alertId]);

    // Re-evaluate conditions, impact & validation whenever scope changes
    useEffect(() => {
        if (!alertData) return;
        
        const processName = alertData.matchedEvent?.processName || alertData.context?.raw_event?.process_name || '';
        const processHash = alertData.matchedEvent?.filePath || alertData.context?.raw_event?.process_hash || '';
        const processPath = alertData.matchedEvent?.processPath || alertData.context?.raw_event?.process_path || '';
        const commandLine = alertData.matchedEvent?.commandLine || alertData.context?.raw_event?.command_line || '';
        
        let newConditions: any = null;
        let sensorIdVal: number | null = null;

        if (activeScope === 'hash') {
            newConditions = {
                operator: 'equals',
                field: 'process_hash',
                value: processHash,
            };
        } else if (activeScope === 'process_sensor') {
            newConditions = {
                operator: 'equals',
                field: 'process_name',
                value: processName,
            };
        } else if (activeScope === 'command_line') {
            // If command line contains a lot of dynamic parts, suggest a wildcard
            let suggestedCmd = commandLine;
            if (commandLine.length > 50) {
                // Shorten cmd line for wildcard to be safer but less rigid
                suggestedCmd = `*${processName}*`;
            }
            newConditions = {
                operator: 'and',
                conditions: [
                    { operator: 'equals', field: 'process_name', value: processName },
                    { operator: 'wildcard', field: 'command_line', value: suggestedCmd }
                ]
            };
        }

        if (sensorScope === 'specific' && alertData.sensorId) {
            sensorIdVal = parseInt(alertData.sensorId, 10);
        }

        setConditions(newConditions);
        setSensorScopeId(sensorIdVal);
        
        // Fetch impact & validate
        if (newConditions) {
            fetchImpactAndValidate(newConditions);
        }
    }, [activeScope, alertData, sensorScope]);

    const loadInitialData = async () => {
        setLoading(true);
        setImpact(null);
        setValidation(null);
        setSensorScope('all'); // reset to default
        try {
            const [alert, draft] = await Promise.all([
                alertsService.getAlertById(alertId),
                exclusionsService.generateFromAlert(alertId)
            ]);

            setAlertData(alert);
            setName(draft.name || '');
            setDescription(draft.description || '');

            // Choose default scope based on availability
            const hash = alert.matchedEvent?.filePath || alert.context?.raw_event?.process_hash || '';
            if (hash) {
                setActiveScope('hash');
            } else {
                setActiveScope('command_line');
            }
        } catch (err) {
            console.error('Failed to load draft data:', err);
        } finally {
            setLoading(false);
        }
    };

    const fetchImpactAndValidate = async (conds: any) => {
        setImpactLoading(true);
        try {
            const [impactRes, valRes] = await Promise.all([
                exclusionsService.getDraftImpact(conds),
                // Client-side validation wrapper or API validation if available
                Promise.resolve(validateConditionsLocal(conds))
            ]);
            setImpact(impactRes);
            setValidation(valRes);
        } catch (err) {
            console.error('Error fetching impact:', err);
        } finally {
            setImpactLoading(false);
        }
    };

    const validateConditionsLocal = (cond: any) => {
        const errors: string[] = [];
        const warnings: string[] = [];
        const leaves: any[] = [];

        const getLeaves = (c: any) => {
            if (!c) return;
            if (c.operator && ['and', 'or', 'not'].includes(c.operator.toLowerCase()) && Array.isArray(c.conditions)) {
                c.conditions.forEach(getLeaves);
            } else if (c.field) {
                leaves.push(c);
            }
        };
        getLeaves(cond);

        const NEVER_EXCLUDE_PROCESSES = new Set([
            'powershell.exe', 'pwsh.exe', 'cmd.exe', 'wscript.exe', 'cscript.exe',
            'mshta.exe', 'rundll32.exe', 'regsvr32.exe', 'certutil.exe', 'bitsadmin.exe',
            'msiexec.exe', 'wmic.exe', 'schtasks.exe', 'at.exe', 'net.exe', 'net1.exe',
            'sc.exe', 'reg.exe', 'bcdedit.exe', 'vssadmin.exe', 'nltest.exe'
        ]);

        let hasStrong = false;
        let processNameVal = '';

        leaves.forEach(leaf => {
            if (leaf.field === 'process_hash' || leaf.field === 'process_path' || leaf.field === 'command_line') {
                hasStrong = true;
            }
            if (leaf.field === 'process_name' && leaf.operator === 'equals') {
                processNameVal = String(leaf.value).toLowerCase();
            }
            if (typeof leaf.value === 'string' && ['*', '**', '?'].includes(leaf.value.trim())) {
                errors.push(`Wildcard value '${leaf.value}' is too broad.`);
            }
            if (typeof leaf.value === 'string' && leaf.value.trim().length < 3) {
                errors.push(`Value '${leaf.value}' must be at least 3 characters.`);
            }
        });

        if (processNameVal && NEVER_EXCLUDE_PROCESSES.has(processNameVal) && leaves.length < 2) {
            errors.push(`LOLBAS process '${processNameVal}' cannot be excluded by process name alone (requires at least 2 distinct condition fields).`);
        }

        if (!hasStrong) {
            warnings.push('Exclusion does not reference a process_hash, process_path, or command_line (identity is weak).');
        }

        return {
            valid: errors.length === 0,
            errors,
            warnings
        };
    };

    const handleConfirm = async () => {
        if (!conditions || submitting) return;
        setSubmitting(true);
        try {
            // Create exclusion
            await exclusionsService.createExclusion({
                name,
                description,
                conditions,
                sensorId: sensorScopeId,
                ruleId: alertData?.ruleName || null,
                mlClass: alertData?.context?.ml_class || null,
                source: 'from_alert'
            });

            // Update alert status to false_positive/dismissed
            if (alertData?.id) {
                await alertsService.updateAlertStatus(alertData.id, 'dismissed', 'Marked as false positive and client exclusion created');
            }

            onConfirm();
            onClose();
        } catch (err: any) {
            console.error('Failed to create exclusion:', err);
            alert(err.response?.data?.message || 'Failed to create exclusion');
        } finally {
            setSubmitting(false);
        }
    };

    const getLeavesList = () => {
        const leaves: any[] = [];
        const extract = (c: any) => {
            if (!c) return;
            if (c.operator && ['and', 'or', 'not'].includes(c.operator.toLowerCase()) && Array.isArray(c.conditions)) {
                c.conditions.forEach(extract);
            } else if (c.field) {
                leaves.push(c);
            }
        };
        extract(conditions);
        return leaves;
    };

    if (!isOpen) return null;

    const leaves = getLeavesList();
    const hasHash = !!(alertData?.matchedEvent?.filePath || alertData?.context?.raw_event?.process_hash);

    return (
        <div className={styles.overlay} onClick={onClose}>
            <div className={styles.modal} onClick={(e) => e.stopPropagation()}>
                <div className={styles.header}>
                    <div className={styles.headerTitleArea}>
                        <Shield className={styles.shieldIcon} size={22} />
                        <h2 className={styles.title}>Mark as False Positive</h2>
                    </div>
                    <button className={styles.closeBtn} onClick={onClose}>
                        <X size={18} />
                    </button>
                </div>

                <div className={styles.content}>
                    {loading ? (
                        <div className={styles.loadingArea}>
                            <div className={styles.spinner}></div>
                            <span>Analyzing alert telemetry and preparing draft...</span>
                        </div>
                    ) : (
                        <>
                            {/* Form Metadata */}
                            <div className={styles.formGroup}>
                                <label className={styles.label}>Exclusion Rule Name</label>
                                <input
                                    type="text"
                                    className={styles.input}
                                    value={name}
                                    onChange={(e) => setName(e.target.value)}
                                    placeholder="Enter a descriptive name"
                                />
                            </div>

                            <div className={styles.formGroup}>
                                <label className={styles.label}>Exclusion Description</label>
                                <textarea
                                    className={`${styles.input} ${styles.textarea}`}
                                    value={description}
                                    onChange={(e) => setDescription(e.target.value)}
                                    placeholder="Explain why this behavior is benign"
                                />
                            </div>

                            {/* Scope Selector */}
                            <div>
                                <h3 className={styles.sectionTitle}>
                                    <HelpCircle size={16} /> Choose Match Criteria
                                </h3>
                                <div className={styles.scopeCard}>
                                    <div className={styles.radioList}>
                                        <div
                                            className={`${styles.radioItem} ${activeScope === 'hash' ? styles.radioItemActive : ''} ${!hasHash ? styles.disabled : ''}`}
                                            onClick={() => hasHash && setActiveScope('hash')}
                                            style={!hasHash ? { opacity: 0.5, cursor: 'not-allowed' } : {}}
                                        >
                                            <input
                                                type="radio"
                                                name="scope"
                                                checked={activeScope === 'hash'}
                                                onChange={() => {}}
                                                disabled={!hasHash}
                                                className={styles.radioInput}
                                            />
                                            <div className={styles.radioText}>
                                                <span className={styles.radioLabel}>Match by Process Hash (Recommended)</span>
                                                <span className={styles.radioSub}>
                                                    {hasHash 
                                                        ? 'Highly secure. Only excludes this exact binary file regardless of its path or command line.'
                                                        : 'Process hash not available in this alert telemetry.'
                                                    }
                                                </span>
                                            </div>
                                        </div>

                                        <div
                                            className={`${styles.radioItem} ${activeScope === 'process_sensor' ? styles.radioItemActive : ''}`}
                                            onClick={() => setActiveScope('process_sensor')}
                                        >
                                            <input
                                                type="radio"
                                                name="scope"
                                                checked={activeScope === 'process_sensor'}
                                                onChange={() => {}}
                                                className={styles.radioInput}
                                            />
                                            <div className={styles.radioText}>
                                                <span className={styles.radioLabel}>Match by Process Name</span>
                                                <span className={styles.radioSub}>
                                                    Excludes matching process by its executable name. Match behavior can be restricted to a specific sensor below.
                                                </span>
                                            </div>
                                        </div>

                                        <div
                                            className={`${styles.radioItem} ${activeScope === 'command_line' ? styles.radioItemActive : ''}`}
                                            onClick={() => setActiveScope('command_line')}
                                        >
                                            <input
                                                type="radio"
                                                name="scope"
                                                checked={activeScope === 'command_line'}
                                                onChange={() => {}}
                                                className={styles.radioInput}
                                            />
                                            <div className={styles.radioText}>
                                                <span className={styles.radioLabel}>Match by Command Line & Process Name</span>
                                                <span className={styles.radioSub}>
                                                    Excludes matching process when run with specific command line arguments. Match behavior can be restricted to a specific sensor below.
                                                </span>
                                            </div>
                                        </div>
                                    </div>
                                </div>
                            </div>

                            {/* Sensor Scope Selector */}
                            <div>
                                <h3 className={styles.sectionTitle}>
                                    <HelpCircle size={16} /> Choose Sensor Scope
                                </h3>
                                <div className={styles.scopeCard}>
                                    <div className={styles.radioList}>
                                        <div
                                            className={`${styles.radioItem} ${sensorScope === 'all' ? styles.radioItemActive : ''}`}
                                            onClick={() => setSensorScope('all')}
                                        >
                                            <input
                                                type="radio"
                                                name="sensorScope"
                                                checked={sensorScope === 'all'}
                                                onChange={() => {}}
                                                className={styles.radioInput}
                                            />
                                            <div className={styles.radioText}>
                                                <span className={styles.radioLabel}>All sensors related to this client (Client-wide)</span>
                                                <span className={styles.radioSub}>
                                                    Applies this exclusion client-wide across all active and future sensors.
                                                </span>
                                            </div>
                                        </div>

                                        <div
                                            className={`${styles.radioItem} ${sensorScope === 'specific' ? styles.radioItemActive : ''}`}
                                            onClick={() => setSensorScope('specific')}
                                        >
                                            <input
                                                type="radio"
                                                name="sensorScope"
                                                checked={sensorScope === 'specific'}
                                                onChange={() => {}}
                                                className={styles.radioInput}
                                            />
                                            <div className={styles.radioText}>
                                                <span className={styles.radioLabel}>Only this sensor</span>
                                                <span className={styles.radioSub}>
                                                    Restricts this exclusion to sensor: <strong>{alertData?.matchedEvent?.hostname || alertData?.sensorId || 'Unknown'}</strong> (ID: {alertData?.sensorId}).
                                                </span>
                                            </div>
                                        </div>
                                    </div>
                                </div>
                            </div>

                            {/* Conditions Preview */}
                            <div>
                                <h3 className={styles.sectionTitle}>Exclusion Criteria Details</h3>
                                <div className={styles.scopeCard}>
                                    <table className={styles.conditionsTable}>
                                        <thead>
                                            <tr>
                                                <th>Field</th>
                                                <th>Operator</th>
                                                <th>Value</th>
                                            </tr>
                                        </thead>
                                        <tbody>
                                            {leaves.map((l, i) => (
                                                <tr key={i}>
                                                    <td><span className={styles.fieldTag}>{l.field}</span></td>
                                                    <td><span className={styles.opTag}>{l.operator}</span></td>
                                                    <td><span className={styles.valueTag}>{String(l.value)}</span></td>
                                                </tr>
                                            ))}
                                        </tbody>
                                    </table>
                                </div>
                            </div>

                            {/* Validation feedback */}
                            {validation && !validation.valid && (
                                <div className={styles.warningAlert} style={{ background: 'rgba(239, 68, 68, 0.12)', border: '1px solid #f87171' }}>
                                    <AlertTriangle size={18} />
                                    <div>
                                        <strong>Validation Error:</strong> {validation.errors.join(' ')}
                                    </div>
                                </div>
                            )}

                            {validation && validation.valid && validation.warnings.length > 0 && (
                                <div className={styles.warningAlert} style={{ background: 'rgba(245, 158, 11, 0.12)', border: '1px solid #f59e0b', color: '#f59e0b' }}>
                                    <AlertTriangle size={18} />
                                    <div>
                                        <strong>Security Warning:</strong> {validation.warnings.join(' ')}
                                    </div>
                                </div>
                            )}

                            {/* Impact Report */}
                            <div className={styles.impactBox}>
                                <div className={styles.impactHeader}>
                                    <span className={styles.impactTitle}>7-Day Impact Simulation</span>
                                    <button
                                        onClick={() => fetchImpactAndValidate(conditions)}
                                        disabled={impactLoading}
                                        className={styles.recalcBtn}
                                    >
                                        {impactLoading ? 'Calculating...' : 'Recalculate'}
                                    </button>
                                </div>

                                {impactLoading ? (
                                    <div style={{ display: 'flex', justifyContent: 'center', padding: '10px' }}>
                                        <div className={styles.spinner} style={{ width: '24px', height: '24px' }}></div>
                                    </div>
                                ) : impact ? (
                                    <div className={styles.impactStats}>
                                        <div className={styles.statCard}>
                                            <span className={styles.statLabel}>Telemetry Matches</span>
                                            <div className={`${styles.statVal} ${styles.statValGreen}`}>{impact.matched_events_7d}</div>
                                        </div>
                                        <div className={styles.statCard}>
                                            <span className={styles.statLabel}>Alerts Suppressed</span>
                                            <div className={`${styles.statVal} ${impact.matched_alerts_7d > 0 ? styles.statValRed : styles.statValGreen}`}>
                                                {impact.matched_alerts_7d}
                                            </div>
                                        </div>

                                        {impact.warning && (
                                            <div className={styles.warningAlert}>
                                                <AlertTriangle size={16} />
                                                <span>{impact.warning}</span>
                                            </div>
                                        )}
                                    </div>
                                ) : (
                                    <span style={{ fontSize: '0.8rem', color: '#9ca3af' }}>No simulation data loaded.</span>
                                )}
                            </div>

                            {/* Shadow Mode Notification */}
                            <div className={styles.infoBanner}>
                                <Info className={styles.infoIcon} size={16} />
                                <span>
                                    <strong>Shadow Enforced:</strong> To prevent poisoning, this manual exclusion will enter **Shadow Mode** for 24 hours. During this time, alerts will continue to fire but will be tagged, allowing you to monitor efficacy.
                                </span>
                            </div>
                        </>
                    )}
                </div>

                <div className={styles.actions}>
                    <button className={`${styles.btn} ${styles.btnSecondary}`} onClick={onClose} disabled={submitting}>
                        Cancel
                    </button>
                    <button
                        className={`${styles.btn} ${styles.btnPrimary}`}
                        onClick={handleConfirm}
                        disabled={submitting || loading || !!(validation && !validation.valid)}
                    >
                        {submitting ? 'Creating Rule...' : 'Confirm False Positive'}
                    </button>
                </div>
            </div>
        </div>
    );
}
