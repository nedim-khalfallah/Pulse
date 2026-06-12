'use client';

import { useState, useEffect, useCallback } from 'react';
import {
    Users, Plus, Search, RefreshCw, CheckCircle, XCircle, Key, 
    AlertCircle, Shield, ChevronRight, Settings, ShieldAlert, Lock, Building, Activity,
    Power, Trash2, Mail, ShieldCheck
} from 'lucide-react';
import { motion, AnimatePresence } from 'framer-motion';
import { usersService, clientsService } from '@/lib/api-services';

export interface User {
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
        danger: 'bg-status-critical/10 text-status-critical border-status-critical/20',
        warning: 'bg-status-warning/10 text-status-warning border-status-warning/20',
    };
    return (
        <span className={`px-2 py-0.5 rounded text-[10px] font-bold border flex items-center gap-1 w-fit uppercase tracking-wider ${variants[variant]}`}>
            {children}
        </span>
    );
}

// ─── System Roles Definition ──────────────────────────────────────────────────

const SYSTEM_ROLES = [
    { id: '1', name: 'super_admin', label: 'Super Admin' },
    { id: '2', name: 'admin', label: 'Administrator' },
    { id: '3', name: 'analyst', label: 'Security Analyst' },
    { id: '4', name: 'viewer', label: 'Read-only Viewer' }
];

// ─── User Modal (Redesigned Compact Modal) ────────────────────────────────────

