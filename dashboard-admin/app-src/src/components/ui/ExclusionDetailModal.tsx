'use client';

import { useEffect, useState } from 'react';
import { X, ShieldAlert, AlertTriangle, ShieldCheck, Calendar, Eye, Power, Trash2 } from 'lucide-react';
import styles from './ExclusionDetailModal.module.css';
import { exclusionsService } from '@/lib/api-services';
import Badge from './Badge';

interface ExclusionDetailModalProps {
    exclusionName: string;
    isOpen: boolean;
    onClose: () => void;
    onChanged?: () => void;
}

export default function ExclusionDetailModal({ exclusionName, isOpen, onClose, onChanged }: ExclusionDetailModalProps) {
    const [loading, setLoading] = useState(true);
    const [exclusion, setExclusion] = useState<any | null>(null);
    const [submitting, setSubmitting] = useState(false);
    const [error, setError] = useState<string | null>(null);

    useEffect(() => {
        if (isOpen && exclusionName) {
            fetchExclusion();
        }
    }, [isOpen, exclusionName]);

    const fetchExclusion = async () => {
        setLoading(true);
        setError(null);
        try {
            const list = await exclusionsService.getExclusions();
            let found = list.find((e: any) => e.name === exclusionName);
            if (!found) {
                try {
                    const pendingList = await exclusionsService.getPendingExclusions();
                    found = pendingList.find((e: any) => e.name === exclusionName);
                } catch (pendingErr) {
                    console.warn('Failed to fetch pending exclusions:', pendingErr);
                }
            }
            if (found) {
                setExclusion(found);
            } else {
                setError(`Could not locate active or pending exclusion matching: "${exclusionName}"`);
            }
        } catch (err: any) {
            console.error('Failed to load exclusions:', err);
            setError('Failed to fetch exclusions from system.');
        } finally {
            setLoading(false);
        }
    };

    const handleToggleState = async () => {
        if (!exclusion || submitting) return;
        setSubmitting(true);
        try {
            const updated = await exclusionsService.updateExclusion(exclusion.id, {
                isEnabled: !exclusion.isEnabled
            });
            setExclusion(updated);
            if (onChanged) onChanged();
        } catch (err: any) {
            console.error('Failed to update exclusion state:', err);
            alert('Failed to update exclusion state.');
        } finally {
            setSubmitting(false);
        }
    };

    const handleDelete = async () => {
        if (!exclusion || submitting) return;
        if (!window.confirm(`Are you sure you want to permanently delete the exclusion "${exclusion.name}"?`)) return;
        setSubmitting(true);
        try {
            await exclusionsService.deleteExclusion(exclusion.id);
            if (onChanged) onChanged();
            onClose();
        } catch (err: any) {
            console.error('Failed to delete exclusion:', err);
            alert('Failed to delete exclusion.');
        } finally {
            setSubmitting(false);
        }
    };

    const handleApprove = async () => {
        if (!exclusion || submitting) return;
        setSubmitting(true);
        try {
            const updated = await exclusionsService.approveFromAlert(exclusion.id);
            setExclusion(updated);
            if (onChanged) onChanged();
        } catch (err: any) {
            console.error('Failed to approve exclusion:', err);
            alert('Failed to approve exclusion.');
        } finally {
            setSubmitting(false);
        }
    };

    const handleReject = async () => {
        if (!exclusion || submitting) return;
        if (!window.confirm(`Are you sure you want to reject and delete this baseline request?`)) return;
        setSubmitting(true);
        try {
            await exclusionsService.rejectFromAlert(exclusion.id);
            if (onChanged) onChanged();
            onClose();
        } catch (err: any) {
            console.error('Failed to reject exclusion:', err);
            alert('Failed to reject exclusion.');
        } finally {
            setSubmitting(false);
        }
    };

    const getLeavesList = () => {
        if (!exclusion?.conditions) return [];
        const leaves: any[] = [];
        const extract = (c: any) => {
            if (!c) return;
            if (c.operator && ['and', 'or', 'not'].includes(c.operator.toLowerCase()) && Array.isArray(c.conditions)) {
                c.conditions.forEach(extract);
            } else if (c.field) {
                leaves.push(c);
            }
        };
        extract(exclusion.conditions);
        return leaves;
    };

    if (!isOpen) return null;

    const leaves = getLeavesList();

    // Check if shadow period is active
    const isShadowActive = exclusion?.shadowUntil && new Date(exclusion.shadowUntil) > new Date();

    return (
        <div className={styles.overlay} onClick={onClose}>
            <div className={styles.modal} onClick={(e) => e.stopPropagation()}>
                <div className={styles.header}>
                    <div className={styles.headerTitle}>
                        <ShieldCheck className={styles.titleIcon} size={22} />
                        <h2 className={styles.title}>Exclusion Details</h2>
                    </div>
                    <button className={styles.closeBtn} onClick={onClose}>
                        <X size={18} />
                    </button>
                </div>

                <div className={styles.content}>
                    {loading ? (
                        <div className={styles.loadingArea}>
                            <div className={styles.spinner}></div>
                            <span>Retrieving exclusion details...</span>
                        </div>
                    ) : error ? (
                        <div className={styles.errorState}>
                            <AlertTriangle size={36} />
                            <span>{error}</span>
                        </div>
                    ) : exclusion ? (
                        <>
                            {/* Meta Metrics */}
                            <div className={styles.metaGrid}>
                                <div className={styles.metaCard}>
                                    <span className={styles.metaLabel}>Rule Name</span>
                                    <div className={styles.metaVal}>{exclusion.name}</div>
                                </div>

                                <div className={styles.metaCard}>
                                    <span className={styles.metaLabel}>State & Scope</span>
                                    <div className={styles.badgeRow}>
                                        <Badge variant={exclusion.isEnabled ? 'active' : 'inactive'}>
                                            {exclusion.isEnabled ? 'Enabled' : 'Disabled'}
                                        </Badge>
                                        <Badge variant={exclusion.source.startsWith('api') ? 'acknowledged' : 'active'}>
                                            {exclusion.source}
                                        </Badge>
                                        {isShadowActive && (
                                            <Badge variant="warning">
                                                Shadow
                                            </Badge>
                                        )}
                                    </div>
                                </div>

                                <div className={styles.metaCard}>
                                    <span className={styles.metaLabel}>Telemetry Hits (All Time)</span>
                                    <div className={styles.metaVal} style={{ fontSize: '1.25rem', color: '#10b981' }}>
                                        {exclusion.hitCount || 0}
                                    </div>
                                    {exclusion.lastHitAt && (
                                        <span style={{ fontSize: '0.75rem', color: '#9ca3af' }}>
                                            Last hit: {new Date(exclusion.lastHitAt).toLocaleDateString()}
                                        </span>
                                    )}
                                </div>

                                <div className={styles.metaCard}>
                                    <span className={styles.metaLabel}>Lifespan Policy</span>
                                    {isShadowActive ? (
                                        <div className={styles.metaVal} style={{ fontSize: '0.8rem', color: '#f59e0b' }}>
                                            Shadowing until: {new Date(exclusion.shadowUntil).toLocaleString()}
                                        </div>
                                    ) : (
                                        <div className={styles.metaVal} style={{ fontSize: '0.8rem', color: '#9ca3af' }}>
                                            Shadow Mode Completed. Rule is Enforced.
                                        </div>
                                    )}
                                    {exclusion.revalidateAfter && (
                                        <span style={{ fontSize: '0.75rem', color: '#a5b4fc', display: 'block', marginTop: '4px' }}>
                                            Re-validation due: {new Date(exclusion.revalidateAfter).toLocaleDateString()}
                                        </span>
                                    )}
                                    {exclusion.expiresAt && (
                                        <span style={{ fontSize: '0.75rem', color: '#f87171', display: 'block', marginTop: '4px' }}>
                                            Expires: {new Date(exclusion.expiresAt).toLocaleString()}
                                        </span>
                                    )}
                                </div>
                            </div>

                            {/* Description */}
                            {exclusion.description && (
                                <div className={styles.conditionsBox}>
                                    <h3 className={styles.sectionTitle}>Description</h3>
                                    <p style={{ fontSize: '0.85rem', color: '#d1d5db', margin: 0, lineHeight: 1.4 }}>
                                        {exclusion.description}
                                    </p>
                                </div>
                            )}

                            {/* Conditions preview */}
                            <div className={styles.conditionsBox}>
                                <h3 className={styles.sectionTitle}>Match Conditions</h3>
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
                        </>
                    ) : null}
                </div>

                <div className={styles.footer}>
                    <button className={`${styles.btn} ${styles.btnSec}`} onClick={onClose} disabled={submitting}>
                        Close
                    </button>
                    {exclusion && (
                        <>
                            {exclusion.source === 'from_alert' && !exclusion.autoApproved ? (
                                <>
                                    <button
                                        className={styles.btn}
                                        onClick={handleApprove}
                                        disabled={submitting}
                                        style={{ display: 'inline-flex', alignItems: 'center', gap: '6px', backgroundColor: '#10b981', color: 'white' }}
                                    >
                                        <ShieldCheck size={14} />
                                        Approve & Enable
                                    </button>
                                    <button
                                        className={`${styles.btn} ${styles.btnDanger}`}
                                        onClick={handleReject}
                                        disabled={submitting}
                                        style={{ display: 'inline-flex', alignItems: 'center', gap: '6px' }}
                                    >
                                        <X size={14} />
                                        Reject Request
                                    </button>
                                </>
                            ) : (
                                <>
                                    <button
                                        className={`${styles.btn} ${styles.btnSec}`}
                                        onClick={handleToggleState}
                                        disabled={submitting}
                                        style={{ display: 'inline-flex', alignItems: 'center', gap: '6px' }}
                                    >
                                        <Power size={14} />
                                        {exclusion.isEnabled ? 'Disable Rule' : 'Enable Rule'}
                                    </button>
                                    <button
                                        className={`${styles.btn} ${styles.btnDanger}`}
                                        onClick={handleDelete}
                                        disabled={submitting}
                                        style={{ display: 'inline-flex', alignItems: 'center', gap: '6px' }}
                                    >
                                        <Trash2 size={14} />
                                        Delete
                                    </button>
                                </>
                            )}
                        </>
                    )}
                </div>
            </div>
        </div>
    );
}
