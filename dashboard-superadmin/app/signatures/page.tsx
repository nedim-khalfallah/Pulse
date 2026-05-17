'use client';

import { useEffect, useState } from 'react';
import { useRouter } from 'next/navigation';
import { Shield, Filter, Search, Plus, Power, Trash2, Edit, X, AlertTriangle, CheckCircle, ChevronRight, Settings, ShieldAlert, ShieldCheck, Clock } from 'lucide-react';
import { signaturesService } from '@/lib/api-services';

interface Signature {
    id: number;
    name: string;
    description: string | null;
    category: string;
    severity: string;
    isEnabled: boolean;
    ruleLogic: any;
    createdAt: string;
    updatedAt: string;
    sigmaId?: string;
    sigmaSource?: string;
}

// ─── Shared UI Components ────────────────────────────────────────────────────

function Badge({ children, variant = 'default' }: { children: React.ReactNode, variant?: 'default' | 'success' | 'danger' | 'warning' }) {
    const variants = {
        default: 'bg-bg-tertiary text-text-secondary border-border-medium',
        success: 'bg-status-success/10 text-status-success border-status-success/20',
        danger: 'bg-status-danger/10 text-status-danger border-status-danger/20',
        warning: 'bg-status-warning/10 text-status-warning border-status-warning/20',
    };
    return (
        <span className={`px-2 py-0.5 rounded text-xs font-medium border flex items-center gap-1 w-fit ${variants[variant]}`}>
            {children}
        </span>
    );
}

// ─── Signature Modal ─────────────────────────────────────────────────────────

