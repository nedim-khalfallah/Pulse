'use client';

import { useEffect, useState, useCallback } from 'react';
import {
    ShieldAlert,
    ShieldCheck,
    Activity,
    Clock,
    Power,
    Check,
    Trash2,
    RefreshCw,
    Search,
    ChevronDown,
    ChevronUp,
    HelpCircle,
    Info,
    Eye,
    FileText,
    Settings,
    BookOpen,
    Plus
} from 'lucide-react';
import { exclusionsService } from '@/lib/api-services';
import { useTranslation } from '@/i18n/provider';
import ExclusionDetailModal from '@/components/ui/ExclusionDetailModal';
import CreateExclusionModal from '@/components/ui/CreateExclusionModal';
import styles from './exclusions.module.css';

interface Exclusion {
    id: number;
    name: string;
    description: string;
    conditions: any;
    source: string;
    isEnabled: boolean;
    hitCount: number;
    lastHitAt?: string;
    revalidateAfter?: string;
    shadowUntil?: string;
}

export default function AdminExclusionsPage() {
    const { t } = useTranslation();
    const [loading, setLoading] = useState(true);
    const [exclusions, setExclusions] = useState<Exclusion[]>([]);
    const [pendingExclusions, setPendingExclusions] = useState<Exclusion[]>([]);
    const [activeTab, setActiveTab] = useState<'enforced' | 'pending'>('enforced');
    const [searchQuery, setSearchQuery] = useState('');
    const [sourceFilter, setSourceFilter] = useState('all');
    
    // Modal & FAQ states
    const [isCreateOpen, setIsCreateOpen] = useState(false);
    const [selectedExclusionName, setSelectedExclusionName] = useState<string | null>(null);
    const [isDetailOpen, setIsDetailOpen] = useState(false);
    const [submittingId, setSubmittingId] = useState<number | null>(null);
    const [faqOpen, setFaqOpen] = useState<Record<string, boolean>>({
        how_draft: false,
        scopes: false,
        vt_check: false
    });

    const toggleFaq = (key: string) => {
        setFaqOpen(prev => ({ ...prev, [key]: !prev[key] }));
    };

    const fetchData = useCallback(async (silent = false) => {
        if (!silent) setLoading(true);
        try {
            const [data, pendingData] = await Promise.all([
                exclusionsService.getExclusions(),
                exclusionsService.getPendingExclusions()
            ]);
            setExclusions(data || []);
            setPendingExclusions(pendingData || []);
        } catch (error) {
            console.error('Failed to fetch client exclusions:', error);
        } finally {
            if (!silent) setLoading(false);
        }
    }, []);

    useEffect(() => {
        fetchData();
        const interval = setInterval(() => {
            fetchData(true);
        }, 30000);
        return () => clearInterval(interval);
    }, [fetchData]);

    const handleToggleRule = async (rule: Exclusion) => {
        if (submittingId !== null) return;
        setSubmittingId(rule.id);
        try {
            await exclusionsService.updateExclusion(rule.id, { isEnabled: !rule.isEnabled });
            await fetchData(true);
        } catch (err) {
            console.error('Failed to toggle rule state:', err);
            alert('Failed to update exclusion state.');
        } finally {
            setSubmittingId(null);
        }
    };

    const handleDeleteRule = async (rule: Exclusion) => {
        if (submittingId !== null) return;
        if (!window.confirm(`Are you sure you want to permanently delete the exclusion "${rule.name}"?`)) return;
        setSubmittingId(rule.id);
        try {
            await exclusionsService.deleteExclusion(rule.id);
            await fetchData();
        } catch (err) {
            console.error('Failed to delete rule:', err);
            alert('Failed to delete exclusion.');
        } finally {
            setSubmittingId(null);
        }
    };

    const handleExport = async () => {
        try {
            const blob = await exclusionsService.exportAuditLog();
            const url = window.URL.createObjectURL(blob);
            const a = document.createElement('a');
            a.href = url;
            a.download = `exclusions_audit_${new Date().toISOString().split('T')[0]}.csv`;
            document.body.appendChild(a);
            a.click();
            window.URL.revokeObjectURL(url);
            document.body.removeChild(a);
        } catch (err) {
            console.error('Failed to export CSV:', err);
            alert('Failed to export CSV: unauthorized or server error.');
        }
    };


    const formatConditions = (cond: any): string => {
        if (!cond) return 'None';
        const leaves: any[] = [];
        const extract = (c: any) => {
            if (!c) return;
            if (c.operator && ['and', 'or', 'not'].includes(c.operator.toLowerCase()) && Array.isArray(c.conditions)) {
                c.conditions.forEach(extract);
            } else if (c.field) {
                leaves.push(c);
            }
        };
        extract(cond);
        if (leaves.length === 0) return 'None';
        return leaves.map(l => `${l.field} ${l.operator} '${l.value}'`).join(' AND ');
    };

    const getSourceLabel = (src: string) => {
        switch (src) {
            case 'manual': return 'Manual';
            case 'from_alert': return 'From Alert';
            case 'api_circl': return 'NSRL / CIRCL';
            case 'api_virustotal': return 'VirusTotal';
            case 'cross_client': return 'Cross-Client';
            default: return src;
        }
    };

    const currentList = activeTab === 'enforced' ? exclusions : pendingExclusions;

    // Filter rules
    const filteredExclusions = currentList.filter(rule => {
        const q = searchQuery.toLowerCase();
        const matchesSearch = 
            rule.name.toLowerCase().includes(q) ||
            (rule.description && rule.description.toLowerCase().includes(q)) ||
            formatConditions(rule.conditions).toLowerCase().includes(q);

        if (!matchesSearch) return false;

        if (sourceFilter !== 'all' && rule.source !== sourceFilter) {
            return false;
        }

        return true;
    });

    // Compute Stats
    const totalCount = exclusions.length;
    const activeCount = exclusions.filter(r => r.isEnabled).length;
    const shadowCount = exclusions.filter(r => r.shadowUntil && new Date(r.shadowUntil) > new Date()).length;

    if (loading) {
        return (
            <div className="flex items-center justify-center min-h-[60vh]">
                <div className="text-lg text-text-secondary animate-pulse">Loading exclusions policies...</div>
            </div>
        );
    }

    return (
        <div className={styles.page}>
            {/* Header */}
            <div className={styles.header}>
                <div>
                    <h1 className={styles.title}>
                        Exclusion Policies Control Panel
                    </h1>
                    <p className={styles.subtitle}>
                        Baseline trusted endpoint processes, suppress telemetry false positives, and verify auto-enrichment policies.
                    </p>
                </div>
                <div style={{ display: 'flex', gap: '0.75rem' }}>
                    <button
                        onClick={() => setIsCreateOpen(true)}
                        className={styles.syncBtn}
                        style={{ backgroundColor: 'var(--brand-teal, #0d9488)', color: 'white', borderColor: 'transparent' }}
                    >
                        <Plus className="w-3.5 h-3.5" />
                        New Exclusion Rule
                    </button>
                    <button
                        onClick={() => fetchData()}
                        className={styles.syncBtn}
                    >
                        <RefreshCw className="w-3.5 h-3.5" />
                        Sync Baseline
                    </button>
                </div>
            </div>

            {/* Dynamic Hero Protection Status Banner */}
            <div className={styles.heroStatusCard}>
                <div className={styles.heroStatusIconWrap}>
                    <ShieldCheck size={32} />
                </div>
                <div className={styles.heroStatusContent}>
                    <h2 className={styles.heroStatusTitle}>
                        Client Baseline Shield Active
                    </h2>
                    <p className={styles.heroStatusDesc}>
                        Exclusions prevent trusted background agents from raising alerts, ensuring high fidelity alarms. Active baseline rules bypass engine filters.
                    </p>
                    <div className={styles.heroStatusChips}>
                        <span className={styles.statusChip}>
                            Active Rules: {activeCount} / {totalCount}
                        </span>
                        <span className={styles.statusChip}>
                            Shadow Mode: {shadowCount}
                        </span>
                        <span className={styles.statusChip}>
                            Scope: Client Account
                        </span>
                    </div>
                </div>
            </div>

            {/* Main Layout Grid */}
            <div className={styles.dashboardGrid}>
                
                {/* Left Side: Policies Table & Filters */}
                <div style={{ display: 'flex', flexDirection: 'column', gap: '1.5rem' }}>
                    
                    {/* Tab Switcher */}
                    <div style={{ display: 'flex', borderBottom: '1px solid var(--border-color, #374151)', gap: '1rem', marginBottom: '-0.5rem' }}>
                        <button
                            onClick={() => { setActiveTab('enforced'); setSourceFilter('all'); }}
                            style={{
                                padding: '0.75rem 1rem',
                                background: 'none',
                                border: 'none',
                                borderBottom: activeTab === 'enforced' ? '2px solid #3b82f6' : '2px solid transparent',
                                color: activeTab === 'enforced' ? 'var(--text-primary)' : 'var(--text-tertiary, #9ca3af)',
                                fontWeight: 700,
                                cursor: 'pointer'
                            }}
                        >
                            Enforced Baseline ({exclusions.length})
                        </button>
                        <button
                            onClick={() => { setActiveTab('pending'); setSourceFilter('all'); }}
                            style={{
                                padding: '0.75rem 1rem',
                                background: 'none',
                                border: 'none',
                                borderBottom: activeTab === 'pending' ? '2px solid #3b82f6' : '2px solid transparent',
                                color: activeTab === 'pending' ? 'var(--text-primary)' : 'var(--text-tertiary, #9ca3af)',
                                fontWeight: 700,
                                cursor: 'pointer',
                                display: 'inline-flex',
                                alignItems: 'center',
                                gap: '6px'
                            }}
                        >
                            Pending Baseline Reviews ({pendingExclusions.length})
                            {pendingExclusions.length > 0 && (
                                <span style={{
                                    backgroundColor: '#ef4444',
                                    color: 'white',
                                    borderRadius: '9999px',
                                    padding: '2px 6px',
                                    fontSize: '10px',
                                    fontWeight: 700
                                }}>
                                    {pendingExclusions.length}
                                </span>
                            )}
                        </button>
                    </div>

                    {/* Filters bar */}
                    <div className={styles.filterBar}>
                        <div className={styles.searchWrapper}>
                            <Search className={styles.searchIcon} size={18} />
                            <input
                                type="text"
                                placeholder="Search baseline rules..."
                                className={styles.searchInput}
                                value={searchQuery}
                                onChange={(e) => setSearchQuery(e.target.value)}
                            />
                        </div>

                        <select
                            value={sourceFilter}
                            onChange={(e) => setSourceFilter(e.target.value)}
                            className={styles.filterSelect}
                        >
                            <option value="all">All Sources</option>
                            <option value="manual">Manual Rules</option>
                            <option value="from_alert">From Alert</option>
                            <option value="api_circl">CIRCL NSRL Hits</option>
                            <option value="api_virustotal">VirusTotal Auto-approves</option>
                            <option value="cross_client">Cross-Client Promotions</option>
                        </select>
                    </div>

                    {/* Rules Card & Table */}
                    <div className={styles.card}>
                        <div className={styles.cardHeader}>
                            <div className={styles.cardTitleWrap}>
                                <ShieldAlert className={styles.cardIcon} size={18} />
                                <h3 className={styles.cardTitle}>
                                    {activeTab === 'enforced' ? 'Active Exclusion Registry' : 'Pending Baseline Reviews'}
                                </h3>
                            </div>
                            <span className={styles.cardSubtitle}>{filteredExclusions.length} matched policies</span>
                        </div>

                        {filteredExclusions.length === 0 ? (
                            <div style={{ textAlign: 'center', padding: '3rem 1rem' }}>
                                <ShieldAlert style={{ width: '48px', height: '48px', margin: '0 auto 12px', opacity: 0.15 }} />
                                <h4 style={{ fontWeight: 700, color: 'var(--text-primary)', marginBottom: '4px' }}>
                                    {activeTab === 'enforced' ? 'No exclusion rules match filters' : 'No pending baseline reviews'}
                                </h4>
                                <p style={{ fontSize: '12px', color: 'var(--text-tertiary)' }}>
                                    {activeTab === 'enforced' 
                                        ? 'Adjust criteria or add rules in telemetry incident pages' 
                                        : 'Alert false positives will appear here pending administrator approval'}
                                </p>
                            </div>
                        ) : (
                            <div className={styles.tableContainer}>
                                <table className={styles.table}>
                                    <thead>
                                        <tr>
                                            <th>Policy Details</th>
                                            <th>Source</th>
                                            <th>Conditions</th>
                                            <th style={{ textAlign: 'center' }}>Hits</th>
                                            <th>Shadow Policy</th>
                                            <th style={{ textAlign: 'right' }}>Actions</th>
                                        </tr>
                                    </thead>
                                    <tbody>
                                        {filteredExclusions.map((rule) => {
                                            const isShadow = rule.shadowUntil && new Date(rule.shadowUntil) > new Date();
                                            return (
                                                <tr key={rule.id}>
                                                    {/* Details */}
                                                    <td style={{ maxWidth: '280px' }}>
                                                        <div style={{ fontWeight: 700, color: 'var(--text-primary)', fontSize: '0.875rem' }}>{rule.name}</div>
                                                        <div style={{ fontSize: '11px', color: 'var(--text-tertiary)', marginTop: '2px', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }} title={rule.description}>
                                                            {rule.description || 'No description provided.'}
                                                        </div>
                                                    </td>

                                                    {/* Source */}
                                                    <td>
                                                        <span className={`${styles.badgeSource} ${rule.source.startsWith('api') ? styles.badgeSourceGreen : styles.badgeSourceBlue}`}>
                                                            {getSourceLabel(rule.source)}
                                                        </span>
                                                    </td>

                                                    {/* Conditions */}
                                                    <td>
                                                        <div className={styles.conditionBlock} title={formatConditions(rule.conditions)}>
                                                            {formatConditions(rule.conditions)}
                                                        </div>
                                                    </td>

                                                    {/* Hits */}
                                                    <td style={{ textAlign: 'center', fontWeight: 600, color: 'var(--text-secondary)' }}>
                                                        {rule.hitCount || 0}
                                                    </td>

                                                    {/* Shadow */}
                                                    <td>
                                                        {isShadow ? (
                                                            <span style={{ color: 'var(--status-high)', fontWeight: 600, display: 'inline-flex', alignItems: 'center', gap: '4px' }}>
                                                                <Clock size={12} />
                                                                Shadow
                                                            </span>
                                                        ) : (
                                                            <span style={{ color: 'var(--status-healthy)', fontWeight: 600, display: 'inline-flex', alignItems: 'center', gap: '4px' }}>
                                                                <Check size={12} />
                                                                Enforced
                                                            </span>
                                                        )}
                                                    </td>

                                                    {/* Actions */}
                                                    <td>
                                                        <div className={styles.actionsCell}>
                                                            <button
                                                                onClick={() => {
                                                                    setSelectedExclusionName(rule.name);
                                                                    setIsDetailOpen(true);
                                                                }}
                                                                className={styles.actionBtn}
                                                                title="View Details"
                                                            >
                                                                <Eye size={14} />
                                                            </button>

                                                            {activeTab === 'pending' ? (
                                                                <>
                                                                    <button
                                                                        onClick={async () => {
                                                                            if (submittingId !== null) return;
                                                                            setSubmittingId(rule.id);
                                                                            try {
                                                                                await exclusionsService.approveFromAlert(rule.id);
                                                                                await fetchData(true);
                                                                            } catch (err) {
                                                                                console.error('Failed to approve rule:', err);
                                                                                alert('Failed to approve rule.');
                                                                            } finally {
                                                                                setSubmittingId(null);
                                                                            }
                                                                        }}
                                                                        disabled={submittingId !== null}
                                                                        className={styles.actionBtn}
                                                                        style={{ color: 'var(--status-success, #10b981)' }}
                                                                        title="Approve & Enable"
                                                                    >
                                                                        <Check size={14} />
                                                                    </button>
                                                                    <button
                                                                        onClick={async () => {
                                                                            if (submittingId !== null) return;
                                                                            if (!window.confirm('Reject and delete this baseline request?')) return;
                                                                            setSubmittingId(rule.id);
                                                                            try {
                                                                                await exclusionsService.rejectFromAlert(rule.id);
                                                                                await fetchData(true);
                                                                            } catch (err) {
                                                                                console.error('Failed to reject rule:', err);
                                                                                alert('Failed to reject rule.');
                                                                            } finally {
                                                                                setSubmittingId(null);
                                                                            }
                                                                        }}
                                                                        disabled={submittingId !== null}
                                                                        className={`${styles.actionBtn} ${styles.actionBtnDanger}`}
                                                                        title="Reject baseline request"
                                                                    >
                                                                        <Trash2 size={14} />
                                                                    </button>
                                                                </>
                                                            ) : (
                                                                <>
                                                                    <button
                                                                        onClick={() => handleToggleRule(rule)}
                                                                        disabled={submittingId !== null}
                                                                        className={styles.actionBtn}
                                                                        style={{ color: rule.isEnabled ? 'var(--status-success)' : 'var(--text-tertiary)' }}
                                                                        title={rule.isEnabled ? 'Disable rule' : 'Enable rule'}
                                                                    >
                                                                        <Power size={14} />
                                                                    </button>
                                                                    <button
                                                                        onClick={() => handleDeleteRule(rule)}
                                                                        disabled={submittingId !== null}
                                                                        className={`${styles.actionBtn} ${styles.actionBtnDanger}`}
                                                                        title="Delete rule"
                                                                    >
                                                                        <Trash2 size={14} />
                                                                    </button>
                                                                </>
                                                            )}
                                                        </div>
                                                    </td>
                                                </tr>
                                            );
                                        })}
                                    </tbody>
                                </table>
                            </div>
                        )}
                    </div>
                </div>

                {/* Right Side: Policy Info, Help Guide, FAQs */}
                <div style={{ display: 'flex', flexDirection: 'column', gap: '1.5rem' }}>
                    
                    {/* Guidelines Card */}
                    <div className={styles.card}>
                        <div className={styles.cardHeader}>
                            <div className={styles.cardTitleWrap}>
                                <BookOpen className={styles.cardIcon} size={18} />
                                <h3 className={styles.cardTitle}>
                                    Policy Guidelines
                                </h3>
                            </div>
                        </div>
                        <div style={{ display: 'flex', flexDirection: 'column', gap: '1rem' }}>
                            <div className={styles.guidelineItem}>
                                <div style={{ color: 'var(--status-high)', marginTop: '2px' }}><Info size={14} /></div>
                                <div className={styles.guidelineText}>
                                    <strong className={styles.guidelineTitle}>Shadow Mode Baseline</strong>
                                    Rules placed in Shadow mode track hits dynamically but will not filter telemetry alerts. Ideal for verifying false-positive rates without creating blind spots.
                                </div>
                            </div>
                            <div className={styles.guidelineItem}>
                                <div style={{ color: 'var(--color-sage)', marginTop: '2px' }}><Clock size={14} /></div>
                                <div className={styles.guidelineText}>
                                    <strong className={styles.guidelineTitle}>Revalidation Lifespan</strong>
                                    All policies are audited against lifespan limits. Ensure to regularly recheck rules to verify software versions or retired administrative scripts.
                                </div>
                            </div>
                            <div className={styles.guidelineItem}>
                                <div style={{ color: 'var(--status-success)', marginTop: '2px' }}><ShieldCheck size={14} /></div>
                                <div className={styles.guidelineText}>
                                    <strong className={styles.guidelineTitle}>Auto-Enrichment Gates</strong>
                                    Virustotal and CIRCL auto-approvals verify signature certificates on files before flagging alerts. These rules are marked with API source tags.
                                </div>
                            </div>
                        </div>
                    </div>

                    {/* Interactive FAQ Card */}
                    <div className={styles.card}>
                        <div className={styles.cardHeader}>
                            <div className={styles.cardTitleWrap}>
                                <HelpCircle className={styles.cardIcon} size={18} />
                                <h3 className={styles.cardTitle}>
                                    Exclusion FAQ Help
                                </h3>
                            </div>
                        </div>
                        <div className={styles.faqSection}>
                            
                            <div className={styles.faqItem}>
                                <button className={styles.faqQuestion} onClick={() => toggleFaq('how_draft')}>
                                    <span>How do I draft an exclusion rule?</span>
                                    {faqOpen['how_draft'] ? <ChevronUp size={14} /> : <ChevronDown size={14} />}
                                </button>
                                {faqOpen['how_draft'] && (
                                    <div className={styles.faqAnswer}>
                                        Navigate to the Alerts console. For any false-positive alert, click "View Details", and choose "Exclude Binary". This opens the draft modal pre-populated with processes.
                                    </div>
                                )}
                            </div>

                            <div className={styles.faqItem}>
                                <button className={styles.faqQuestion} onClick={() => toggleFaq('scopes')}>
                                    <span>Client-scoped vs Sensor-scoped?</span>
                                    {faqOpen['scopes'] ? <ChevronUp size={14} /> : <ChevronDown size={14} />}
                                </button>
                                {faqOpen['scopes'] && (
                                    <div className={styles.faqAnswer}>
                                        Client exclusions apply to all sensors within your organization fleet. Sensor-scoped exclusions restrict the baseline rule to a single critical machine.
                                    </div>
                                )}
                            </div>

                            <div className={styles.faqItem}>
                                <button className={styles.faqQuestion} onClick={() => toggleFaq('vt_check')}>
                                    <span>What does VirusTotal check?</span>
                                    {faqOpen['vt_check'] ? <ChevronUp size={14} /> : <ChevronDown size={14} />}
                                </button>
                                {faqOpen['vt_check'] && (
                                    <div className={styles.faqAnswer}>
                                        The telemetry engine queries VirusTotal for file hashes. If a file is signed, certified, and has 0 detections, it is auto-promoted to suppress alert noise.
                                    </div>
                                )}
                            </div>
                        </div>
                    </div>

                    {/* Quick Tools Card */}
                    <div className={styles.card}>
                        <div className={styles.cardHeader}>
                            <div className={styles.cardTitleWrap}>
                                <Settings className={styles.cardIcon} size={18} />
                                <h3 className={styles.cardTitle}>
                                    Quick Tools
                                </h3>
                            </div>
                        </div>
                        <button 
                            onClick={handleExport}
                            className={styles.toolBtn}
                        >
                            <FileText size={14} />
                            Export Exclusion Audit Log (CSV)
                        </button>
                    </div>

                </div>
            </div>

            {/* Exclusion Details Modal */}
            <ExclusionDetailModal
                exclusionName={selectedExclusionName || ''}
                isOpen={isDetailOpen}
                onClose={() => {
                    setIsDetailOpen(false);
                    setSelectedExclusionName(null);
                }}
                onChanged={() => {
                    fetchData(true);
                }}
            />

            {/* Create Exclusion Modal */}
            <CreateExclusionModal
                isOpen={isCreateOpen}
                onClose={() => setIsCreateOpen(false)}
                onSuccess={() => fetchData()}
            />
        </div>
    );
}