function UserModal({ user, clients, onClose, onRefresh }: { user: User | {id: 'new'} | null, clients: Client[], onClose: () => void, onRefresh: () => Promise<void> }) {
    const isNew = !user || user.id === 'new';
    const [activeTab, setActiveTab] = useState<'general' | 'credentials' | 'danger'>('general');
    
    // Form fields
    const [form, setForm] = useState({ email: '', fullName: '', clientId: '', password: '', roleId: '2' });
    const [mustChangePassword, setMustChangePassword] = useState(true);
    const [loadingDetails, setLoadingDetails] = useState(false);
    const [saving, setSaving] = useState(false);
    const [error, setError] = useState('');
    const [actionLoading, setActionLoading] = useState('');

    // Password reset
    const [newPassword, setNewPassword] = useState('');
    const [resetMustChange, setResetMustChange] = useState(true);
    const [passwordSaved, setPasswordSaved] = useState(false);

    useEffect(() => {
        if (user && user.id !== 'new') {
            const fetchDetails = async () => {
                setLoadingDetails(true);
                setError('');
                try {
                    const detailedUser = await usersService.getOne((user as User).id);
                    setForm({
                        email: detailedUser.email || '',
                        fullName: detailedUser.fullName || '',
                        clientId: detailedUser.client?.id || '',
                        password: '',
                        roleId: detailedUser.roles?.[0]?.id || '2'
                    });
                    setMustChangePassword(detailedUser.mustChangePassword || false);
                } catch (err: any) {
                    setError('Failed to load full operator details.');
                } finally {
                    setLoadingDetails(false);
                }
            };
            fetchDetails();
            setNewPassword('');
            setResetMustChange(true);
            setPasswordSaved(false);
            setActiveTab('general');
        } else {
            setForm({ email: '', fullName: '', clientId: '', password: '', roleId: '2' });
            setMustChangePassword(true);
            setNewPassword('');
            setResetMustChange(true);
            setPasswordSaved(false);
            setActiveTab('general');
            setError('');
        }
    }, [user]);

    if (!user) return null;

    const set = (field: string, value: string) => setForm(prev => ({ ...prev, [field]: value }));

    const handleSave = async (e: React.FormEvent) => {
        e.preventDefault();
        setSaving(true); setError('');
        try {
            const payload = {
                ...form,
                mustChangePassword
            };
            if (isNew) {
                if (!payload.password.trim()) throw new Error('Temporary password is required for new accounts.');
                await usersService.create(payload);
            } else {
                const { password, ...updatePayload } = payload;
                await usersService.update((user as User).id, updatePayload);
            }
            await onRefresh();
            onClose();
        } catch (err: any) {
            setError(err?.response?.data?.message || err.message || 'Failed to save access profile.');
        } finally {
            setSaving(false);
        }
    };

    const handleResetPassword = async (e: React.FormEvent) => {
        e.preventDefault();
        if (newPassword.length < 6) { setError('Password must be at least 6 characters.'); return; }
        setActionLoading('password'); setError(''); setPasswordSaved(false);
        try {
            await usersService.resetPassword((user as User).id, newPassword, resetMustChange);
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
            const u = user as User;
            u.isActive ? await usersService.deactivate(u.id) : await usersService.activate(u.id);
            await onRefresh();
            onClose();
        } catch (err: any) {
            setError('Failed to change workspace access status.');
            setActionLoading('');
        }
    };

    const handleDelete = async () => {
        const u = user as User;
        if (!confirm(`Are you sure you want to permanently delete the account for ${u.fullName}?`)) return;
        setActionLoading('delete');
        try {
            await usersService.delete(u.id);
            await onRefresh();
            onClose();
        } catch (err: any) {
            setError('Failed to delete operator record.');
            setActionLoading('');
        }
    };

    const tabs = [
        { id: 'general', label: 'Access Config', icon: Settings },
        ...(!isNew ? [
            { id: 'credentials', label: 'Credentials', icon: Lock },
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
                className="relative w-full max-w-[480px] bg-bg-secondary border border-border-primary/50 rounded-2xl z-50 flex flex-col shadow-2xl overflow-hidden max-h-[80vh]"
            >
                {/* Header */}
                <div className="px-5 py-4 border-b border-border-primary/30 bg-bg-primary flex items-center justify-between shrink-0">
                    <div>
                        <h2 className="text-base font-bold text-brand-teal uppercase tracking-wider font-data">
                            {isNew ? 'Register Access Profile' : 'Configure Operator Access'}
                        </h2>
                        {!isNew && (
                            <p className="text-[10px] text-text-tertiary mt-0.5 truncate max-w-[340px]">
                                {(user as User).fullName} ({(user as User).email})
                            </p>
                        )}
                    </div>
                    <button onClick={onClose} className="p-1.5 hover:bg-bg-hover text-text-tertiary hover:text-text-primary rounded-lg transition-colors cursor-pointer text-xs">✕</button>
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
                                            layoutId="activeUserModalTab"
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
                            <AlertCircle className="w-3.5 h-3.5 shrink-0" />
                            <span>{error}</span>
                        </div>
                    )}

                    {loadingDetails ? (
                        <div className="py-12 flex flex-col items-center justify-center text-text-tertiary text-xs">
                            <RefreshCw className="w-5 h-5 animate-spin mb-2 text-brand-sage" />
                            <span>Loading operator configuration...</span>
                        </div>
                    ) : (
                        <form id="user-form" onSubmit={handleSave} className="space-y-4">
                            {/* GENERAL CONFIG */}
                            {activeTab === 'general' && (
                                <div className="space-y-4 animate-fade-in">
                                    {clients.length > 0 && (
                                        <div className="space-y-1">
                                            <label className="block text-[10px] font-bold text-text-tertiary uppercase tracking-wider">Client Organization *</label>
                                            <select 
                                                value={form.clientId} 
                                                onChange={e => set('clientId', e.target.value)} 
                                                className="w-full text-xs cursor-pointer font-medium"
                                                required
                                            >
                                                <option value="">Select client organization…</option>
                                                {clients.map(c => (
                                                    <option key={c.id} value={c.id}>{c.name}</option>
                                                ))}
                                            </select>
                                        </div>
                                    )}
                                    <div className="space-y-1">
                                        <label className="block text-[10px] font-bold text-text-tertiary uppercase tracking-wider">Full Name *</label>
                                        <input value={form.fullName} onChange={e => set('fullName', e.target.value)} placeholder="Jane Doe" className="w-full text-xs" required />
                                    </div>
                                    <div className="space-y-1">
                                        <label className="block text-[10px] font-bold text-text-tertiary uppercase tracking-wider">Email Address *</label>
                                        <input type="email" value={form.email} onChange={e => set('email', e.target.value)} placeholder="jane@acme.com" className="w-full text-xs" required />
                                    </div>
                                    <div className="space-y-1">
                                        <label className="block text-[10px] font-bold text-text-tertiary uppercase tracking-wider">Access Role *</label>
                                        <select 
                                            value={form.roleId} 
                                            onChange={e => set('roleId', e.target.value)} 
                                            className="w-full text-xs cursor-pointer font-medium"
                                            required
                                        >
                                            <option value="">Select access role…</option>
                                            {SYSTEM_ROLES.map(r => (
                                                <option key={r.id} value={r.id}>{r.label}</option>
                                            ))}
                                        </select>
                                    </div>
                                    {isNew && (
                                        <div className="space-y-1">
                                            <label className="block text-[10px] font-bold text-text-tertiary uppercase tracking-wider">Temporary Password *</label>
                                            <input type="password" value={form.password} onChange={e => set('password', e.target.value)} placeholder="••••••••" className="w-full text-xs" required />
                                        </div>
                                    )}
                                    
                                    <div className="flex items-center gap-2 pt-1.5 select-none">
                                        <input 
                                            type="checkbox" 
                                            id="mustChangePassword" 
                                            checked={mustChangePassword} 
                                            onChange={e => setMustChangePassword(e.target.checked)} 
                                            className="w-3.5 h-3.5 rounded border-border-primary/50 text-brand-teal focus:ring-brand-teal cursor-pointer"
                                        />
                                        <label htmlFor="mustChangePassword" className="text-[10px] font-bold text-text-secondary uppercase tracking-wider cursor-pointer">
                                            Force password change at next login
                                        </label>
                                    </div>
                                </div>
                            )}

                            {/* CREDENTIALS TAB */}
                            {activeTab === 'credentials' && !isNew && (
                                <div className="space-y-4 animate-fade-in">
                                    <div className="bg-bg-primary/45 border border-border-primary/30 p-4 rounded-xl space-y-3.5">
                                        <h4 className="font-bold text-text-primary text-[11px] uppercase tracking-wider flex items-center gap-1.5">
                                            <Key className="w-3.5 h-3.5 text-brand-sage" /> Temporary Password Reset
                                        </h4>
                                        <p className="text-[10px] text-text-secondary leading-relaxed">
                                            Generate or specify a new credentials passcode key for this operator. The user will be required to authenticate with this key.
                                        </p>
                                        <div className="space-y-3 pt-1">
                                            <input 
                                                type="password" 
                                                value={newPassword}
                                                onChange={e => setNewPassword(e.target.value)} 
                                                placeholder="Enter new temporary password" 
                                                className="w-full text-xs"
                                                minLength={6}
                                            />
                                            
                                            <div className="flex items-center gap-2 select-none py-0.5">
                                                <input 
                                                    type="checkbox" 
                                                    id="resetMustChange" 
                                                    checked={resetMustChange} 
                                                    onChange={e => setResetMustChange(e.target.checked)} 
                                                    className="w-3.5 h-3.5 rounded border-border-primary/50 text-brand-teal focus:ring-brand-teal cursor-pointer"
                                                />
                                                <label htmlFor="resetMustChange" className="text-[10px] font-bold text-text-secondary uppercase tracking-wider cursor-pointer">
                                                    Force password change at next login
                                                </label>
                                            </div>

                                            <button 
                                                type="button" 
                                                onClick={handleResetPassword}
                                                disabled={actionLoading === 'password'}
                                                className="btn btn-secondary w-full justify-center text-[10px] h-8 py-1 uppercase tracking-wider cursor-pointer"
                                            >
                                                {actionLoading === 'password' ? 'Updating...' : 'Assign Password'}
                                            </button>
                                            {passwordSaved && (
                                                <p className="text-[10px] text-status-success font-semibold flex items-center gap-1 mt-1">
                                                    <CheckCircle className="w-3 h-3" /> Password Reset Successful!
                                                </p>
                                            )}
                                        </div>
                                    </div>
                                </div>
                            )}

                            {/* DANGER ZONE TAB */}
                            {activeTab === 'danger' && !isNew && (
                                <div className="space-y-4 animate-fade-in">
                                    <div className="border border-status-critical/30 bg-status-critical/5 rounded-xl p-3 text-[10px] text-text-secondary leading-relaxed">
                                        <div className="flex items-center gap-1.5 mb-1.5 font-bold text-status-critical uppercase tracking-wider">
                                            <ShieldAlert className="w-3.5 h-3.5" />
                                            <span>Operator Protection Warning</span>
                                        </div>
                                        Suspending access blocks the client operator's active session and cancels API keys. Deleting will permanently remove their settings and access histories across all organizations.
                                    </div>
                                    <div className="flex flex-col gap-2 pt-1">
                                        <button 
                                            type="button"
                                            onClick={handleToggleStatus}
                                            disabled={actionLoading !== ''}
                                            className={`w-full py-2 rounded-lg border font-bold transition-all text-center flex items-center justify-center gap-2 cursor-pointer ${
                                                (user as User).isActive 
                                                    ? 'border-status-warning text-status-warning hover:bg-status-warning/10' 
                                                    : 'border-status-success text-status-success hover:bg-status-success/10'
                                            }`}
                                        >
                                            <Power className="w-3.5 h-3.5" />
                                            {actionLoading === 'toggle' ? 'Saving Status...' : ((user as User).isActive ? 'Block Operator Profile' : 'Unblock Operator Profile')}
                                        </button>
                                        <button 
                                            type="button"
                                            onClick={handleDelete}
                                            disabled={actionLoading !== ''}
                                            className="w-full py-2 rounded-lg border border-status-critical text-status-critical hover:bg-status-critical/10 font-bold transition-all text-center flex items-center justify-center gap-2 cursor-pointer"
                                        >
                                            <Trash2 className="w-3.5 h-3.5" />
                                            {actionLoading === 'delete' ? 'Removing Row...' : 'Permanently Delete User'}
                                        </button>
                                    </div>
                                </div>
                            )}
                        </form>
                    )}
                </div>

                {/* Footer */}
                <div className="px-5 py-4 border-t border-border-primary/30 bg-bg-primary flex items-center justify-end gap-2 shrink-0">
                    <button type="button" onClick={onClose} className="px-4 py-2 border border-border-primary/50 text-text-secondary hover:text-text-primary bg-bg-secondary hover:bg-bg-tertiary transition-colors rounded-full font-bold cursor-pointer">
                        Cancel
                    </button>
                    {activeTab === 'general' && (
                        <button 
                            type="submit" 
                            form="user-form"
                            disabled={saving || loadingDetails}
                            className="px-5 py-2 bg-brand-teal text-white border border-brand-teal hover:bg-brand-teal/90 shadow-sm rounded-full font-bold transition-colors cursor-pointer flex items-center justify-center gap-1.5"
                        >
                            {saving ? (
                                <>
                                    <RefreshCw className="w-3.5 h-3.5 animate-spin" /> Saving Profile...
                                </>
                            ) : (
                                <>
                                    <ShieldCheck className="w-3.5 h-3.5" /> Save Profile
                                </>
                            )}
                        </button>
                    )}
                </div>
            </motion.div>
        </div>
    );
}