function SignatureModal({ signature, onClose, onRefresh }: { signature: Signature | {id: 'new'} | null, onClose: () => void, onRefresh: () => Promise<void> }) {
    const [activeTab, setActiveTab] = useState<'overview' | 'danger'>('overview');
    
    // Form State
    const [formData, setFormData] = useState({
        name: '', description: '', category: 'network', severity: 'medium', ruleLogic: '{\n  "conditions": []\n}', isEnabled: true
    });
    const [saving, setSaving] = useState(false);
    const [actionLoading, setActionLoading] = useState('');

    useEffect(() => {
        if (signature) {
            if (signature.id === 'new') {
                setFormData({ name: '', description: '', category: 'network', severity: 'medium', ruleLogic: '{\n  "conditions": []\n}', isEnabled: true });
            } else {
                setFormData({
                    name: signature.name,
                    description: signature.description || '',
                    category: signature.category,
                    severity: signature.severity,
                    ruleLogic: JSON.stringify(signature.ruleLogic || {}, null, 2),
                    isEnabled: signature.isEnabled,
                });
            }
            setActiveTab('overview');
        }
    }, [signature]);

    if (!signature) return null;
    const isNew = signature.id === 'new';

    const handleSave = async (e: React.FormEvent) => {
        e.preventDefault();
        setSaving(true);
        try {
            let ruleLogic;
            try {
                ruleLogic = JSON.parse(formData.ruleLogic);
            } catch {
                alert('Invalid JSON in Rule Logic');
                setSaving(false);
                return;
            }
            const payload = { ...formData, ruleLogic };

            if (isNew) {
                await signaturesService.create(payload);
            } else {
                await signaturesService.update(signature.id as number, payload);
            }
            await onRefresh();
            onClose();
        } catch (error) {
            console.error('Failed to save signature:', error);
            alert('Failed to save signature');
        } finally {
            setSaving(false);
        }
    };

    const handleToggleStatus = async () => {
        if (isNew) return;
        setActionLoading('toggle');
        try {
            if (signature.isEnabled) {
                await signaturesService.disable(signature.id as number);
            } else {
                await signaturesService.enable(signature.id as number);
            }
            await onRefresh();
            onClose();
        } catch (error) {
            console.error('Failed to toggle signature:', error);
        } finally {
            setActionLoading('');
        }
    };

    const handleDelete = async () => {
        if (isNew) return;
        if (!confirm('Are you sure you want to permanently delete this signature?')) return;
        setActionLoading('delete');
        try {
            await signaturesService.delete(signature.id as number);
            await onRefresh();
            onClose();
        } catch (error) {
            console.error('Failed to delete signature:', error);
        } finally {
            setActionLoading('');
        }
    };

    return (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4">
            <div className="fixed inset-0 bg-black/40 backdrop-blur-sm transition-opacity" onClick={onClose} />
            <div className="relative w-full max-w-[600px] max-h-[90vh] bg-bg-secondary border border-border-medium rounded-[var(--radius-lg)] z-50 flex flex-col shadow-2xl animate-fade-in overflow-hidden">
                <div className="px-6 py-5 border-b border-border-subtle bg-bg-primary shrink-0">
                    <div className="flex items-start justify-between">
                        <div>
                            <h2 className="text-xl font-bold text-text-primary">
                                {isNew ? 'Create New Signature' : signature.name}
                            </h2>
                            {!isNew && (
                                <div className="flex items-center gap-3 mt-2">
                                    <Badge variant={signature.isEnabled ? 'success' : 'default'}>
                                        <span className={`w-1.5 h-1.5 rounded-full ${signature.isEnabled ? 'bg-status-success' : 'bg-text-tertiary'}`} />
                                        {signature.isEnabled ? 'Enabled' : 'Disabled'}
                                    </Badge>
                                    <span className="text-xs font-mono text-text-tertiary">ID #{signature.id}</span>
                                </div>
                            )}
                        </div>
                        <button onClick={onClose} className="p-2 -mr-2 text-text-tertiary hover:text-text-primary hover:bg-bg-tertiary rounded-full transition-colors cursor-pointer">✕</button>
                    </div>
                    
                    {!isNew && (
                        <div className="flex gap-6 mt-6 border-b border-border-subtle">
                            {[
                                { id: 'overview', label: 'Rule Configuration', icon: Settings },
                                { id: 'danger', label: 'Danger Zone', icon: ShieldAlert },
                            ].map(t => (
                                <button
                                    key={t.id}
                                    onClick={() => setActiveTab(t.id as any)}
                                    className={`flex items-center gap-2 pb-3 px-1 text-sm font-medium border-b-2 transition-colors ${
                                        activeTab === t.id 
                                            ? 'border-text-primary text-text-primary' 
                                            : 'border-transparent text-text-tertiary hover:text-text-secondary'
                                    }`}
                                >
                                    <t.icon className="w-4 h-4" /> {t.label}
                                </button>
                            ))}
                        </div>
                    )}
                </div>

                <div className="flex-1 overflow-y-auto p-6">
                    {(activeTab === 'overview' || isNew) && (
                        <form id="signature-form" onSubmit={handleSave} className="space-y-4">
                            <div>
                                <label className="block text-xs font-medium text-text-tertiary mb-1.5 uppercase tracking-wider">Name *</label>
                                <input type="text" value={formData.name} onChange={e => setFormData({ ...formData, name: e.target.value })} required placeholder="e.g., Suspicious Outbound Connection" className="w-full" />
                            </div>
                            <div>
                                <label className="block text-xs font-medium text-text-tertiary mb-1.5 uppercase tracking-wider">Description</label>
                                <textarea value={formData.description} onChange={e => setFormData({ ...formData, description: e.target.value })} placeholder="Brief description of what this signature detects..." rows={2} className="w-full resize-none" />
                            </div>
                            <div className="grid grid-cols-2 gap-4">
                                <div>
                                    <label className="block text-xs font-medium text-text-tertiary mb-1.5 uppercase tracking-wider">Category *</label>
                                    <select value={formData.category} onChange={e => setFormData({ ...formData, category: e.target.value })} className="w-full">
                                        <option value="network">Network</option>
                                        <option value="host">Host</option>
                                        <option value="malware">Malware</option>
                                        <option value="anomaly">Anomaly</option>
                                        <option value="policy">Policy</option>
                                    </select>
                                </div>
                                <div>
                                    <label className="block text-xs font-medium text-text-tertiary mb-1.5 uppercase tracking-wider">Severity *</label>
                                    <select value={formData.severity} onChange={e => setFormData({ ...formData, severity: e.target.value })} className="w-full">
                                        <option value="critical">Critical</option>
                                        <option value="high">High</option>
                                        <option value="medium">Medium</option>
                                        <option value="low">Low</option>
                                    </select>
                                </div>
                            </div>
                            <div>
                                <label className="block text-xs font-medium text-text-tertiary mb-1.5 uppercase tracking-wider">Rule Logic (JSON) *</label>
                                <textarea value={formData.ruleLogic} onChange={e => setFormData({ ...formData, ruleLogic: e.target.value })} rows={6} className="w-full font-mono text-[11px] resize-none leading-relaxed" placeholder='{"conditions": [...]}' />
                            </div>
                            {isNew && (
                                <div className="flex items-center gap-2 pt-2">
                                    <input type="checkbox" id="isEnabled" checked={formData.isEnabled} onChange={e => setFormData({ ...formData, isEnabled: e.target.checked })} className="rounded bg-bg-tertiary border-border-medium" />
                                    <label htmlFor="isEnabled" className="text-sm text-text-secondary cursor-pointer">Enable signature immediately</label>
                                </div>
                            )}
                        </form>
                    )}

                    {activeTab === 'danger' && !isNew && (
                        <div className="space-y-6">
                            <div className="p-4 border border-border-strong rounded-[var(--radius-lg)] space-y-4">
                                <div>
                                    <h3 className="text-sm font-semibold text-text-primary">Toggle Signature</h3>
                                    <p className="text-xs text-text-tertiary mt-1">
                                        {signature.isEnabled
                                            ? "Disabling will stop this rule from generating alerts." 
                                            : "Enabling will make this rule active for all compatible sensors."}
                                    </p>
                                </div>
                                <button onClick={handleToggleStatus} disabled={actionLoading === 'toggle'} className="btn btn-secondary w-full justify-center">
                                    {actionLoading === 'toggle' ? 'Processing...' : (signature.isEnabled ? 'Disable Signature' : 'Enable Signature')}
                                </button>
                            </div>
                            <div className="p-4 border border-status-danger/30 bg-status-danger/5 rounded-[var(--radius-lg)] space-y-4">
                                <div>
                                    <h3 className="text-sm font-semibold text-status-danger">Delete Signature</h3>
                                    <p className="text-xs text-status-danger/80 mt-1">
                                        Permanently delete this detection signature. <strong>This cannot be undone.</strong>
                                    </p>
                                </div>
                                <button onClick={handleDelete} disabled={actionLoading === 'delete'} className="btn btn-danger w-full justify-center">
                                    {actionLoading === 'delete' ? 'Deleting...' : 'Delete Signature'}
                                </button>
                            </div>
                        </div>
                    )}
                </div>

                {(activeTab === 'overview' || isNew) && (
                    <div className="px-6 py-4 border-t border-border-subtle bg-bg-primary shrink-0 flex justify-end gap-3">
                        <button type="button" onClick={onClose} className="btn btn-secondary">Cancel</button>
                        <button type="submit" form="signature-form" disabled={saving} className="btn btn-primary min-w-[100px] justify-center">
                            {saving ? 'Saving...' : 'Save Configuration'}
                        </button>
                    </div>
                )}
            </div>
        </div>
    );
}

