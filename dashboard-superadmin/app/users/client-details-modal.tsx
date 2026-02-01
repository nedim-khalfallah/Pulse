'use client';

import { useState } from 'react';
import { X, Building, Mail, Phone, Calendar, Shield, Users, CreditCard, Activity, CheckCircle, AlertCircle, LayoutDashboard } from 'lucide-react';

interface ClientDetailsModalProps {
    isOpen: boolean;
    onClose: () => void;
    client: any;
}

export default function ClientDetailsModal({ isOpen, onClose, client }: ClientDetailsModalProps) {
    const [activeTab, setActiveTab] = useState<'overview' | 'users'>('overview');

    if (!isOpen || !client) return null;

    // Reset tab when opening different client? 
    // Effect/key handling is usually better but for now simple state is fine.

    return (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 backdrop-blur-sm animate-fade-in p-4">
            <div className="bg-bg-secondary w-full max-w-4xl rounded-2xl border border-border-medium shadow-2xl overflow-hidden flex flex-col max-h-[90vh]" onClick={e => e.stopPropagation()}>
                {/* Header */}
                <div className="bg-bg-tertiary p-6 border-b border-border-medium flex justify-between items-start shrink-0">
                    <div className="flex items-center gap-5">
                        <div className="w-16 h-16 bg-bg-elevated rounded-2xl flex items-center justify-center border border-border-medium shadow-sm">
                            {client.logoUrl ? (
                                <img src={client.logoUrl} alt={client.name} className="w-10 h-10 object-contain" />
                            ) : (
                                <Building className="w-8 h-8 text-primary" />
                            )}
                        </div>
                        <div>
                            <h2 className="text-3xl font-bold text-text-primary">{client.name}</h2>
                            <div className="flex items-center gap-3 text-sm text-text-tertiary mt-1">
                                <span className="font-mono bg-bg-elevated px-2 py-0.5 rounded text-xs border border-border-subtle">{client.slug}</span>
                                <span className="w-1 h-1 rounded-full bg-text-tertiary/30"></span>
                                <span className="flex items-center gap-1.5">
                                    <span className={`w-2 h-2 rounded-full ${client.isActive ? 'bg-status-success' : 'bg-status-critical'}`}></span>
                                    {client.isActive ? 'Active Organization' : 'Inactive Organization'}
                                </span>
                            </div>
                        </div>
                    </div>
                    <button
                        onClick={onClose}
                        className="p-2 hover:bg-bg-elevated rounded-full transition-colors text-text-secondary"
                    >
                        <X className="w-6 h-6" />
                    </button>
                </div>

                {/* Tabs */}
                <div className="border-b border-border-medium px-6 bg-bg-tertiary/50 shrink-0">
                    <div className="flex gap-6">
                        <button
                            onClick={() => setActiveTab('overview')}
                            className={`flex items-center gap-2 py-3 border-b-2 text-sm font-medium transition-colors ${activeTab === 'overview' ? 'border-primary text-primary' : 'border-transparent text-text-tertiary hover:text-text-primary'
                                }`}
                        >
                            <LayoutDashboard className="w-4 h-4" />
                            Overview
                        </button>
                        <button
                            onClick={() => setActiveTab('users')}
                            className={`flex items-center gap-2 py-3 border-b-2 text-sm font-medium transition-colors ${activeTab === 'users' ? 'border-primary text-primary' : 'border-transparent text-text-tertiary hover:text-text-primary'
                                }`}
                        >
                            <Users className="w-4 h-4" />
                            Users ({client.users?.length || 0})
                        </button>
                    </div>
                </div>

                {/* Body - Scrollable */}
                <div className="p-6 overflow-y-auto min-h-0 flex-1">
                    {activeTab === 'overview' && (
                        <div className="grid grid-cols-1 md:grid-cols-3 gap-8">
                            {/* Left Col: Status & Plan */}
                            <div className="space-y-6">
                                <h3 className="text-xs font-bold text-text-tertiary uppercase tracking-wider mb-4">Subscription Plan</h3>

                                <div className="p-4 bg-bg-tertiary rounded-xl border border-border-medium">
                                    <div className="flex justify-between items-start mb-4">
                                        <div className="p-2 bg-primary/10 rounded-lg text-primary">
                                            <CreditCard className="w-5 h-5" />
                                        </div>
                                        <span className={`px-2 py-1 rounded text-xs font-bold capitalize ${client.subscriptionStatus === 'active' ? 'bg-status-success/10 text-status-success' : 'bg-status-warning/10 text-status-warning'}`}>
                                            {client.subscriptionStatus}
                                        </span>
                                    </div>
                                    <div className="text-lg font-bold text-text-primary capitalize mb-1">{client.subscriptionPlan} Plan</div>
                                    <div className="text-sm text-text-tertiary">
                                        Expires: <span className="text-text-primary font-medium">{client.expiresAt ? new Date(client.expiresAt).toLocaleDateString() : 'Never'}</span>
                                    </div>
                                </div>

                                <div className="grid grid-cols-2 gap-3">
                                    <div className="p-3 bg-bg-tertiary/50 rounded-lg border border-border-subtle text-center">
                                        <div className="text-2xl font-bold text-text-primary mb-1">{client.users?.length || 0}</div>
                                        <div className="text-xs text-text-tertiary">Active Users</div>
                                        <div className="text-[10px] text-text-tertiary mt-1">Max: {client.maxUsers}</div>
                                    </div>
                                    <div className="p-3 bg-bg-tertiary/50 rounded-lg border border-border-subtle text-center">
                                        <div className="text-2xl font-bold text-text-primary mb-1">0</div>
                                        <div className="text-xs text-text-tertiary">Sensors</div>
                                        <div className="text-[10px] text-text-tertiary mt-1">Max: {client.maxSensors}</div>
                                    </div>
                                </div>
                            </div>

                            {/* Middle Col: Contact Info */}
                            <div className="space-y-6 md:col-span-2">
                                <h3 className="text-xs font-bold text-text-tertiary uppercase tracking-wider mb-4">Organization Details</h3>

                                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                                    <div className="p-4 bg-bg-tertiary/30 rounded-xl border border-border-subtle flex items-start gap-4">
                                        <Mail className="w-5 h-5 text-text-tertiary mt-0.5" />
                                        <div>
                                            <div className="text-xs text-text-tertiary mb-1">Contact Email</div>
                                            <div className="font-medium text-text-primary break-all">{client.contactEmail || 'N/A'}</div>
                                        </div>
                                    </div>

                                    <div className="p-4 bg-bg-tertiary/30 rounded-xl border border-border-subtle flex items-start gap-4">
                                        <Phone className="w-5 h-5 text-text-tertiary mt-0.5" />
                                        <div>
                                            <div className="text-xs text-text-tertiary mb-1">Phone Number</div>
                                            <div className="font-medium text-text-primary">{client.contactPhone || 'N/A'}</div>
                                        </div>
                                    </div>

                                    <div className="p-4 bg-bg-tertiary/30 rounded-xl border border-border-subtle flex items-start gap-4">
                                        <Building className="w-5 h-5 text-text-tertiary mt-0.5" />
                                        <div>
                                            <div className="text-xs text-text-tertiary mb-1">Address</div>
                                            <div className="font-medium text-text-primary whitespace-pre-wrap">{client.address || 'N/A'}</div>
                                        </div>
                                    </div>

                                    <div className="p-4 bg-bg-tertiary/30 rounded-xl border border-border-subtle flex items-start gap-4">
                                        <Calendar className="w-5 h-5 text-text-tertiary mt-0.5" />
                                        <div>
                                            <div className="text-xs text-text-tertiary mb-1">Member Since</div>
                                            <div className="font-medium text-text-primary">{new Date(client.createdAt).toLocaleDateString()}</div>
                                        </div>
                                    </div>
                                </div>
                            </div>
                        </div>
                    )}

                    {activeTab === 'users' && (
                        <div>
                            {(!client.users || client.users.length === 0) ? (
                                <div className="text-center py-12 bg-bg-tertiary/30 rounded-xl border border-border-subtle border-dashed">
                                    <Users className="w-8 h-8 text-text-tertiary mx-auto mb-3 opacity-50" />
                                    <h3 className="text-text-secondary font-medium">No users found</h3>
                                    <p className="text-text-tertiary text-sm mt-1">This organization has no registered users yet.</p>
                                </div>
                            ) : (
                                <div className="overflow-hidden rounded-xl border border-border-medium">
                                    <table className="w-full text-left border-collapse">
                                        <thead className="bg-bg-tertiary border-b border-border-medium">
                                            <tr>
                                                <th className="py-3 px-4 text-xs font-semibold text-text-tertiary uppercase">Name</th>
                                                <th className="py-3 px-4 text-xs font-semibold text-text-tertiary uppercase">Email</th>
                                                <th className="py-3 px-4 text-xs font-semibold text-text-tertiary uppercase">Role</th>
                                                <th className="py-3 px-4 text-xs font-semibold text-text-tertiary uppercase text-right">Status</th>
                                            </tr>
                                        </thead>
                                        <tbody className="divide-y divide-border-subtle bg-bg-secondary">
                                            {client.users.map((user: any) => (
                                                <tr key={user.id} className="hover:bg-bg-tertiary/30">
                                                    <td className="py-3 px-4 font-medium text-text-primary">{user.fullName}</td>
                                                    <td className="py-3 px-4 text-text-secondary text-sm">{user.email}</td>
                                                    <td className="py-3 px-4 text-text-secondary text-sm">
                                                        <span className="px-2 py-0.5 bg-bg-elevated border border-border-subtle rounded text-xs">
                                                            User
                                                        </span>
                                                    </td>
                                                    <td className="py-3 px-4 text-right">
                                                        <span className={`inline-flex items-center gap-1.5 px-2 py-0.5 rounded-full text-xs font-medium border ${user.isActive
                                                                ? 'bg-status-success/10 text-status-success border-status-success/20'
                                                                : 'bg-status-critical/10 text-status-critical border-status-critical/20'
                                                            }`}>
                                                            {user.isActive ? 'Active' : 'Disabled'}
                                                        </span>
                                                    </td>
                                                </tr>
                                            ))}
                                        </tbody>
                                    </table>
                                </div>
                            )}
                        </div>
                    )}
                </div>

                {/* Footer */}
                <div className="bg-bg-tertiary p-4 flex justify-end gap-3 border-t border-border-medium shrink-0">
                    <button onClick={onClose} className="btn btn-secondary">
                        Close
                    </button>
                </div>
            </div>
        </div>
    );
}
