'use client';

import { useEffect, useState, useCallback, useMemo } from 'react';
import { 
    ShieldCheck, 
    ShieldAlert, 
    AlertTriangle, 
    Power, 
    Check, 
    X, 
    XCircle,
    Trash2, 
    RefreshCw, 
    Search,
    ChevronDown,
    ChevronUp,
    Globe,
    Building,
    Clock,
    Eye,
    SlidersHorizontal,
    Layers,
    List,
    FileText
} from 'lucide-react';
import { motion, AnimatePresence } from 'framer-motion';
import { exclusionsService, clientsService } from '@/lib/api-services';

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
    autoApproved: boolean;
    reviewNotes?: string;
    clientId: number | null;
    clientName?: string;
    sensorId?: number | null;
    createdAt?: string;
    updatedAt?: string;
    reviewedAt?: string;
    reviewedBy?: number;
    createdBy?: number;
}

interface Client {
    id: string;
    name: string;
    slug: string;
}

interface Stats {
    queue_depth: number;
    circl_hits_today: number;
    vt_pending_count: number;
    revalidations_due_this_week: number;
    last_enrichment_at: string;
    auto_enriched_enabled: boolean;
}

// ── Standalone Helpers ───────────────────────────────────────────────────────

function getSourceLabel(src: string) {
    switch (src) {
        case 'manual': return 'Manual Input';
        case 'from_alert': return 'From Alert';
        case 'api_circl': return 'NSRL / CIRCL';
        case 'api_virustotal': return 'VirusTotal';
        case 'cross_client': return 'Cross-Client';
        default: return src;
    }
}

function getSourceBadgeClass(src: string) {
    switch (src) {
        case 'manual': return 'bg-blue-500/15 text-blue-400 border border-blue-500/30';
        case 'from_alert': return 'bg-amber-500/15 text-amber-400 border border-amber-500/30';
        case 'api_circl': return 'bg-emerald-500/15 text-emerald-400 border border-emerald-500/30';
        case 'api_virustotal': return 'bg-indigo-500/15 text-indigo-400 border border-indigo-500/30';
        case 'cross_client': return 'bg-purple-500/15 text-purple-400 border border-purple-500/30';
        default: return 'bg-slate-500/15 text-slate-400 border border-slate-500/30';
    }
}

// ── Exclusion Details Modal ──────────────────────────────────────────────────

interface ExclusionDetailsModalProps {
    exclusion: Exclusion | null;
    onClose: () => void;
    onApproveVt: (id: number) => Promise<void>;
    onRejectVtInit: (id: number) => void;
    onApprovePromotion: (id: number) => Promise<void>;
    onRejectPromotionInit: (id: number) => void;
    onToggleRule: (rule: Exclusion) => Promise<void>;
    onDeleteRule: (id: number, name: string) => Promise<void>;
}