// ─── Main Page ───────────────────────────────────────────────────────────────

export default function SignaturesPage() {
    const router = useRouter();
    const [signatures, setSignatures] = useState<Signature[]>([]);
    const [stats, setStats] = useState<any>(null);
    const [loading, setLoading] = useState(true);

    // Pagination State
    const [currentPage, setCurrentPage] = useState(1);
    const ITEMS_PER_PAGE = 25;

    // Filters
    const [searchTerm, setSearchTerm] = useState('');
    const [filterCategory, setFilterCategory] = useState('');
    const [filterSeverity, setFilterSeverity] = useState('');
    const [filterEnabled, setFilterEnabled] = useState('');
    const [filterSource, setFilterSource] = useState('');

    // Modal state
    const [selectedSignature, setSelectedSignature] = useState<Signature | {id: 'new'} | null>(null);

    useEffect(() => {
        fetchData();
    }, []);

    // Reset pagination to page 1 when any filter changes
    useEffect(() => {
        setCurrentPage(1);
    }, [searchTerm, filterCategory, filterSeverity, filterEnabled, filterSource]);

    const fetchData = async () => {
        setLoading(true);
        try {
            const [sigData, statsData] = await Promise.all([
                signaturesService.getAll(),
                signaturesService.getStats(),
            ]);
            setSignatures(Array.isArray(sigData) ? sigData : sigData.items || []);
            setStats(statsData);
        } catch (error) {
            console.error('Failed to fetch signatures data:', error);
        } finally {
            setLoading(false);
        }
    };

    const filteredSignatures = signatures.filter(sig => {
        const matchesSearch = sig.name?.toLowerCase().includes(searchTerm.toLowerCase()) ||
            sig.description?.toLowerCase().includes(searchTerm.toLowerCase()) ||
            (sig.sigmaId && sig.sigmaId.toLowerCase().includes(searchTerm.toLowerCase()));
            
        const matchesCategory = !filterCategory || sig.category === filterCategory;
        const matchesSeverity = !filterSeverity || sig.severity === filterSeverity;
        const matchesEnabled = filterEnabled === '' || sig.isEnabled === (filterEnabled === 'true');
        const matchesSource = !filterSource || sig.sigmaSource === filterSource;
        
        return matchesSearch && matchesCategory && matchesSeverity && matchesEnabled && matchesSource;
    });

    // Pagination calculations
    const totalItems = filteredSignatures.length;
    const totalPages = Math.ceil(totalItems / ITEMS_PER_PAGE);
    const startIndex = (currentPage - 1) * ITEMS_PER_PAGE;
    const paginatedSignatures = filteredSignatures.slice(startIndex, startIndex + ITEMS_PER_PAGE);

    const categories = Array.from(new Set(signatures.map(s => s.category).filter(Boolean)));
    const sources = Array.from(new Set(signatures.map(s => s.sigmaSource).filter(Boolean))) as string[];

    const getSeverityBadge = (severity: string) => {
        switch (severity?.toLowerCase()) {
            case 'critical':
                return 'bg-status-critical/10 text-status-critical border-status-critical/20';
            case 'high':
                return 'bg-status-warning/10 text-status-warning border-status-warning/20';
            case 'medium':
                return 'bg-status-warning/10 text-status-warning border-status-warning/20';
            case 'low':
                return 'bg-status-success/10 text-status-success border-status-success/20';
            default:
                return 'bg-bg-tertiary text-text-secondary border-border-medium';
        }
    };

    return (
        <div className="space-y-6 animate-fade-in relative">
            <SignatureModal 
                signature={selectedSignature}
                onClose={() => setSelectedSignature(null)}
                onRefresh={fetchData}
            />

            <div className="flex flex-col md:flex-row md:items-end justify-between gap-4">
                <div>
                    <h1 className="text-2xl font-bold text-text-primary flex items-center gap-3">
                        Detection Signatures
                        {!loading && stats && (
                            <div className="flex items-center gap-2">
                                <span className="text-xs font-semibold text-status-success bg-status-success/10 border border-status-success/20 px-2 py-0.5 rounded-full flex items-center gap-1">
                                    <CheckCircle className="w-3 h-3" /> {stats.enabled || signatures.filter(s => s.isEnabled).length} Enabled
                                </span>
                                <span className="text-xs font-semibold text-text-secondary bg-bg-tertiary border border-border-medium px-2 py-0.5 rounded-full flex items-center gap-1">
                                    <Power className="w-3 h-3" /> {stats.disabled || signatures.filter(s => !s.isEnabled).length} Disabled
                                </span>
                                {(stats?.bySeverity?.find((s: any) => s.severity === 'critical')?.count > 0 || signatures.filter(s => s.severity === 'critical').length > 0) && (
                                    <span className="text-xs font-semibold text-status-critical bg-status-critical/10 border border-status-critical/20 px-2 py-0.5 rounded-full flex items-center gap-1">
                                        <AlertTriangle className="w-3 h-3" /> {stats?.bySeverity?.find((s: any) => s.severity === 'critical')?.count || signatures.filter(s => s.severity === 'critical').length} Critical
                                    </span>
                                )}
                                <span className="text-xs font-normal text-text-tertiary bg-bg-tertiary px-2.5 py-0.5 rounded-full border border-border-medium ml-1">
                                    {stats.total || signatures.length} Total
                                </span>
                            </div>
                        )}
                    </h1>
                    <p className="text-text-tertiary text-sm mt-1">Manage detection rules and threat signatures.</p>
                </div>
                <div className="flex items-center gap-2">
                    {!loading && stats?.pending > 0 && (
                        <button
                            onClick={() => router.push('/signatures/review')}
                            className="btn btn-secondary flex items-center gap-2 text-sm h-9 relative"
                            title={`${stats.pending} Sigma rules awaiting review`}
                        >
                            <ShieldCheck className="w-3.5 h-3.5 text-yellow-400" />
                            Review Queue
                            <span className="ml-1 px-1.5 py-0 rounded-full text-[10px] font-bold bg-yellow-400/20 text-yellow-300 border border-yellow-400/30">
                                {stats.pending}
                            </span>
                        </button>
                    )}
                    <button onClick={() => setSelectedSignature({id: 'new'})} className="btn btn-primary flex items-center gap-2 text-sm h-9">
                        <Plus className="w-3.5 h-3.5" /> Create Signature
                    </button>
                </div>
            </div>

            {/* Filters */}
            {signatures.length > 0 && (
                <div 
                    className="bg-bg-secondary border border-border-medium rounded-lg shadow-sm flex flex-row items-center justify-start gap-2"
                    style={{ padding: '0.5rem 0.85rem', marginBottom: '0.25rem', overflowX: 'auto' }}
                >
                    <div className="relative" style={{ width: '180px', height: '32px', flexShrink: 0 }}>
                        <Search className="absolute left-2.5 top-1/2 transform -translate-y-1/2 text-text-tertiary w-3.5 h-3.5" />
                        <input
                            type="text"
                            placeholder="Search signatures..."
                            value={searchTerm}
                            onChange={(e) => setSearchTerm(e.target.value)}
                            className="w-full h-full pl-8 text-xs border border-border-medium rounded bg-bg-primary text-text-primary focus:border-brand-primary outline-none"
                            style={{ height: '32px', fontSize: '0.8rem', borderRadius: '6px' }}
                        />
                    </div>
                    
                    <select
                        value={filterSeverity}
                        onChange={(e) => setFilterSeverity(e.target.value)}
                        className="text-xs font-semibold text-text-secondary border border-border-medium rounded bg-bg-primary outline-none cursor-pointer"
                        style={{ height: '32px', width: '120px', padding: '0 1.5rem 0 0.5rem', borderRadius: '6px', fontSize: '0.78rem', flexShrink: 0 }}
                    >
                        <option value="">All Severities</option>
                        <option value="critical">Critical</option>
                        <option value="high">High</option>
                        <option value="medium">Medium</option>
                        <option value="low">Low</option>
                    </select>

                    <select
                        value={filterCategory}
                        onChange={(e) => setFilterCategory(e.target.value)}
                        className="text-xs font-semibold text-text-secondary border border-border-medium rounded bg-bg-primary outline-none cursor-pointer"
                        style={{ height: '32px', width: '130px', padding: '0 1.5rem 0 0.5rem', borderRadius: '6px', fontSize: '0.78rem', flexShrink: 0 }}
                    >
                        <option value="">All Categories</option>
                        {categories.map(cat => (
                            <option key={cat} value={cat}>
                                {cat.replace(/_/g, ' ').split(' ').map(w => w.charAt(0).toUpperCase() + w.slice(1)).join(' ')}
                            </option>
                        ))}
                    </select>

                    <select
                        value={filterSource}
                        onChange={(e) => setFilterSource(e.target.value)}
                        className="text-xs font-semibold text-text-secondary border border-border-medium rounded bg-bg-primary outline-none cursor-pointer"
                        style={{ height: '32px', width: '120px', padding: '0 1.5rem 0 0.5rem', borderRadius: '6px', fontSize: '0.78rem', flexShrink: 0 }}
                    >
                        <option value="">All Sources</option>
                        {sources.map(src => (
                            <option key={src} value={src}>{src}</option>
                        ))}
                    </select>

                    <select
                        value={filterEnabled}
                        onChange={(e) => setFilterEnabled(e.target.value)}
                        className="text-xs font-semibold text-text-secondary border border-border-medium rounded bg-bg-primary outline-none cursor-pointer"
                        style={{ height: '32px', width: '105px', padding: '0 1.5rem 0 0.5rem', borderRadius: '6px', fontSize: '0.78rem', flexShrink: 0 }}
                    >
                        <option value="">All Status</option>
                        <option value="true">Enabled</option>
                        <option value="false">Disabled</option>
                    </select>
                </div>
            )}

            {/* Signatures Table */}
            <div className="card overflow-hidden">
                {loading ? (
                    <div className="flex items-center justify-center py-24 text-text-tertiary text-sm">
                        Loading signatures...
                    </div>
                ) : filteredSignatures.length === 0 ? (
                    <div className="flex flex-col items-center justify-center py-24 text-text-tertiary">
                        <Shield className="w-12 h-12 mb-4 opacity-20" />
                        <p className="text-base font-medium text-text-secondary">No signatures found</p>
                    </div>
                ) : (
                    <>
                        <div className="overflow-x-auto">
                            <table>
                                <thead>
                                    <tr>
                                        <th>Status</th>
                                        <th>Signature Name</th>
                                        <th>Category</th>
                                        <th>Severity</th>
                                        <th>Updated</th>
                                        <th></th>
                                    </tr>
                                </thead>
                                <tbody>
                                    {paginatedSignatures.map((sig) => (
                                        <tr 
                                            key={sig.id} 
                                            onClick={() => setSelectedSignature(sig)}
                                            className="cursor-pointer group hover:bg-bg-tertiary/50 transition-colors"
                                        >
                                            <td>
                                                <span className={`inline-flex items-center gap-1.5 px-2 py-0.5 text-xs font-semibold rounded-full border ${sig.isEnabled
                                                    ? 'bg-status-success/10 text-status-success border-status-success/20'
                                                    : 'bg-bg-tertiary text-text-tertiary border-border-medium'
                                                    }`}>
                                                    <span className={`w-1.5 h-1.5 rounded-full ${sig.isEnabled ? 'bg-status-success' : 'bg-text-tertiary'}`} />
                                                    {sig.isEnabled ? 'Enabled' : 'Disabled'}
                                                </span>
                                            </td>
                                            <td>
                                                <div>
                                                    <div className="text-sm font-medium text-text-primary">{sig.name}</div>
                                                    {sig.description && (
                                                        <div className="text-xs text-text-tertiary truncate max-w-xs">{sig.description}</div>
                                                    )}
                                                </div>
                                            </td>
                                            <td>
                                                <span className="text-[11px] font-mono text-text-secondary uppercase tracking-wider font-semibold">
                                                    {sig.category}
                                                </span>
                                            </td>
                                            <td>
                                                <span className={`px-2 py-0.5 inline-flex text-xs font-semibold rounded-full border ${getSeverityBadge(sig.severity)}`}>
                                                    {sig.severity}
                                                </span>
                                            </td>
                                            <td className="text-xs text-text-secondary font-mono">
                                                {new Date(sig.updatedAt || sig.createdAt).toLocaleDateString()}
                                            </td>
                                            <td>
                                                <button 
                                                    className="p-1.5 text-text-tertiary hover:text-text-primary rounded-[var(--radius-sm)] transition-colors opacity-0 group-hover:opacity-100 focus:opacity-100"
                                                    title="View Details"
                                                >
                                                    <ChevronRight className="w-4 h-4" />
                                                </button>
                                            </td>
                                        </tr>
                                    ))}
                                </tbody>
                            </table>
                        </div>

                        {/* Pagination Controls */}
                        {totalPages > 1 && (
                            <div className="px-6 py-4 border-t border-border-subtle bg-bg-primary flex flex-col sm:flex-row items-center justify-between gap-4">
                                <div className="text-xs text-text-tertiary">
                                    Showing <span className="font-semibold text-text-secondary">{startIndex + 1}</span> to{' '}
                                    <span className="font-semibold text-text-secondary">
                                        {Math.min(startIndex + ITEMS_PER_PAGE, totalItems)}
                                    </span>{' '}
                                    of <span className="font-semibold text-text-secondary">{totalItems}</span> signatures
                                </div>
                                <div className="flex items-center gap-1.5">
                                    <button
                                        type="button"
                                        onClick={() => setCurrentPage(prev => Math.max(prev - 1, 1))}
                                        disabled={currentPage === 1}
                                        className="btn btn-secondary px-3 py-1.5 text-xs h-8 cursor-pointer disabled:opacity-40 disabled:hover:bg-transparent disabled:cursor-not-allowed"
                                    >
                                        Previous
                                    </button>
                                    
                                    {/* Dynamically centered page numbers */}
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
                                                className={`w-8 h-8 rounded-[var(--radius-sm)] border text-xs font-semibold flex items-center justify-center transition-all cursor-pointer ${
                                                    isCurrent
                                                        ? 'bg-brand-navy border-brand-navy text-white shadow-sm font-bold'
                                                        : 'border-border-medium hover:bg-bg-tertiary text-text-secondary hover:text-text-primary bg-transparent'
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
                                        className="btn btn-secondary px-3 py-1.5 text-xs h-8 cursor-pointer disabled:opacity-40 disabled:hover:bg-transparent disabled:cursor-not-allowed"
                                    >
                                        Next
                                    </button>
                                </div>
                            </div>
                        )}
                    </>
                )}
            </div>
        </div>
    );
}
