'use client';

import { useState, useEffect, useCallback } from 'react';
import {
    Building2, Plus, Search, RefreshCw, Edit2, Trash2,
    CheckCircle, XCircle, Key, RefreshCcw, Copy, Eye, EyeOff,
    Users, Cpu, AlertCircle, Mail,
} from 'lucide-react';
import { clientsService } from '@/lib/api-services';

// ─── Types ───────────────────────────────────────────────────────────────────

interface Client {
    id: string;
    name: string;
    slug: string;
    isActive: boolean;
    contactEmail: string | null;
    contactPhone: string | null;
    address: string | null;
    subscriptionPlan: string;
    subscriptionStatus: string;
    maxUsers: number;
    maxSensors: number;
    apiKey: string | null;
    createdAt: string;
    users?: { id: number }[];
}

interface ClientFormData {
    name: string;
    slug: string;
    contactEmail: string;
    contactPhone: string;
    address: string;
    subscriptionPlan: string;
    maxUsers: number;
    maxSensors: number;
}

const EMPTY_FORM: ClientFormData = {
    name: '', slug: '', contactEmail: '', contactPhone: '',
    address: '', subscriptionPlan: 'starter', maxUsers: 5, maxSensors: 10,
};

function slugify(name: string) {
    return name.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/(^-|-$)/g, '');
}

// ─── Modal Shell ─────────────────────────────────────────────────────────────

function Modal({ children, onClose }: { children: React.ReactNode; onClose: () => void }) {
    return (
        <div className="fixed inset-0 bg-black/80 backdrop-blur-sm flex items-center justify-center z-50 p-4">
            <div className="bg-bg-secondary border border-border-medium rounded-[var(--radius-lg)] w-full max-w-lg shadow-[var(--shadow-lg)] animate-fade-in">
                {children}
            </div>
        </div>
    );
}

// ─── Client Form Modal ────────────────────────────────────────────────────────

function ClientFormModal({ title, initial, onClose, onSave }: {
    title: string;
    initial: ClientFormData;
    onClose: () => void;
    onSave: (data: ClientFormData) => Promise<void>;
}) {
    const [form, setForm] = useState<ClientFormData>(initial);
    const [saving, setSaving] = useState(false);
    const [error, setError] = useState('');

    const set = (field: keyof ClientFormData, value: string | number) =>
        setForm(prev => ({ ...prev, [field]: value }));

    const handleNameChange = (v: string) =>
        setForm(prev => ({ ...prev, name: v, slug: slugify(v) }));

    const handleSubmit = async (e: React.FormEvent) => {
        e.preventDefault();
        if (!form.name.trim() || !form.slug.trim()) { setError('Name and slug are required.'); return; }
        setSaving(true); setError('');
        try { await onSave(form); onClose(); }
        catch (err: any) { setError(err?.response?.data?.message || 'An error occurred.'); }
        finally { setSaving(false); }
    };

    return (
        <Modal onClose={onClose}>
            <div className="flex items-center justify-between px-6 py-4 border-b border-border-subtle">
                <h2 className="text-base font-semibold text-text-primary">{title}</h2>
                <button onClick={onClose} className="text-text-tertiary hover:text-text-primary transition-colors cursor-pointer text-lg leading-none">✕</button>
            </div>
            <form onSubmit={handleSubmit} className="p-6 space-y-4">
                {error && (
                    <div className="border border-border-strong rounded-[var(--radius-md)] p-3 text-text-secondary text-sm flex items-center gap-2">
                        <AlertCircle className="w-4 h-4 shrink-0" />{error}
                    </div>
                )}
                <div className="grid grid-cols-2 gap-4">
                    <div className="col-span-2">
                        <label className="block text-xs text-text-tertiary mb-1.5 uppercase tracking-wider">Organisation Name *</label>
                        <input value={form.name} onChange={e => handleNameChange(e.target.value)} placeholder="Acme Corp" required />
                    </div>
                    <div className="col-span-2">
                        <label className="block text-xs text-text-tertiary mb-1.5 uppercase tracking-wider">Slug *</label>
                        <input value={form.slug} onChange={e => set('slug', e.target.value)} placeholder="acme-corp" className="font-mono text-sm" required />
                    </div>
                    <div>
                        <label className="block text-xs text-text-tertiary mb-1.5 uppercase tracking-wider">Contact Email</label>
                        <input type="email" value={form.contactEmail} onChange={e => set('contactEmail', e.target.value)} placeholder="admin@acme.com" />
                    </div>
                    <div>
                        <label className="block text-xs text-text-tertiary mb-1.5 uppercase tracking-wider">Contact Phone</label>
                        <input value={form.contactPhone} onChange={e => set('contactPhone', e.target.value)} placeholder="+1 555 0100" />
                    </div>
                    <div className="col-span-2">
                        <label className="block text-xs text-text-tertiary mb-1.5 uppercase tracking-wider">Address</label>
                        <input value={form.address} onChange={e => set('address', e.target.value)} placeholder="123 Main St, City" />
                    </div>
                    <div>
                        <label className="block text-xs text-text-tertiary mb-1.5 uppercase tracking-wider">Plan</label>
                        <select value={form.subscriptionPlan} onChange={e => set('subscriptionPlan', e.target.value)}>
                            <option value="starter">Starter</option>
                            <option value="professional">Professional</option>
                            <option value="enterprise">Enterprise</option>
                        </select>
                    </div>
                    <div>
                        <label className="block text-xs text-text-tertiary mb-1.5 uppercase tracking-wider">Max Users</label>
                        <input type="number" min={1} value={form.maxUsers} onChange={e => set('maxUsers', +e.target.value)} />
                    </div>
                    <div>
                        <label className="block text-xs text-text-tertiary mb-1.5 uppercase tracking-wider">Max Sensors</label>
                        <input type="number" min={1} value={form.maxSensors} onChange={e => set('maxSensors', +e.target.value)} />
                    </div>
                </div>
                <div className="flex gap-3 pt-2">
                    <button type="button" onClick={onClose} className="btn btn-secondary flex-1">Cancel</button>
                    <button type="submit" disabled={saving} className="btn btn-primary flex-1 disabled:opacity-40">
                        {saving ? 'Saving…' : 'Save'}
                    </button>
                </div>
            </form>
        </Modal>
    );
}

