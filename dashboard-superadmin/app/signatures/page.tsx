'use client';

import { useEffect, useState, useCallback, useMemo } from 'react';
import { useRouter } from 'next/navigation';
import { 
    Shield, Filter, Search, Plus, Power, Trash2, Edit, X, 
    AlertTriangle, CheckCircle, ChevronRight, Settings, 
    ShieldAlert, ShieldCheck, Clock, Layers, Activity, RefreshCw
} from 'lucide-react';
import { motion, AnimatePresence } from 'framer-motion';
import { signaturesService } from '@/lib/api-services';

interface Signature {
    id: number;
    signatureName: string;
    signatureVersion: string;
    severity: string;
    category: string;
    ruleDefinition: string;
    ruleFormat: string;
    description: string | null;
    mitreAttackIds?: string[];
    isEnabled: boolean;
    createdAt: string;
    updatedAt: string;
    reviewStatus: 'pending' | 'approved' | 'rejected';
    sigmaId?: string;
    sigmaSource?: string;
}

interface ClientStats {
    total: number;
    enabled: number;
    disabled: number;
    pending: number;
    approved: number;
    rejected: number;
    byCategory: any[];
    bySeverity: any[];
}

// ─── Shared UI Badge ─────────────────────────────────────────────────────────

function Badge({ children, variant = 'default' }: { children: React.ReactNode, variant?: 'default' | 'success' | 'danger' | 'warning' | 'info' }) {
    const variants = {
        default: 'bg-bg-tertiary text-text-secondary border-border-medium',
        success: 'bg-status-success/10 text-status-success border-status-success/20',
        danger: 'bg-status-critical/10 text-status-critical border-status-critical/20',
        warning: 'bg-status-warning/10 text-status-warning border-status-warning/20',
        info: 'bg-status-info/10 text-status-info border-status-info/20',
    };
    return (
        <span className={`px-2 py-0.5 rounded text-[10px] font-bold border flex items-center gap-1 w-fit uppercase tracking-wider leading-none select-none ${variants[variant]}`}>
            {children}
        </span>
    );
}

// ─── Signature Configuration Modal ────────────────────────────────────────────

