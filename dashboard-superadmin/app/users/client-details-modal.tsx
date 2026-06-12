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

    return (
        <div className="fixed inset-0 bg-black/60 backdrop-blur-sm flex items-center justify-center z-50 p-4">
            <div className="bg-bg-secondary border border-border-medium rounded-2xl shadow-2xl w-full max-w-6xl max-h-[90vh] flex flex-col">
                {/* Header */}
                <div className="p-6 border-b border-border-medium shrink-0">
                    <div className="flex items-start justify-between">
                        <div className="flex items-center gap-4">
                            <div className="w-16 h-16 rounded-xl bg-gradient-to-br from-bg-elevated to-bg-tertiary border border-border-medium flex items-center justify-center shadow-lg">
                                {client.logoUrl ? (
                                    <img src={client.logoUrl} alt={client.name} className="w-10 h-10 object-contain" />
                                ) : (
                                    <Building className="w-8 h-8 text-primary" />
                                )}
                            </div>
                            <div>
                                <h2 className="text-2xl font-bold text-text-primary">{client.name}</h2>
                                <p className="text-sm text-text-tertiary font-mono mt-1">{client.slug}</p>
                            </div>
                        </div>
                        <button
                            onClick={onClose}
                            className="p-2 hover:bg-bg-elevated rounded-lg transition-colors text-text-secondary hover:text-text-primary"
                        >
                            <X className="w-5 h-5" />
                        </button>
                    </div>

                    {/* Tabs */}
                    <div className="flex gap-6 mt-6">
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

                                {/* Plan Card */}
                                <div className="bg-bg-tertiary/50 border border-border-medium rounded-xl p-4">
                                    <div className="flex items-center gap-3 mb-3">
                                        <div className="p-2 bg-primary/10 rounded-lg">
                                            <CreditCard className="w-5 h-5 text-primary" />
                                        </div>
                                        <div>
                                            <div className="text-sm font-semibold text-text-tertiary">Current Plan</div>
                                            <div className="text-lg font-bold text-text-primary capitalize">{client.subscriptionPlan}</div>
                                        </div>
                                    </div>

                                    <div className="space-y-2">
                                        <div className="flex justify-between text-sm">
                                            <span className="text-text-tertiary">Status</span>
                                            <span className={`font-medium ${client.subscriptionstatus === 'active' ? 'text-status-success' : 'text-status-warning'}`}>
                                                {client.subscriptionStatus || 'active'}
                                            </span>
                                        </div>
                                        {client.expiresAt && (
                                            <div className="flex justify-between text-sm">
                                                <span className="text-text-tertiary">Expires</span>
                                                <span className="text-text-primary">{new Date(client.expiresAt).toLocaleDateString()}</span>
                                            </div>
                                        )}
                                    </div>
                                </div>

                                {/* Active Status */}
                                <div className="bg-bg-tertiary/50 border border-border-medium rounded-xl p-4">
                                    <div className="flex items-center gap-3 mb-3">
                                        <div className={`p-2 rounded-lg ${client.isActive ? 'bg-status-success/10' : 'bg-status-critical/10'}`}>
                                            <Activity className={`w-5 h-5 ${client.isActive ? 'text-status-success' : 'text-status-critical'}`} />
                                        </div>
                                        <div>
                                            <div className="text-sm font-semibold text-text-tertiary">Organization Status</div>
                                            <div className={`text-lg font-bold ${client.isActive ? 'text-status-success' : 'text-status-critical'}`}>
                                                {client.isActive ? 'Active' : 'Inactive'}
                                            </div>
                                        </div>
                                    </div>
                                </div>
                            </div>

                            {/* Middle Col: Usage Limits */}
                            <div className="space-y-6">
                                <h3 className="text-xs font-bold text-text-tertiary uppercase tracking-wider mb-4">Resource Limits</h3>

                                {/* Users */}
                                <div className="bg-bg-tertiary/50 border border-border-medium rounded-xl p-4">
                                    <div className="flex items-center gap-3 mb-3">
                                        <Users className="w-5 h-5 text-primary" />
                                        <span className="font-semibold text-text-primary">Users</span>
                                    </div>
                                    <div className="flex items-baseline gap-2">
                                        <span className="text-3xl font-bold text-text-primary">{client.users?.length || 0}</span>
                                        <span className="text-text-tertiary">/ {client.maxUsers}</span>
                                    </div>
                                    <div className="mt-2 bg-bg-elevated rounded-full h-2 overflow-hidden">
                                        <div
                                            className="h-full bg-primary transition-all"
                                            style={{ width: `${Math.min(((client.users?.length || 0) / client.maxUsers) * 100, 100)}%` }}
                                        />
                                    </div>
                                </div>

                                {/* Sensors */}
                                <div className="bg-bg-tertiary/50 border border-border-medium rounded-xl p-4">
                                    <div className="flex items-center gap-3 mb-3">
                                        <Shield className="w-5 h-5 text-primary" />
                                        <span className="font-semibold text-text-primary">Sensors</span>
                                    </div>
                                    <div className="flex items-baseline gap-2">
                                        <span className="text-3xl font-bold text-text-primary">{client.sensors?.filter((s: any) => s.status !== 'decommissioned').length || 0}</span>
                                        <span className="text-text-tertiary">/ {client.maxSensors}</span>
                                    </div>
                                    <div className="mt-2 bg-bg-elevated rounded-full h-2 overflow-hidden">
                                        <div
                                            className="h-full bg-primary transition-all"
                                            style={{ width: `${Math.min(((client.sensors?.filter((s: any) => s.status !== 'decommissioned').length || 0) / client.maxSensors) * 100, 100)}%` }}
                                        />
                                    </div>
                                </div>
                            </div>

                            {/* Right Col: Contact Info */}
                            <div className="space-y-6">
                                <h3 className="text-xs font-bold text-text-tertiary uppercase tracking-wider mb-4">Contact Information</h3>

                                <div className="space-y-4">
                                    {client.contactEmail && (
                                        <div className="flex items-start gap-3">
                                            <Mail className="w-5 h-5 text-text-tertiary mt-0.5" />
                                            <div>
                                                <div className="text-xs text-text-tertiary mb-1">Email</div>
                                                <div className="text-sm text-text-primary break-all">{client.contactEmail}</div>
                                            </div>
                                        </div>
                                    )}

                                    {client.createdAt && (
                                        <div className="flex items-start gap-3">
                                            <Calendar className="w-5 h-5 text-text-tertiary mt-0.5" />
                                            <div>
                                                <div className="text-xs text-text-tertiary mb-1">Created</div>
                                                <div className="text-sm text-text-primary">{new Date(client.createdAt).toLocaleDateString()}</div>
                                            </div>
                                        </div>
                                    )}
                                </div>

                                {/* Credentials Info */}
                                <div className="mt-6 p-4 bg-bg-tertiary/50 border border-border-medium rounded-xl">
                                    <div className="text-xs font-bold text-text-tertiary uppercase tracking-wider mb-3">Quick Actions</div>
                                    <div className="text-sm text-text-secondary space-y-2">
                                        <p>✓ Credentials: Use table actions to manage</p>
                                    </div>
                                </div>
                            </div>
                        </div>
                    )}

                    {activeTab === 'users' && (
                        <div>
                            {client.users && client.users.length > 0 ? (
                                <div className="space-y-3">
                                    {client.users.map((user: any, idx: number) => (
                                        <div key={idx} className="bg-bg-tertiary/50 border border-border-medium rounded-xl p-4 hover:border-primary/30 transition-colors">
                                            <div className="flex items-center justify-between">
                                                <div>
                                                    <div className="font-semibold text-text-primary">{user.fullName}</div>
                                                    <div className="text-sm text-text-tertiary mt-1">{user.email}</div>
                                                </div>
                                                <div className="flex items-center gap-2">
                                                    {user.isActive ? (
                                                        <span className="px-2 py-1 rounded text-xs font-semibold bg-status-success/10 text-status-success">Active</span>
                                                    ) : (
                                                        <span className="px-2 py-1 rounded text-xs font-semibold bg-status-critical/10 text-status-critical">Inactive</span>
                                                    )}
                                                </div>
                                            </div>
                                        </div>
                                    ))}
                                </div>
                            ) : (
                                <div className="text-center py-12">
                                    <Users className="w-12 h-12 text-text-tertiary mx-auto mb-4 opacity-50" />
                                    <div className="text-text-primary font-semibold mb-1">No Users Yet</div>
                                    <div className="text-sm text-text-tertiary">This organization has no users.</div>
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