// ─── API Key Modal ────────────────────────────────────────────────────────────

function ApiKeyModal({ clientName, apiKey, onClose }: { clientName: string; apiKey: string; onClose: () => void }) {
    const [copied, setCopied] = useState(false);
    const [visible, setVisible] = useState(false);

    const copy = () => {
        navigator.clipboard.writeText(apiKey);
        setCopied(true);
        setTimeout(() => setCopied(false), 2000);
    };

    return (
        <Modal onClose={onClose}>
            <div className="flex items-center justify-between px-6 py-4 border-b border-border-subtle">
                <h2 className="text-base font-semibold text-text-primary">API Key — {clientName}</h2>
                <button onClick={onClose} className="text-text-tertiary hover:text-text-primary transition-colors cursor-pointer text-lg leading-none">✕</button>
            </div>
            <div className="p-6 space-y-4">
                <p className="text-xs text-text-tertiary border border-border-medium rounded-[var(--radius-md)] p-3">
                    This key is used to register sensors. Copy it now — it will not be shown in full again.
                    Sensors authenticate using this key via the <code className="font-mono text-text-secondary">X-API-Key</code> header.
                </p>
                <div className="bg-bg-tertiary border border-border-medium rounded-[var(--radius-md)] p-3 flex items-center gap-2">
                    <code className="flex-1 text-text-primary text-xs break-all font-mono">
                        {visible ? apiKey : '•'.repeat(Math.min(apiKey.length, 48))}
                    </code>
                    <button onClick={() => setVisible(v => !v)} className="text-text-tertiary hover:text-text-primary transition-colors cursor-pointer shrink-0">
                        {visible ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                    </button>
                    <button onClick={copy} className="text-text-tertiary hover:text-text-primary transition-colors cursor-pointer shrink-0">
                        <Copy className="w-4 h-4" />
                    </button>
                </div>
                {copied && <p className="text-xs text-text-secondary text-center">Copied to clipboard</p>}
                <button onClick={onClose} className="btn btn-primary w-full">Done</button>
            </div>
        </Modal>
    );
}

// ─── Delete Confirm Modal ─────────────────────────────────────────────────────

function DeleteModal({ name, loading, onConfirm, onClose }: {
    name: string; loading: boolean; onConfirm: () => void; onClose: () => void;
}) {
    return (
        <Modal onClose={onClose}>
            <div className="p-6 space-y-4">
                <h2 className="text-base font-semibold text-text-primary">Delete client?</h2>
                <p className="text-sm text-text-secondary">
                    This will permanently delete <span className="text-text-primary font-medium">{name}</span> and all associated data. This cannot be undone.
                </p>
                <div className="flex gap-3 pt-2">
                    <button onClick={onClose} className="btn btn-secondary flex-1">Cancel</button>
                    <button onClick={onConfirm} disabled={loading} className="btn btn-danger flex-1 disabled:opacity-40">
                        {loading ? 'Deleting…' : 'Delete'}
                    </button>
                </div>
            </div>
        </Modal>
    );
}

// ─── Send Credentials Modal ───────────────────────────────────────────────────

function SendCredentialsModal({ client, onClose }: { client: { id: string; name: string; hasApiKey: boolean }; onClose: () => void }) {
    const [email, setEmail] = useState('');
    const [sending, setSending] = useState(false);
    const [result, setResult] = useState<{ ok: boolean; msg: string } | null>(null);

    const handleSend = async (e: React.FormEvent) => {
        e.preventDefault();
        setSending(true); setResult(null);
        try {
            const res = await clientsService.sendCredentials(client.id, email);
            if (res?.success === false) {
                setResult({ ok: false, msg: res.error || 'Failed to send email.' });
            } else {
                setResult({ ok: true, msg: `Credentials email sent to ${email}` });
            }
        } catch (err: any) {
            setResult({ ok: false, msg: err?.response?.data?.message || 'Failed to send email.' });
        } finally {
            setSending(false);
        }
    };

    return (
        <Modal onClose={onClose}>
            <div className="flex items-center justify-between px-6 py-4 border-b border-border-subtle">
                <h2 className="text-base font-semibold text-text-primary">Send Credentials — {client.name}</h2>
                <button onClick={onClose} className="text-text-tertiary hover:text-text-primary transition-colors cursor-pointer text-lg leading-none">✕</button>
            </div>
            <div className="p-6 space-y-4">
                {!client.hasApiKey ? (
                    <div className="border border-border-strong rounded-[var(--radius-md)] p-3 text-text-secondary text-sm flex items-center gap-2">
                        <AlertCircle className="w-4 h-4 shrink-0" />
                        This client has no API key yet. Generate one first before sending credentials.
                    </div>
                ) : (
                    <>
                        <p className="text-sm text-text-secondary">
                            This will send an email with the sensor installation package details and credentials
                            (Client ID, API Key, Backend URL) to the specified address.
                        </p>
                        {result && (
                            <div className={`border rounded-[var(--radius-md)] p-3 text-sm flex items-center gap-2 ${result.ok
                                    ? 'border-status-success/30 text-status-success bg-status-success/5'
                                    : 'border-border-strong text-text-secondary'
                                }`}>
                                {result.ok ? <CheckCircle className="w-4 h-4 shrink-0" /> : <AlertCircle className="w-4 h-4 shrink-0" />}
                                {result.msg}
                            </div>
                        )}
                        {!result?.ok && (
                            <form onSubmit={handleSend} className="space-y-3">
                                <div>
                                    <label className="block text-xs text-text-tertiary mb-1.5 uppercase tracking-wider">Recipient Email</label>
                                    <input
                                        type="email"
                                        required
                                        value={email}
                                        onChange={e => setEmail(e.target.value)}
                                        placeholder="user@client.com"
                                        className="w-full"
                                    />
                                </div>
                                <div className="flex gap-3">
                                    <button type="button" onClick={onClose} className="btn btn-secondary flex-1">Cancel</button>
                                    <button type="submit" disabled={sending} className="btn btn-primary flex-1 disabled:opacity-40 flex items-center justify-center gap-2">
                                        <Mail className="w-4 h-4" />
                                        {sending ? 'Sending…' : 'Send Email'}
                                    </button>
                                </div>
                            </form>
                        )}
                        {result?.ok && (
                            <button onClick={onClose} className="btn btn-primary w-full">Done</button>
                        )}
                    </>
                )}
            </div>
        </Modal>
    );
}



export default function ClientsPage() {
    const [clients, setClients] = useState<Client[]>([]);
    const [loading, setLoading] = useState(true);
    const [error, setError] = useState('');
    const [search, setSearch] = useState('');
    const [filterPlan, setFilterPlan] = useState('');
    const [filterStatus, setFilterStatus] = useState('');

    const [showCreate, setShowCreate] = useState(false);
    const [editClient, setEditClient] = useState<Client | null>(null);
    const [apiKeyModal, setApiKeyModal] = useState<{ name: string; key: string } | null>(null);
    const [deleteConfirm, setDeleteConfirm] = useState<Client | null>(null);
    const [sendCredentialsClient, setSendCredentialsClient] = useState<Client | null>(null);
    const [actionLoading, setActionLoading] = useState<string | null>(null);

    const load = useCallback(async () => {
        setLoading(true); setError('');
        try {
            const data = await clientsService.getAll({
                search: search || undefined,
                plan: filterPlan || undefined,
                isActive: filterStatus || undefined,
            });
            setClients(Array.isArray(data) ? data : []);
        } catch { setError('Failed to load clients.'); }
        finally { setLoading(false); }
    }, [search, filterPlan, filterStatus]);

    useEffect(() => { load(); }, [load]);

    const handleCreate = async (form: ClientFormData) => { await clientsService.create(form); await load(); };
    const handleEdit = async (form: ClientFormData) => { if (!editClient) return; await clientsService.update(editClient.id, form); await load(); };

    const handleDelete = async (client: Client) => {
        setActionLoading(`del-${client.id}`);
        try { await clientsService.delete(client.id); await load(); }
        catch { setError('Failed to delete client.'); }
        finally { setActionLoading(null); setDeleteConfirm(null); }
    };

    const handleToggle = async (client: Client) => {
        setActionLoading(`tog-${client.id}`);
        try {
            client.isActive ? await clientsService.deactivate(client.id) : await clientsService.activate(client.id);
            await load();
        } catch { setError('Failed to update status.'); }
        finally { setActionLoading(null); }
    };

    const handleKey = async (client: Client, regen = false) => {
        setActionLoading(`key-${client.id}`);
        try {
            const result = regen
                ? await clientsService.regenerateApiKey(client.id)
                : await clientsService.generateApiKey(client.id);
            setApiKeyModal({ name: client.name, key: result.apiKey });
            await load();
        } catch (err: any) { setError(err?.response?.data?.message || 'Failed to generate API key.'); }
        finally { setActionLoading(null); }
    };

    const total = clients.length;
    const active = clients.filter(c => c.isActive).length;

    const planLabel = (p: string) => ({ starter: 'Starter', professional: 'Pro', enterprise: 'Enterprise' }[p?.toLowerCase()] || p);

    return (
        <div className="space-y-6">
            {/* Header */}
            <div className="flex items-center justify-between">
                <div>
                    <h1 className="text-2xl font-bold text-text-primary">Client Management</h1>
                    <p className="text-text-tertiary text-sm mt-0.5">Manage all client organisations on the platform</p>
                </div>
                <div className="flex items-center gap-2">
                    <button onClick={load} className="btn btn-secondary flex items-center gap-2 text-sm">
                        <RefreshCw className="w-3.5 h-3.5" /> Refresh
                    </button>
                    <button onClick={() => setShowCreate(true)} className="btn btn-primary flex items-center gap-2 text-sm">
                        <Plus className="w-3.5 h-3.5" /> New Client
                    </button>
                </div>
            </div>

            {/* Stats */}
            <div className="grid grid-cols-3 gap-4">
                {[
                    { label: 'Total', value: total },
                    { label: 'Active', value: active },
                    { label: 'Inactive', value: total - active },
                ].map(s => (
                    <div key={s.label} className="card p-4">
                        <p className="text-xs text-text-tertiary uppercase tracking-wider mb-1">{s.label}</p>
                        <p className="text-2xl font-bold text-text-primary">{s.value}</p>
                    </div>
                ))}
            </div>

            {/* Filters */}
            <div className="flex flex-wrap gap-2">
                <div className="relative flex-1 min-w-[200px]">
                    <Search className="absolute left-3 top-1/2 -translate-y-1/2 w-3.5 h-3.5 text-text-tertiary" />
                    <input
                        value={search} onChange={e => setSearch(e.target.value)}
                        placeholder="Search clients…"
                        className="w-full pl-9"
                    />
                </div>
                <select value={filterPlan} onChange={e => setFilterPlan(e.target.value)} className="w-auto">
                    <option value="">All Plans</option>
                    <option value="starter">Starter</option>
                    <option value="professional">Professional</option>
                    <option value="enterprise">Enterprise</option>
                </select>
                <select value={filterStatus} onChange={e => setFilterStatus(e.target.value)} className="w-auto">
                    <option value="">All Status</option>
                    <option value="true">Active</option>
                    <option value="false">Inactive</option>
                </select>
            </div>

            {/* Error */}
            {error && (
                <div className="border border-border-strong rounded-[var(--radius-md)] p-3 text-text-secondary text-sm flex items-center gap-2">
                    <AlertCircle className="w-4 h-4 shrink-0" />{error}
                    <button onClick={() => setError('')} className="ml-auto cursor-pointer text-text-tertiary hover:text-text-primary">✕</button>
                </div>
            )}

            {/* Table */}
            <div className="card overflow-hidden">
                {loading ? (
                    <div className="flex items-center justify-center py-20 text-text-tertiary text-sm">
                        <RefreshCw className="w-4 h-4 animate-spin mr-2" /> Loading…
                    </div>
                ) : clients.length === 0 ? (
                    <div className="flex flex-col items-center justify-center py-20 text-text-tertiary">
                        <Building2 className="w-10 h-10 mb-3 opacity-20" />
                        <p className="text-sm">No clients found</p>
                    </div>
                ) : (
                    <table>
                        <thead>
                            <tr>
                                {['Organisation', 'Plan', 'Status', 'Users', 'Sensors', 'Contact', 'API Key', ''].map(h => (
                                    <th key={h}>{h}</th>
                                ))}
                            </tr>
                        </thead>
                        <tbody>
                            {clients.map(client => (
                                <tr key={client.id} className="group">
                                    <td>
                                        <div className="font-medium text-text-primary">{client.name}</div>
                                        <div className="text-xs text-text-tertiary font-mono">{client.slug}</div>
                                    </td>
                                    <td>
                                        <span className="text-xs font-medium text-text-secondary border border-border-medium rounded px-2 py-0.5">
                                            {planLabel(client.subscriptionPlan)}
                                        </span>
                                    </td>
                                    <td>
                                        <span className={`flex items-center gap-1.5 text-xs font-medium ${client.isActive ? 'text-text-primary' : 'text-text-tertiary'}`}>
                                            {client.isActive
                                                ? <CheckCircle className="w-3.5 h-3.5" />
                                                : <XCircle className="w-3.5 h-3.5" />}
                                            {client.isActive ? 'Active' : 'Inactive'}
                                        </span>
                                    </td>
                                    <td>
                                        <span className="flex items-center gap-1 text-text-secondary text-xs">
                                            <Users className="w-3 h-3 text-text-tertiary" />
                                            {client.users?.length ?? 0} / {client.maxUsers}
                                        </span>
                                    </td>
                                    <td>
                                        <span className="flex items-center gap-1 text-text-secondary text-xs">
                                            <Cpu className="w-3 h-3 text-text-tertiary" />
                                            {client.maxSensors}
                                        </span>
                                    </td>
                                    <td className="text-text-tertiary text-xs">{client.contactEmail || '—'}</td>
                                    <td>
                                        {client.apiKey ? (
                                            <button
                                                onClick={() => handleKey(client, true)}
                                                disabled={actionLoading === `key-${client.id}`}
                                                className="flex items-center gap-1 text-xs text-text-secondary hover:text-text-primary transition-colors cursor-pointer disabled:opacity-40"
                                            >
                                                <RefreshCcw className="w-3 h-3" /> Regenerate
                                            </button>
                                        ) : (
                                            <button
                                                onClick={() => handleKey(client, false)}
                                                disabled={actionLoading === `key-${client.id}`}
                                                className="flex items-center gap-1 text-xs text-text-secondary hover:text-text-primary transition-colors cursor-pointer disabled:opacity-40"
                                            >
                                                <Key className="w-3 h-3" /> Generate
                                            </button>
                                        )}
                                    </td>
                                    <td>
                                        <div className="flex items-center gap-1 opacity-0 group-hover:opacity-100 transition-opacity">
                                            <button
                                                onClick={() => setSendCredentialsClient(client)}
                                                className="p-1.5 text-text-tertiary hover:text-text-primary hover:bg-bg-tertiary rounded-[var(--radius-sm)] transition-colors cursor-pointer"
                                                title="Send Credentials"
                                            >
                                                <Mail className="w-3.5 h-3.5" />
                                            </button>
                                            <button
                                                onClick={() => setEditClient(client)}
                                                className="p-1.5 text-text-tertiary hover:text-text-primary hover:bg-bg-tertiary rounded-[var(--radius-sm)] transition-colors cursor-pointer"
                                                title="Edit"
                                            >
                                                <Edit2 className="w-3.5 h-3.5" />
                                            </button>
                                            <button
                                                onClick={() => handleToggle(client)}
                                                disabled={actionLoading === `tog-${client.id}`}
                                                className="p-1.5 text-text-tertiary hover:text-text-primary hover:bg-bg-tertiary rounded-[var(--radius-sm)] transition-colors cursor-pointer disabled:opacity-40"
                                                title={client.isActive ? 'Deactivate' : 'Activate'}
                                            >
                                                {client.isActive ? <XCircle className="w-3.5 h-3.5" /> : <CheckCircle className="w-3.5 h-3.5" />}
                                            </button>
                                            <button
                                                onClick={() => setDeleteConfirm(client)}
                                                className="p-1.5 text-text-tertiary hover:text-text-primary hover:bg-bg-tertiary rounded-[var(--radius-sm)] transition-colors cursor-pointer"
                                                title="Delete"
                                            >
                                                <Trash2 className="w-3.5 h-3.5" />
                                            </button>
                                        </div>
                                    </td>
                                </tr>
                            ))}
                        </tbody>
                    </table>
                )}
            </div>

            {/* Modals */}
            {showCreate && (
                <ClientFormModal title="New Client" initial={EMPTY_FORM} onClose={() => setShowCreate(false)} onSave={handleCreate} />
            )}
            {editClient && (
                <ClientFormModal
                    title={`Edit — ${editClient.name}`}
                    initial={{
                        name: editClient.name, slug: editClient.slug,
                        contactEmail: editClient.contactEmail || '', contactPhone: editClient.contactPhone || '',
                        address: editClient.address || '', subscriptionPlan: editClient.subscriptionPlan,
                        maxUsers: editClient.maxUsers, maxSensors: editClient.maxSensors,
                    }}
                    onClose={() => setEditClient(null)}
                    onSave={handleEdit}
                />
            )}
            {apiKeyModal && (
                <ApiKeyModal clientName={apiKeyModal.name} apiKey={apiKeyModal.key} onClose={() => setApiKeyModal(null)} />
            )}
            {deleteConfirm && (
                <DeleteModal
                    name={deleteConfirm.name}
                    loading={actionLoading === `del-${deleteConfirm.id}`}
                    onConfirm={() => handleDelete(deleteConfirm)}
                    onClose={() => setDeleteConfirm(null)}
                />
            )}
            {sendCredentialsClient && (
                <SendCredentialsModal
                    client={{ id: sendCredentialsClient.id, name: sendCredentialsClient.name, hasApiKey: !!sendCredentialsClient.apiKey }}
                    onClose={() => setSendCredentialsClient(null)}
                />
            )}
        </div>
    );
}