function SignatureModal({ signature, onClose, onRefresh }: { signature: Signature | {id: 'new'} | null, onClose: () => void, onRefresh: () => Promise<void> }) {
    const isNew = !signature || signature.id === 'new';
    const [activeTab, setActiveTab] = useState<'overview' | 'danger'>('overview');
    
    // Form State
    const [form, setForm] = useState({
        signatureName: '',
        description: '',
        category: 'network',
        severity: 'medium',
        ruleDefinition: '{\n  "conditions": []\n}',
        signatureVersion: '1.0.0',
        ruleFormat: 'yaml',
        isEnabled: true
    });
    const [saving, setSaving] = useState(false);
    const [error, setError] = useState('');
    const [actionLoading, setActionLoading] = useState('');

    useEffect(() => {
        if (signature) {
            if (signature.id === 'new') {
                setForm({
                    signatureName: '',
                    description: '',
                    category: 'network',
                    severity: 'medium',
                    ruleDefinition: '{\n  "conditions": []\n}',
                    signatureVersion: '1.0.0',
                    ruleFormat: 'yaml',
                    isEnabled: true
                });
            } else {
                const sig = signature as Signature;
                setForm({
                    signatureName: sig.signatureName || '',
                    description: sig.description || '',
                    category: sig.category || 'network',
                    severity: sig.severity || 'medium',
                    ruleDefinition: sig.ruleDefinition || '',
                    signatureVersion: sig.signatureVersion || '1.0.0',
                    ruleFormat: sig.ruleFormat || 'yaml',
                    isEnabled: sig.isEnabled ?? true
                });
            }
            setActiveTab('overview');
            setError('');
        }
    }, [signature]);

    if (!signature) return null;

    const set = (field: string, value: any) => setForm(prev => ({ ...prev, [field]: value }));

    const handleSave = async (e: React.FormEvent) => {
        e.preventDefault();
        setSaving(true);
        setError('');
        try {
            if (!form.signatureName.trim()) throw new Error('Rule Name is required.');
            if (!form.ruleDefinition.trim()) throw new Error('Rule Definition Logic code is required.');

            const payload = {
                signatureName: form.signatureName,
                description: form.description,
                category: form.category,
                severity: form.severity,
                ruleDefinition: form.ruleDefinition,
                signatureVersion: form.signatureVersion,
                ruleFormat: form.ruleFormat,
                isEnabled: form.isEnabled
            };

            if (isNew) {
                await signaturesService.create(payload);
            } else {
                await signaturesService.update((signature as Signature).id, payload);
            }
            await onRefresh();
            onClose();
        } catch (err: any) {
            console.error('Failed to save signature:', err);
            setError(err?.response?.data?.message || err.message || 'Failed to save signature configuration.');
        } finally {
            setSaving(false);
        }
    };

    const handleToggleStatus = async () => {
        if (isNew) return;
        setActionLoading('toggle');
        setError('');
        try {
            const sig = signature as Signature;
            sig.isEnabled ? await signaturesService.disable(sig.id) : await signaturesService.enable(sig.id);
            await onRefresh();
            onClose();
        } catch (err: any) {
            console.error('Failed to toggle signature status:', err);
            setError('Failed to update signature rules activation status.');
        } finally {
            setActionLoading('');
        }
    };

    const handleDelete = async () => {
        if (isNew) return;
        const sig = signature as Signature;
        if (!confirm(`Are you sure you want to permanently delete the signature rule "${sig.signatureName}"?`)) return;
        setActionLoading('delete');
        setError('');
        try {
            await signaturesService.delete(sig.id);
            await onRefresh();
            onClose();
        } catch (err: any) {
            console.error('Failed to delete signature:', err);
            setError('Failed to delete signature policy configuration.');
        } finally {
            setActionLoading('');
        }
    };

    const tabs = [
        { id: 'overview', label: 'Rule Layout', icon: Settings },
        ...(!isNew ? [
            { id: 'danger', label: 'Danger Zone', icon: ShieldAlert }
        ] : [])
    ];

    return (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4">
            <div className="fixed inset-0 bg-black/60 backdrop-blur-sm transition-opacity" onClick={onClose} />
            
            <motion.div 
                initial={{ opacity: 0, scale: 0.96 }}
                animate={{ opacity: 1, scale: 1 }}
                exit={{ opacity: 0, scale: 0.96 }}
                className="relative w-full max-w-[520px] bg-bg-secondary border border-border-primary/50 rounded-2xl z-50 flex flex-col shadow-2xl overflow-hidden max-h-[85vh]"
            >
                {/* Header */}
                <div className="px-5 py-4 border-b border-border-primary/30 bg-bg-primary flex items-center justify-between shrink-0">
                    <div>
                        <h2 className="text-base font-bold text-brand-teal uppercase tracking-wider font-data">
                            {isNew ? 'Create Detection Signature' : 'Configure Detection Rule'}
                        </h2>
                        {!isNew && (
                            <p className="text-[10px] text-text-tertiary mt-0.5 truncate max-w-[340px]">
                                {(signature as Signature).signatureName} (v{(signature as Signature).signatureVersion})
                            </p>
                        )}
                    </div>
                    <button onClick={onClose} className="p-1 hover:bg-bg-hover text-text-tertiary hover:text-text-primary rounded-lg transition-colors cursor-pointer text-xs">✕</button>
                </div>

                {/* Tabs bar */}
                {!isNew && (
                    <div className="px-5 bg-bg-primary border-b border-border-primary/20 flex gap-4 shrink-0">
                        {tabs.map(t => {
                            const active = activeTab === t.id;
                            return (
                                <button
                                    key={t.id}
                                    onClick={() => setActiveTab(t.id as any)}
                                    className={`flex items-center gap-1.5 py-3 text-xs font-semibold relative cursor-pointer transition-colors ${active ? 'text-brand-teal' : 'text-text-tertiary hover:text-text-secondary'}`}
                                >
                                    <t.icon className="w-3.5 h-3.5" />
                                    {t.label}
                                    {active && (
                                        <motion.div 
                                            layoutId="activeSignatureModalTab"
                                            className="absolute bottom-0 left-0 right-0 h-0.5 bg-brand-sage"
                                        />
                                    )}
                                </button>
                            );
                        })}
                    </div>
                )}

                {/* Body Content */}
                <div className="flex-1 overflow-y-auto p-5 text-xs scrollbar-none">
                    {error && (
                        <div className="mb-4 p-3 rounded-lg bg-status-critical/10 border border-status-critical/20 text-status-critical text-xs flex items-center gap-2">
                            <AlertTriangle className="w-3.5 h-3.5 shrink-0" />
                            <span>{error}</span>
                        </div>
                    )}

                    <form id="signature-form" onSubmit={handleSave} className="space-y-4">
                        {activeTab === 'overview' && (
                            <div className="space-y-4 animate-fade-in">
                                <div className="space-y-1">
                                    <label className="block text-[10px] font-bold text-text-tertiary uppercase tracking-wider">Rule Name *</label>
                                    <input 
                                        value={form.signatureName} 
                                        onChange={e => set('signatureName', e.target.value)} 
                                        placeholder="e.g. DNS Tunneling Detected" 
                                        className="w-full text-xs" 
                                        required 
                                    />
                                </div>

                                <div className="space-y-1">
                                    <label className="block text-[10px] font-bold text-text-tertiary uppercase tracking-wider">Description</label>
                                    <textarea 
                                        value={form.description} 
                                        onChange={e => set('description', e.target.value)} 
                                        placeholder="Describe what conditions and vectors this threat rule analyzes..." 
                                        className="w-full text-xs resize-none" 
                                        rows={2} 
                                    />
                                </div>

                                <div className="grid grid-cols-2 gap-4">
                                    <div className="space-y-1">
                                        <label className="block text-[10px] font-bold text-text-tertiary uppercase tracking-wider">Category *</label>
                                        <select 
                                            value={form.category} 
                                            onChange={e => set('category', e.target.value)} 
                                            className="w-full text-xs cursor-pointer font-medium"
                                            required
                                        >
                                            <option value="network">Network</option>
                                            <option value="host">Host</option>
                                            <option value="malware">Malware</option>
                                            <option value="anomaly">Anomaly</option>
                                            <option value="policy">Policy</option>
                                        </select>
                                    </div>

                                    <div className="space-y-1">
                                        <label className="block text-[10px] font-bold text-text-tertiary uppercase tracking-wider">Severity *</label>
                                        <select 
                                            value={form.severity} 
                                            onChange={e => set('severity', e.target.value)} 
                                            className="w-full text-xs cursor-pointer font-medium"
                                            required
                                        >
                                            <option value="critical">Critical</option>
                                            <option value="high">High</option>
                                            <option value="medium">Medium</option>
                                            <option value="low">Low</option>
                                        </select>
                                    </div>
                                </div>

                                <div className="grid grid-cols-2 gap-4">
                                    <div className="space-y-1">
                                        <label className="block text-[10px] font-bold text-text-tertiary uppercase tracking-wider">Rule Version *</label>
                                        <input 
                                            value={form.signatureVersion} 
                                            onChange={e => set('signatureVersion', e.target.value)} 
                                            placeholder="1.0.0" 
                                            className="w-full text-xs" 
                                            required 
                                        />
                                    </div>

                                    <div className="space-y-1">
                                        <label className="block text-[10px] font-bold text-text-tertiary uppercase tracking-wider">Definition Format *</label>
                                        <select 
                                            value={form.ruleFormat} 
                                            onChange={e => set('ruleFormat', e.target.value)} 
                                            className="w-full text-xs cursor-pointer font-medium"
                                            required
                                        >
                                            <option value="yaml">YAML</option>
                                            <option value="json">JSON</option>
                                        </select>
                                    </div>
                                </div>

                                <div className="space-y-1">
                                    <label className="block text-[10px] font-bold text-text-tertiary uppercase tracking-wider">Rule Definition Code *</label>
                                    <textarea 
                                        value={form.ruleDefinition} 
                                        onChange={e => set('ruleDefinition', e.target.value)} 
                                        className="w-full font-mono text-[10px] resize-none leading-relaxed bg-bg-primary text-brand-sage border border-border-primary/50 p-3.5 rounded-xl shadow-inner min-h-[160px] scrollbar-thin"
                                        placeholder="Enter detection parameters code block..." 
                                        required
                                    />
                                </div>

                                {isNew && (
                                    <div className="flex items-center gap-2 pt-1 select-none">
                                        <input 
                                            type="checkbox" 
                                            id="isEnabled" 
                                            checked={form.isEnabled} 
                                            onChange={e => set('isEnabled', e.target.checked)} 
                                            className="w-3.5 h-3.5 rounded border-border-primary/50 text-brand-teal focus:ring-brand-teal cursor-pointer"
                                        />
                                        <label htmlFor="isEnabled" className="text-[10px] font-bold text-text-secondary uppercase tracking-wider cursor-pointer">
                                            Enable signature immediately on deploy
                                        </label>
                                    </div>
                                )}
                            </div>
                        )}

                        {activeTab === 'danger' && !isNew && (
                            <div className="space-y-4 animate-fade-in">
                                <div className="bg-bg-primary/45 border border-border-primary/30 p-4 rounded-xl space-y-3.5">
                                    <h4 className="font-bold text-text-primary text-[11px] uppercase tracking-wider flex items-center gap-1.5">
                                        <Power className="w-3.5 h-3.5 text-brand-sage" /> Toggle Signature evaluation
                                    </h4>
                                    <p className="text-[10px] text-text-secondary leading-relaxed">
                                        {(signature as Signature).isEnabled 
                                            ? 'Disabling this signature stops evaluation sequence immediately, and telemetry matching will no longer trigger alert notifications.' 
                                            : 'Enabling this signature publishes the rule logic structure immediately to all active sensor nodes.'}
                                    </p>
                                    <button 
                                        type="button" 
                                        onClick={handleToggleStatus}
                                        disabled={actionLoading !== ''}
                                        className={`w-full py-2 rounded-lg border font-bold transition-all text-center flex items-center justify-center gap-2 cursor-pointer ${
                                            (signature as Signature).isEnabled 
                                                ? 'border-status-warning text-status-warning hover:bg-status-warning/10' 
                                                : 'border-status-success text-status-success hover:bg-status-success/10'
                                        }`}
                                    >
                                        <Power className="w-3.5 h-3.5" />
                                        {actionLoading === 'toggle' ? 'Syncing...' : ((signature as Signature).isEnabled ? 'Disable Active Signature' : 'Enable Active Signature')}
                                    </button>
                                </div>

                                <div className="border border-status-critical/30 bg-status-critical/5 rounded-xl p-4 space-y-3">
                                    <h4 className="font-bold text-status-critical text-[11px] uppercase tracking-wider flex items-center gap-1.5">
                                        <Trash2 className="w-3.5 h-3.5" /> Permanently Delete Rule
                                    </h4>
                                    <p className="text-[10px] text-text-secondary leading-relaxed">
                                        Permanently delete this detection signature rule configuration. All historical alert metrics linked to this signature will be orphaned. **This cannot be undone**.
                                    </p>
                                    <button 
                                        type="button"
                                        onClick={handleDelete}
                                        disabled={actionLoading !== ''}
                                        className="w-full py-2 rounded-lg border border-status-critical text-status-critical hover:bg-status-critical/10 font-bold transition-all text-center flex items-center justify-center gap-2 cursor-pointer uppercase tracking-wider text-[10px]"
                                    >
                                        <Trash2 className="w-3.5 h-3.5" />
                                        {actionLoading === 'delete' ? 'Destroying Rule...' : 'Permanently Delete Rule'}
                                    </button>
                                </div>
                            </div>
                        )}
                    </form>
                </div>

                {/* Footer */}
                <div className="px-5 py-4 border-t border-border-primary/30 bg-bg-primary flex items-center justify-end gap-2 shrink-0 select-none">
                    <button type="button" onClick={onClose} className="px-4 py-2 border border-border-primary/50 text-text-secondary hover:text-text-primary bg-bg-secondary hover:bg-bg-tertiary transition-colors rounded-full font-bold cursor-pointer">
                        Cancel
                    </button>
                    {activeTab === 'overview' && (
                        <button 
                            type="submit" 
                            form="signature-form"
                            disabled={saving}
                            className="px-5 py-2 bg-brand-teal text-white border border-brand-teal hover:bg-brand-teal/90 shadow-sm rounded-full font-bold transition-colors cursor-pointer flex items-center justify-center gap-1.5"
                        >
                            {saving ? (
                                <>
                                    <RefreshCw className="w-3.5 h-3.5 animate-spin" /> Publishing...
                                </>
                            ) : (
                                <>
                                    <ShieldCheck className="w-3.5 h-3.5" /> Publish Signature
                                </>
                            )}
                        </button>
                    )}
                </div>
            </motion.div>
        </div>
    );
}

