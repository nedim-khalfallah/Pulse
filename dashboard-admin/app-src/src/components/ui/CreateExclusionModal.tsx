'use client';

import { useState, useEffect, useCallback } from 'react';
import { Plus, Trash2, Shield, Info, AlertTriangle } from 'lucide-react';
import Modal from './Modal';
import { exclusionsService, sensorsService } from '@/lib/api-services';
import styles from './CreateExclusionModal.module.css';

interface CreateExclusionModalProps {
    isOpen: boolean;
    onClose: () => void;
    onSuccess: () => void;
}

interface ConditionRow {
    field: string;
    operator: string;
    value: string;
}

interface Sensor {
    id: string | number;
    name?: string;
    hostname?: string;
}

export default function CreateExclusionModal({ isOpen, onClose, onSuccess }: CreateExclusionModalProps) {
    const [submitting, setSubmitting] = useState(false);
    const [name, setName] = useState('');
    const [description, setDescription] = useState('');
    
    // Conditions builder state
    const [rows, setRows] = useState<ConditionRow[]>([
        { field: 'process_name', operator: 'equals', value: '' }
    ]);
    const [logicOperator, setLogicOperator] = useState<'and' | 'or'>('and');

    // Sensor scope state
    const [sensors, setSensors] = useState<Sensor[]>([]);
    const [sensorScope, setSensorScope] = useState<'all' | 'specific'>('all');
    const [selectedSensorId, setSelectedSensorId] = useState<number | null>(null);

    // Impact & Validation states
    const [impact, setImpact] = useState<{
        matched_events_7d: number;
        matched_alerts_7d: number;
        top_processes: string[];
        top_sensors: string[];
        warning: string | null;
    } | null>(null);
    const [impactLoading, setImpactLoading] = useState(false);
    const [validation, setValidation] = useState<{ valid: boolean; errors: string[]; warnings: string[] } | null>(null);

    // Load sensors
    useEffect(() => {
        if (isOpen) {
            sensorsService.getSensors().then(data => {
                setSensors(data || []);
            }).catch(err => {
                console.error('Failed to load sensors:', err);
            });
        }
    }, [isOpen]);

    // Construct the conditions JSON representation
    const buildConditionsObject = useCallback(() => {
        const cleanRows = rows.filter(r => r.field && r.value.trim());
        if (cleanRows.length === 0) return null;
        if (cleanRows.length === 1) {
            return {
                field: cleanRows[0].field,
                operator: cleanRows[0].operator,
                value: cleanRows[0].value.trim(),
            };
        }
        return {
            operator: logicOperator,
            conditions: cleanRows.map(r => ({
                field: r.field,
                operator: r.operator,
                value: r.value.trim(),
            }))
        };
    }, [rows, logicOperator]);

    // Validation & Impact fetch
    const fetchImpactAndValidate = useCallback(async (conds: any) => {
        setImpactLoading(true);
        try {
            const [impactRes, valRes] = await Promise.all([
                exclusionsService.getDraftImpact(conds),
                Promise.resolve(validateConditionsLocal(conds))
            ]);
            setImpact(impactRes);
            setValidation(valRes);
        } catch (err) {
            console.error('Error fetching draft impact:', err);
        } finally {
            setImpactLoading(false);
        }
    }, []);

    // Debounce impact & validation on conditions change
    useEffect(() => {
        const conds = buildConditionsObject();
        if (!conds) {
            setImpact(null);
            setValidation(null);
            return;
        }

        const timer = setTimeout(() => {
            fetchImpactAndValidate(conds);
        }, 500);

        return () => clearTimeout(timer);
    }, [rows, logicOperator, buildConditionsObject, fetchImpactAndValidate]);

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

        const LOLBAS_PROCESSES = new Set([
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

        if (processNameVal && LOLBAS_PROCESSES.has(processNameVal) && leaves.length < 2) {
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

    const handleAddRow = () => {
        setRows(prev => [...prev, { field: 'process_name', operator: 'equals', value: '' }]);
    };

    const handleRemoveRow = (index: number) => {
        if (rows.length === 1) return;
        setRows(prev => prev.filter((_, i) => i !== index));
    };

    const handleRowChange = (index: number, key: keyof ConditionRow, val: string) => {
        setRows(prev => {
            const next = [...prev];
            next[index] = { ...next[index], [key]: val };
            return next;
        });
    };

    const handleSave = async () => {
        if (!name.trim()) {
            alert('Rule Name is required.');
            return;
        }

        const conditions = buildConditionsObject();
        if (!conditions) {
            alert('Please configure at least one condition.');
            return;
        }

        const localVal = validateConditionsLocal(conditions);
        if (!localVal.valid) {
            alert(`Please fix validation errors:\n${localVal.errors.join('\n')}`);
            return;
        }

        setSubmitting(true);
        try {
            await exclusionsService.createExclusion({
                name: name.trim(),
                description: description.trim(),
                conditions,
                sensorId: sensorScope === 'specific' ? selectedSensorId : null,
                source: 'manual'
            });
            onSuccess();
            onClose();
        } catch (err: any) {
            console.error('Failed to create manual exclusion:', err);
            const msg = err.response?.data?.message || err.message || 'Error occurred';
            alert(`Failed to save exclusion: ${msg}`);
        } finally {
            setSubmitting(false);
        }
    };

    const availableFields = [
        { value: 'process_name', label: 'Process Name' },
        { value: 'process_hash', label: 'SHA-256 Hash' },
        { value: 'process_path', label: 'File Path' },
        { value: 'command_line', label: 'Command Line' },
        { value: 'src_ip', label: 'Source IP' },
        { value: 'dst_ip', label: 'Destination IP' },
        { value: 'dst_port', label: 'Destination Port' }
    ];

    const availableOperators = [
        { value: 'equals', label: 'Equals' },
        { value: 'contains', label: 'Contains' },
        { value: 'wildcard', label: 'Wildcard' },
        { value: 'not_equals', label: 'Does Not Equal' }
    ];

    return (
        <Modal
            isOpen={isOpen}
            onClose={onClose}
            title="Create Custom Exclusion Rule"
            size="large"
        >
            <div className={styles.container}>
                <div className={styles.mainGrid}>
                    {/* Form Left Side */}
                    <div className={styles.formSection}>
                        <div className={styles.formGroup}>
                            <label className={styles.label}>Rule Name <span className={styles.requiredAsterisk}>*</span></label>
                            <input
                                type="text"
                                placeholder="Ex: Allow Internal Developer Helper Tools"
                                value={name}
                                onChange={(e) => setName(e.target.value)}
                                className={styles.input}
                            />
                        </div>

                        <div className={styles.formGroup}>
                            <label className={styles.label}>Description</label>
                            <textarea
                                placeholder="Provide context on why this rule is baseline-trusted"
                                value={description}
                                onChange={(e) => setDescription(e.target.value)}
                                className={styles.textarea}
                                rows={3}
                            />
                        </div>

                        {/* Conditions Builder */}
                        <div className={styles.conditionsSection}>
                            <div className={styles.conditionsHeader}>
                                <label className={styles.label}>
                                    <Shield className={styles.shieldIcon} size={14} /> Condition Rules
                                </label>
                                {rows.length > 1 && (
                                    <div className={styles.logicToggle}>
                                        <button
                                            type="button"
                                            onClick={() => setLogicOperator('and')}
                                            className={`${styles.logicBtn} ${logicOperator === 'and' ? styles.logicBtnActive : ''}`}
                                        >
                                            AND
                                        </button>
                                        <button
                                            type="button"
                                            onClick={() => setLogicOperator('or')}
                                            className={`${styles.logicBtn} ${logicOperator === 'or' ? styles.logicBtnActive : ''}`}
                                        >
                                            OR
                                        </button>
                                    </div>
                                )}
                            </div>

                            <div className={styles.conditionsList}>
                                {rows.map((row, index) => (
                                    <div key={index} className={styles.conditionRow}>
                                        <select
                                            value={row.field}
                                            onChange={(e) => handleRowChange(index, 'field', e.target.value)}
                                            className={`${styles.select} ${styles.conditionField}`}
                                        >
                                            {availableFields.map(f => (
                                                <option key={f.value} value={f.value}>{f.label}</option>
                                            ))}
                                        </select>

                                        <select
                                            value={row.operator}
                                            onChange={(e) => handleRowChange(index, 'operator', e.target.value)}
                                            className={`${styles.select} ${styles.conditionOperator}`}
                                        >
                                            {availableOperators.map(op => (
                                                <option key={op.value} value={op.value}>{op.label}</option>
                                            ))}
                                        </select>

                                        <input
                                            type="text"
                                            placeholder="Value (e.g. chrome.exe)"
                                            value={row.value}
                                            onChange={(e) => handleRowChange(index, 'value', e.target.value)}
                                            className={`${styles.input} ${styles.conditionValue}`}
                                        />

                                        <button
                                            type="button"
                                            onClick={() => handleRemoveRow(index)}
                                            disabled={rows.length === 1}
                                            className={styles.deleteBtn}
                                            title="Remove Condition"
                                        >
                                            <Trash2 className={styles.deleteIcon} size={16} />
                                        </button>
                                    </div>
                                ))}
                            </div>

                            <button
                                type="button"
                                onClick={handleAddRow}
                                className={styles.addRowBtn}
                            >
                                <Plus className={styles.addIcon} size={14} /> Add Condition Row
                            </button>
                        </div>

                        {/* Sensor Scope */}
                        <div className={styles.scopeSection}>
                            <label className={styles.label}>Sensor Scope</label>
                            <div className={styles.radioGroup}>
                                <label className={styles.radioLabel}>
                                    <input
                                        type="radio"
                                        checked={sensorScope === 'all'}
                                        onChange={() => setSensorScope('all')}
                                        className={styles.radioInput}
                                    />
                                    All Fleet Sensors
                                </label>
                                <label className={styles.radioLabel}>
                                    <input
                                        type="radio"
                                        checked={sensorScope === 'specific'}
                                        onChange={() => setSensorScope('specific')}
                                        className={styles.radioInput}
                                    />
                                    Restrict to Specific Sensor
                                </label>
                            </div>

                            {sensorScope === 'specific' && (
                                <select
                                    value={selectedSensorId || ''}
                                    onChange={(e) => setSelectedSensorId(Number(e.target.value) || null)}
                                    className={styles.select}
                                >
                                    <option value="">-- Select Sensor --</option>
                                    {sensors.map(s => (
                                        <option key={s.id} value={s.id}>{s.hostname || s.name || `Sensor ID ${s.id}`}</option>
                                    ))}
                                </select>
                            )}
                        </div>

                        {/* Shadow mode warning badge */}
                        <div className={styles.warningBox}>
                            <Info className={styles.infoIcon} size={16} />
                            <div>
                                <strong className={styles.warningBoxTitle}>Manual Rule Baseline Shadow mode:</strong>
                                <p className={styles.warningBoxDesc}>
                                    Manual rules automatically start with a 1-day Shadow validation window to preview target telemetry impact without active filtering.
                                </p>
                            </div>
                        </div>
                    </div>

                    {/* Summary / Preview Right Side */}
                    <div className={styles.previewSection}>
                        <h3 className={styles.previewTitle}>Exclusion Preview & Impact</h3>

                        {/* Impact Stats */}
                        {impactLoading ? (
                            <div className={styles.loadingState}>
                                Calculating fleet telemetry blast radius...
                            </div>
                        ) : impact ? (
                            <div className={styles.previewStats}>
                                <div className={styles.impactCard}>
                                    <div className={styles.impactLabel}>Matched Telemetry Events (7d)</div>
                                    <div className={styles.impactValue} style={{ color: impact.matched_events_7d > 50 ? '#ef4444' : '#10b981' }}>
                                        {impact.matched_events_7d}
                                    </div>
                                    <p className={styles.impactDesc}>
                                        This rule would have suppressed {impact.matched_events_7d} raw logs in the last week.
                                    </p>
                                </div>

                                <div className={styles.impactCard}>
                                    <div className={styles.impactLabel}>Suppressed Alerts Preview (7d)</div>
                                    <div className={styles.impactValue} style={{ fontSize: '1.25rem' }}>
                                        {impact.matched_alerts_7d} alerts
                                    </div>
                                </div>

                                {impact.top_processes && impact.top_processes.length > 0 && (
                                    <div className={styles.topProcessesCard}>
                                        <div className={styles.topProcessesTitle}>Top Impacted Processes</div>
                                        <div className={styles.processList}>
                                            {impact.top_processes.map(p => <div key={p} className={styles.processItem}>{p}</div>)}
                                        </div>
                                    </div>
                                )}
                            </div>
                        ) : (
                            <div className={styles.emptyPreview}>
                                Configure matching condition fields to preview blast-radius reports.
                            </div>
                        )}

                        {/* Local Validation Warnings & Errors */}
                        {validation && (
                            <div className={styles.validationSection}>
                                {validation.errors.map((err, i) => (
                                    <div key={i} className={`${styles.valBox} ${styles.valError}`}>
                                        <AlertTriangle className={styles.valIcon} size={16} />
                                        <span>{err}</span>
                                    </div>
                                ))}
                                {validation.warnings.map((warn, i) => (
                                    <div key={i} className={`${styles.valBox} ${styles.valWarning}`}>
                                        <AlertTriangle className={styles.valIcon} size={16} />
                                        <span>{warn}</span>
                                    </div>
                                ))}
                                {validation.valid && validation.errors.length === 0 && (
                                    <div className={`${styles.valBox} ${styles.valSuccess}`}>
                                        <Shield className={styles.valIcon} size={16} />
                                        <span>Rule schema is valid and safe to save.</span>
                                    </div>
                                )}
                            </div>
                        )}
                    </div>
                </div>

                {/* Footer Buttons */}
                <div className={styles.footer}>
                    <button
                        type="button"
                        onClick={onClose}
                        className={`${styles.btn} ${styles.btnSecondary}`}
                    >
                        Cancel
                    </button>
                    <button
                        type="button"
                        onClick={handleSave}
                        disabled={submitting || validation?.valid === false}
                        className={`${styles.btn} ${styles.btnPrimary}`}
                    >
                        {submitting ? 'Saving...' : 'Deploy Exclusion Rule'}
                    </button>
                </div>
            </div>
        </Modal>
    );
}
