'use client';

import { useState, useEffect, useCallback } from 'react';
import { Plus, Trash2, Shield, Info, AlertTriangle, Play, HelpCircle } from 'lucide-react';
import Modal from './Modal';
import { exclusionsService, sensorsService } from '@/lib/api-services';
import styles from './ExclusionDraftModal.module.css'; // Let's reuse or adapt the styling to match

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
    id: number;
    name: string;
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
                        <div className="space-y-4">
                            <div>
                                <label className={styles.label}>Rule Name <span className="text-red-500">*</span></label>
                                <input
                                    type="text"
                                    placeholder="Ex: Allow Internal Developer Helper Tools"
                                    value={name}
                                    onChange={(e) => setName(e.target.value)}
                                    className={styles.input}
                                />
                            </div>

                            <div>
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
                            <div className="border-t border-border-primary/20 pt-4">
                                <div className="flex justify-between items-center mb-2">
                                    <label className={`${styles.label} flex items-center gap-1.5`}>
                                        <Shield className="w-3.5 h-3.5 text-brand-teal" /> Condition Rules
                                    </label>
                                    {rows.length > 1 && (
                                        <div className="flex items-center gap-1 bg-bg-tertiary/40 border border-border-primary/30 rounded-lg p-0.5 text-[10px] font-bold">
                                            <button
                                                type="button"
                                                onClick={() => setLogicOperator('and')}
                                                className={`px-2 py-0.5 rounded transition-all cursor-pointer ${logicOperator === 'and' ? 'bg-brand-teal text-white' : 'text-text-secondary'}`}
                                            >
                                                AND
                                            </button>
                                            <button
                                                type="button"
                                                onClick={() => setLogicOperator('or')}
                                                className={`px-2 py-0.5 rounded transition-all cursor-pointer ${logicOperator === 'or' ? 'bg-brand-teal text-white' : 'text-text-secondary'}`}
                                            >
                                                OR
                                            </button>
                                        </div>
                                    )}
                                </div>

                                <div className="space-y-2">
                                    {rows.map((row, index) => (
                                        <div key={index} className="flex gap-2 items-center">
                                            <select
                                                value={row.field}
                                                onChange={(e) => handleRowChange(index, 'field', e.target.value)}
                                                className={`${styles.select} flex-1`}
                                            >
                                                {availableFields.map(f => (
                                                    <option key={f.value} value={f.value}>{f.label}</option>
                                                ))}
                                            </select>

                                            <select
                                                value={row.operator}
                                                onChange={(e) => handleRowChange(index, 'operator', e.target.value)}
                                                className={`${styles.select} w-32`}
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
                                                className={`${styles.input} flex-[2]`}
                                            />

                                            <button
                                                type="button"
                                                onClick={() => handleRemoveRow(index)}
                                                disabled={rows.length === 1}
                                                className="p-2 text-text-secondary hover:text-red-500 disabled:opacity-30 transition-colors"
                                                title="Remove Condition"
                                            >
                                                <Trash2 className="w-4 h-4" />
                                            </button>
                                        </div>
                                    ))}
                                </div>

                                <button
                                    type="button"
                                    onClick={handleAddRow}
                                    className="mt-3 flex items-center gap-1 text-[11px] font-bold text-brand-teal hover:underline cursor-pointer"
                                >
                                    <Plus className="w-3.5 h-3.5" /> Add Condition Row
                                </button>
                            </div>

                            {/* Sensor Scope */}
                            <div className="border-t border-border-primary/20 pt-4">
                                <label className={styles.label}>Sensor Scope Scope</label>
                                <div className="flex gap-4 mt-1.5 mb-2">
                                    <label className="flex items-center gap-1.5 text-xs text-text-primary cursor-pointer select-none">
                                        <input
                                            type="radio"
                                            checked={sensorScope === 'all'}
                                            onChange={() => setSensorScope('all')}
                                        />
                                        All Fleet Sensors
                                    </label>
                                    <label className="flex items-center gap-1.5 text-xs text-text-primary cursor-pointer select-none">
                                        <input
                                            type="radio"
                                            checked={sensorScope === 'specific'}
                                            onChange={() => setSensorScope('specific')}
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
                            <div className="bg-amber-500/10 border border-amber-500/20 rounded-xl p-3 text-xs text-amber-500 flex items-start gap-2.5">
                                <Info className="w-4 h-4 mt-0.5 flex-shrink-0" />
                                <div>
                                    <strong className="font-bold">Manual Rule Baseline Shadow mode:</strong>
                                    <p className="opacity-90 mt-0.5">
                                        Manual rules automatically start with a 1-day Shadow validation window to preview target telemetry impact without active filtering.
                                    </p>
                                </div>
                            </div>
                        </div>
                    </div>

                    {/* Summary / Preview Right Side */}
                    <div className={styles.previewSection}>
                        <h3 className={styles.previewTitle}>Exclusion Preview & Impact</h3>

                        {/* Impact Stats */}
                        {impactLoading ? (
                            <div className="py-12 text-center text-text-secondary text-xs animate-pulse">
                                Calculating fleet telemetry blast radius...
                            </div>
                        ) : impact ? (
                            <div className="space-y-4">
                                <div className={styles.impactCard}>
                                    <div className={styles.impactLabel}>Matched Telemetry Events (7d)</div>
                                    <div className={`${styles.impactValue} ${impact.matched_events_7d > 50 ? 'text-red-500' : 'text-emerald-500'}`}>
                                        {impact.matched_events_7d}
                                    </div>
                                    <p className="text-[10px] text-text-muted mt-1">
                                        This rule would have suppressed {impact.matched_events_7d} raw logs in the last week.
                                    </p>
                                </div>

                                <div className={styles.impactCard}>
                                    <div className={styles.impactLabel}>Suppressed Alerts Preview (7d)</div>
                                    <div className="text-lg font-bold text-text-primary mt-1">
                                        {impact.matched_alerts_7d} alerts
                                    </div>
                                </div>

                                {impact.top_processes && impact.top_processes.length > 0 && (
                                    <div className="bg-bg-tertiary/20 p-3 rounded-lg border border-border-primary/20">
                                        <div className="text-[10px] font-bold text-text-secondary uppercase mb-1">Top Impacted Processes</div>
                                        <div className="space-y-1 text-xs">
                                            {impact.top_processes.map(p => <div key={p} className="font-mono text-brand-teal">{p}</div>)}
                                        </div>
                                    </div>
                                )}
                            </div>
                        ) : (
                            <div className="py-12 text-center text-text-muted text-xs">
                                Configure matching condition fields to preview blast-radius reports.
                            </div>
                        )}

                        {/* Local Validation Warnings & Errors */}
                        {validation && (
                            <div className="space-y-3 mt-6 border-t border-border-primary/20 pt-4">
                                {validation.errors.map((err, i) => (
                                    <div key={i} className="flex gap-2 text-xs text-status-critical bg-status-critical/10 border border-status-critical/20 p-2.5 rounded-lg font-semibold">
                                        <AlertTriangle className="w-4 h-4 flex-shrink-0" />
                                        <span>{err}</span>
                                    </div>
                                ))}
                                {validation.warnings.map((warn, i) => (
                                    <div key={i} className="flex gap-2 text-xs text-amber-500 bg-amber-500/10 border border-amber-500/20 p-2.5 rounded-lg font-semibold">
                                        <AlertTriangle className="w-4 h-4 flex-shrink-0" />
                                        <span>{warn}</span>
                                    </div>
                                ))}
                                {validation.valid && validation.errors.length === 0 && (
                                    <div className="flex gap-2 text-xs text-emerald-500 bg-emerald-500/10 border border-emerald-500/20 p-2.5 rounded-lg font-semibold">
                                        <Shield className="w-4 h-4 flex-shrink-0" />
                                        <span>Rule schema is valid and safe to save.</span>
                                    </div>
                                )}
                            </div>
                        )}
                    </div>
                </div>

                {/* Footer Buttons */}
                <div className="flex justify-end gap-3 border-t border-border-primary/25 pt-4 mt-6">
                    <button
                        type="button"
                        onClick={onClose}
                        className="px-4 py-2 border border-border-primary text-text-primary rounded-lg text-xs hover:bg-bg-tertiary/20 cursor-pointer"
                    >
                        Cancel
                    </button>
                    <button
                        type="button"
                        onClick={handleSave}
                        disabled={submitting || (validation && !validation.valid)}
                        className="px-5 py-2 bg-brand-teal text-white font-bold rounded-lg text-xs hover:bg-teal-700 disabled:opacity-50 transition-all cursor-pointer shadow border border-teal-600/20"
                    >
                        {submitting ? 'Saving...' : 'Deploy Exclusion Rule'}
                    </button>
                </div>
            </div>
        </Modal>
    );
}