// ─── Main Page ───────────────────────────────────────────────────────────────

export default function SignaturesPage() {
    const router = useRouter();
    const [signatures, setSignatures] = useState<Signature[]>([]);
    const [stats, setStats] = useState<ClientStats | null>(null);
    const [loading, setLoading] = useState(true);
    const [error, setError] = useState('');

    // Pagination State
    const [currentPage, setCurrentPage] = useState(1);
    const ITEMS_PER_PAGE = 25;

    // Filters
    const [search, setSearch] = useState('');
    const [filterCategory, setFilterCategory] = useState('');
    const [filterSeverity, setFilterSeverity] = useState('');
    const [filterEnabled, setFilterEnabled] = useState('');
    const [filterSource, setFilterSource] = useState('');

    // Modal state
    const [selectedSignature, setSelectedSignature] = useState<Signature | {id: 'new'} | null>(null);

    const load = useCallback(async () => {
        setLoading(true);
        setError('');
        try {
            const [sigData, statsData] = await Promise.all([
                signaturesService.getAll(),
                signaturesService.getStats(),
            ]);
            setSignatures(Array.isArray(sigData) ? sigData : sigData.items || []);
            setStats(statsData);
        } catch (err: any) {
            console.error('Failed to fetch signatures data:', err);
            setError('Failed to load detection signatures ledger.');
        } finally {
            setLoading(false);
        }
    }, []);

    useEffect(() => {
        load();
    }, [load]);

    // Reset pagination to page 1 when any filter changes
    useEffect(() => {
        setCurrentPage(1);
    }, [search, filterCategory, filterSeverity, filterEnabled, filterSource]);

    // Filter computation
    const filteredSignatures = useMemo(() => {
        return signatures.filter(sig => {
            const matchesSearch = 
                (sig.signatureName || '').toLowerCase().includes(search.toLowerCase()) ||
                (sig.description || '').toLowerCase().includes(search.toLowerCase()) ||
                (sig.sigmaId || '').toLowerCase().includes(search.toLowerCase());
                
            const matchesCategory = !filterCategory || sig.category === filterCategory;
            const matchesSeverity = !filterSeverity || sig.severity?.toLowerCase() === filterSeverity.toLowerCase();
            const matchesEnabled = filterEnabled === '' || sig.isEnabled === (filterEnabled === 'true');
            const matchesSource = !filterSource || sig.sigmaSource === filterSource;
            
            return matchesSearch && matchesCategory && matchesSeverity && matchesEnabled && matchesSource;
        });
    }, [signatures, search, filterCategory, filterSeverity, filterEnabled, filterSource]);

    // Pagination bounds
    const totalItems = filteredSignatures.length;
    const totalPages = Math.ceil(totalItems / ITEMS_PER_PAGE);
    const startIndex = (currentPage - 1) * ITEMS_PER_PAGE;
    const paginatedSignatures = useMemo(() => {
        return filteredSignatures.slice(startIndex, startIndex + ITEMS_PER_PAGE);
    }, [filteredSignatures, startIndex]);

    // Extract unique categories and sources from loaded database set
    const categories = useMemo(() => {
        return Array.from(new Set(signatures.filter(Boolean).map(s => s.category))).sort();
    }, [signatures]);

    const sources = useMemo(() => {
        return Array.from(new Set(signatures.filter(Boolean).map(s => s.sigmaSource).filter(Boolean))).sort() as string[];
    }, [signatures]);

    const getSeverityBadgeVariant = (severity: string) => {
        const s = severity?.toLowerCase();
        if (s === 'critical') return 'danger';
        if (s === 'high' || s === 'medium') return 'warning';
        return 'success';
    };

    const getSeverityColor = (severity: string) => {
        const s = severity?.toLowerCase();
        if (s === 'critical') return 'var(--status-critical, #dc2626)';
        if (s === 'high') return 'var(--status-warning, #d97706)';
        if (s === 'medium') return '#EAB308'; // Yellow
        if (s === 'low') return 'var(--status-success, #059669)';
        return 'transparent';
    };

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

    const criticalCount = useMemo(() => {
        if (stats?.bySeverity) {
            const crit = stats.bySeverity.find((s: any) => s.severity?.toLowerCase() === 'critical');
            return crit ? parseInt(crit.count, 10) || 0 : 0;
        }
        return signatures.filter(s => s.severity?.toLowerCase() === 'critical').length;
    }, [stats, signatures]);

    return (
        <motion.div 
            variants={containerVariants}
            initial="hidden"
            animate="show"
            className="space-y-6 pb-16"
        >
            <AnimatePresence>
                {selectedSignature && (
                    <SignatureModal 
                        signature={selectedSignature}
                        onClose={() => setSelectedSignature(null)}
                        onRefresh={load}
                    />
                )}
            </AnimatePresence>

            {/* Title & Stats Ticker */}
            <motion.div variants={itemVariants} className="flex flex-col gap-2.5">
                <div className="flex flex-row items-center justify-between">
                    <div>
                        <h1 className="text-3xl font-display font-medium tracking-tight text-brand-teal">
                            Detection Signatures
                        </h1>
                        <p className="text-xs text-text-tertiary mt-0.5">
                            Register custom detection rules, review verified IOCs, and deploy client policies to threat engines.
                        </p>
                    </div>
                </div>

                {/* Inline Stats Ticker Row */}
                <div className="flex flex-wrap items-center gap-x-4 gap-y-1.5 text-xs text-text-secondary font-medium pt-1 border-t border-border-primary/20">
                    <span className="flex items-center gap-1.5">
                        <Shield className="w-3.5 h-3.5 text-brand-teal" />
                        Total Signatures: <strong className="text-text-primary">{stats?.total || signatures.length}</strong>
                    </span>
                    <span className="text-text-tertiary font-normal select-none">•</span>

                    <span className="flex items-center gap-1.5">
                        <CheckCircle className="w-3.5 h-3.5 text-status-success" />
                        Active Rules: <strong className="text-status-success">{stats?.enabled || signatures.filter(s => s.isEnabled).length}</strong>
                    </span>
                    <span className="text-text-tertiary font-normal select-none">•</span>

                    <span className="flex items-center gap-1.5">
                        <ShieldAlert className="w-3.5 h-3.5 text-status-critical" />
                        Critical Threat: <strong className="text-status-critical">{criticalCount}</strong>
                    </span>
                    <span className="text-text-tertiary font-normal select-none">•</span>

                    {stats && stats.pending > 0 && (
                        <>
                            <span className="flex items-center gap-1.5">
                                <Clock className="w-3.5 h-3.5 text-amber-500" />
                                Review Queue: <strong className="text-amber-500">{stats.pending} pending Sigma rules</strong>
                            </span>
                            <span className="text-text-tertiary font-normal select-none">•</span>
                        </>
                    )}

                    <span className="flex items-center gap-1.5">
                        <Activity className="w-3.5 h-3.5 text-brand-teal" />
                        Policy Status: <strong className="text-status-success font-bold uppercase">Synced</strong>
                    </span>
                </div>
            </motion.div>

            {/* Compacted Non-Stacking Filters Toolbar */}
            <motion.div variants={itemVariants} className="flex flex-row items-center gap-3 justify-between bg-bg-secondary/40 border border-border-primary/40 rounded-xl p-2 shadow-sm backdrop-blur-md overflow-x-auto scrollbar-none min-h-[46px]">
                {/* Search */}
                <div className="relative flex-1 min-w-[180px] max-w-xs">
                    <Search className="absolute left-2.5 top-1/2 -translate-y-1/2 w-3.5 h-3.5 text-text-tertiary" />
                    <input
                        value={search} 
                        onChange={e => setSearch(e.target.value)}
                        placeholder="Search signatures..."
                        className="w-full bg-bg-primary/50 text-text-primary border border-border-primary/30 rounded-lg pl-8 pr-2.5 py-1 text-xs outline-none focus:border-brand-sage focus:bg-bg-primary transition-all placeholder-text-tertiary"
                    />
                </div>

                {/* Dropdowns & action buttons */}
                <div className="flex flex-row items-center gap-2 shrink-0">
                    <select 
                        value={filterCategory} 
                        onChange={e => setFilterCategory(e.target.value)}
                        className="bg-bg-primary/50 text-text-primary border border-border-primary/30 rounded-lg px-2 py-1 text-xs font-semibold cursor-pointer focus:border-brand-sage transition-colors h-7 font-sans"
                    >
                        <option value="">All Categories</option>
                        {categories.map(cat => (
                            <option key={cat} value={cat}>
                                {cat.replace(/_/g, ' ').split(' ').map(w => w.charAt(0).toUpperCase() + w.slice(1)).join(' ')}
                            </option>
                        ))}
                    </select>

                    <select 
                        value={filterSeverity} 
                        onChange={e => setFilterSeverity(e.target.value)}
                        className="bg-bg-primary/50 text-text-primary border border-border-primary/30 rounded-lg px-2 py-1 text-xs font-semibold cursor-pointer focus:border-brand-sage transition-colors h-7 font-sans"
                    >
                        <option value="">All Severities</option>
                        <option value="critical">Critical</option>
                        <option value="high">High</option>
                        <option value="medium">Medium</option>
                        <option value="low">Low</option>
                    </select>

                    <select 
                        value={filterEnabled} 
                        onChange={e => setFilterEnabled(e.target.value)}
                        className="bg-bg-primary/50 text-text-primary border border-border-primary/30 rounded-lg px-2 py-1 text-xs font-semibold cursor-pointer focus:border-brand-sage transition-colors h-7 font-sans"
                    >
                        <option value="">All Statuses</option>
                        <option value="true">Enabled</option>
                        <option value="false">Disabled</option>
                    </select>

                    <select 
                        value={filterSource} 
                        onChange={e => setFilterSource(e.target.value)}
                        className="bg-bg-primary/50 text-text-primary border border-border-primary/30 rounded-lg px-2 py-1 text-xs font-semibold cursor-pointer focus:border-brand-sage transition-colors h-7 font-sans"
                    >
                        <option value="">All Sources</option>
                        {sources.map(src => (
                            <option key={src} value={src}>{src}</option>
                        ))}
                    </select>

                    <button 
                        onClick={load} 
                        className="p-1.5 rounded-lg border border-border-primary/30 hover:bg-bg-hover hover:text-brand-teal text-text-secondary transition-colors cursor-pointer"
                        title="Refresh Signatures List"
                    >
                        <RefreshCw className="w-3.5 h-3.5" />
                    </button>

                    {stats && stats.pending > 0 && (
                        <button
                            onClick={() => router.push('/signatures/review')}
                            className="btn btn-sm btn-secondary flex items-center gap-1 h-7 px-2 cursor-pointer border-amber-500/35 hover:bg-amber-500/10 text-amber-500 relative"
                            title={`${stats.pending} Sigma rules awaiting review`}
                        >
                            <ShieldCheck className="w-3.5 h-3.5 text-amber-500" />
                            <span className="text-[10px] font-bold">Review Queue ({stats.pending})</span>
                        </button>
                    )}

                    <button 
                        onClick={() => setSelectedSignature({id: 'new'})} 
                        className="btn btn-sm btn-primary flex items-center gap-1.5 text-xs h-7 px-3 cursor-pointer shadow-sm"
                    >
                        <Plus className="w-3.5 h-3.5" /> Create Signature
                    </button>
                </div>
            </motion.div>

            {/* Error alerts */}
            {error && (
                <motion.div variants={itemVariants} className="border border-status-critical/30 bg-status-critical-bg rounded-lg p-3 text-text-secondary text-xs flex items-center gap-2">
                    <AlertTriangle className="w-3.5 h-3.5 shrink-0 text-status-critical" />
                    <span>{error}</span>
                    <button onClick={() => setError('')} className="ml-auto cursor-pointer text-text-tertiary hover:text-text-primary">✕</button>
                </motion.div>
            )}

            {/* High Density Signatures Table */}
            <motion.div variants={itemVariants} className="card overflow-hidden border border-border-primary/45 shadow-sm">
                {loading ? (
                    <div className="p-16 flex items-center justify-center text-text-tertiary text-xs">
                        <RefreshCw className="w-4 h-4 animate-spin mr-3 text-brand-sage" /> Loading security detection signatures ledger...
                    </div>
                ) : filteredSignatures.length === 0 ? (
                    <div className="p-16 flex flex-col items-center justify-center text-center">
                        <Shield className="w-10 h-10 mb-3.5 opacity-25 text-brand-sage" />
                        <h4 className="text-sm font-bold text-text-secondary">No signatures found</h4>
                        <p className="text-xs text-text-tertiary mt-0.5">Verify search string, select filters, or create a new signature rule.</p>
                    </div>
                ) : (
                    <div className="overflow-x-auto">
                        <table className="w-full border-collapse text-left">
                            <thead>
                                <tr className="bg-brand-teal text-white border-b border-border-primary/30 select-none">
                                    <th className="pl-6 py-3.5 text-xs font-bold uppercase tracking-wider text-white">Signature Profile</th>
                                    <th className="py-3.5 text-xs font-bold uppercase tracking-wider text-white">Rule Format</th>
                                    <th className="py-3.5 text-xs font-bold uppercase tracking-wider text-white">Category</th>
                                    <th className="py-3.5 text-xs font-bold uppercase tracking-wider text-white">Severity</th>
                                    <th className="py-3.5 text-xs font-bold uppercase tracking-wider text-white">Status</th>
                                    <th className="py-3.5 text-xs font-bold uppercase tracking-wider text-white">Modified At</th>
                                    <th className="pr-6 py-3.5 text-right text-xs font-bold uppercase tracking-wider text-white">Actions</th>
                                </tr>
                            </thead>
                            <tbody className="divide-y divide-border-primary/20 text-xs bg-bg-secondary">
                                {paginatedSignatures.map(sig => {
                                    const severity = sig.severity?.toLowerCase();
                                    
                                    return (
                                        <tr 
                                            key={sig.id}
                                            onClick={() => setSelectedSignature(sig)}
                                            className="hover:bg-bg-tertiary/50 transition-all cursor-pointer group"
                                        >
                                            {/* Name / Description with severity vertical border */}
                                            <td 
                                                className="pl-6 py-4"
                                                style={{ borderLeft: `3px solid ${getSeverityColor(sig.severity)}` }}
                                            >
                                                <div className="flex flex-col">
                                                    <span className="font-bold text-text-primary text-sm group-hover:text-brand-teal transition-colors truncate max-w-xs md:max-w-md">
                                                        {sig.signatureName}
                                                    </span>
                                                    {sig.description && (
                                                        <span className="text-[10px] text-text-tertiary block mt-0.5 truncate max-w-xs md:max-w-md">
                                                            {sig.description}
                                                        </span>
                                                    )}
                                                </div>
                                            </td>

                                            {/* Rule Format & Version */}
                                            <td className="py-4 font-mono text-[10px] text-text-secondary select-all">
                                                <span className="uppercase">{sig.ruleFormat || 'yaml'}</span>
                                                <span className="text-text-tertiary ml-1 select-none">(v{sig.signatureVersion || '1.0.0'})</span>
                                            </td>

                                            {/* Category */}
                                            <td className="py-4">
                                                <span className="px-2 py-0.5 text-[9px] font-mono font-bold text-text-secondary bg-bg-tertiary border border-border-primary/25 rounded uppercase tracking-wider w-fit">
                                                    {sig.category}
                                                </span>
                                            </td>

                                            {/* Severity Badge */}
                                            <td className="py-4">
                                                <Badge variant={getSeverityBadgeVariant(sig.severity)}>
                                                    {sig.severity}
                                                </Badge>
                                            </td>

                                            {/* Status Badge */}
                                            <td className="py-4">
                                                <Badge variant={sig.isEnabled ? 'success' : 'default'}>
                                                    {sig.isEnabled ? 'Active' : 'Disabled'}
                                                </Badge>
                                            </td>

                                            {/* Timestamp */}
                                            <td className="py-4 font-mono text-[10px] text-text-tertiary">
                                                {new Date(sig.updatedAt || sig.createdAt).toLocaleDateString()}
                                            </td>

                                            {/* Actions */}
                                            <td className="pr-6 py-4 text-right" onClick={e => e.stopPropagation()}>
                                                <div className="flex items-center justify-end gap-1 opacity-0 group-hover:opacity-100 transition-opacity">
                                                    <button
                                                        onClick={() => setSelectedSignature(sig)}
                                                        className="p-1 text-text-secondary hover:text-brand-teal hover:bg-brand-teal/5 rounded-lg transition-colors cursor-pointer"
                                                        title="Configure Signature Specs"
                                                    >
                                                        <Settings className="w-4 h-4" />
                                                    </button>
                                                    <button
                                                        onClick={async () => {
                                                            try {
                                                                sig.isEnabled ? await signaturesService.disable(sig.id) : await signaturesService.enable(sig.id);
                                                                await load();
                                                            } catch {
                                                                setError('Failed to update signatures active status.');
                                                            }
                                                        }}
                                                        className={`p-1 rounded-lg transition-colors cursor-pointer ${
                                                            sig.isEnabled ? 'text-status-success hover:bg-emerald-500/10' : 'text-text-tertiary hover:bg-slate-500/10'
                                                        }`}
                                                        title={sig.isEnabled ? "Disable Evaluation" : "Enable Evaluation"}
                                                    >
                                                        <Power className="w-4 h-4" />
                                                    </button>
                                                    <button
                                                        onClick={async () => {
                                                            if (!confirm(`Are you sure you want to permanently delete the rule "${sig.signatureName}"?`)) return;
                                                            try {
                                                                await signaturesService.delete(sig.id);
                                                                await load();
                                                            } catch {
                                                                setError('Failed to delete operator rule signature.');
                                                            }
                                                        }}
                                                        className="p-1 text-text-tertiary hover:text-status-critical hover:bg-red-500/10 rounded-lg transition-colors cursor-pointer"
                                                        title="Permanently Delete Rule"
                                                    >
                                                        <Trash2 className="w-4 h-4" />
                                                    </button>
                                                </div>
                                            </td>
                                        </tr>
                                    );
                                })}
                            </tbody>
                        </table>
                    </div>
                )}

                {/* Pagination footer */}
                {!loading && totalPages > 1 && (
                    <div className="px-6 py-4 border-t border-border-primary/20 bg-bg-secondary/40 shadow-sm flex flex-col sm:flex-row items-center justify-between gap-4 select-none">
                        <div className="text-xs text-text-tertiary font-semibold">
                            Showing <span className="text-text-secondary">{startIndex + 1}</span> to{' '}
                            <span className="text-text-secondary">
                                {Math.min(startIndex + ITEMS_PER_PAGE, totalItems)}
                            </span>{' '}
                            of <span className="text-text-secondary">{totalItems}</span> signature rules
                        </div>
                        
                        <div className="flex items-center gap-1.5">
                            <button
                                type="button"
                                onClick={() => setCurrentPage(prev => Math.max(prev - 1, 1))}
                                disabled={currentPage === 1}
                                className="btn btn-sm btn-secondary px-3 py-1.5 text-xs h-7 cursor-pointer disabled:opacity-40 disabled:hover:bg-transparent disabled:cursor-not-allowed"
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
                                        className={`w-7 h-7 rounded-lg border text-xs font-semibold flex items-center justify-center transition-all cursor-pointer ${
                                            isCurrent
                                                ? 'bg-brand-navy border-brand-navy text-white shadow-sm font-bold'
                                                : 'border-border-primary/40 hover:bg-bg-hover text-text-secondary hover:text-text-primary bg-transparent'
                                        }`}
                                    >
                                        {pageNum}
                                    </button>
                                );
                            })}

                            <button
                                type="button"
                                onClick={() => setCurrentPage(prev => Math.min(prev + 1, totalPages))}
                                disabled={currentPage === totalPages}
                                className="btn btn-sm btn-secondary px-3 py-1.5 text-xs h-7 cursor-pointer disabled:opacity-40 disabled:hover:bg-transparent disabled:cursor-not-allowed"
                            >
                                Next
                            </button>
                        </div>
                    </div>
                )}
            </motion.div>
        </motion.div>
    );
}
