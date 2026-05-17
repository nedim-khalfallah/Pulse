'use client';

import { useState, useEffect, useCallback } from 'react';
import {
    Users, Plus, Search, RefreshCw, CheckCircle, XCircle, Key, 
    AlertCircle, Shield, ChevronRight, Settings, ShieldAlert, Lock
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

// ─── User Modal (Master-Detail) ──────────────────────────────────────────────

function UserModal({ user, clients, onClose, onRefresh }: { user: User | {id: 'new'} | null, clients: Client[], onClose: () => void, onRefresh: () => Promise<void> }) {
    const [activeTab, setActiveTab] = useState<'overview' | 'security' | 'danger'>('overview');
    
    // Overview
    const [form, setForm] = useState({ email: '', fullName: '', clientId: '', password: '' });
    const [saving, setSaving] = useState(false);
    const [error, setError] = useState('');
    const [actionLoading, setActionLoading] = useState('');

    // Security
    const [newPassword, setNewPassword] = useState('');
    const [passwordSaved, setPasswordSaved] = useState(false);

    useEffect(() => {
        if (user) {
            setForm({
                email: 'email' in user ? user.email : '',
                fullName: 'fullName' in user ? user.fullName : '',
                clientId: 'client' in user ? user.client?.id || '' : '',
                password: ''
            });
            setNewPassword('');
            setPasswordSaved(false);
            setActiveTab('overview');
            setError('');
        }
    }, [user]);

    if (!user) return null;

    const isNew = user.id === 'new';

    const set = (field: string, value: string) => setForm(prev => ({ ...prev, [field]: value }));

    const handleSave = async (e: React.FormEvent) => {
        e.preventDefault();
        setSaving(true); setError('');
        try {
            if (isNew) {
                if (!form.password.trim()) throw new Error('Password is required when creating a user.');
                await usersService.create(form);
            } else {
                await usersService.update(user.id, form);
            }
            await onRefresh();
            onClose();
        } catch (err: any) {
            setError(err?.response?.data?.message || err.message || 'Failed to save user.');
        } finally {
            setSaving(false);
        }
    };

    const handleResetPassword = async (e: React.FormEvent) => {
        e.preventDefault();
        if (newPassword.length < 6) { setError('Password must be at least 6 characters.'); return; }
        setActionLoading('password'); setError(''); setPasswordSaved(false);
        try {
            await usersService.resetPassword(user.id, newPassword);
            setPasswordSaved(true);
            setNewPassword('');
        } catch (err: any) {
            setError(err?.response?.data?.message || 'Failed to reset password.');
        } finally {
            setActionLoading('');
        }
    };

    const handleToggleStatus = async () => {
        setActionLoading('toggle');
        try {
            ('isActive' in user && user.isActive) ? await usersService.deactivate(user.id) : await usersService.activate(user.id);
            await onRefresh();
            onClose();
        } catch (err: any) {
            setError('Failed to change status.');
            setActionLoading('');
        }
    };

    const handleDelete = async () => {
        if (!confirm(`Are you sure you want to permanently delete ${'fullName' in user ? user.fullName : 'this user'}?`)) return;
        setActionLoading('delete');
        try {
            await usersService.delete(user.id);
            await onRefresh();
            onClose();
        } catch (err: any) {
            setError('Failed to delete user.');
            setActionLoading('');
        }
    };

    return (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4">
            <div className="fixed inset-0 bg-black/40 backdrop-blur-sm transition-opacity" onClick={onClose} />
            <div className="relative w-full max-w-[550px] max-h-[90vh] bg-bg-secondary border border-border-medium rounded-[var(--radius-lg)] z-50 flex flex-col shadow-2xl animate-fade-in overflow-hidden">
                {/* Header */}
                <div className="px-6 py-5 border-b border-border-subtle bg-bg-primary shrink-0">
                    <div className="flex items-start justify-between">
                        <div>
                            <h2 className="text-xl font-bold text-text-primary">
                                {isNew ? 'Create New User' : ('fullName' in user ? user.fullName : 'User')}
                            </h2>
                            {!isNew && 'isActive' in user && (
                                <div className="flex items-center gap-3 mt-2">
                                    <Badge variant={user.isActive ? 'success' : 'default'}>
                                        {user.isActive ? <CheckCircle className="w-3 h-3" /> : <XCircle className="w-3 h-3" />}
                                        {user.isActive ? 'Active' : 'Inactive'}
                                    </Badge>
                                    <span className="text-xs text-text-tertiary">{user.email}</span>
                                </div>
                            )}
                        </div>
                        <button onClick={onClose} className="p-2 -mr-2 text-text-tertiary hover:text-text-primary hover:bg-bg-tertiary rounded-full transition-colors">✕</button>
                    </div>
                    
                    {/* Tabs */}
                    {!isNew && (
                        <div className="flex gap-6 mt-6 border-b border-border-subtle">
                            {[
                                { id: 'overview', label: 'Overview', icon: Settings },
                                { id: 'security', label: 'Security', icon: Lock },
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

                {/* Body */}
                <div className="flex-1 overflow-y-auto p-6">
                    {error && (
                        <div className="mb-6 p-3 rounded-[var(--radius-md)] bg-status-danger/10 border border-status-danger/20 text-status-danger text-sm flex items-center gap-2">
                            <AlertCircle className="w-4 h-4 shrink-0" /> {error}
                        </div>
                    )}

                    {/* Overview Tab */}
                    {(activeTab === 'overview' || isNew) && (
                        <form id="user-form" onSubmit={handleSave} className="space-y-4">
                            {clients.length > 0 && (
                                <div>
                                    <label className="block text-xs font-medium text-text-tertiary mb-1.5 uppercase tracking-wider">Client Organisation *</label>
                                    <select className="w-full" value={form.clientId} onChange={e => set('clientId', e.target.value)} required>
                                        <option value="">Select client…</option>
                                        {clients.map(c => <option key={c.id} value={c.id}>{c.name}</option>)}
                                    </select>
                                </div>
                            )}
                            <div>
                                <label className="block text-xs font-medium text-text-tertiary mb-1.5 uppercase tracking-wider">Full Name *</label>
                                <input className="w-full" value={form.fullName} onChange={e => set('fullName', e.target.value)} placeholder="Jane Doe" required />
                            </div>
                            <div>
                                <label className="block text-xs font-medium text-text-tertiary mb-1.5 uppercase tracking-wider">Email *</label>
                                <input className="w-full" type="email" value={form.email} onChange={e => set('email', e.target.value)} placeholder="jane@acme.com" required />
                            </div>
                            {isNew && (
                                <div>
                                    <label className="block text-xs font-medium text-text-tertiary mb-1.5 uppercase tracking-wider">Temporary Password *</label>
                                    <input className="w-full" type="password" value={form.password} onChange={e => set('password', e.target.value)} placeholder="••••••••" required />
                                </div>
                            )}
                        </form>
                    )}

                    {/* Security Tab */}
                    {activeTab === 'security' && !isNew && (
                        <div className="space-y-6">
                            <section>
                                <h3 className="text-sm font-semibold text-text-primary mb-1">Reset Password</h3>
                                <p className="text-xs text-text-tertiary mb-4">
                                    Set a new temporary password for this user. They will use this to log in.
                                </p>
                                <form onSubmit={handleResetPassword} className="space-y-3">
                                    <input 
                                        type="password" 
                                        className="w-full"
                                        value={newPassword} 
                                        onChange={e => setNewPassword(e.target.value)} 
                                        placeholder="New password (min 6 chars)" 
                                        required 
                                        minLength={6}
                                    />
                                    <button 
                                        type="submit" 
                                        disabled={actionLoading === 'password'}
                                        className="btn btn-secondary w-full justify-center"
                                    >
                                        <Key className="w-4 h-4 mr-2" /> {actionLoading === 'password' ? 'Resetting...' : 'Reset Password'}
                                    </button>
                                    {passwordSaved && <p className="text-xs text-status-success mt-2">Password successfully reset!</p>}
                                </form>
                            </section>
                        </div>
                    )}

                    {/* Danger Zone Tab */}
                    {activeTab === 'danger' && !isNew && (
                        <div className="space-y-6">
                            <div className="p-4 border border-border-strong rounded-[var(--radius-lg)] space-y-4">
                                <div>
                                    <h3 className="text-sm font-semibold text-text-primary">Toggle Access</h3>
                                    <p className="text-xs text-text-tertiary mt-1">
                                        {'isActive' in user && user.isActive 
                                            ? "Deactivating will prevent this user from logging in." 
                                            : "Activating will restore access for this user."}
                                    </p>
                                </div>
                                <button 
                                    onClick={handleToggleStatus}
                                    disabled={actionLoading === 'toggle'}
                                    className="btn btn-secondary w-full justify-center"
                                >
                                    {actionLoading === 'toggle' ? 'Processing...' : ('isActive' in user && user.isActive ? 'Deactivate User' : 'Activate User')}
                                </button>
                            </div>

                            <div className="p-4 border border-status-danger/30 bg-status-danger/5 rounded-[var(--radius-lg)] space-y-4">
                                <div>
                                    <h3 className="text-sm font-semibold text-status-danger">Delete User</h3>
                                    <p className="text-xs text-status-danger/80 mt-1">
                                        Permanently delete this user. <strong>This cannot be undone.</strong>
                                    </p>
                                </div>
                                <button 
                                    onClick={handleDelete}
                                    disabled={actionLoading === 'delete'}
                                    className="btn btn-danger w-full justify-center"
                                >
                                    {actionLoading === 'delete' ? 'Deleting...' : 'Delete User'}
                                </button>
                            </div>
                        </div>
                    )}
                </div>

                {/* Footer (only for overview/creation) */}
                {(activeTab === 'overview' || isNew) && (
                    <div className="px-6 py-4 border-t border-border-subtle bg-bg-primary shrink-0 flex justify-end gap-3">
                        <button type="button" onClick={onClose} className="btn btn-secondary">Cancel</button>
                        <button type="submit" form="user-form" disabled={saving} className="btn btn-primary min-w-[100px] justify-center">
                            {saving ? 'Saving...' : 'Save Changes'}
                        </button>
                    </div>
                )}
            </div>
        </div>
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

    const [selectedUser, setSelectedUser] = useState<User | {id: 'new'} | null>(null);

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

    const total = users.length;
    const active = users.filter(u => u.isActive).length;

    const getRoles = (user: User) =>
        user.userRoles?.map(r => r.role.name).join(', ') || '—';

    return (
        <div className="space-y-6 animate-fade-in relative">
            {/* Modal */}
            <UserModal 
                user={selectedUser} 
                clients={clients}
                onClose={() => setSelectedUser(null)} 
                onRefresh={load} 
            />

            {/* Header */}
            <div className="flex flex-col md:flex-row md:items-end justify-between gap-4">
                <div>
                    <h1 className="text-2xl font-bold text-text-primary flex items-center gap-3">
                        User Management
                        {!loading && (
                            <span className="text-sm font-normal text-text-tertiary bg-bg-tertiary px-2.5 py-0.5 rounded-full border border-border-medium">
                                {active} Active / {total} Total
                            </span>
                        )}
                    </h1>
                    <p className="text-text-tertiary text-sm mt-1">Manage all users across client organisations.</p>
                </div>
                <div className="flex items-center gap-2">
                    <button onClick={load} className="btn btn-secondary flex items-center gap-2 text-sm h-9">
                        <RefreshCw className="w-3.5 h-3.5" /> Refresh
                    </button>
                    <button onClick={() => setSelectedUser({id: 'new'})} className="btn btn-primary flex items-center gap-2 text-sm h-9">
                        <Plus className="w-3.5 h-3.5" /> New User
                    </button>
                </div>
            </div>

            {/* Filters */}
            <div className="card p-4">
                <div className="grid grid-cols-1 md:grid-cols-5 gap-4">
                    <div className="relative md:col-span-3 search-input">
                        <Search className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-text-tertiary" />
                        <input
                            value={search} onChange={e => setSearch(e.target.value)}
                            placeholder="Search users…"
                            className="w-full pl-10"
                        />
                    </div>
                    <select value={filterClient} onChange={e => setFilterClient(e.target.value)} className="w-full">
                        <option value="">All Clients</option>
                        {clients.map(c => <option key={c.id} value={c.id}>{c.name}</option>)}
                    </select>
                    <select value={filterStatus} onChange={e => setFilterStatus(e.target.value)} className="w-full">
                        <option value="">All Statuses</option>
                        <option value="true">Active</option>
                        <option value="false">Inactive</option>
                    </select>
                </div>
            </div>

            {/* Error Banner */}
            {error && (
                <div className="border border-border-strong bg-bg-secondary rounded-[var(--radius-md)] p-3 text-text-secondary text-sm flex items-center gap-2">
                    <AlertCircle className="w-4 h-4 shrink-0 text-status-danger" />{error}
                    <button onClick={() => setError('')} className="ml-auto cursor-pointer text-text-tertiary hover:text-text-primary">✕</button>
                </div>
            )}

            {/* Data Table */}
            <div className="card overflow-visible">
                {loading ? (
                    <div className="flex items-center justify-center py-24 text-text-tertiary text-sm">
                        <RefreshCw className="w-5 h-5 animate-spin mr-3" /> Loading users…
                    </div>
                ) : users.length === 0 ? (
                    <div className="flex flex-col items-center justify-center py-24 text-text-tertiary">
                        <Users className="w-12 h-12 mb-4 opacity-20" />
                        <p className="text-base font-medium text-text-secondary">No users found</p>
                        <p className="text-sm mt-1">Try adjusting your filters or create a new user.</p>
                    </div>
                ) : (
                    <div className="overflow-x-auto">
                        <table>
                            <thead>
                                <tr>
                                    {['User', 'Client', 'Roles', 'Status', ''].map(h => <th key={h}>{h}</th>)}
                                </tr>
                            </thead>
                            <tbody>
                                {users.map(user => (
                                    <tr 
                                        key={user.id} 
                                        onClick={() => setSelectedUser(user)}
                                        className="cursor-pointer group"
                                    >
                                        <td>
                                            <div className="font-medium text-text-primary">{user.fullName}</div>
                                            <div className="text-xs text-text-tertiary">{user.email}</div>
                                        </td>
                                        <td className="text-text-secondary text-sm">{user.client?.name || '—'}</td>
                                        <td>
                                            <span className="flex items-center gap-1.5 text-xs text-text-secondary bg-bg-tertiary px-2 py-0.5 rounded w-fit border border-border-subtle">
                                                <Shield className="w-3 h-3 text-brand-primary" />{getRoles(user)}
                                            </span>
                                        </td>
                                        <td>
                                            <Badge variant={user.isActive ? 'success' : 'default'}>
                                                {user.isActive ? 'Active' : 'Inactive'}
                                            </Badge>
                                        </td>
                                        <td>
                                            <button 
                                                className="p-1.5 text-text-tertiary hover:text-text-primary rounded-[var(--radius-sm)] transition-colors opacity-0 group-hover:opacity-100 focus:opacity-100"
                                                onClick={(e) => { e.stopPropagation(); setSelectedUser(user); }}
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
                )}
            </div>
        </div>
    );
}