// ─── Main Operators Page ──────────────────────────────────────────────────────

export default function UsersPage() {
    const [users, setUsers] = useState<User[]>([]);
    const [clients, setClients] = useState<Client[]>([]);
    const [loading, setLoading] = useState(true);
    const [error, setError] = useState('');
    
    // Filters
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
        } catch { 
            setError('Failed to fetch platform operators details.'); 
        } finally { 
            setLoading(false); 
        }
    }, [search, filterClient, filterStatus]);

    useEffect(() => { load(); }, [load]);

    const total = users.length;
    const active = users.filter(u => u.isActive).length;
    const blocked = total - active;

    const getRoles = (user: User) => {
        if (!user.userRoles || user.userRoles.length === 0) return 'Operator';
        return user.userRoles.map(ur => {
            const name = ur.role?.name;
            if (name === 'super_admin') return 'Super Admin';
            if (name === 'admin') return 'Administrator';
            if (name === 'analyst') return 'Analyst';
            if (name === 'viewer') return 'Viewer';
            return name || 'Operator';
        }).join(', ');
    };

    const getInitials = (name: string) => {
        if (!name) return 'OP';
        const parts = name.split(' ');
        if (parts.length >= 2) return (parts[0][0] + parts[1][0]).toUpperCase();
        return name.slice(0, 2).toUpperCase();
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
        show: { y: 0, opacity: 1, transition: { type: "spring", stiffness: 140, damping: 18 } }
    };

    return (
        <motion.div 
            variants={containerVariants}
            initial="hidden"
            animate="show"
            className="space-y-6 pb-16"
        >
            <AnimatePresence>
                {selectedUser && (
                    <UserModal 
                        user={selectedUser} 
                        clients={clients}
                        onClose={() => setSelectedUser(null)} 
                        onRefresh={load} 
                    />
                )}
            </AnimatePresence>

            {/* Title & Metadata Stats Ticker */}
            <motion.div variants={itemVariants} className="flex flex-col gap-2.5">
                <div>
                    <h1 className="text-3xl font-display font-medium tracking-tight text-brand-teal">
                        User Access Control
                    </h1>
                    <p className="text-xs text-text-tertiary mt-0.5">
                        Manage account profiles, workspace bindings, access keys, and permission credentials.
                    </p>
                </div>

                {/* Inline Stats Ticker Bar */}
                <div className="flex flex-wrap items-center gap-x-4 gap-y-1.5 text-xs text-text-secondary font-medium pt-1 border-t border-border-primary/20">
                    <span className="flex items-center gap-1.5">
                        <Users className="w-3.5 h-3.5 text-brand-teal" />
                        Operators: <strong className="text-text-primary">{total}</strong> 
                        <span className="text-text-tertiary font-normal">({active} active · {blocked} blocked)</span>
                    </span>
                    <span className="text-text-tertiary font-normal select-none">•</span>
                    <span className="flex items-center gap-1.5">
                        <Building className="w-3.5 h-3.5 text-brand-sage" />
                        Organizations: <strong className="text-text-primary">{clients.length}</strong>
                    </span>
                    <span className="text-text-tertiary font-normal select-none">•</span>
                    <span className="flex items-center gap-1.5">
                        <Activity className="w-3.5 h-3.5 text-brand-teal" />
                        Session Posture: <strong className="text-status-success font-bold uppercase">Secure</strong>
                    </span>
                </div>
            </motion.div>

            {/* Compacted Non-Stacking Filters toolbar */}
            <motion.div variants={itemVariants} className="flex flex-row items-center gap-3 justify-between bg-bg-secondary/40 border border-border-primary/40 rounded-xl p-2 shadow-sm backdrop-blur-md overflow-x-auto scrollbar-none">
                {/* Search */}
                <div className="relative flex-1 min-w-[180px] max-w-xs">
                    <Search className="absolute left-2.5 top-1/2 -translate-y-1/2 w-3.5 h-3.5 text-text-tertiary" />
                    <input
                        value={search} 
                        onChange={e => setSearch(e.target.value)}
                        placeholder="Search operator..."
                        className="w-full bg-bg-primary/50 text-text-primary border border-border-primary/30 rounded-lg pl-8 pr-2.5 py-1 text-xs outline-none focus:border-brand-sage focus:bg-bg-primary transition-all placeholder-text-tertiary"
                    />
                </div>

                {/* Dropdowns & Action Button inline */}
                <div className="flex flex-row items-center gap-2 shrink-0">
                    <select 
                        value={filterClient} 
                        onChange={e => setFilterClient(e.target.value)}
                        className="bg-bg-primary/50 text-text-primary border border-border-primary/30 rounded-lg px-2 py-1 text-xs font-semibold cursor-pointer focus:border-brand-sage transition-colors h-7 font-sans"
                    >
                        <option value="">All Organizations</option>
                        {clients.map(c => <option key={c.id} value={c.id}>{c.name}</option>)}
                    </select>

                    <select 
                        value={filterStatus} 
                        onChange={e => setFilterStatus(e.target.value)}
                        className="bg-bg-primary/50 text-text-primary border border-border-primary/30 rounded-lg px-2 py-1 text-xs font-semibold cursor-pointer focus:border-brand-sage transition-colors h-7 font-sans"
                    >
                        <option value="">All Statuses</option>
                        <option value="true">Active</option>
                        <option value="false">Blocked</option>
                    </select>

                    <button 
                        onClick={load} 
                        className="p-1.5 rounded-lg border border-border-primary/30 hover:bg-bg-hover hover:text-brand-teal text-text-secondary transition-colors cursor-pointer"
                        title="Refresh Operators List"
                    >
                        <RefreshCw className="w-3.5 h-3.5" />
                    </button>

                    <button 
                        onClick={() => setSelectedUser({id: 'new'})} 
                        className="btn btn-sm btn-primary flex items-center gap-1.5 text-xs h-7 px-3 cursor-pointer shadow-sm"
                    >
                        <Plus className="w-3.5 h-3.5" /> Register User
                    </button>
                </div>
            </motion.div>

            {/* Error alerts */}
            {error && (
                <motion.div variants={itemVariants} className="border border-status-critical/30 bg-status-critical-bg rounded-lg p-3 text-text-secondary text-xs flex items-center gap-2">
                    <AlertCircle className="w-3.5 h-3.5 shrink-0 text-status-critical" />
                    <span>{error}</span>
                    <button onClick={() => setError('')} className="ml-auto cursor-pointer text-text-tertiary hover:text-text-primary">✕</button>
                </motion.div>
            )}

            {/* High Density Operators Table */}
            <motion.div variants={itemVariants} className="card overflow-hidden border border-border-primary/45 shadow-sm">
                {loading ? (
                    <div className="p-16 flex items-center justify-center text-text-tertiary text-xs">
                        <RefreshCw className="w-4 h-4 animate-spin mr-3 text-brand-sage" /> Loading security operators profiles registry...
                    </div>
                ) : users.length === 0 ? (
                    <div className="p-16 flex flex-col items-center justify-center text-center">
                        <Users className="w-10 h-10 mb-3.5 opacity-25 text-brand-sage" />
                        <h4 className="text-sm font-bold text-text-secondary">No operator profiles found</h4>
                        <p className="text-xs text-text-tertiary mt-0.5">Verify search string, select filters, or register a new administrator.</p>
                    </div>
                ) : (
                    <div className="overflow-x-auto">
                        <table className="w-full border-collapse text-left">
                            <thead>
                                <tr className="bg-brand-teal text-white border-b border-border-primary/30">
                                    <th className="pl-6 py-3.5 text-xs font-bold uppercase tracking-wider text-white">Operator Profile</th>
                                    <th className="py-3.5 text-xs font-bold uppercase tracking-wider text-white">Linked Organization</th>
                                    <th className="py-3.5 text-xs font-bold uppercase tracking-wider text-white">Access Roles</th>
                                    <th className="py-3.5 text-xs font-bold uppercase tracking-wider text-white">Status</th>
                                    <th className="pr-6 py-3.5 text-right text-xs font-bold uppercase tracking-wider text-white">Actions</th>
                                </tr>
                            </thead>
                            <tbody className="divide-y divide-border-primary/20 text-xs bg-bg-secondary">
                                {users.map(user => {
                                    return (
                                        <tr 
                                            key={user.id}
                                            onClick={() => setSelectedUser(user)}
                                            className="hover:bg-bg-tertiary/50 transition-all cursor-pointer group"
                                        >
                                            {/* Operator avatar & Name/Email */}
                                            <td className="pl-6 py-4">
                                                <div className="flex items-center gap-3">
                                                    {/* Status indicator pulse dot */}
                                                    <span className="relative flex h-2 w-2 shrink-0">
                                                        {user.isActive ? (
                                                            <>
                                                                <span className="animate-ping absolute inline-flex h-full w-full rounded-full bg-status-healthy opacity-75"></span>
                                                                <span className="relative inline-flex rounded-full h-2 w-2 bg-status-healthy"></span>
                                                            </>
                                                        ) : (
                                                            <span className="relative inline-flex rounded-full h-2 w-2 bg-status-critical"></span>
                                                        )}
                                                    </span>

                                                    {/* Avatar block */}
                                                    <div className="w-8 h-8 rounded-full flex items-center justify-center text-[10px] font-bold shadow-inner shrink-0" style={{ background: 'linear-gradient(135deg, #124170, #215B63)', color: '#FFFFFF' }}>
                                                        {getInitials(user.fullName)}
                                                    </div>

                                                    <div>
                                                        <span className="font-bold text-text-primary text-sm group-hover:text-brand-teal transition-colors">{user.fullName}</span>
                                                        <span className="text-[10px] text-text-tertiary font-mono block mt-0.5">{user.email}</span>
                                                    </div>
                                                </div>
                                            </td>

                                            {/* Client tenant info */}
                                            <td className="py-4 font-sans text-xs">
                                                {user.client?.name ? (
                                                    <span className="font-semibold text-text-primary">{user.client.name}</span>
                                                ) : (
                                                    <span className="text-text-tertiary italic">VetraGuard Operations</span>
                                                )}
                                            </td>

                                            {/* Access Role */}
                                            <td className="py-4">
                                                <span className="flex items-center gap-1.5 px-2 py-0.5 text-[9px] font-bold text-brand-sage bg-brand-sage/5 border border-brand-sage/20 rounded uppercase tracking-wider w-fit leading-none">
                                                    <Shield className="w-3 h-3 text-brand-sage" />
                                                    {getRoles(user)}
                                                </span>
                                            </td>

                                            {/* Status Badge */}
                                            <td className="py-4">
                                                <Badge variant={user.isActive ? 'success' : 'danger'}>
                                                    {user.isActive ? 'Active' : 'Suspended'}
                                                </Badge>
                                            </td>

                                            {/* Actions */}
                                            <td className="pr-6 py-4 text-right" onClick={e => e.stopPropagation()}>
                                                <div className="flex items-center justify-end gap-1">
                                                    <button
                                                        onClick={() => setSelectedUser(user)}
                                                        className="p-1 text-text-secondary hover:text-brand-teal hover:bg-brand-teal/5 rounded-lg transition-colors cursor-pointer"
                                                        title="Configure User Settings"
                                                    >
                                                        <Settings className="w-4 h-4" />
                                                    </button>
                                                    <button
                                                        onClick={async () => {
                                                            try {
                                                                user.isActive ? await usersService.deactivate(user.id) : await usersService.activate(user.id);
                                                                await load();
                                                            } catch {
                                                                setError('Failed to toggle active status.');
                                                            }
                                                        }}
                                                        className={`p-1 rounded-lg transition-colors cursor-pointer ${
                                                            user.isActive ? 'text-status-success hover:bg-emerald-500/10' : 'text-text-tertiary hover:bg-slate-500/10'
                                                        }`}
                                                        title={user.isActive ? "Block Access Session" : "Restore Access Session"}
                                                    >
                                                        <Power className="w-4 h-4" />
                                                    </button>
                                                    <button
                                                        onClick={async () => {
                                                            if (!confirm(`Are you sure you want to permanently delete the profile for ${user.fullName}?`)) return;
                                                            try {
                                                                await usersService.delete(user.id);
                                                                await load();
                                                            } catch {
                                                                setError('Failed to delete operator profile.');
                                                            }
                                                        }}
                                                        className="p-1 text-text-tertiary hover:text-status-critical hover:bg-red-500/10 rounded-lg transition-colors cursor-pointer"
                                                        title="Permanently Delete Operator"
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
            </motion.div>
        </motion.div>
    );
}
