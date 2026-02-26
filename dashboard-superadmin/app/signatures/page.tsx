'use client';

import { useEffect, useState } from 'react';
import { Shield, Filter, Search, Plus, Power, Trash2, Edit, X, AlertTriangle, CheckCircle } from 'lucide-react';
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
}

export default function SignaturesPage() {
    const [signatures, setSignatures] = useState<Signature[]>([]);
    const [stats, setStats] = useState<any>(null);
    const [loading, setLoading] = useState(true);

    // Filters
    const [searchTerm, setSearchTerm] = useState('');
    const [filterCategory, setFilterCategory] = useState('');
    const [filterSeverity, setFilterSeverity] = useState('');
    const [filterEnabled, setFilterEnabled] = useState('');

    // Modal state
    const [showModal, setShowModal] = useState(false);
    const [editingSignature, setEditingSignature] = useState<Signature | null>(null);
    const [formData, setFormData] = useState({
        name: '',
        description: '',
        category: 'network',
        severity: 'medium',
        ruleLogic: '{}',
        isEnabled: true,
    });
    const [saving, setSaving] = useState(false);

    // Action states
    const [actionLoading, setActionLoading] = useState<number | null>(null);

    useEffect(() => {
        fetchData();
    }, []);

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

    const handleToggleEnabled = async (sig: Signature) => {
        setActionLoading(sig.id);
        try {
            if (sig.isEnabled) {
                await signaturesService.disable(sig.id);
            } else {
                await signaturesService.enable(sig.id);
            }
            fetchData();
        } catch (error) {
            console.error('Failed to toggle signature:', error);
        } finally {
            setActionLoading(null);
        }
    };

    const handleDelete = async (id: number) => {
        if (!confirm('Are you sure you want to delete this signature?')) return;
        setActionLoading(id);
        try {
            await signaturesService.delete(id);
            fetchData();
        } catch (error) {
            console.error('Failed to delete signature:', error);
        } finally {
            setActionLoading(null);
        }
    };

    const openCreateModal = () => {
        setEditingSignature(null);
        setFormData({
            name: '',
            description: '',
            category: 'network',
            severity: 'medium',
            ruleLogic: '{}',
            isEnabled: true,
        });
        setShowModal(true);
    };

    const openEditModal = (sig: Signature) => {
        setEditingSignature(sig);
        setFormData({
            name: sig.name,
            description: sig.description || '',
            category: sig.category,
            severity: sig.severity,
            ruleLogic: JSON.stringify(sig.ruleLogic || {}, null, 2),
            isEnabled: sig.isEnabled,
        });
        setShowModal(true);
    };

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

            const payload = {
                ...formData,
                ruleLogic,
            };

            if (editingSignature) {
                await signaturesService.update(editingSignature.id, payload);
            } else {
                await signaturesService.create(payload);
            }
            setShowModal(false);
            fetchData();
        } catch (error) {
            console.error('Failed to save signature:', error);
            alert('Failed to save signature');
        } finally {
            setSaving(false);
        }
    };

    const filteredSignatures = signatures.filter(sig => {
        const matchesSearch = sig.name?.toLowerCase().includes(searchTerm.toLowerCase()) ||
            sig.description?.toLowerCase().includes(searchTerm.toLowerCase());
        const matchesCategory = !filterCategory || sig.category === filterCategory;
        const matchesSeverity = !filterSeverity || sig.severity === filterSeverity;
        const matchesEnabled = filterEnabled === '' || sig.isEnabled === (filterEnabled === 'true');
        return matchesSearch && matchesCategory && matchesSeverity && matchesEnabled;
    });

    const categories = Array.from(new Set(signatures.map(s => s.category).filter(Boolean)));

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

    if (loading) {
        return (
            <div className="flex items-center justify-center h-full">
                <div className="text-lg text-text-secondary animate-pulse">Loading signatures...</div>
            </div>
        );
    }

    return (
        <div className="space-y-6">
            <div className="flex justify-between items-center">
                <div>
                    <h1 className="text-3xl font-bold text-text-primary">Detection Signatures</h1>
                    <p className="text-text-secondary mt-1">Manage detection rules and threat signatures</p>
                </div>
                <button onClick={openCreateModal} className="btn btn-primary flex items-center gap-2">
                    <Plus className="w-4 h-4" />
                    Create Signature
                </button>
            </div>

            {/* Stats Cards */}
            <div className="grid grid-cols-1 md:grid-cols-4 gap-4">
                <div className="card p-5 flex items-center justify-between">
                    <div>
                        <p className="text-text-secondary text-sm font-medium">Total Signatures</p>
                        <p className="text-2xl font-bold text-text-primary mt-1">{stats?.total || signatures.length}</p>
                    </div>
                    <div className="p-3 bg-bg-elevated rounded-lg border border-border-medium">
                        <Shield className="w-6 h-6 text-text-primary" />
                    </div>
                </div>
                <div className="card p-5 flex items-center justify-between">
                    <div>
                        <p className="text-text-secondary text-sm font-medium">Enabled</p>
                        <p className="text-2xl font-bold text-status-success mt-1">{stats?.enabled || signatures.filter(s => s.isEnabled).length}</p>
                    </div>
                    <div className="p-3 bg-status-success/10 rounded-lg border border-status-success/20">
                        <CheckCircle className="w-6 h-6 text-status-success" />
                    </div>
                </div>
                <div className="card p-5 flex items-center justify-between">
                    <div>
                        <p className="text-text-secondary text-sm font-medium">Disabled</p>
                        <p className="text-2xl font-bold text-text-secondary mt-1">{stats?.disabled || signatures.filter(s => !s.isEnabled).length}</p>
                    </div>
                    <div className="p-3 bg-bg-elevated rounded-lg border border-border-medium">
                        <Power className="w-6 h-6 text-text-secondary" />
                    </div>
                </div>
                <div className="card p-5 flex items-center justify-between">
                    <div>
                        <p className="text-text-secondary text-sm font-medium">Critical Rules</p>
                        <p className="text-2xl font-bold text-status-critical mt-1">
                            {stats?.bySeverity?.find((s: any) => s.severity === 'critical')?.count || signatures.filter(s => s.severity === 'critical').length}
                        </p>
                    </div>
                    <div className="p-3 bg-status-critical/10 rounded-lg border border-status-critical/20">
                        <AlertTriangle className="w-6 h-6 text-status-critical" />
                    </div>
                </div>
            </div>

            {/* Filters */}
            <div className="card p-4">
                <div className="grid grid-cols-1 md:grid-cols-5 gap-4">
                    <div className="relative md:col-span-2">
                        <Search className="absolute left-3 top-1/2 transform -translate-y-1/2 text-text-tertiary w-4 h-4" />
                        <input
                            type="text"
                            placeholder="Search signatures..."
                            value={searchTerm}
                            onChange={(e) => setSearchTerm(e.target.value)}
                            className="w-full pl-10"
                        />
                    </div>
                    <select
                        value={filterCategory}
                        onChange={(e) => setFilterCategory(e.target.value)}
                        className="w-full"
                    >
                        <option value="">All Categories</option>
                        {categories.map(cat => (
                            <option key={cat} value={cat}>{cat}</option>
                        ))}
                    </select>
                    <select
                        value={filterSeverity}
                        onChange={(e) => setFilterSeverity(e.target.value)}
                        className="w-full"
                    >
                        <option value="">All Severities</option>
                        <option value="critical">Critical</option>
                        <option value="high">High</option>
                        <option value="medium">Medium</option>
                        <option value="low">Low</option>
                    </select>
                    <select
                        value={filterEnabled}
                        onChange={(e) => setFilterEnabled(e.target.value)}
                        className="w-full"
                    >
                        <option value="">All Status</option>
                        <option value="true">Enabled</option>
                        <option value="false">Disabled</option>
                    </select>
                </div>
            </div>

            {/* Signatures Table */}
            <div className="card overflow-hidden">
                <table>
                    <thead>
                        <tr>
                            <th>Status</th>
                            <th>Signature Name</th>
                            <th>Category</th>
                            <th>Severity</th>
                            <th>Updated</th>
                            <th>Actions</th>
                        </tr>
                    </thead>
                    <tbody>
                        {filteredSignatures.length > 0 ? (
                            filteredSignatures.map((sig) => (
                                <tr key={sig.id} className="hover:bg-bg-tertiary/50 transition-colors">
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
                                        <span className="text-xs font-mono text-text-secondary bg-bg-tertiary px-2 py-1 rounded border border-border-medium">
                                            {sig.category}
                                        </span>
                                    </td>
                                    <td>
                                        <span className={`px-2 py-0.5 inline-flex text-xs font-semibold rounded-full border ${getSeverityBadge(sig.severity)}`}>
                                            {sig.severity}
                                        </span>
                                    </td>
                                    <td className="text-xs text-text-secondary">
                                        {new Date(sig.updatedAt || sig.createdAt).toLocaleDateString()}
                                    </td>
                                    <td>
                                        <div className="flex items-center gap-2">
                                            <button
                                                onClick={() => handleToggleEnabled(sig)}
                                                disabled={actionLoading === sig.id}
                                                className={`p-1.5 rounded-md transition-colors cursor-pointer ${sig.isEnabled
                                                    ? 'text-status-success hover:bg-status-success/10'
                                                    : 'text-text-tertiary hover:bg-bg-tertiary'
                                                    }`}
                                                title={sig.isEnabled ? 'Disable' : 'Enable'}
                                            >
                                                <Power className="w-4 h-4" />
                                            </button>
                                            <button
                                                onClick={() => openEditModal(sig)}
                                                className="p-1.5 rounded-md text-text-tertiary hover:text-text-primary hover:bg-bg-tertiary transition-colors cursor-pointer"
                                                title="Edit"
                                            >
                                                <Edit className="w-4 h-4" />
                                            </button>
                                            <button
                                                onClick={() => handleDelete(sig.id)}
                                                disabled={actionLoading === sig.id}
                                                className="p-1.5 rounded-md text-text-tertiary hover:text-status-critical hover:bg-status-critical/10 transition-colors cursor-pointer"
                                                title="Delete"
                                            >
                                                <Trash2 className="w-4 h-4" />
                                            </button>
                                        </div>
                                    </td>
                                </tr>
                            ))
                        ) : (
                            <tr>
                                <td colSpan={6} className="text-center py-8 text-text-secondary">
                                    No signatures found matching your criteria.
                                </td>
                            </tr>
                        )}
                    </tbody>
                </table>
            </div>

            {/* Create / Edit Modal */}
            {showModal && (
                <div className="fixed inset-0 bg-black/60 backdrop-blur-sm flex items-center justify-center z-50">
                    <div className="card w-full max-w-2xl mx-4 p-0 overflow-hidden max-h-[90vh] flex flex-col">
                        <div className="flex items-center justify-between px-6 py-4 border-b border-border-medium">
                            <h2 className="text-lg font-bold text-text-primary">
                                {editingSignature ? 'Edit Signature' : 'Create New Signature'}
                            </h2>
                            <button onClick={() => setShowModal(false)} className="p-1 hover:bg-bg-tertiary rounded-md transition-colors cursor-pointer">
                                <X className="w-5 h-5 text-text-secondary" />
                            </button>
                        </div>
                        <form onSubmit={handleSave} className="p-6 space-y-4 overflow-y-auto">
                            <div>
                                <label className="block text-sm font-medium text-text-secondary mb-1">Name *</label>
                                <input
                                    type="text"
                                    value={formData.name}
                                    onChange={(e) => setFormData({ ...formData, name: e.target.value })}
                                    required
                                    placeholder="e.g., Suspicious Outbound Connection"
                                    className="w-full"
                                />
                            </div>
                            <div>
                                <label className="block text-sm font-medium text-text-secondary mb-1">Description</label>
                                <textarea
                                    value={formData.description}
                                    onChange={(e) => setFormData({ ...formData, description: e.target.value })}
                                    placeholder="Brief description of what this signature detects..."
                                    rows={2}
                                    className="w-full resize-none"
                                />
                            </div>
                            <div className="grid grid-cols-2 gap-4">
                                <div>
                                    <label className="block text-sm font-medium text-text-secondary mb-1">Category *</label>
                                    <select
                                        value={formData.category}
                                        onChange={(e) => setFormData({ ...formData, category: e.target.value })}
                                        className="w-full"
                                    >
                                        <option value="network">Network</option>
                                        <option value="host">Host</option>
                                        <option value="malware">Malware</option>
                                        <option value="anomaly">Anomaly</option>
                                        <option value="policy">Policy</option>
                                    </select>
                                </div>
                                <div>
                                    <label className="block text-sm font-medium text-text-secondary mb-1">Severity *</label>
                                    <select
                                        value={formData.severity}
                                        onChange={(e) => setFormData({ ...formData, severity: e.target.value })}
                                        className="w-full"
                                    >
                                        <option value="critical">Critical</option>
                                        <option value="high">High</option>
                                        <option value="medium">Medium</option>
                                        <option value="low">Low</option>
                                    </select>
                                </div>
                            </div>
                            <div>
                                <label className="block text-sm font-medium text-text-secondary mb-1">Rule Logic (JSON) *</label>
                                <textarea
                                    value={formData.ruleLogic}
                                    onChange={(e) => setFormData({ ...formData, ruleLogic: e.target.value })}
                                    rows={6}
                                    className="w-full font-mono text-xs resize-none"
                                    placeholder='{"conditions": [...]}'
                                />
                            </div>
                            <div className="flex items-center gap-2">
                                <input
                                    type="checkbox"
                                    id="isEnabled"
                                    checked={formData.isEnabled}
                                    onChange={(e) => setFormData({ ...formData, isEnabled: e.target.checked })}
                                    className="rounded bg-gray-800 border-gray-700"
                                />
                                <label htmlFor="isEnabled" className="text-sm text-text-secondary">Enable signature immediately</label>
                            </div>
                            <div className="flex justify-end gap-3 pt-4 border-t border-border-medium">
                                <button type="button" onClick={() => setShowModal(false)} className="btn btn-secondary">
                                    Cancel
                                </button>
                                <button type="submit" disabled={saving} className="btn btn-primary">
                                    {saving ? 'Saving...' : editingSignature ? 'Update Signature' : 'Create Signature'}
                                </button>
                            </div>
                        </form>
                    </div>
                </div>
            )}
        </div>
    );
}