function ExclusionDetailsModal({ exclusion, onClose, onApproveVt, onRejectVtInit, onApprovePromotion, onRejectPromotionInit, onToggleRule, onDeleteRule }: ExclusionDetailsModalProps) {
    const isShadow = useMemo(() => {
        if (!exclusion || !exclusion.shadowUntil) return false;
        try {
            const d = new Date(exclusion.shadowUntil);
            return d.getTime() > Date.now();
        } catch {
            return false;
        }
    }, [exclusion]);

    const leaves = useMemo(() => {
        if (!exclusion || !exclusion.conditions) return [];
        const result: any[] = [];
        const extract = (c: any) => {
            if (!c) return;
            if (c.operator && typeof c.operator === 'string' && ['and', 'or', 'not'].includes(c.operator.toLowerCase()) && Array.isArray(c.conditions)) {
                c.conditions.forEach(extract);
            } else if (c.field) {
                result.push(c);
            }
        };
        let parsed = exclusion.conditions;
        if (typeof parsed === 'string') {
            try {
                parsed = JSON.parse(parsed);
            } catch {
                return [];
            }
        }
        extract(parsed);
        return result;
    }, [exclusion]);

    if (!exclusion) return null;

    return (
        <motion.div 
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            onClick={onClose}
            className="fixed inset-0 bg-black/60 backdrop-blur-sm z-50 flex items-center justify-center p-4"
        >
            <motion.div
                initial={{ scale: 0.96, opacity: 0 }}
                animate={{ scale: 1, opacity: 1 }}
                exit={{ scale: 0.96, opacity: 0 }}
                onClick={(e) => e.stopPropagation()}
                className="bg-bg-secondary border border-border-primary rounded-xl max-w-2xl w-full overflow-hidden shadow-2xl"
            >
                {/* Header */}
                <div className="bg-brand-teal p-5 text-white flex justify-between items-center select-none">
                    <div className="flex items-center gap-2.5">
                        <FileText className="w-5 h-5 text-brand-sage" />
                        <h3 className="text-base font-bold text-white uppercase tracking-wider font-data">Exclusion Details</h3>
                    </div>
                    <button 
                        onClick={onClose}
                        className="p-1 text-white/70 hover:text-white rounded-lg hover:bg-white/10 transition-colors cursor-pointer font-sans"
                    >
                        <X className="w-5 h-5" />
                    </button>
                </div>

                {/* Scrollable Content */}
                <div className="p-6 space-y-6 max-h-[75vh] overflow-y-auto">
                    
                    {/* Info Metadata Grid */}
                    <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                        <div className="p-4 rounded-lg bg-bg-tertiary border border-border-primary/30">
                            <label className="text-[10px] font-bold font-data uppercase tracking-wider text-text-muted font-mono">Rule Title</label>
                            <div className="text-sm font-bold text-text-primary mt-1">{exclusion.name || 'Unnamed Exclusion'}</div>
                        </div>

                        <div className="p-4 rounded-lg bg-bg-tertiary border border-border-primary/30">
                            <label className="text-[10px] font-bold font-data uppercase tracking-wider text-text-muted font-mono">Scope Level</label>
                            <div className="text-sm font-bold text-text-primary mt-1 flex items-center gap-2">
                                {exclusion.clientId === null ? (
                                    <span className="inline-flex items-center gap-1.5 text-xs text-blue-400 font-semibold bg-blue-500/10 px-2.5 py-0.5 rounded border border-blue-500/20">
                                        <Globe className="w-3.5 h-3.5" />
                                        Global
                                    </span>
                                ) : (
                                    <span className="inline-flex items-center gap-1.5 text-xs text-purple-400 font-semibold bg-purple-500/10 px-2.5 py-0.5 rounded border border-purple-500/20">
                                        <Building className="w-3.5 h-3.5" />
                                        {exclusion.clientName || `Client ID: ${exclusion.clientId}`}
                                    </span>
                                )}
                            </div>
                        </div>

                        <div className="p-4 rounded-lg bg-bg-tertiary border border-border-primary/30">
                            <label className="text-[10px] font-bold font-data uppercase tracking-wider text-text-muted font-mono">Status / Active</label>
                            <div className="mt-1.5 flex items-center gap-2">
                                <span className={`px-2.5 py-0.5 rounded text-xs font-bold ${exclusion.isEnabled ? 'bg-status-success/15 text-status-success border border-status-success/30' : 'bg-status-critical/15 text-status-critical border border-status-critical/30'}`}>
                                    {exclusion.isEnabled ? 'Active' : 'Disabled'}
                                </span>
                                <span className={`px-2.5 py-0.5 rounded text-xs font-bold capitalize ${getSourceBadgeClass(exclusion.source)}`}>
                                    {getSourceLabel(exclusion.source)}
                                </span>
                            </div>
                        </div>

                        <div className="p-4 rounded-lg bg-bg-tertiary border border-border-primary/30">
                            <label className="text-[10px] font-bold font-data uppercase tracking-wider text-text-muted font-mono">Total Telemetry Suppressed</label>
                            <div className="text-base font-bold mt-1" style={{ color: exclusion.hitCount > 0 ? 'var(--status-success)' : 'var(--text-primary)' }}>
                                {exclusion.hitCount || 0} hits
                            </div>
                            {exclusion.lastHitAt && (
                                <span className="text-[10px] text-text-tertiary block mt-0.5">
                                    Last Event: {new Date(exclusion.lastHitAt).toLocaleString()}
                                </span>
                            )}
                        </div>
                                <span className="text-[10px] text-text-muted bg-bg-secondary px-2 py-0.5 rounded border border-border-primary/40 font-semibold uppercase">
                                    {exclusion.source}
                                </span>
                                {exclusion.clientId ? (
                                    <span className="text-[10px] text-text-secondary bg-indigo-500/10 text-indigo-400 px-2 py-0.5 rounded border border-indigo-500/20 font-semibold flex items-center gap-1">
                                        <Building className="w-3.5 h-3.5" /> Client {exclusion.clientId}
                                    </span>
                                ) : (
                                    <span className="text-[10px] text-brand-teal bg-brand-teal/10 px-2 py-0.5 rounded border border-brand-teal/20 font-semibold flex items-center gap-1">
                                        <Globe className="w-3.5 h-3.5" /> Global Policy
                                    </span>
                                )}
                            </div>
                        </div>
                    </div>
                    
                    <div className="text-right text-xs">
                        <div className="text-text-muted font-semibold">Total Hits</div>
                        <div className="text-xl font-bold text-text-primary leading-none mt-1 font-mono">
                            {exclusion.hitCount || 0}
                        </div>
                    </div>
                </div>

                {/* Body */}
                <div className="p-5 overflow-y-auto space-y-4 flex-1">
                    {exclusion.description && (
                        <div className="text-xs text-text-secondary bg-bg-tertiary/40 p-3 rounded-lg border border-border-primary/10">
                            <span className="font-bold text-text-primary block mb-1">Description</span>
                            {exclusion.description}
                        </div>
                    )}

                    {/* Conditions */}
                    {leaves.length > 0 && (
                        <div>
                            <h4 className="text-xs font-bold text-text-primary mb-2 flex items-center gap-1.5 font-sans">
                                <SlidersHorizontal className="w-4 h-4 text-brand-teal" />
                                Rule Scope Conditions
                            </h4>
                            <div className="border border-border-primary/30 rounded-lg overflow-hidden">
                                <table className="w-full text-left border-collapse text-xs">
                                    <thead>
                                        <tr className="bg-bg-tertiary text-text-muted font-bold border-b border-border-primary/30 font-sans">
                                            <th className="p-3 w-1/3">Target Field</th>
                                            <th className="p-3 w-1/4">Operator</th>
                                            <th className="p-3">Evaluated Value</th>
                                        </tr>
                                    </thead>
                                    <tbody className="divide-y divide-border-primary/20 font-mono text-text-secondary">
                                        {leaves.map((l, idx) => (
                                            <tr key={idx} className="hover:bg-bg-tertiary/20">
                                                <td className="p-3 text-brand-teal font-semibold">{l.field}</td>
                                                <td className="p-3 text-indigo-400">{l.operator}</td>
                                                <td className="p-3 text-text-primary break-all">{String(l.value)}</td>
                                            </tr>
                                        ))}
                                    </tbody>
                                </table>
                            </div>
                        </div>
                    )}

                    {/* Lifecycle & Auditing */}
                    <div className="grid grid-cols-1 md:grid-cols-2 gap-4 text-[11px] text-text-secondary bg-bg-tertiary/30 border border-border-primary/20 p-4 rounded-lg">
                        <div className="space-y-1">
                            <div>
                                <span className="font-semibold text-text-muted">Created:</span>{' '}
                                {exclusion.createdAt ? new Date(exclusion.createdAt).toLocaleString() : 'N/A'}
                            </div>
                            <div>
                                <span className="font-semibold text-text-muted">Creator ID:</span>{' '}
                                {exclusion.createdBy || 'System'}
                            </div>
                        </div>
                        <div className="space-y-1">
                            <div>
                                <span className="font-semibold text-text-muted">Shadow State:</span>{' '}
                                {isShadow ? (
                                    <span className="text-status-warning font-bold">
                                        Active Shadowing (Until {new Date(exclusion.shadowUntil!).toLocaleDateString()})
                                    </span>
                                ) : (
                                    <span className="text-status-success font-bold">Enforced (Active Policy)</span>
                                )}
                            </div>
                            {exclusion.reviewNotes && (
                                <div className="col-span-2 mt-1.5 p-2 bg-status-critical/5 text-status-critical rounded border border-status-critical/10">
                                    <span className="font-bold">Review Notes:</span> {exclusion.reviewNotes}
                                </div>
                            )}
                        </div>
                    </div>

                    {/* Suppressed Events Audit Trail */}
                    <div className="mt-4 border border-border-primary/20 rounded-lg overflow-hidden bg-bg-secondary">
                        <div className="bg-bg-tertiary px-4 py-3 border-b border-border-primary/20 flex justify-between items-center">
                            <h4 className="text-xs font-bold text-text-primary flex items-center gap-1.5 font-sans">
                                <FileText className="w-4 h-4 text-brand-teal" />
                                Suppressed Events Audit Trail
                            </h4>
                            <span className="text-[10px] bg-brand-teal/10 text-brand-teal font-bold px-2 py-0.5 rounded border border-brand-teal/20">
                                {suppressedEvents.length} Recent Hits
                            </span>
                        </div>
                        <div className="p-4 max-h-48 overflow-y-auto font-sans text-xs">
                            {loadingEvents ? (
                                <div className="text-center py-6 text-text-secondary animate-pulse">
                                    Loading suppressed events audit log...
                                </div>
                            ) : fetchError ? (
                                <div className="text-status-critical text-center py-4">
                                    {fetchError}
                                </div>
                            ) : suppressedEvents.length === 0 ? (
                                <div className="text-center py-6 text-text-muted font-sans">
                                    No suppressed events recorded for this rule yet.
                                </div>
                            ) : (
                                <div className="space-y-2.5">
                                    {suppressedEvents.slice(0, 5).map((ev) => (
                                        <div key={ev.id} className="p-2.5 bg-bg-tertiary/40 hover:bg-bg-tertiary/70 rounded border border-border-primary/10 transition-colors flex justify-between items-start">
                                            <div className="space-y-1">
                                                <div className="flex items-center gap-2">
                                                    <span className="font-bold text-text-primary font-mono">{ev.eventType}</span>
                                                    <span className="text-[10px] text-text-muted bg-bg-secondary px-1.5 py-0.2 rounded font-mono font-semibold">
                                                        {ev.sensorHostname || ev.sensorSerialNumber || 'Unknown Sensor'}
                                                    </span>
                                                </div>
                                                {ev.eventPayload?.process_name && (
                                                    <div className="text-[11px] text-text-secondary font-mono">
                                                        Process: <span className="text-indigo-400 font-semibold">{ev.eventPayload.process_name}</span>
                                                    </div>
                                                )}
                                                {ev.eventPayload?.command_line && (
                                                    <div className="text-[10px] text-text-muted font-mono break-all max-w-[450px] bg-bg-secondary/60 p-1 rounded mt-1">
                                                        Cmd: {ev.eventPayload.command_line}
                                                    </div>
                                                )}
                                            </div>
                                            <div className="text-right text-[10px] text-text-muted font-mono">
                                                <div>{new Date(ev.suppressedAt).toLocaleTimeString()}</div>
                                                <div>{new Date(ev.suppressedAt).toLocaleDateString()}</div>
                                            </div>
                                        </div>
                                    ))}
                                    {suppressedEvents.length > 5 && (
                                        <div className="text-center text-[10px] text-text-muted mt-2 font-mono">
                                            Showing last 5 of {suppressedEvents.length} events
                                        </div>
                                    )}
                                </div>
                            )}
                        </div>
                    </div>
                </div>

                {/* Footer */}
                <div className="bg-bg-tertiary p-5 border-t border-border-primary/50 flex justify-between items-center font-sans">
                    <button
                        onClick={onClose}
                        className="px-4 py-2 border border-border-primary text-xs font-bold text-text-secondary hover:text-text-primary rounded-lg bg-bg-secondary hover:bg-bg-tertiary transition-colors cursor-pointer"
                    >
                        Close Details
                    </button>
                    
                    <div className="flex gap-2">
                        {exclusion.source === 'api_virustotal' && !exclusion.autoApproved ? (
                            <>
                                <button
                                    onClick={() => onApproveVt(exclusion.id)}
                                    className="px-3.5 py-2 bg-status-success text-white font-bold rounded-lg text-xs hover:bg-emerald-700 transition-colors flex items-center gap-1.5 cursor-pointer shadow border border-emerald-600/30"
                                >
                                    <Check className="w-4 h-4" /> Approve Rule
                                </button>
                                <button
                                    onClick={() => onRejectVtInit(exclusion.id)}
                                    className="px-3.5 py-2 bg-status-critical text-white font-bold rounded-lg text-xs hover:bg-red-700 transition-colors flex items-center gap-1.5 cursor-pointer shadow border border-red-600/30"
                                >
                                    <X className="w-4 h-4" /> Reject Rule
                                </button>
                            </>
                        ) : exclusion.source === 'cross_client' && !exclusion.autoApproved ? (
                            <>
                                <button
                                    onClick={() => onApprovePromotion(exclusion.id)}
                                    className="px-3.5 py-2 bg-status-success text-white font-bold rounded-lg text-xs hover:bg-emerald-700 transition-colors flex items-center gap-1.5 cursor-pointer shadow border border-emerald-600/30"
                                >
                                    <Check className="w-4 h-4" /> Approve Promotion
                                </button>
                                <button
                                    onClick={() => onRejectPromotionInit(exclusion.id)}
                                    className="px-3.5 py-2 bg-status-critical text-white font-bold rounded-lg text-xs hover:bg-red-700 transition-colors flex items-center gap-1.5 cursor-pointer shadow border border-red-600/30"
                                >
                                    <X className="w-4 h-4" /> Reject Promotion
                                </button>
                            </>
                        ) : (
                            <>
                                <button
                                    onClick={() => onToggleRule(exclusion)}
                                    className={`px-3.5 py-2 rounded-lg text-xs font-bold transition-all cursor-pointer flex items-center gap-1.5 border shadow ${exclusion.isEnabled ? 'bg-bg-secondary text-text-primary border-border-primary hover:bg-bg-tertiary' : 'bg-status-success text-white border-emerald-600/20 hover:bg-emerald-700'}`}
                                >
                                    <Power className="w-4 h-4" />
                                    {exclusion.isEnabled ? 'Deactivate' : 'Activate'}
                                </button>
                                <button
                                    onClick={() => onDeleteRule(exclusion.id, exclusion.name)}
                                    className="px-3.5 py-2 bg-status-critical hover:bg-red-700 text-white font-bold rounded-lg text-xs transition-colors flex items-center gap-1.5 cursor-pointer shadow border border-red-600/30"
                                >
                                    <Trash2 className="w-4 h-4" />
                                    Delete Rule
                                </button>
                            </>
                        )}
                    </div>
                </div>
            </motion.div>
        </motion.div>
    );
}

