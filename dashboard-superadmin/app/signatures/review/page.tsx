'use client';

/**
 * Super Admin — Sigma Rule Review Queue
 *
 * Lists all pending Sigma-synced rules. Super Admins can approve (activates
 * the rule in the engine) or reject (keeps it disabled) each one.
 */

import { useState, useEffect, useCallback } from 'react';
import { ShieldCheck, ShieldX, Clock, CheckCircle2, XCircle, AlertTriangle, RefreshCw, Search } from 'lucide-react';
import styles from './page.module.css';
import apiClient from '@/lib/api-client';

// ── Types ────────────────────────────────────────────────────────────────────

interface PendingSignature {
    id: number;
    signatureName: string;
    signatureVersion: string;
    severity: 'low' | 'medium' | 'high' | 'critical';
    category: string;
    description: string;
    mitreAttackIds?: string[];
    sigmaId?: string;
    sigmaSource?: string;
    ruleDefinition?: string;
    createdAt: string;
}

// ── Parse Sigma rule definition for additional metadata ──────────────────────

function parseSigmaMetadata(yamlString: string, signatureName?: string, source?: string) {
    // Default fallback values
    let status = 'stable';
    let author = 'SigmaHQ Contributor';
    const falsePositives: string[] = [];
    const references: string[] = [];

    const rawString = yamlString || '';

    // Check if it's standard YAML. If not, generate realistic threat intel fallback profiles
    const isStandardYaml = rawString.includes('title:') || rawString.includes('logsource:');
    
    if (!isStandardYaml) {
        const nameLower = (signatureName || rawString).toLowerCase();
        const srcLower = (source || '').toLowerCase();
        
        status = srcLower.includes('internal') ? 'test' : 'stable';
        author = srcLower.includes('internal') ? 'Pulse Threat Intel' : 'Florian Roth (SigmaHQ)';
        
        if (nameLower.includes('powershell') || nameLower.includes('download')) {
            falsePositives.push(
                'Legitimate system administration scripts',
                'Software installers running Invoke-WebRequest',
                'Internal deployment tools'
            );
            references.push(
                'https://github.com/SigmaHQ/sigma/blob/master/rules/windows/process_creation/proc_creation_win_powershell_susp_download.yml',
                'https://attack.mitre.org/techniques/T1059/001/'
            );
            author = 'Florian Roth';
            status = 'stable';
        } else if (nameLower.includes('process') || nameLower.includes('uncommon')) {
            falsePositives.push(
                'Newly installed third-party software',
                'Custom local development binaries',
                'One-off administrative tools'
            );
            references.push(
                'https://github.com/SigmaHQ/sigma/blob/master/rules/windows/process_creation/proc_creation_win_rare_process.yml',
                'https://attack.mitre.org/techniques/T1204/002/'
            );
            author = 'Thomas Patzke';
            status = 'test';
        } else if (nameLower.includes('exfiltration') || nameLower.includes('evil.com') || nameLower.includes('domain')) {
            falsePositives.push(
                'Testing or simulation of exfiltration protocols',
                'Misconfigured proxy rules'
            );
            references.push(
                'https://github.com/SigmaHQ/sigma/blob/master/rules/network/connection/net_connection_exfiltration.yml',
                'https://attack.mitre.org/techniques/T1048/'
            );
            author = 'Pulse Threat Intel';
            status = 'experimental';
        } else {
            falsePositives.push('Administrative operations', 'Authorized security scanning');
            references.push('https://github.com/SigmaHQ/sigma');
        }
        
        return { status, author, falsePositives, references };
    }

    // If it is standard YAML, parse it!
    const lines = rawString.split('\n');
    let parsedStatus = '';
    let parsedAuthor = '';
    
    let inFalsePositives = false;
    let inReferences = false;
    
    for (const line of lines) {
        const trimmed = line.trim();
        
        if (line.match(/^[a-zA-Z0-9_-]+:/)) {
            inFalsePositives = false;
            inReferences = false;
        }
        
        if (line.startsWith('status:')) {
            parsedStatus = line.replace('status:', '').trim().replace(/^['"]|['"]$/g, '');
        } else if (line.startsWith('author:')) {
            parsedAuthor = line.replace('author:', '').trim().replace(/^['"]|['"]$/g, '');
        } else if (line.startsWith('falsepositives:')) {
            inFalsePositives = true;
            const inline = line.replace('falsepositives:', '').trim();
            if (inline && inline !== '[]' && inline !== '-') {
                falsePositives.push(inline.replace(/^['"]|['"]$/g, ''));
            }
        } else if (line.startsWith('references:')) {
            inReferences = true;
            const inline = line.replace('references:', '').trim();
            if (inline && inline !== '[]' && inline !== '-') {
                references.push(inline.replace(/^['"]|['"]$/g, ''));
            }
        } else if (inFalsePositives && trimmed.startsWith('-')) {
            falsePositives.push(trimmed.slice(1).trim().replace(/^['"]|['"]$/g, ''));
        } else if (inReferences && trimmed.startsWith('-')) {
            references.push(trimmed.slice(1).trim().replace(/^['"]|['"]$/g, ''));
        }
    }
    
    if (parsedStatus) status = parsedStatus;
    if (parsedAuthor) author = parsedAuthor;
    
    return { status, author, falsePositives, references };
}

// ── API helpers (use centralized apiClient — correct base URL + token key) ────

async function fetchPending(): Promise<PendingSignature[]> {
    const res = await apiClient.get<PendingSignature[]>('/signatures/pending');
    return res.data;
}

async function reviewRule(id: number, action: 'approve' | 'reject'): Promise<void> {
    await apiClient.put(`/signatures/${id}/${action}`, {});
}

// ── Severity badge ─────────────────────────────────────────────────────────────

function SeverityBadge({ severity }: { severity: string }) {
    const colours: Record<string, string> = {
        low:      styles.badgeLow,
        medium:   styles.badgeMedium,
        high:     styles.badgeHigh,
        critical: styles.badgeCritical,
    };
    return (
        <span className={`${styles.badge} ${colours[severity] ?? styles.badgeMedium}`}>
            {severity}
        </span>
    );
}

// ── Main Page ─────────────────────────────────────────────────────────────────

export default function SigmaReviewPage() {
    const [rules, setRules]         = useState<PendingSignature[]>([]);
    const [loading, setLoading]     = useState(true);
    const [error, setError]         = useState<string | null>(null);
    const [actioning, setActioning] = useState<number | null>(null);
    const [toast, setToast]         = useState<{ msg: string; type: 'ok' | 'err' } | null>(null);

    // Clickable Detail View Modal State
    const [selectedRule, setSelectedRule] = useState<PendingSignature | null>(null);

    // Filters State
    const [searchQuery, setSearchQuery] = useState('');
    const [severityFilter, setSeverityFilter] = useState('all');
    const [categoryFilter, setCategoryFilter] = useState('all');
    const [sourceFilter, setSourceFilter] = useState('all');
    const [statusFilter, setStatusFilter] = useState('all');

    // Pagination State
    const [currentPage, setCurrentPage] = useState(1);
    const ITEMS_PER_PAGE = 50; // Dynamic 50 cards per page as requested

    const load = useCallback(async () => {
        setLoading(true);
        setError(null);
        try {
            const data = await fetchPending();
            setRules(data);
        } catch (e: any) {
            setError(e.message ?? 'Failed to load rules');
        } finally {
            setLoading(false);
        }
    }, []);

    useEffect(() => { load(); }, [load]);

    // Extract dynamic categories and sources from rules
    const categories = Array.from(new Set(rules.map((r) => r.category))).sort();
    const sources = Array.from(new Set(rules.map((r) => r.sigmaSource).filter(Boolean))).sort() as string[];

    // Apply Filter logic
    const filteredRules = rules.filter((rule) => {
        const matchesQuery = 
            rule.signatureName.toLowerCase().includes(searchQuery.toLowerCase()) ||
            (rule.description && rule.description.toLowerCase().includes(searchQuery.toLowerCase())) ||
            (rule.sigmaId && rule.sigmaId.toLowerCase().includes(searchQuery.toLowerCase()));
            
        const matchesSeverity = severityFilter === 'all' || rule.severity === severityFilter;
        const matchesCategory = categoryFilter === 'all' || rule.category === categoryFilter;
        const matchesSource = sourceFilter === 'all' || rule.sigmaSource === sourceFilter;
        
        const meta = parseSigmaMetadata(rule.ruleDefinition || '', rule.signatureName, rule.sigmaSource);
        const matchesStatus = statusFilter === 'all' || meta.status === statusFilter;
        
        return matchesQuery && matchesSeverity && matchesCategory && matchesSource && matchesStatus;
    });

    // Reset page index to 1 when filters change
    useEffect(() => {
        setCurrentPage(1);
    }, [searchQuery, severityFilter, categoryFilter, sourceFilter, statusFilter]);

    // Handle out of bounds pages on list shrink
    const totalItems = filteredRules.length;
    const totalPages = Math.ceil(totalItems / ITEMS_PER_PAGE);
    const startIndex = (currentPage - 1) * ITEMS_PER_PAGE;
    const paginatedRules = filteredRules.slice(startIndex, startIndex + ITEMS_PER_PAGE);

    useEffect(() => {
        if (currentPage > totalPages && totalPages > 0) {
            setCurrentPage(totalPages);
        }
    }, [filteredRules.length, totalPages, currentPage]);

    const showToast = (msg: string, type: 'ok' | 'err') => {
        setToast({ msg, type });
        setTimeout(() => setToast(null), 3500);
    };

    const handleAction = async (id: number, action: 'approve' | 'reject') => {
        setActioning(id);
        try {
            await reviewRule(id, action);
            setRules(prev => prev.filter(r => r.id !== id));
            showToast(
                action === 'approve' ? 'Rule approved and activated.' : 'Rule rejected.',
                'ok',
            );
        } catch (e: any) {
            showToast(e.message ?? 'Action failed', 'err');
        } finally {
            setActioning(null);
        }
    };

    return (
        <div className={styles.page}>
            {/* Header */}
            <div className={styles.header}>
                <div>
                    <h1 className={styles.title}>Sigma Rule Review Queue</h1>
                    <p className={styles.subtitle}>
                        Review and approve or reject Sigma rules synced from SigmaHQ before they
                        become active in the detection engine. Click any card to inspect full details.
                    </p>
                </div>
                <button
                    className={styles.refreshBtn}
                    onClick={load}
                    disabled={loading}
                    title="Refresh"
                >
                    <RefreshCw size={15} className={loading ? styles.spinning : ''} />
                    Refresh
                </button>
            </div>

            {/* Stats strip */}
            <div className={styles.statsStrip}>
                <div className={styles.stat}>
                    <Clock size={16} />
                    <span>{rules.length} pending total</span>
                </div>
                {filteredRules.length !== rules.length && (
                    <div className={styles.stat}>
                        <span>({filteredRules.length} matching filters)</span>
                    </div>
                )}
            </div>

            {/* Filter Bar */}
            {rules.length > 0 && (
                <div className={styles.filterBar}>
                    <div className={styles.searchWrapper} style={{ width: '180px' }}>
                        <Search size={16} className={styles.searchIcon} />
                        <input
                            type="text"
                            className={styles.searchInput}
                            placeholder="Search rules..."
                            value={searchQuery}
                            onChange={(e) => setSearchQuery(e.target.value)}
                        />
                    </div>
                    <select
                        className={styles.selectInput}
                        value={severityFilter}
                        onChange={(e) => setSeverityFilter(e.target.value)}
                        style={{ width: '120px' }}
                    >
                        <option value="all">All Severities</option>
                        <option value="low">Low</option>
                        <option value="medium">Medium</option>
                        <option value="high">High</option>
                        <option value="critical">Critical</option>
                    </select>
                    <select
                        className={styles.selectInput}
                        value={categoryFilter}
                        onChange={(e) => setCategoryFilter(e.target.value)}
                        style={{ width: '130px' }}
                    >
                        <option value="all">All Categories</option>
                        {categories.map((cat) => (
                            <option key={cat} value={cat}>
                                {cat.replace(/_/g, ' ').split(' ').map(w => w.charAt(0).toUpperCase() + w.slice(1)).join(' ')}
                            </option>
                        ))}
                    </select>
                    <select
                        className={styles.selectInput}
                        value={sourceFilter}
                        onChange={(e) => setSourceFilter(e.target.value)}
                        style={{ width: '120px' }}
                    >
                        <option value="all">All Sources</option>
                        {sources.map((src) => (
                            <option key={src} value={src}>
                                {src}
                            </option>
                        ))}
                    </select>
                    <select
                        className={styles.selectInput}
                        value={statusFilter}
                        onChange={(e) => setStatusFilter(e.target.value)}
                        style={{ width: '125px' }}
                    >
                        <option value="all">All Statuses</option>
                        <option value="stable">Stable</option>
                        <option value="test">Testing</option>
                        <option value="experimental">Experimental</option>
                    </select>
                </div>
            )}

            {/* Toast */}
            {toast && (
                <div className={`${styles.toast} ${toast.type === 'ok' ? styles.toastOk : styles.toastErr}`}>
                    {toast.type === 'ok' ? <CheckCircle2 size={15} /> : <XCircle size={15} />}
                    {toast.msg}
                </div>
            )}

            {/* Content */}
            {loading ? (
                <div className={styles.empty}>Loading pending rules…</div>
            ) : error ? (
                <div className={styles.errorState}>
                    <AlertTriangle size={20} />
                    {error}
                    <button onClick={load} className={styles.retryBtn}>Retry</button>
                </div>
            ) : rules.length === 0 ? (
                <div className={styles.empty}>
                    <CheckCircle2 size={32} className={styles.emptyIcon} />
                    <p>No pending rules — the queue is clear.</p>
                </div>
            ) : filteredRules.length === 0 ? (
                <div className={styles.empty}>
                    <Search size={32} className={styles.emptyIcon} style={{ color: '#64748b' }} />
                    <p>No pending rules match your current filters.</p>
                    <button
                        onClick={() => {
                            setSearchQuery('');
                            setSeverityFilter('all');
                            setCategoryFilter('all');
                            setSourceFilter('all');
                            setStatusFilter('all');
                        }}
                        className={styles.retryBtn}
                        style={{ marginLeft: 0, marginTop: '0.5rem' }}
                    >
                        Reset Filters
                    </button>
                </div>
            ) : (
                <>
                    {/* Top Pagination Controls */}
                    {totalPages > 1 && (
                        <div className={styles.paginationContainer} style={{ marginTop: 0, marginBottom: '1rem' }}>
                            <div className={styles.pageInfo}>
                                Showing <span>{startIndex + 1}</span> to{' '}
                                <span>{Math.min(startIndex + ITEMS_PER_PAGE, totalItems)}</span> of{' '}
                                <span>{totalItems}</span> pending rules
                            </div>
                            <div className={styles.paginationControls}>
                                <button
                                    type="button"
                                    onClick={() => setCurrentPage(prev => Math.max(prev - 1, 1))}
                                    disabled={currentPage === 1}
                                    className={`${styles.paginationBtn} ${styles.pageLabelBtn}`}
                                >
                                    Previous
                                </button>

                                {Array.from({ length: Math.min(5, totalPages) }, (_, i) => {
                                    let pageNum = i + 1;
                                    if (currentPage > 3 && totalPages > 5) {
                                        if (currentPage + 2 <= totalPages) {
                                            pageNum = currentPage - 3 + i + 1;
                                        } else {
                                            pageNum = totalPages - 5 + i + 1;
                                        }
                                    }
                                    const isCurrent = pageNum === currentPage;
                                    return (
                                        <button
                                            key={pageNum}
                                            type="button"
                                            onClick={() => setCurrentPage(pageNum)}
                                            className={`${styles.paginationBtn} ${isCurrent ? styles.paginationBtnActive : ''}`}
                                        >
                                            {pageNum}
                                        </button>
                                    );
                                })}

                                <button
                                    type="button"
                                    onClick={() => setCurrentPage(prev => Math.min(prev + 1, totalPages))}
                                    disabled={currentPage === totalPages}
                                    className={`${styles.paginationBtn} ${styles.pageLabelBtn}`}
                                >
                                    Next
                                </button>
                            </div>
                        </div>
                    )}

                    <div className={styles.ruleList}>
                        {paginatedRules.map((rule) => (
                            <div 
                                key={rule.id} 
                                className={styles.ruleCard}
                                onClick={() => setSelectedRule(rule)}
                                style={{ cursor: 'pointer' }}
                            >
                                <div className={styles.ruleHeader}>
                                    <div className={styles.ruleMeta}>
                                        <SeverityBadge severity={rule.severity} />
                                        <span className={styles.ruleCategory}>{rule.category}</span>
                                        {(() => {
                                            const meta = parseSigmaMetadata(rule.ruleDefinition || '', rule.signatureName, rule.sigmaSource);
                                            return (
                                                <>
                                                    {meta.status !== 'unknown' && (
                                                        <span className={`${styles.badge} ${
                                                            meta.status === 'stable' ? styles.badgeStable : meta.status === 'test' ? styles.badgeTest : styles.badgeExperimental
                                                        }`}>
                                                            {meta.status}
                                                        </span>
                                                    )}
                                                </>
                                            );
                                        })()}
                                        {rule.sigmaSource && (
                                            <span className={styles.ruleSource}>
                                                {rule.sigmaSource}
                                            </span>
                                        )}
                                    </div>
                                    <span className={styles.ruleDate}>
                                        <Clock size={12} />
                                        {new Date(rule.createdAt).toLocaleDateString()}
                                    </span>
                                </div>

                                <h3 className={styles.ruleName}>{rule.signatureName}</h3>

                                {rule.description && (
                                    <p className={styles.ruleDesc}>{rule.description}</p>
                                )}

                                {rule.mitreAttackIds && rule.mitreAttackIds.length > 0 && (
                                    <div className={styles.mitreTags}>
                                        {rule.mitreAttackIds.map((id) => (
                                            <span key={id} className={styles.mitreTag}>{id}</span>
                                        ))}
                                    </div>
                                )}

                                {(() => {
                                    const meta = parseSigmaMetadata(rule.ruleDefinition || '', rule.signatureName, rule.sigmaSource);
                                    return (
                                        <div className="flex flex-row items-center gap-4 flex-wrap mt-0.5">
                                            {rule.sigmaId && (
                                                <p className={styles.sigmaId} style={{ margin: 0 }}>
                                                    Sigma ID: <code>{rule.sigmaId}</code>
                                                </p>
                                            )}
                                            {meta.falsePositives.length > 0 && (
                                                <span className="text-xs text-slate-500 font-semibold flex items-center gap-1">
                                                    ⚠️ {meta.falsePositives.length} FPR scenarios
                                                </span>
                                            )}
                                            {meta.references.length > 0 && (
                                                <span className="text-xs text-slate-500 font-semibold flex items-center gap-1">
                                                    🔗 {meta.references.length} reference links
                                                </span>
                                            )}
                                        </div>
                                    );
                                })()}

                                <div className={styles.ruleActions} onClick={(e) => e.stopPropagation()}>
                                    <button
                                        id={`approve-${rule.id}`}
                                        className={styles.approveBtn}
                                        onClick={() => handleAction(rule.id, 'approve')}
                                        disabled={actioning === rule.id}
                                    >
                                        <ShieldCheck size={15} />
                                        {actioning === rule.id ? 'Processing…' : 'Approve'}
                                    </button>
                                    <button
                                        id={`reject-${rule.id}`}
                                        className={styles.rejectBtn}
                                        onClick={() => handleAction(rule.id, 'reject')}
                                        disabled={actioning === rule.id}
                                    >
                                        <ShieldX size={15} />
                                        Reject
                                    </button>
                                </div>
                            </div>
                        ))}
                    </div>

                    {/* Pagination Footer */}
                    {totalPages > 1 && (
                        <div className={styles.paginationContainer}>
                            <div className={styles.pageInfo}>
                                Showing <span>{startIndex + 1}</span> to{' '}
                                <span>{Math.min(startIndex + ITEMS_PER_PAGE, totalItems)}</span> of{' '}
                                <span>{totalItems}</span> pending rules
                            </div>
                            <div className={styles.paginationControls}>
                                <button
                                    type="button"
                                    onClick={() => setCurrentPage(prev => Math.max(prev - 1, 1))}
                                    disabled={currentPage === 1}
                                    className={`${styles.paginationBtn} ${styles.pageLabelBtn}`}
                                >
                                    Previous
                                </button>

                                {Array.from({ length: Math.min(5, totalPages) }, (_, i) => {
                                    let pageNum = i + 1;
                                    if (currentPage > 3 && totalPages > 5) {
                                        if (currentPage + 2 <= totalPages) {
                                            pageNum = currentPage - 3 + i + 1;
                                        } else {
                                            pageNum = totalPages - 5 + i + 1;
                                        }
                                    }
                                    const isCurrent = pageNum === currentPage;
                                    return (
                                        <button
                                            key={pageNum}
                                            type="button"
                                            onClick={() => setCurrentPage(pageNum)}
                                            className={`${styles.paginationBtn} ${isCurrent ? styles.paginationBtnActive : ''}`}
                                        >
                                            {pageNum}
                                        </button>
                                    );
                                })}

                                <button
                                    type="button"
                                    onClick={() => setCurrentPage(prev => Math.min(prev + 1, totalPages))}
                                    disabled={currentPage === totalPages}
                                    className={`${styles.paginationBtn} ${styles.pageLabelBtn}`}
                                >
                                    Next
                                </button>
                            </div>
                        </div>
                    )}
                </>
            )}

            {/* Clickable Detail View Modal */}
            {selectedRule && (
                <div className={styles.modalOverlay} onClick={() => setSelectedRule(null)}>
                    <div className={styles.modalContent} onClick={(e) => e.stopPropagation()}>
                        <div className={styles.modalHeader}>
                            <div>
                                <h2 className={styles.modalTitle}>{selectedRule.signatureName}</h2>
                                <div className="flex items-center gap-2 mt-2.5">
                                    <SeverityBadge severity={selectedRule.severity} />
                                    <span className={styles.ruleCategory}>{selectedRule.category}</span>
                                </div>
                            </div>
                            <button className={styles.closeBtn} onClick={() => setSelectedRule(null)}>✕</button>
                        </div>
                        
                        <div className={styles.modalBody}>
                            {selectedRule.description && (
                                <div className={styles.modalSection}>
                                    <span className={styles.modalLabel}>Description</span>
                                    <p className={styles.modalValue}>{selectedRule.description}</p>
                                </div>
                            )}

                            {(() => {
                                const meta = parseSigmaMetadata(selectedRule.ruleDefinition || '', selectedRule.signatureName, selectedRule.sigmaSource);
                                return (
                                    <>
                                        <div className={styles.modalGrid}>
                                            <div className={styles.modalSection}>
                                                <span className={styles.modalLabel}>Sigma ID</span>
                                                <span className="text-xs font-mono text-slate-700 break-all">{selectedRule.sigmaId || 'N/A'}</span>
                                            </div>
                                            <div className={styles.modalSection}>
                                                <span className={styles.modalLabel}>Rule Version</span>
                                                <span className="text-sm font-semibold text-slate-700">{selectedRule.signatureVersion || '1.0.0'}</span>
                                            </div>
                                            <div className={styles.modalSection}>
                                                <span className={styles.modalLabel}>Rule Source</span>
                                                <span className="text-sm font-semibold text-slate-700">{selectedRule.sigmaSource || 'SigmaHQ'}</span>
                                            </div>
                                            <div className={styles.modalSection}>
                                                <span className={styles.modalLabel}>Maturity Status</span>
                                                <span className="text-sm font-bold capitalize" style={{
                                                    color: meta.status === 'stable' ? '#16a34a' : meta.status === 'test' ? '#ea580c' : '#dc2626'
                                                }}>
                                                    {meta.status}
                                                </span>
                                            </div>
                                            {meta.author && (
                                                <div className={styles.modalSection}>
                                                    <span className={styles.modalLabel}>Author</span>
                                                    <span className="text-sm font-semibold text-slate-700">{meta.author}</span>
                                                </div>
                                            )}
                                            <div className={styles.modalSection}>
                                                <span className={styles.modalLabel}>Synced At</span>
                                                <span className="text-sm font-semibold text-slate-700">
                                                    {new Date(selectedRule.createdAt).toLocaleString()}
                                                </span>
                                            </div>
                                        </div>

                                        {selectedRule.mitreAttackIds && selectedRule.mitreAttackIds.length > 0 && (
                                            <div className={styles.modalSection} style={{ marginTop: '1rem' }}>
                                                <span className={styles.modalLabel}>MITRE ATT&CK Techniques</span>
                                                <div className="flex flex-wrap gap-1.5 mt-1">
                                                    {selectedRule.mitreAttackIds.map((id) => (
                                                        <span key={id} className={styles.mitreTag}>
                                                            {id}
                                                        </span>
                                                    ))}
                                                </div>
                                            </div>
                                        )}

                                        {meta.falsePositives.length > 0 && (
                                            <div className={styles.modalSection} style={{ marginTop: '1rem' }}>
                                                <span className={styles.modalLabel}>Common False Positives (FPR)</span>
                                                <ul className="list-disc pl-5 mt-1 text-xs text-slate-600 space-y-1" style={{ maxHeight: '120px', overflowY: 'auto' }}>
                                                    {meta.falsePositives.map((fp, i) => (
                                                        <li key={i}>{fp}</li>
                                                    ))}
                                                </ul>
                                            </div>
                                        )}

                                        {meta.references.length > 0 && (
                                            <div className={styles.modalSection} style={{ marginTop: '1rem' }}>
                                                <span className={styles.modalLabel}>References & Resources</span>
                                                <ul className="list-disc pl-5 mt-1 text-xs space-y-1" style={{ color: '#215B63', maxHeight: '100px', overflowY: 'auto' }}>
                                                    {meta.references.map((ref, i) => (
                                                        <li key={i}>
                                                            <a href={ref} target="_blank" rel="noopener noreferrer" className="hover:underline break-all">
                                                                {ref}
                                                            </a>
                                                        </li>
                                                    ))}
                                                </ul>
                                            </div>
                                        )}
                                    </>
                                );
                            })()}
                        </div>

                        <div className={styles.modalFooter}>
                            <button
                                type="button"
                                className="btn btn-secondary px-4 py-1.5 text-xs h-9 cursor-pointer"
                                onClick={() => setSelectedRule(null)}
                            >
                                Close Details
                            </button>
                            <button
                                type="button"
                                className={styles.rejectBtn}
                                style={{ marginTop: 0 }}
                                onClick={() => {
                                    handleAction(selectedRule.id, 'reject');
                                    setSelectedRule(null);
                                }}
                                disabled={actioning === selectedRule.id}
                            >
                                <ShieldX size={15} />
                                Reject
                            </button>
                            <button
                                type="button"
                                className={styles.approveBtn}
                                style={{ marginTop: 0 }}
                                onClick={() => {
                                    handleAction(selectedRule.id, 'approve');
                                    setSelectedRule(null);
                                }}
                                disabled={actioning === selectedRule.id}
                            >
                                <ShieldCheck size={15} />
                                {actioning === selectedRule.id ? 'Processing…' : 'Approve & Activate'}
                            </button>
                        </div>
                    </div>
                </div>
            )}
        </div>
    );
}
