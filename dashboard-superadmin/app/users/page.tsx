'use client';

import { useState, useEffect, useCallback } from 'react';
import {
    Users, Plus, Search, RefreshCw, Edit2, Trash2,
    CheckCircle, XCircle, Key, AlertCircle, Shield,
} from 'lucide-react';
import { usersService, clientsService } from '@/lib/api-services';

interface User {
    id: number;
    email: string;
    fullName: string;
    isActive: boolean;
    createdAt: string;
    client?: { id: string; name: string };
    userRoles?: { role: { name: string } }[];
}

interface Client { id: string; name: string; }

// ─── Modal Shell ─────────────────────────────────────────────────────────────

function Modal({ children, onClose }: { children: React.ReactNode; onClose: () => void }) {
    return (
        <div className="fixed inset-0 bg-black/80 backdrop-blur-sm flex items-center justify-center z-50 p-4">
            <div className="bg-bg-secondary border border-border-medium rounded-[var(--radius-lg)] w-full max-w-md shadow-[var(--shadow-lg)] animate-fade-in">
                {children}
            </div>
        </div>
    );
}

// ─── User Form Modal ──────────────────────────────────────────────────────────

function UserFormModal({ title, initial, clients, onClose, onSave }: {
    title: string;
    initial: { email: string; fullName: string; clientId: string; password?: string };
    clients: Client[];
    onClose: () => void;
    onSave: (data: any) => Promise<void>;
}) {
    const [form, setForm] = useState(initial);
    const [saving, setSaving] = useState(false);
    const [error, setError] = useState('');

    const set = (field: string, value: string) => setForm(prev => ({ ...prev, [field]: value }));

    const isCreate = initial.password !== undefined && 'clientId' in initial;

    const handleSubmit = async (e: React.FormEvent) => {
        e.preventDefault();
        if (!form.email.trim() || !form.fullName.trim()) { setError('Email and full name are required.'); return; }
        if (isCreate && !form.password?.trim()) { setError('Password is required when creating a user.'); return; }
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
                {clients.length > 0 && (
                    <div>
                        <label className="block text-xs text-text-tertiary mb-1.5 uppercase tracking-wider">Client Organisation *</label>
                        <select value={form.clientId} onChange={e => set('clientId', e.target.value)} required>
                            <option value="">Select client…</option>
                            {clients.map(c => <option key={c.id} value={c.id}>{c.name}</option>)}
                        </select>
                    </div>
                )}
                <div>
                    <label className="block text-xs text-text-tertiary mb-1.5 uppercase tracking-wider">Full Name *</label>
                    <input value={form.fullName} onChange={e => set('fullName', e.target.value)} placeholder="Jane Doe" required />
                </div>
                <div>
                    <label className="block text-xs text-text-tertiary mb-1.5 uppercase tracking-wider">Email *</label>
                    <input type="email" value={form.email} onChange={e => set('email', e.target.value)} placeholder="jane@acme.com" required />
                </div>
                <div>
                    <label className="block text-xs text-text-tertiary mb-1.5 uppercase tracking-wider">
                        Password {isCreate ? <span className="text-red-400">*</span> : <span className="text-text-tertiary normal-case">(leave blank to keep)</span>}
                    </label>
                    <input type="password" value={form.password || ''} onChange={e => set('password', e.target.value)} placeholder="••••••••" required={isCreate} />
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

// ─── Reset Password Modal ─────────────────────────────────────────────────────

function ResetPasswordModal({ user, onClose }: { user: User; onClose: () => void }) {
    const [password, setPassword] = useState('');
    const [saving, setSaving] = useState(false);
    const [done, setDone] = useState(false);
    const [error, setError] = useState('');

    const handleSubmit = async (e: React.FormEvent) => {
        e.preventDefault();
        if (password.length < 6) { setError('Password must be at least 6 characters.'); return; }
        setSaving(true); setError('');
        try { await usersService.resetPassword(user.id, password); setDone(true); }
        catch (err: any) { setError(err?.response?.data?.message || 'Failed to reset password.'); }
        finally { setSaving(false); }
    };

    return (
        <Modal onClose={onClose}>
            <div className="flex items-center justify-between px-6 py-4 border-b border-border-subtle">
                <h2 className="text-base font-semibold text-text-primary">Reset Password</h2>
                <button onClick={onClose} className="text-text-tertiary hover:text-text-primary transition-colors cursor-pointer text-lg leading-none">✕</button>
            </div>
            <div className="p-6">
                {done ? (
                    <div className="text-center space-y-4">
                        <CheckCircle className="w-10 h-10 mx-auto text-text-primary" />
                        <p className="text-text-secondary text-sm">Password reset for <span className="text-text-primary">{user.fullName}</span></p>
                        <button onClick={onClose} className="btn btn-primary w-full">Done</button>
                    </div>
                ) : (
                    <form onSubmit={handleSubmit} className="space-y-4">
                        <p className="text-sm text-text-tertiary">Set a new password for <span className="text-text-primary">{user.fullName}</span></p>
                        {error && (
                            <div className="border border-border-strong rounded-[var(--radius-md)] p-3 text-text-secondary text-sm">{error}</div>
                        )}
                        <input type="password" value={password} onChange={e => setPassword(e.target.value)} placeholder="New password" required />
                        <div className="flex gap-3">
                            <button type="button" onClick={onClose} className="btn btn-secondary flex-1">Cancel</button>
                            <button type="submit" disabled={saving} className="btn btn-primary flex-1 disabled:opacity-40">
                                {saving ? 'Saving…' : 'Reset'}
                            </button>
                        </div>
                    </form>
                )}
            </div>
        </Modal>
    );
}

// ─── Delete Modal ─────────────────────────────────────────────────────────────

function DeleteModal({ name, loading, onConfirm, onClose }: {
    name: string; loading: boolean; onConfirm: () => void; onClose: () => void;
}) {
    return (
        <Modal onClose={onClose}>
            <div className="p-6 space-y-4">
                <h2 className="text-base font-semibold text-text-primary">Delete user?</h2>
                <p className="text-sm text-text-secondary">
                    This will permanently delete <span className="text-text-primary font-medium">{name}</span>. This cannot be undone.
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

// ─── Main Page ────────────────────────────────────────────────────────────────

export default function UsersPage() {
    const [users, setUsers] = useState<User[]>([]);
    const [clients, setClients] = useState<Client[]>([]);
    const [loading, setLoading] = useState(true);
    const [error, setError] = useState('');
    const [search, setSearch] = useState('');
    const [filterClient, setFilterClient] = useState('');
    const [filterStatus, setFilterStatus] = useState('');

    const [showCreate, setShowCreate] = useState(false);
    const [editUser, setEditUser] = useState<User | null>(null);
    const [resetUser, setResetUser] = useState<User | null>(null);
    const [deleteConfirm, setDeleteConfirm] = useState<User | null>(null);
    const [actionLoading, setActionLoading] = useState<string | null>(null);

    const load = useCallback(async () => {
        setLoading(true); setError('');
        try {
            const [usersData, clientsData] = await Promise.all([
                usersService.getAll({ clientId: filterClient || undefined, isActive: filterStatus === '' ? undefined : filterStatus === 'true' }),
                clientsService.getAll(),
            ]);
            const allUsers = Array.isArray(usersData) ? usersData : usersData?.items || [];
            setUsers(search ? allUsers.filter((u: User) =>
                u.fullName?.toLowerCase().includes(search.toLowerCase()) ||
                u.email?.toLowerCase().includes(search.toLowerCase())
            ) : allUsers);
            setClients(Array.isArray(clientsData) ? clientsData : []);
        } catch { setError('Failed to load users.'); }
        finally { setLoading(false); }
    }, [search, filterClient, filterStatus]);

    useEffect(() => { load(); }, [load]);

    const handleCreate = async (form: any) => { await usersService.create(form); await load(); };
    const handleEdit = async (form: any) => { if (!editUser) return; await usersService.update(editUser.id, form); await load(); };

    const handleDelete = async (user: User) => {
        setActionLoading(`del-${user.id}`);
        try { await usersService.delete(user.id); await load(); }
        catch { setError('Failed to delete user.'); }
        finally { setActionLoading(null); setDeleteConfirm(null); }
    };

    const handleToggle = async (user: User) => {
        setActionLoading(`tog-${user.id}`);
        try {
            user.isActive ? await usersService.deactivate(user.id) : await usersService.activate(user.id);
            await load();
        } catch { setError('Failed to update status.'); }
        finally { setActionLoading(null); }
    };

    const total = users.length;
    const active = users.filter(u => u.isActive).length;

    const getRoles = (user: User) =>
        user.userRoles?.map(r => r.role.name).join(', ') || '—';

    return (
        <div className="space-y-6">
            {/* Header */}
            <div className="flex items-center justify-between">
                <div>
                    <h1 className="text-2xl font-bold text-text-primary">User Management</h1>
                    <p className="text-text-tertiary text-sm mt-0.5">Manage all users across client organisations</p>
                </div>
                <div className="flex items-center gap-2">
                    <button onClick={load} className="btn btn-secondary flex items-center gap-2 text-sm">
                        <RefreshCw className="w-3.5 h-3.5" /> Refresh
                    </button>
                    <button onClick={() => setShowCreate(true)} className="btn btn-primary flex items-center gap-2 text-sm">
                        <Plus className="w-3.5 h-3.5" /> New User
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
                    <input value={search} onChange={e => setSearch(e.target.value)} placeholder="Search users…" className="w-full pl-9" />
                </div>
                <select value={filterClient} onChange={e => setFilterClient(e.target.value)} className="w-auto">
                    <option value="">All Clients</option>
                    {clients.map(c => <option key={c.id} value={c.id}>{c.name}</option>)}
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
                ) : users.length === 0 ? (
                    <div className="flex flex-col items-center justify-center py-20 text-text-tertiary">
                        <Users className="w-10 h-10 mb-3 opacity-20" />
                        <p className="text-sm">No users found</p>
                    </div>
                ) : (
                    <table>
                        <thead>
                            <tr>
                                {['User', 'Client', 'Roles', 'Status', ''].map(h => <th key={h}>{h}</th>)}
                            </tr>
                        </thead>
                        <tbody>
                            {users.map(user => (
                                <tr key={user.id} className="group">
                                    <td>
                                        <div className="font-medium text-text-primary">{user.fullName}</div>
                                        <div className="text-xs text-text-tertiary">{user.email}</div>
                                    </td>
                                    <td className="text-text-secondary text-sm">{user.client?.name || '—'}</td>
                                    <td>
                                        <span className="flex items-center gap-1 text-xs text-text-tertiary">
                                            <Shield className="w-3 h-3" />{getRoles(user)}
                                        </span>
                                    </td>
                                    <td>
                                        <span className={`flex items-center gap-1.5 text-xs font-medium ${user.isActive ? 'text-text-primary' : 'text-text-tertiary'}`}>
                                            {user.isActive ? <CheckCircle className="w-3.5 h-3.5" /> : <XCircle className="w-3.5 h-3.5" />}
                                            {user.isActive ? 'Active' : 'Inactive'}
                                        </span>
                                    </td>
                                    <td>
                                        <div className="flex items-center gap-1 opacity-0 group-hover:opacity-100 transition-opacity">
                                            <button
                                                onClick={() => setEditUser(user)}
                                                className="p-1.5 text-text-tertiary hover:text-text-primary hover:bg-bg-tertiary rounded-[var(--radius-sm)] transition-colors cursor-pointer"
                                                title="Edit"
                                            >
                                                <Edit2 className="w-3.5 h-3.5" />
                                            </button>
                                            <button
                                                onClick={() => setResetUser(user)}
                                                className="p-1.5 text-text-tertiary hover:text-text-primary hover:bg-bg-tertiary rounded-[var(--radius-sm)] transition-colors cursor-pointer"
                                                title="Reset password"
                                            >
                                                <Key className="w-3.5 h-3.5" />
                                            </button>
                                            <button
                                                onClick={() => handleToggle(user)}
                                                disabled={actionLoading === `tog-${user.id}`}
                                                className="p-1.5 text-text-tertiary hover:text-text-primary hover:bg-bg-tertiary rounded-[var(--radius-sm)] transition-colors cursor-pointer disabled:opacity-40"
                                                title={user.isActive ? 'Deactivate' : 'Activate'}
                                            >
                                                {user.isActive ? <XCircle className="w-3.5 h-3.5" /> : <CheckCircle className="w-3.5 h-3.5" />}
                                            </button>
                                            <button
                                                onClick={() => setDeleteConfirm(user)}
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
                <UserFormModal
                    title="New User"
                    initial={{ email: '', fullName: '', clientId: '', password: '' }}
                    clients={clients}
                    onClose={() => setShowCreate(false)}
                    onSave={handleCreate}
                />
            )}
            {editUser && (
                <UserFormModal
                    title={`Edit — ${editUser.fullName}`}
                    initial={{ email: editUser.email, fullName: editUser.fullName, clientId: editUser.client?.id || '' }}
                    clients={clients}
                    onClose={() => setEditUser(null)}
                    onSave={handleEdit}
                />
            )}
            {resetUser && <ResetPasswordModal user={resetUser} onClose={() => setResetUser(null)} />}
            {deleteConfirm && (
                <DeleteModal
                    name={deleteConfirm.fullName}
                    loading={actionLoading === `del-${deleteConfirm.id}`}
                    onConfirm={() => handleDelete(deleteConfirm)}
                    onClose={() => setDeleteConfirm(null)}
                />
            )}
        </div>
    );
}