export default function ExclusionsPage() {
    const containerVariants = {
        hidden: { opacity: 0 },
        show: {
            opacity: 1,
            transition: { staggerChildren: 0.04 }
        }
    };

    const itemVariants = {
        hidden: { y: 8, opacity: 0 },
        show: { y: 0, opacity: 1, transition: { type: 'spring', stiffness: 140, damping: 18 } }
    };

    const [loading, setLoading] = useState(true);
    const [exclusions, setExclusions] = useState<Exclusion[]>([]);
    const [clients, setClients] = useState<Client[]>([]);
    const [stats, setStats] = useState<Stats | null>(null);
    
    // View mode: 'flat' (table of all rules) or 'grouped' (grouped by client)
    const [viewMode, setViewMode] = useState<'flat' | 'grouped'>('flat');
    const [activeTab, setActiveTab] = useState<'all' | 'pending_vt' | 'promotions' | 'config'>('all');
    const [searchQuery, setSearchQuery] = useState('');

    const [trustedPublishers, setTrustedPublishers] = useState<string[]>([]);
    const [loadingPublishers, setLoadingPublishers] = useState(false);
    const [newPublisherInput, setNewPublisherInput] = useState('');
    const [publisherSaveStatus, setPublisherSaveStatus] = useState<'idle' | 'saving' | 'success' | 'error'>('idle');
    const [lolbasProcesses, setLolbasProcesses] = useState<string[]>([]);
    const [loadingLolbas, setLoadingLolbas] = useState(false);
    const [newLolbasInput, setNewLolbasInput] = useState('');
    const [lolbasSaveStatus, setLolbasSaveStatus] = useState<'idle' | 'saving' | 'success' | 'error'>('idle');
    const [sourceFilter, setSourceFilter] = useState('all');
    const [clientFilter, setClientFilter] = useState('all');
    
    // Selected exclusion for details modal
    const [selectedExclusion, setSelectedExclusion] = useState<Exclusion | null>(null);

    // Collapsed states for client groups in Grouped view
    const [collapsedGroups, setCollapsedGroups] = useState<Record<string, boolean>>({});

    // Emergency kill switch modal states
    const [showKillSwitchConfirm, setShowKillSwitchConfirm] = useState(false);
    const [killSwitchReason, setKillSwitchReason] = useState('');
    const [killSwitchReasonError, setKillSwitchReasonError] = useState('');
    const [killSwitchLoading, setKillSwitchLoading] = useState(false);

    // Reject pending VirusTotal states
    const [rejectId, setRejectId] = useState<number | null>(null);
    const [rejectReason, setRejectReason] = useState('');
    const [rejectType, setRejectType] = useState<'vt' | 'promotion' | null>(null);

    const [page, setPage] = useState(1);
    const [totalExclusions, setTotalExclusions] = useState(0);

    const fetchData = useCallback(async (silent = false, pageNum = 1) => {
        if (!silent) setLoading(true);
        try {
            const [exclusionsResult, statsData, clientsData] = await Promise.all([
                exclusionsService.listGlobal(pageNum, 100),
                exclusionsService.getEnricherStats(),
                clientsService.getAll()
            ]);
            setExclusions(exclusionsResult.data || []);
            setTotalExclusions(exclusionsResult.total || 0);
            setPage(pageNum);
            setStats(statsData);
            setClients(clientsData || []);
        } catch (error) {
            console.error('Failed to fetch exclusions page data:', error);
        } finally {
            if (!silent) setLoading(false);
        }
    }, []);

    useEffect(() => {
        fetchData();
        
        // Polling stats every 30 seconds
        const interval = setInterval(() => {
            fetchData(true, page);
        }, 30000);

        return () => clearInterval(interval);
    }, [fetchData, page]);

    const loadTrustedPublishers = useCallback(async () => {
        setLoadingPublishers(true);
        try {
            const list = await exclusionsService.getTrustedPublishers();
            setTrustedPublishers(list || []);
        } catch (err) {
            console.error("Failed to load trusted publishers:", err);
        } finally {
            setLoadingPublishers(false);
        }
    }, []);

    const loadLolbasProcesses = useCallback(async () => {
        setLoadingLolbas(true);
        try {
            const list = await exclusionsService.getLoLBASProcesses();
            setLolbasProcesses(list || []);
        } catch (err) {
            console.error("Failed to load LOLBAS processes:", err);
        } finally {
            setLoadingLolbas(false);
        }
    }, []);

    useEffect(() => {
        if (activeTab === 'config') {
            loadTrustedPublishers();
            loadLolbasProcesses();
        }
    }, [activeTab, loadTrustedPublishers, loadLolbasProcesses]);

    const handleAddPublisher = (e: React.FormEvent) => {
        e.preventDefault();
        const clean = newPublisherInput.trim();
        if (clean && !trustedPublishers.includes(clean)) {
            setTrustedPublishers(prev => [...prev, clean]);
            setNewPublisherInput('');
            setPublisherSaveStatus('idle');
        }
    };

    const handleRemovePublisher = (pubToRemove: string) => {
        setTrustedPublishers(prev => prev.filter(p => p !== pubToRemove));
        setPublisherSaveStatus('idle');
    };

    const handleSavePublishers = async () => {
        setPublisherSaveStatus('saving');
        try {
            await exclusionsService.updateTrustedPublishers(trustedPublishers);
            setPublisherSaveStatus('success');
            setTimeout(() => setPublisherSaveStatus('idle'), 3000);
        } catch (err) {
            console.error("Failed to save trusted publishers registry:", err);
            setPublisherSaveStatus('error');
        }
    };

    const handleAddLolbas = (e: React.FormEvent) => {
        e.preventDefault();
        const clean = newLolbasInput.trim().toLowerCase();
        if (clean && !lolbasProcesses.includes(clean)) {
            setLolbasProcesses(prev => [...prev, clean]);
            setNewLolbasInput('');
            setLolbasSaveStatus('idle');
        }
    };

    const handleRemoveLolbas = (procToRemove: string) => {
        setLolbasProcesses(prev => prev.filter(p => p !== procToRemove));
        setLolbasSaveStatus('idle');
    };

    const handleSaveLolbas = async () => {
        setLolbasSaveStatus('saving');
        try {
            await exclusionsService.updateLoLBASProcesses(lolbasProcesses);
            setLolbasSaveStatus('success');
            setTimeout(() => setLolbasSaveStatus('idle'), 3000);
        } catch (err) {
            console.error("Failed to save LOLBAS processes registry:", err);
            setLolbasSaveStatus('error');
        }
    };

    const handleToggleKillSwitch = async () => {
        if (!stats || killSwitchLoading) return;
        if (killSwitchReason.trim().length < 10) {
            setKillSwitchReasonError('Reason must be at least 10 characters long.');
            return;
        }

        setKillSwitchLoading(true);
        setKillSwitchReasonError('');
        try {
            const targetState = !stats.auto_enriched_enabled;
            await exclusionsService.toggleKillSwitch(targetState, killSwitchReason);
            await fetchData();
            setShowKillSwitchConfirm(false);
            setKillSwitchReason('');
        } catch (err) {
            console.error('Failed to toggle kill switch:', err);
        } finally {
            setKillSwitchLoading(false);
        }
    };

    const handleToggleRule = async (rule: Exclusion) => {
        try {
            const updated = await exclusionsService.updateExclusion(rule.id, { isEnabled: !rule.isEnabled });
            // Update local state dynamically to avoid full reload flash
            setExclusions(prev => prev.map(e => e.id === rule.id ? { ...e, isEnabled: updated.isEnabled } : e));
            if (selectedExclusion && selectedExclusion.id === rule.id) {
                setSelectedExclusion(prev => prev ? { ...prev, isEnabled: updated.isEnabled } : null);
            }
        } catch (err) {
            console.error('Failed to toggle rule:', err);
        }
    };

    const handleDeleteRule = async (id: number, name: string) => {
        if (!window.confirm(`Are you sure you want to permanently delete the exclusion rule "${name}"?`)) return;
        try {
            await exclusionsService.deleteExclusion(id);
            setExclusions(prev => prev.filter(e => e.id !== id));
            if (selectedExclusion && selectedExclusion.id === id) {
                setSelectedExclusion(null);
            }
            await fetchData(true);
        } catch (err) {
            console.error('Failed to delete rule:', err);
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


    const handleApproveVt = async (id: number) => {
        try {
            await exclusionsService.approveVtPending(id);
            await fetchData(true);
            // Refresh detailed view if open
            if (selectedExclusion && selectedExclusion.id === id) {
                const refreshed = exclusions.find(e => e.id === id);
                if (refreshed) {
                    setSelectedExclusion({ ...refreshed, isEnabled: true, autoApproved: true });
                }
            }
        } catch (err) {
            console.error('Failed to approve VirusTotal candidate:', err);
        }
    };

    const handleApprovePromotion = async (id: number) => {
        try {
            await exclusionsService.approvePromotion(id);
            await fetchData(true);
            // Refresh detailed view if open
            if (selectedExclusion && selectedExclusion.id === id) {
                const refreshed = exclusions.find(e => e.id === id);
                if (refreshed) {
                    setSelectedExclusion({ ...refreshed, isEnabled: true, autoApproved: true });
                }
            }
        } catch (err) {
            console.error('Failed to approve promotion candidate:', err);
        }
    };

    const handleRejectConfirmation = async () => {
        if (!rejectId) return;
        try {
            if (rejectType === 'vt') {
                await exclusionsService.rejectVtPending(rejectId, rejectReason);
            } else {
                await exclusionsService.rejectPromotion(rejectId, rejectReason);
            }
            setRejectId(null);
            setRejectReason('');
            setRejectType(null);
            await fetchData(true);
            if (selectedExclusion && selectedExclusion.id === rejectId) {
                setSelectedExclusion(null);
            }
        } catch (err) {
            console.error('Failed to reject candidate:', err);
        }
    };

    const toggleGroupCollapse = (clientName: string) => {
        setCollapsedGroups(prev => ({
            ...prev,
            [clientName]: !prev[clientName]
        }));
    };

    // Helper to format conditions tree into a friendly readable string
    const formatConditionsSummary = (cond: any): string => {
        if (!cond) return 'None';
        let parsed = cond;
        if (typeof cond === 'string') {
            try {
                parsed = JSON.parse(cond);
            } catch {
                return 'Invalid Conditions JSON';
            }
        }
        const leaves: any[] = [];
        const extract = (c: any) => {
            if (!c) return;
            if (c.operator && typeof c.operator === 'string' && ['and', 'or', 'not'].includes(c.operator.toLowerCase()) && Array.isArray(c.conditions)) {
                c.conditions.forEach(extract);
            } else if (c.field) {
                leaves.push(c);
            }
        };
        extract(parsed);
        if (leaves.length === 0) return 'None';
        return leaves.map(l => `${l.field} ${l.operator} '${l.value}'`).join(' AND ');
    };

    const getLeavesList = (cond: any) => {
        if (!cond) return [];
        let parsed = cond;
        if (typeof cond === 'string') {
            try {
                parsed = JSON.parse(cond);
            } catch {
                return [];
            }
        }
        const leaves: any[] = [];
        const extract = (c: any) => {
            if (!c) return;
            if (c.operator && typeof c.operator === 'string' && ['and', 'or', 'not'].includes(c.operator.toLowerCase()) && Array.isArray(c.conditions)) {
                c.conditions.forEach(extract);
            } else if (c.field) {
                leaves.push(c);
            }
        };
        extract(parsed);
        return leaves;
    };

// Moved helpers outside component definition to avoid garbage collection and render closures

    // Filter logic
    const getFilteredExclusions = () => {
        return exclusions.filter(rule => {
            const q = searchQuery.toLowerCase();
            const matchesSearch = 
                rule.name.toLowerCase().includes(q) ||
                (rule.description && rule.description.toLowerCase().includes(q)) ||
                formatConditionsSummary(rule.conditions).toLowerCase().includes(q);

            if (!matchesSearch) return false;

            if (sourceFilter !== 'all' && rule.source !== sourceFilter) {
                return false;
            }

            if (clientFilter !== 'all') {
                if (clientFilter === 'global' && rule.clientId !== null) return false;
                if (clientFilter !== 'global' && String(rule.clientId) !== clientFilter) return false;
            }

            // Tab routing
            if (activeTab === 'pending_vt') {
                return rule.source === 'api_virustotal' && !rule.autoApproved;
            }
            if (activeTab === 'promotions') {
                return rule.source === 'cross_client' && !rule.isEnabled;
            }

            return true;
        });
    };

    const filteredList = getFilteredExclusions();

    // Grouping logic (by clientName)
    const groupedExclusions = filteredList.reduce<Record<string, Exclusion[]>>((acc, rule) => {
        const key = rule.clientName || 'Global';
        if (!acc[key]) {
            acc[key] = [];
        }
        acc[key].push(rule);
        return acc;
    }, {});

    // Sorted client group keys: Global first, then others alphabetically
    const sortedGroupKeys = Object.keys(groupedExclusions).sort((a, b) => {
        if (a === 'Global') return -1;
        if (b === 'Global') return 1;
        return a.localeCompare(b);
    });

    const openDetailsModal = (rule: Exclusion) => {
        setSelectedExclusion(rule);
    };

    return (
        <motion.div 
            variants={containerVariants}
            initial="hidden"
            animate="show"
            className="space-y-6 pb-16 text-text-primary"
        >
            {/* Header Title Banner */}
            <motion.div variants={itemVariants} className="flex flex-col md:flex-row md:items-center md:justify-between gap-4">
                <div>
                    <h1 className="text-3xl font-display font-medium tracking-tight text-brand-teal mb-1">
                        Exclusion Policies
                    </h1>
                    <p className="text-xs text-text-tertiary mt-0.5">
                        Audit, filter, and adjust learning suppressions, client overrides, and auto-enrichment lists across all tenants.
                    </p>
                </div>
                <div className="flex items-center gap-3">
                    <div className="inline-flex rounded-lg border border-border-primary p-0.5 bg-bg-tertiary">
                        <button
                            onClick={() => setViewMode('flat')}
                            className={`flex items-center gap-1.5 px-3 py-1.5 rounded-md text-[11px] font-bold cursor-pointer transition-colors ${viewMode === 'flat' ? 'bg-brand-teal text-white shadow-sm' : 'text-text-secondary hover:text-text-primary'}`}
                            title="Flat View"
                        >
                            <List className="w-3.5 h-3.5" />
                            Flat View
                        </button>
                        <button
                            onClick={() => setViewMode('grouped')}
                            className={`flex items-center gap-1.5 px-3 py-1.5 rounded-md text-[11px] font-bold cursor-pointer transition-colors ${viewMode === 'grouped' ? 'bg-brand-teal text-white shadow-sm' : 'text-text-secondary hover:text-text-primary'}`}
                            title="Group by Client"
                        >
                            <Layers className="w-3.5 h-3.5" />
                            Group by Client
                        </button>
                    </div>

                    <button
                        onClick={handleExport}
                        className="flex items-center gap-2 px-3.5 py-2 rounded-lg border border-border-primary bg-bg-secondary hover:bg-bg-tertiary text-xs font-bold text-text-secondary hover:text-text-primary transition-all cursor-pointer shadow-sm"
                        title="Download Exclusions Audit CSV"
                    >
                        <FileText className="w-3.5 h-3.5" />
                        Export CSV
                    </button>

                    <button
                        onClick={() => fetchData()}
                        className="flex items-center gap-2 px-3.5 py-2 rounded-lg border border-border-primary bg-bg-secondary hover:bg-bg-tertiary text-xs font-bold text-text-secondary hover:text-text-primary transition-all cursor-pointer shadow-sm"
                    >
                        <RefreshCw className="w-3.5 h-3.5" />
                        Refresh
                    </button>
                </div>
            </motion.div>

            {/* Inline Stats Ticker & Emergency Status */}
            <motion.div 
                variants={itemVariants} 
                className="flex flex-wrap items-center justify-between gap-x-4 gap-y-2.5 text-xs text-text-secondary font-medium pt-1.5 pb-2.5 border-y border-border-primary/20"
            >
                <div className="flex flex-wrap items-center gap-x-4 gap-y-1.5">
                    <span className="flex items-center gap-1.5">
                        <ShieldCheck className="w-3.5 h-3.5 text-brand-teal" />
                        Total Rules: <strong className="text-text-primary">{exclusions.length}</strong>
                    </span>
                    <span className="text-text-tertiary font-normal select-none">•</span>

                    <span className="flex items-center gap-1.5">
                        <Globe className="w-3.5 h-3.5 text-blue-400" />
                        Global Scope: <strong className="text-text-primary">{exclusions.filter(e => e.clientId === null).length}</strong>
                    </span>
                    <span className="text-text-tertiary font-normal select-none">•</span>

                    <span className="flex items-center gap-1.5">
                        <Building className="w-3.5 h-3.5 text-purple-400" />
                        Client Scope: <strong className="text-text-primary">{exclusions.filter(e => e.clientId !== null).length}</strong>
                    </span>
                    <span className="text-text-tertiary font-normal select-none">•</span>

                    <span className="flex items-center gap-1.5">
                        <Clock className="w-3.5 h-3.5 text-amber-500" />
                        Pending VT: <strong className="text-text-primary">{stats ? stats.vt_pending_count : 0}</strong>
                    </span>
                </div>

                {stats && (
                    <div className="flex items-center gap-3">
                        <span className="flex items-center gap-1.5">
                            <span className={`w-1.5 h-1.5 rounded-full ${stats.auto_enriched_enabled ? 'bg-status-success animate-pulse' : 'bg-status-critical'}`}></span>
                            Auto-Enrichment: <strong className={stats.auto_enriched_enabled ? 'text-status-success' : 'text-status-critical'}>{stats.auto_enriched_enabled ? 'ACTIVE' : 'SUSPENDED'}</strong>
                        </span>
                        <button
                            onClick={() => setShowKillSwitchConfirm(true)}
                            className={`flex items-center gap-1 px-2.5 py-1 rounded border text-[10px] font-bold tracking-wider uppercase transition-colors cursor-pointer ${stats.auto_enriched_enabled ? 'border-status-critical/35 bg-status-critical/10 text-status-critical hover:bg-status-critical/20' : 'border-status-success/35 bg-status-success/10 text-status-success hover:bg-status-success/20'}`}
                        >
                            <Power className="w-3 h-3" />
                            {stats.auto_enriched_enabled ? 'Pause Core' : 'Resume Core'}
                        </button>
                    </div>
                )}
            </motion.div>

            {/* Compacted Non-Stacking Filters Toolbar */}
            <motion.div variants={itemVariants} className="flex flex-row items-center gap-3 justify-between bg-bg-secondary/40 border border-border-primary/40 rounded-xl p-2 shadow-sm backdrop-blur-md overflow-x-auto scrollbar-none min-h-[46px]">
                {/* Search */}
                <div className="relative flex-1 min-w-[180px] max-w-xs">
                    <Search className="absolute left-2.5 top-1/2 -translate-y-1/2 w-3.5 h-3.5 text-text-tertiary" />
                    <input
                        type="text"
                        placeholder="Search exclusions..."
                        className="w-full bg-bg-primary/50 text-text-primary border border-border-primary/30 rounded-lg pl-8 pr-2.5 py-1 text-xs outline-none focus:border-brand-sage focus:bg-bg-primary transition-all placeholder-text-tertiary"
                        value={searchQuery}
                        onChange={(e) => setSearchQuery(e.target.value)}
                    />
                </div>

                {/* Filters & Tabs */}
                <div className="flex flex-row items-center gap-2 shrink-0">
                    {/* View Tabs */}
                    <div className="flex rounded-lg border border-border-primary p-0.5 bg-bg-tertiary h-7">
                        <button
                            onClick={() => setActiveTab('all')}
                            className={`px-2.5 py-0.5 rounded-md text-[10px] font-bold cursor-pointer transition-colors ${activeTab === 'all' ? 'bg-brand-teal text-white shadow-sm' : 'text-text-secondary hover:text-text-primary'}`}
                        >
                            All ({exclusions.length})
                        </button>
                        <button
                            onClick={() => setActiveTab('pending_vt')}
                            className={`px-2.5 py-0.5 rounded-md text-[10px] font-bold cursor-pointer transition-colors flex items-center gap-1 ${activeTab === 'pending_vt' ? 'bg-brand-teal text-white shadow-sm' : 'text-text-secondary hover:text-text-primary'}`}
                        >
                            VT Review
                            {stats && stats.vt_pending_count > 0 && (
                                <span className="bg-status-critical text-white text-[8px] px-1 rounded-full leading-none">
                                    {stats.vt_pending_count}
                                </span>
                            )}
                        </button>
                        <button
                            onClick={() => setActiveTab('promotions')}
                            className={`px-2.5 py-0.5 rounded-md text-[10px] font-bold cursor-pointer transition-colors flex items-center gap-1 ${activeTab === 'promotions' ? 'bg-brand-teal text-white shadow-sm' : 'text-text-secondary hover:text-text-primary'}`}
                        >
                            Promotions
                            {exclusions.filter(e => e.source === 'cross_client' && !e.isEnabled).length > 0 && (
                                <span className="bg-status-critical text-white text-[8px] px-1 rounded-full leading-none">
                                    {exclusions.filter(e => e.source === 'cross_client' && !e.isEnabled).length}
                                </span>
                            )}
                        </button>
                        <button
                            onClick={() => setActiveTab('config')}
                            className={`px-2.5 py-0.5 rounded-md text-[10px] font-bold cursor-pointer transition-colors flex items-center gap-1 ${activeTab === 'config' ? 'bg-brand-teal text-white shadow-sm' : 'text-text-secondary hover:text-text-primary'}`}
                        >
                            <SlidersHorizontal className="w-3 h-3" /> Registry
                        </button>
                    </div>

                    {/* Client Selector */}
                    {activeTab !== 'config' && (
                        <select
                            value={clientFilter}
                            onChange={(e) => setClientFilter(e.target.value)}
                            className="bg-bg-primary/50 text-text-primary border border-border-primary/30 rounded-lg px-2 py-1 text-xs font-semibold cursor-pointer focus:border-brand-sage transition-colors h-7 font-sans"
                        >
                            <option value="all">All Scopes</option>
                            <option value="global">Global Only</option>
                            {clients.map(c => (
                                <option key={c.id} value={c.id}>{c.name}</option>
                            ))}
                        </select>
                    )}

                    {/* Source Selector */}
                    {activeTab === 'all' && (
                        <select
                            value={sourceFilter}
                            onChange={(e) => setSourceFilter(e.target.value)}
                            className="bg-bg-primary/50 text-text-primary border border-border-primary/30 rounded-lg px-2 py-1 text-xs font-semibold cursor-pointer focus:border-brand-sage transition-colors h-7 font-sans"
                        >
                            <option value="all">All Sources</option>
                            <option value="manual">Manual</option>
                            <option value="from_alert">From Alert</option>
                            <option value="api_circl">CIRCL NSRL</option>
                            <option value="api_virustotal">VirusTotal</option>
                            <option value="cross_client">Cross-Client</option>
                        </select>
                    )}
                </div>
            </motion.div>

            {/* List / Main Table Card */}
            {/* List / Main Table Card */}
            {activeTab === 'config' ? (
                <div className="space-y-6">
                    {/* Trusted Publishers Card */}
                    <motion.div variants={itemVariants} className="card p-6 border border-border-primary/45 bg-bg-secondary font-sans text-text-primary">
                        <div className="flex justify-between items-center border-b border-border-primary/30 pb-4 mb-6">
                            <div>
                                <h3 className="text-sm font-bold text-text-primary">Trusted Publisher Registry</h3>
                                <p className="text-[11px] text-text-secondary mt-1">
                                    Digital certificates from these publishers will pass Gate 4 of the automated exclusion pipeline.
                                </p>
                            </div>
                            <button
                                onClick={loadTrustedPublishers}
                                disabled={loadingPublishers}
                                className="p-1.5 text-text-secondary hover:text-brand-teal hover:bg-brand-teal/10 rounded-lg transition-colors cursor-pointer border border-border-primary/30 flex items-center gap-1.5 text-[10px] font-semibold"
                            >
                                <RefreshCw className={`w-3.5 h-3.5 ${loadingPublishers ? 'animate-spin' : ''}`} />
                                Refresh
                            </button>
                        </div>

                        {loadingPublishers ? (
                            <div className="py-16 text-center text-text-secondary text-xs animate-pulse">
                                Loading trusted publisher certificate list...
                            </div>
                        ) : (
                            <div className="space-y-6">
                                {/* Chip Interface */}
                                <div>
                                    <h4 className="text-[10px] font-bold text-text-secondary mb-3 uppercase tracking-wider">Active Certificate Registry</h4>
                                    {trustedPublishers.length === 0 ? (
                                        <div className="p-8 border border-dashed border-border-primary rounded-xl text-center text-text-muted text-xs">
                                            No trusted publishers configured. All signed binaries will fail Gate 4.
                                        </div>
                                    ) : (
                                        <div className="flex flex-wrap gap-2 p-4 bg-bg-tertiary/20 rounded-xl border border-border-primary/20">
                                            {trustedPublishers.map((pub) => (
                                                <div
                                                    key={pub}
                                                    className="flex items-center gap-1.5 pl-3 pr-2 py-1 bg-brand-teal/10 hover:bg-brand-teal/15 text-brand-teal font-bold rounded-lg border border-brand-teal/20 text-[11px] transition-colors"
                                                >
                                                    <span>{pub}</span>
                                                    <button
                                                        onClick={() => handleRemovePublisher(pub)}
                                                        className="p-0.5 hover:bg-brand-teal/20 rounded text-brand-teal/70 hover:text-brand-teal transition-colors cursor-pointer"
                                                        title={`Remove ${pub}`}
                                                    >
                                                        <X className="w-3 h-3" />
                                                    </button>
                                                </div>
                                            ))}
                                        </div>
                                    )}
                                </div>

                                {/* Add Publisher Form */}
                                <form onSubmit={handleAddPublisher} className="flex gap-2 max-w-md">
                                    <input
                                        type="text"
                                        placeholder="Publisher certificate name (e.g. Slack Technologies)"
                                        value={newPublisherInput}
                                        onChange={(e) => setNewPublisherInput(e.target.value)}
                                        className="flex-1 bg-bg-primary/50 text-text-primary border border-border-primary/40 rounded-lg px-3 py-1.5 text-xs focus:border-brand-sage outline-none transition-colors"
                                    />
                                    <button
                                        type="submit"
                                        className="px-4 py-1.5 bg-brand-teal text-white font-bold rounded-lg text-xs hover:bg-teal-700 transition-all cursor-pointer shadow border border-teal-600/20"
                                    >
                                        Add Publisher
                                    </button>
                                </form>

                                {/* Save Registry Changes */}
                                <div className="border-t border-border-primary/20 pt-5 flex items-center justify-between">
                                    <div className="text-xs">
                                        {publisherSaveStatus === 'success' && (
                                            <span className="text-status-success font-bold flex items-center gap-1">
                                                <Check className="w-4 h-4" /> Registry saved and applied to engine.
                                            </span>
                                        )}
                                        {publisherSaveStatus === 'error' && (
                                            <span className="text-status-critical font-bold flex items-center gap-1">
                                                <XCircle className="w-4 h-4" /> Failed to save registry to config.
                                            </span>
                                        )}
                                    </div>
                                    <button
                                        onClick={handleSavePublishers}
                                        disabled={publisherSaveStatus === 'saving'}
                                        className="px-5 py-2 bg-status-success text-white font-bold rounded-lg text-xs hover:bg-emerald-700 transition-all cursor-pointer shadow border border-emerald-600/20 flex items-center gap-1.5"
                                    >
                                        {publisherSaveStatus === 'saving' ? 'Applying...' : 'Save Registry Changes'}
                                    </button>
                                </div>
                            </div>
                        )}
                    </motion.div>

                    {/* LOLBAS Card */}
                    <motion.div variants={itemVariants} className="card p-6 border border-border-primary/45 bg-bg-secondary font-sans text-text-primary">
                        <div className="flex justify-between items-center border-b border-border-primary/30 pb-4 mb-6">
                            <div>
                                <h3 className="text-sm font-bold text-text-primary">LOLBAS Process Registry</h3>
                                <p className="text-[11px] text-text-secondary mt-1">
                                    Processes listed here are flagged as dual-use administrative binaries (LOLBins). A single process name match exclusion is blocked for security.
                                </p>
                            </div>
                            <button
                                onClick={loadLolbasProcesses}
                                disabled={loadingLolbas}
                                className="p-1.5 text-text-secondary hover:text-brand-teal hover:bg-brand-teal/10 rounded-lg transition-colors cursor-pointer border border-border-primary/30 flex items-center gap-1.5 text-[10px] font-semibold"
                            >
                                <RefreshCw className={`w-3.5 h-3.5 ${loadingLolbas ? 'animate-spin' : ''}`} />
                                Refresh
                            </button>
                        </div>

                        {loadingLolbas ? (
                            <div className="py-16 text-center text-text-secondary text-xs animate-pulse">
                                Loading LOLBAS processes registry...
                            </div>
                        ) : (
                            <div className="space-y-6">
                                {/* Chip Interface */}
                                <div>
                                    <h4 className="text-[10px] font-bold text-text-secondary mb-3 uppercase tracking-wider">Active LOLBAS Binaries</h4>
                                    {lolbasProcesses.length === 0 ? (
                                        <div className="p-8 border border-dashed border-border-primary rounded-xl text-center text-text-muted text-xs">
                                            No LOLBAS binaries configured. Single-condition process name exclusions will be permitted for all binaries.
                                        </div>
                                    ) : (
                                        <div className="flex flex-wrap gap-2 p-4 bg-bg-tertiary/20 rounded-xl border border-border-primary/20">
                                            {lolbasProcesses.map((proc) => (
                                                <div
                                                    key={proc}
                                                    className="flex items-center gap-1.5 pl-3 pr-2 py-1 bg-amber-500/10 hover:bg-amber-500/15 text-amber-500 font-bold rounded-lg border border-amber-500/20 text-[11px] transition-colors"
                                                >
                                                    <span>{proc}</span>
                                                    <button
                                                        onClick={() => handleRemoveLolbas(proc)}
                                                        className="p-0.5 hover:bg-amber-500/20 rounded text-amber-500/70 hover:text-amber-500 transition-colors cursor-pointer"
                                                        title={`Remove ${proc}`}
                                                    >
                                                        <X className="w-3 h-3" />
                                                    </button>
                                                </div>
                                            ))}
                                        </div>
                                    )}
                                </div>

                                {/* Add LOLBAS Form */}
                                <form onSubmit={handleAddLolbas} className="flex gap-2 max-w-md">
                                    <input
                                        type="text"
                                        placeholder="Process binary name (e.g. calc.exe)"
                                        value={newLolbasInput}
                                        onChange={(e) => setNewLolbasInput(e.target.value)}
                                        className="flex-1 bg-bg-primary/50 text-text-primary border border-border-primary/40 rounded-lg px-3 py-1.5 text-xs focus:border-brand-sage outline-none transition-colors"
                                    />
                                    <button
                                        type="submit"
                                        className="px-4 py-1.5 bg-brand-teal text-white font-bold rounded-lg text-xs hover:bg-teal-700 transition-all cursor-pointer shadow border border-teal-600/20"
                                    >
                                        Add Binary
                                    </button>
                                </form>

                                {/* Save Registry Changes */}
                                <div className="border-t border-border-primary/20 pt-5 flex items-center justify-between">
                                    <div className="text-xs">
                                        {lolbasSaveStatus === 'success' && (
                                            <span className="text-status-success font-bold flex items-center gap-1">
                                                <Check className="w-4 h-4" /> Registry saved and applied to engine.
                                            </span>
                                        )}
                                        {lolbasSaveStatus === 'error' && (
                                            <span className="text-status-critical font-bold flex items-center gap-1">
                                                <XCircle className="w-4 h-4" /> Failed to save registry to config.
                                            </span>
                                        )}
                                    </div>
                                    <button
                                        onClick={handleSaveLolbas}
                                        disabled={lolbasSaveStatus === 'saving'}
                                        className="px-5 py-2 bg-status-success text-white font-bold rounded-lg text-xs hover:bg-emerald-700 transition-all cursor-pointer shadow border border-emerald-600/20 flex items-center gap-1.5"
                                    >
                                        {lolbasSaveStatus === 'saving' ? 'Applying...' : 'Save Registry Changes'}
                                    </button>
                                </div>
                            </div>
                        )}
                    </motion.div>
                </div>
            ) : (
                <motion.div variants={itemVariants} className="card overflow-hidden border border-border-primary/45 shadow-sm">
                {loading ? (
                    <div className="p-16 flex items-center justify-center text-text-tertiary text-xs">
                        <RefreshCw className="w-4 h-4 animate-spin mr-3 text-brand-sage" /> Loading security exclusion baseline policies...
                    </div>
                ) : filteredList.length === 0 ? (
                    <div className="p-16 text-center">
                        <ShieldAlert className="w-12 h-12 mx-auto text-text-tertiary/40 mb-3" />
                        <h4 className="text-base font-bold text-text-primary mb-1">No exclusion policies matching filters</h4>
                        <p className="text-xs text-text-tertiary">Adjust search criteria, scope selection, or tabs.</p>
                    </div>
                ) : viewMode === 'flat' ? (
                    /* FLAT VIEW TABLE */
                    <div className="overflow-x-auto">
                        <table className="w-full text-left border-collapse">
                            <thead>
                                <tr className="bg-brand-teal text-white border-b border-border-primary/30 select-none">
                                    <th className="pl-6 py-3.5 text-xs font-bold uppercase tracking-wider text-white">Client / Scope</th>
                                    <th className="py-3.5 text-xs font-bold uppercase tracking-wider text-white">Rule details</th>
                                    <th className="py-3.5 text-xs font-bold uppercase tracking-wider text-white">Source</th>
                                    <th className="py-3.5 text-xs font-bold uppercase tracking-wider text-white">Match Conditions</th>
                                    <th className="py-3.5 text-center text-xs font-bold uppercase tracking-wider text-white">Hits</th>
                                    <th className="py-3.5 text-xs font-bold uppercase tracking-wider text-white">Lifespan Status</th>
                                    <th className="pr-6 py-3.5 text-right text-xs font-bold uppercase tracking-wider text-white">Actions</th>
                                </tr>
                            </thead>
                            <tbody className="divide-y divide-border-primary/20 text-xs bg-bg-secondary">
                                {filteredList.map((rule) => {
                                    const isShadow = rule.shadowUntil && new Date(rule.shadowUntil) > new Date();
                                    return (
                                        <tr 
                                            key={rule.id} 
                                            onClick={() => openDetailsModal(rule)}
                                            className="hover:bg-bg-tertiary/50 transition-all cursor-pointer group"
                                        >
                                            {/* Scope with Left Accent color indicator */}
                                            <td 
                                                className="pl-6 py-4"
                                                style={{ borderLeft: rule.clientId === null ? '3px solid #3b82f6' : '3px solid #a855f7' }}
                                            >
                                                {rule.clientId === null ? (
                                                    <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-md text-[10px] font-bold bg-blue-500/10 text-blue-400 border border-blue-500/20">
                                                        <Globe className="w-3 h-3" />
                                                        Global
                                                    </span>
                                                ) : (
                                                    <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-md text-[10px] font-bold bg-purple-500/10 text-purple-400 border border-purple-500/20 max-w-[120px] truncate">
                                                        <Building className="w-3 h-3 flex-shrink-0" />
                                                        {rule.clientName || `Client #${rule.clientId}`}
                                                    </span>
                                                )}
                                            </td>

                                            {/* Details */}
                                            <td className="py-4 pr-3 max-w-[200px]">
                                                <div className="font-bold text-text-primary leading-snug group-hover:text-brand-teal transition-colors truncate">{rule.name}</div>
                                                <div className="text-[10px] text-text-secondary mt-0.5 truncate">{rule.description || 'No description provided.'}</div>
                                            </td>

                                            {/* Source */}
                                            <td className="py-4">
                                                <span className={`px-2 py-0.5 rounded text-[9px] font-bold uppercase ${getSourceBadgeClass(rule.source)}`}>
                                                    {getSourceLabel(rule.source)}
                                                </span>
                                            </td>

                                            {/* Conditions Summary */}
                                            <td className="py-4 pr-4 max-w-[280px]">
                                                <div className="text-[10px] font-mono text-text-secondary truncate bg-bg-primary border border-border-primary/40 px-2 py-1 rounded">
                                                    {formatConditionsSummary(rule.conditions)}
                                                </div>
                                            </td>

                                            {/* Hits */}
                                            <td className="py-4 text-center font-bold text-text-primary">
                                                {rule.hitCount > 0 ? (
                                                    <span className="text-status-success">{rule.hitCount}</span>
                                                ) : (
                                                    <span className="text-text-muted">0</span>
                                                )}
                                            </td>

                                            {/* Lifespan */}
                                            <td className="py-4 pr-3">
                                                {isShadow ? (
                                                    <span className="text-status-warning font-semibold inline-flex items-center gap-1">
                                                        <span className="w-1.5 h-1.5 rounded-full bg-status-warning animate-pulse"></span>
                                                        Shadow Mode
                                                    </span>
                                                ) : (
                                                    <span className="text-status-success font-semibold inline-flex items-center gap-1">
                                                        <span className="w-1.5 h-1.5 rounded-full bg-status-success"></span>
                                                        Enforced
                                                    </span>
                                                )}
                                                {rule.revalidateAfter && (
                                                    <div className="text-[9px] text-text-muted mt-0.5">
                                                        Revalidate: {new Date(rule.revalidateAfter).toLocaleDateString()}
                                                    </div>
                                                )}
                                            </td>

                                            {/* Actions */}
                                            <td className="pr-6 py-4 text-right" onClick={(e) => e.stopPropagation()}>
                                                {activeTab === 'pending_vt' ? (
                                                    <div className="flex gap-2 justify-end">
                                                        <button
                                                            onClick={() => handleApproveVt(rule.id)}
                                                            className="px-2.5 py-1.5 bg-status-success text-white font-bold rounded-lg text-[10px] hover:bg-emerald-700 transition-colors flex items-center gap-1 cursor-pointer shadow-sm border border-emerald-600/30"
                                                        >
                                                            <Check className="w-3 h-3" /> Approve
                                                        </button>
                                                        <button
                                                            onClick={() => { setRejectId(rule.id); setRejectReason(''); }}
                                                            className="px-2.5 py-1.5 bg-status-critical text-white font-bold rounded-lg text-[10px] hover:bg-red-700 transition-colors flex items-center gap-1 cursor-pointer shadow-sm border border-red-600/30"
                                                        >
                                                            <X className="w-3 h-3" /> Reject
                                                        </button>
                                                    </div>
                                                ) : activeTab === 'promotions' ? (
                                                    <div className="flex gap-2 justify-end">
                                                        <button
                                                            onClick={() => handleApproveVt(rule.id)}
                                                            className="px-2.5 py-1.5 bg-status-success text-white font-bold rounded-lg text-[10px] hover:bg-emerald-700 transition-colors flex items-center gap-1 cursor-pointer shadow-sm"
                                                        >
                                                            <Check className="w-3 h-3" /> Approve Promotion
                                                        </button>
                                                        <button
                                                            onClick={() => handleDeleteRule(rule.id, rule.name)}
                                                            className="px-2.5 py-1.5 bg-bg-secondary text-text-secondary border border-border-primary font-bold rounded-lg text-[10px] hover:bg-bg-tertiary hover:text-text-primary transition-colors flex items-center gap-1 cursor-pointer"
                                                        >
                                                            <X className="w-3 h-3" /> Dismiss
                                                        </button>
                                                    </div>
                                                ) : (
                                                    <div className="flex gap-2 justify-end items-center">
                                                        <button
                                                            onClick={() => openDetailsModal(rule)}
                                                            className="p-1.5 text-text-secondary hover:text-brand-teal hover:bg-brand-teal/10 rounded-lg transition-colors cursor-pointer"
                                                            title="Inspect Exclusion"
                                                        >
                                                            <Eye className="w-4 h-4" />
                                                        </button>
                                                        <button
                                                            onClick={() => handleToggleRule(rule)}
                                                            className={`p-1.5 rounded-lg transition-colors cursor-pointer ${rule.isEnabled ? 'text-status-success hover:bg-emerald-500/10' : 'text-text-tertiary hover:bg-slate-500/10'}`}
                                                            title={rule.isEnabled ? 'Deactivate Exclusion' : 'Activate Exclusion'}
                                                        >
                                                            <Power className="w-4 h-4" />
                                                        </button>
                                                        <button
                                                            onClick={() => handleDeleteRule(rule.id, rule.name)}
                                                            className="p-1.5 text-text-tertiary hover:text-status-critical hover:bg-red-500/10 rounded-lg transition-colors cursor-pointer"
                                                            title="Permanently Delete Rule"
                                                        >
                                                            <Trash2 className="w-4 h-4" />
                                                        </button>
                                                    </div>
                                                )}
                                            </td>
                                        </tr>
                                    );
                                })}
                            </tbody>
                        </table>
                    </div>
                ) : (
                    /* GROUPED VIEW ACCORDIONS */
                    <div className="divide-y divide-border-primary/40 bg-bg-secondary">
                        {sortedGroupKeys.map((groupKey) => {
                            const groupRules = groupedExclusions[groupKey] || [];
                            const isCollapsed = !!collapsedGroups[groupKey];
                            return (
                                <div key={groupKey} className="group-container border-b border-border-primary/10">
                                    {/* Client Group Header */}
                                    <div 
                                        onClick={() => toggleGroupCollapse(groupKey)}
                                        className="flex items-center justify-between p-4 bg-bg-tertiary/20 hover:bg-bg-tertiary/55 transition-colors cursor-pointer select-none border-b border-border-primary/10"
                                    >
                                        <div className="flex items-center gap-3">
                                            {groupKey === 'Global' ? (
                                                <Globe className="w-4 h-4 text-blue-500" />
                                            ) : (
                                                <Building className="w-4 h-4 text-purple-500" />
                                            )}
                                            <span className="font-bold text-text-primary text-sm">{groupKey} Policies</span>
                                            <span className="px-2 py-0.5 rounded-full text-[9px] font-bold bg-border-primary text-text-secondary">
                                                {groupRules.length} {groupRules.length === 1 ? 'rule' : 'rules'}
                                            </span>
                                        </div>
                                        <div className="text-text-secondary">
                                            {isCollapsed ? <ChevronDown className="w-4 h-4" /> : <ChevronUp className="w-4 h-4" />}
                                        </div>
                                    </div>

                                    {/* Collapsible Client Group Table */}
                                    <AnimatePresence initial={false}>
                                        {!isCollapsed && (
                                            <motion.div
                                                initial={{ height: 0, opacity: 0 }}
                                                animate={{ height: 'auto', opacity: 1 }}
                                                exit={{ height: 0, opacity: 0 }}
                                                transition={{ duration: 0.2 }}
                                                className="overflow-hidden"
                                            >
                                                <div className="overflow-x-auto border-t border-border-primary/30">
                                                    <table className="w-full text-left border-collapse">
                                                        <thead>
                                                            <tr className="bg-bg-tertiary/40 text-text-secondary border-b border-border-primary/30 select-none">
                                                                <th className="pl-8 py-3.5 text-[10px] font-bold uppercase tracking-wider text-text-muted">Rule details</th>
                                                                <th className="py-3.5 text-[10px] font-bold uppercase tracking-wider text-text-muted">Source</th>
                                                                <th className="py-3.5 text-[10px] font-bold uppercase tracking-wider text-text-muted">Match Conditions</th>
                                                                <th className="py-3.5 text-center text-[10px] font-bold uppercase tracking-wider text-text-muted">Hits</th>
                                                                <th className="py-3.5 text-[10px] font-bold uppercase tracking-wider text-text-muted">Lifespan Status</th>
                                                                <th className="pr-6 py-3.5 text-right text-[10px] font-bold uppercase tracking-wider text-text-muted">Actions</th>
                                                            </tr>
                                                        </thead>
                                                        <tbody className="divide-y divide-border-primary/20 text-xs bg-bg-secondary">
                                                            {groupRules.map((rule) => {
                                                                const isShadow = rule.shadowUntil && new Date(rule.shadowUntil) > new Date();
                                                                // Left Border indicator representing source
                                                                const getSourceBorderColor = (src: string) => {
                                                                    switch (src) {
                                                                        case 'manual': return '#3b82f6';
                                                                        case 'from_alert': return '#f59e0b';
                                                                        case 'api_circl': return '#10b981';
                                                                        case 'api_virustotal': return '#6366f1';
                                                                        case 'cross_client': return '#8b5cf6';
                                                                        default: return 'transparent';
                                                                    }
                                                                };

                                                                return (
                                                                    <tr 
                                                                        key={rule.id} 
                                                                        onClick={() => openDetailsModal(rule)}
                                                                        className="hover:bg-bg-tertiary/30 transition-all cursor-pointer group"
                                                                    >
                                                                        {/* Details */}
                                                                        <td 
                                                                            className="pl-8 py-3 pr-3 max-w-[200px]"
                                                                            style={{ borderLeft: `3px solid ${getSourceBorderColor(rule.source)}` }}
                                                                        >
                                                                            <div className="font-bold text-text-primary leading-snug group-hover:text-brand-teal transition-colors truncate">{rule.name}</div>
                                                                            <div className="text-[10px] text-text-secondary mt-0.5 truncate">{rule.description || 'No description provided.'}</div>
                                                                        </td>

                                                                        {/* Source */}
                                                                        <td className="py-3">
                                                                            <span className={`px-2 py-0.5 rounded text-[9px] font-bold uppercase ${getSourceBadgeClass(rule.source)}`}>
                                                                                {getSourceLabel(rule.source)}
                                                                            </span>
                                                                        </td>

                                                                        {/* Conditions Summary */}
                                                                        <td className="py-3 pr-4 max-w-[280px]">
                                                                            <div className="text-[10px] font-mono text-text-secondary truncate bg-bg-primary border border-border-primary/40 px-2 py-1 rounded">
                                                                                {formatConditionsSummary(rule.conditions)}
                                                                            </div>
                                                                        </td>

                                                                        {/* Hits */}
                                                                        <td className="py-3 text-center font-bold text-text-primary">
                                                                            {rule.hitCount > 0 ? (
                                                                                <span className="text-status-success">{rule.hitCount}</span>
                                                                            ) : (
                                                                                <span className="text-text-muted">0</span>
                                                                            )}
                                                                        </td>

                                                                        {/* Lifespan */}
                                                                        <td className="py-3 pr-3">
                                                                            {isShadow ? (
                                                                                <span className="text-status-warning font-semibold inline-flex items-center gap-1">
                                                                                    <span className="w-1.5 h-1.5 rounded-full bg-status-warning animate-pulse"></span>
                                                                                    Shadow Mode
                                                                                </span>
                                                                            ) : (
                                                                                <span className="text-status-success font-semibold inline-flex items-center gap-1">
                                                                                    <span className="w-1.5 h-1.5 rounded-full bg-status-success"></span>
                                                                                    Enforced
                                                                                </span>
                                                                            )}
                                                                        </td>

                                                                        {/* Actions */}
                                                                        <td className="pr-6 py-3 text-right" onClick={(e) => e.stopPropagation()}>
                                                                            {activeTab === 'pending_vt' ? (
                                                                                <div className="flex gap-2 justify-end">
                                                                                    <button
                                                                                        onClick={() => handleApproveVt(rule.id)}
                                                                                        className="px-2.5 py-1 bg-status-success text-white font-bold rounded text-[10px] hover:bg-emerald-700 transition-colors flex items-center gap-1 cursor-pointer"
                                                                                    >
                                                                                        <Check className="w-3 h-3" /> Approve
                                                                                    </button>
                                                                                    <button
                                                                                        onClick={() => { setRejectId(rule.id); setRejectReason(''); }}
                                                                                        className="px-2.5 py-1 bg-status-critical text-white font-bold rounded text-[10px] hover:bg-red-700 transition-colors flex items-center gap-1 cursor-pointer"
                                                                                    >
                                                                                        <X className="w-3 h-3" /> Reject
                                                                                    </button>
                                                                                </div>
                                                                            ) : (
                                                                                <div className="flex gap-2 justify-end items-center">
                                                                                    <button
                                                                                        onClick={() => openDetailsModal(rule)}
                                                                                        className="p-1.5 text-text-secondary hover:text-brand-teal hover:bg-brand-teal/10 rounded-lg transition-colors cursor-pointer"
                                                                                        title="Inspect Exclusion"
                                                                                    >
                                                                                        <Eye className="w-4 h-4" />
                                                                                    </button>
                                                                                    <button
                                                                                        onClick={() => handleToggleRule(rule)}
                                                                                        className={`p-1.5 rounded-lg transition-colors cursor-pointer ${rule.isEnabled ? 'text-status-success hover:bg-emerald-500/10' : 'text-text-tertiary hover:bg-slate-500/10'}`}
                                                                                        title={rule.isEnabled ? 'Deactivate Exclusion' : 'Activate Exclusion'}
                                                                                    >
                                                                                        <Power className="w-4 h-4" />
                                                                                    </button>
                                                                                    <button
                                                                                        onClick={() => handleDeleteRule(rule.id, rule.name)}
                                                                                        className="p-1.5 text-text-tertiary hover:text-status-critical hover:bg-red-500/10 rounded-lg transition-colors cursor-pointer"
                                                                                        title="Permanently Delete Rule"
                                                                                    >
                                                                                        <Trash2 className="w-4 h-4" />
                                                                                    </button>
                                                                                </div>
                                                                            )}
                                                                        </td>
                                                                    </tr>
                                                                );
                                                            })}
                                                        </tbody>
                                                    </table>
                                                </div>
                                            </motion.div>
                                        )}
                                    </AnimatePresence>
                                </div>
                            );
                        })}
                    </div>
                )}

                {/* Pagination Controls */}
                {activeTab !== 'config' && totalExclusions > 100 && (
                    <div className="flex items-center justify-between px-6 py-4 border-t border-border-primary/20 bg-bg-secondary/40 text-xs">
                        <div className="text-text-secondary">
                            Showing <strong className="text-text-primary">{(page - 1) * 100 + 1}-{Math.min(page * 100, totalExclusions)}</strong> of <strong className="text-text-primary">{totalExclusions}</strong> exclusions
                        </div>
                        <div className="flex gap-2">
                            <button
                                onClick={() => fetchData(false, page - 1)}
                                disabled={page === 1}
                                className="px-3 py-1.5 border border-border-primary hover:bg-bg-tertiary disabled:opacity-40 rounded-lg font-bold text-text-secondary hover:text-text-primary transition-colors cursor-pointer"
                            >
                                Previous
                            </button>
                            <button
                                onClick={() => fetchData(false, page + 1)}
                                disabled={page * 100 >= totalExclusions}
                                className="px-3 py-1.5 border border-border-primary hover:bg-bg-tertiary disabled:opacity-40 rounded-lg font-bold text-text-secondary hover:text-text-primary transition-colors cursor-pointer"
                            >
                                Next
                            </button>
                        </div>
                    </div>
                )}
            </motion.div>

            {/* DETAILS POLICY MODAL */}
            <AnimatePresence>
                {selectedExclusion && (
                    <ExclusionDetailsModal
                        exclusion={selectedExclusion}
                        onClose={() => setSelectedExclusion(null)}
                        onApproveVt={handleApproveVt}
                        onRejectVtInit={(id) => { 
                            setRejectId(id); 
                            setRejectReason(''); 
                            setRejectType('vt');
                            setSelectedExclusion(null); 
                        }}
                        onApprovePromotion={handleApprovePromotion}
                        onRejectPromotionInit={(id) => {
                            setRejectId(id);
                            setRejectReason('');
                            setRejectType('promotion');
                            setSelectedExclusion(null);
                        }}
                        onToggleRule={handleToggleRule}
                        onDeleteRule={handleDeleteRule}
                    />
                )}
            </AnimatePresence>

            {/* EMERGENCY KILL SWITCH CONFIRM DIALOG */}
            <AnimatePresence>
                {showKillSwitchConfirm && stats && (
                    <div className="fixed inset-0 bg-black/60 backdrop-blur-sm z-50 flex items-center justify-center p-4">
                        <motion.div
                            initial={{ scale: 0.95, opacity: 0 }}
                            animate={{ scale: 1, opacity: 1 }}
                            exit={{ scale: 0.95, opacity: 0 }}
                            className="bg-bg-secondary border border-border-primary rounded-xl max-w-md w-full p-6 space-y-4 shadow-2xl"
                        >
                            <div className="flex items-center gap-3 text-status-critical">
                                <AlertTriangle className="w-6 h-6 flex-shrink-0" />
                                <h3 className="text-lg font-bold text-text-primary">Confirm Kill Switch Action</h3>
                            </div>
                            
                            <p className="text-xs text-text-secondary leading-relaxed">
                                You are about to toggle the automated enrichment matching engine state to 
                                <strong> {stats.auto_enriched_enabled ? 'SUSPENDED' : 'ACTIVE'}</strong>.
                                This change will propagate to all detection cluster nodes globally within 60 seconds.
                            </p>

                            <div className="space-y-1">
                                <label className="text-[10px] font-bold text-text-muted uppercase tracking-wider">Mandatory Justification Reason (Min 10 chars)</label>
                                <textarea
                                    className="w-full bg-bg-tertiary border border-border-primary rounded-lg p-3 text-xs text-text-primary focus:outline-none focus:border-brand-sage resize-none h-24 transition-colors"
                                    placeholder="Explain why you are triggering this state change (e.g., false positive storm or service malfunction)..."
                                    value={killSwitchReason}
                                    onChange={(e) => setKillSwitchReason(e.target.value)}
                                />
                                {killSwitchReasonError && (
                                    <p className="text-xs text-status-critical font-bold mt-1">{killSwitchReasonError}</p>
                                )}
                            </div>

                            <div className="flex gap-3 justify-end pt-2">
                                <button
                                    onClick={() => { setShowKillSwitchConfirm(false); setKillSwitchReason(''); setKillSwitchReasonError(''); }}
                                    className="px-4 py-2 border border-border-primary hover:bg-bg-tertiary transition-colors rounded-lg text-xs font-bold text-text-secondary cursor-pointer bg-bg-secondary"
                                    disabled={killSwitchLoading}
                                >
                                    Cancel
                                </button>
                                <button
                                    onClick={handleToggleKillSwitch}
                                    className="px-4 py-2 bg-status-critical hover:bg-red-700 transition-colors text-white font-bold rounded-lg text-xs cursor-pointer shadow"
                                    disabled={killSwitchLoading}
                                >
                                    {killSwitchLoading ? 'Toggling State...' : 'Confirm Action'}
                                </button>
                            </div>
                        </motion.div>
                    </div>
                )}
            </AnimatePresence>

            {/* CANDIDATE REJECTION NOTES MODAL */}
            <AnimatePresence>
                {rejectId !== null && (
                    <div className="fixed inset-0 bg-black/60 backdrop-blur-sm z-50 flex items-center justify-center p-4">
                        <motion.div
                            initial={{ scale: 0.95, opacity: 0 }}
                            animate={{ scale: 1, opacity: 1 }}
                            exit={{ scale: 0.95, opacity: 0 }}
                            className="bg-bg-secondary border border-border-primary rounded-xl max-w-md w-full p-6 space-y-4 shadow-2xl"
                        >
                            <h3 className="text-lg font-bold text-text-primary flex items-center gap-2">
                                <X className="w-5 h-5 text-status-critical" /> {rejectType === 'vt' ? 'Reject Enrichment Candidate' : 'Reject Promotion Candidate'}
                            </h3>

                            <div className="space-y-1">
                                <label className="text-[10px] font-bold text-text-muted uppercase tracking-wider">Rejection Reason</label>
                                <textarea
                                    className="w-full bg-bg-tertiary border border-border-primary rounded-lg p-3 text-xs text-text-primary focus:outline-none focus:border-brand-sage resize-none h-24 transition-colors"
                                    placeholder="Enter rejection notes (e.g., suspicious publisher, mismatched process, unsafe context)..."
                                    value={rejectReason}
                                    onChange={(e) => setRejectReason(e.target.value)}
                                />
                            </div>

                            <div className="flex gap-3 justify-end pt-2">
                                <button
                                    onClick={() => { setRejectId(null); setRejectReason(''); setRejectType(null); }}
                                    className="px-4 py-2 border border-border-primary hover:bg-bg-tertiary transition-colors rounded-lg text-xs font-bold text-text-secondary cursor-pointer bg-bg-secondary"
                                >
                                    Cancel
                                </button>
                                <button
                                    onClick={handleRejectConfirmation}
                                    className="px-4 py-2 bg-status-critical hover:bg-red-700 transition-colors text-white font-bold rounded-lg text-xs cursor-pointer shadow"
                                >
                                    Reject & Disable
                                </button>
                            </div>
                        </motion.div>
                    </div>
                )}
            </AnimatePresence>
        </motion.div>
    );
}
