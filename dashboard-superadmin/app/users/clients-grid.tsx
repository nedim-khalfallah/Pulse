'use client';

import { Building, MoreVertical, Edit, Eye, Power, Users, Shield, Calendar, AlertCircle } from 'lucide-react';
import { useState } from 'react';

interface ClientsGridProps {
    clients: any[];
    loading: boolean;
    onEdit: (client: any) => void;
    onView: (client: any) => void;
    onToggleStatus: (client: any) => void;
}

export default function ClientsGrid({ clients, loading, onEdit, onView, onToggleStatus }: ClientsGridProps) {
    if (loading) {
        return <div className="p-8 text-center text-text-tertiary animate-pulse">Loading organizations...</div>;
    }

    return (
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6">
            {clients.map((client) => (
                <div
                    key={client.id}
                    onClick={() => onView(client)}
                    className={`group bg-bg-secondary rounded-xl border transition-all duration-300 hover:shadow-xl hover:-translate-y-1 cursor-pointer ${!client.isActive ? 'border-status-critical/30 opacity-75 grayscale-[0.5] hover:grayscale-0' : 'border-border-medium hover:border-primary/50'
                        }`}
                >
                    <div className="p-5 space-y-4">
                        {/* Header */}
                        <div className="flex justify-between items-start">
                            <div className="flex items-center gap-3">
                                <div className="w-12 h-12 rounded-xl bg-bg-elevated border border-border-medium flex items-center justify-center text-primary shadow-inner">
                                    {client.logoUrl ? (
                                        <img src={client.logoUrl} alt={client.name} className="w-8 h-8 object-contain" />
                                    ) : (
                                        <Building className="w-6 h-6" />
                                    )}
                                </div>
                                <div>
                                    <h3 className="font-bold text-text-primary text-lg leading-tight">{client.name}</h3>
                                    <div className="text-xs text-text-tertiary font-mono mt-0.5 opacity-75">{client.slug}</div>
                                </div>
                            </div>

                            <div className="flex gap-1 opacity-0 group-hover:opacity-100 transition-opacity" onClick={(e) => e.stopPropagation()}>
                                <button
                                    onClick={() => onView(client)}
                                    className="p-2 hover:bg-bg-elevated rounded-lg text-text-secondary hover:text-text-primary transition-colors"
                                    title="View Details"
                                >
                                    <Eye className="w-4 h-4" />
                                </button>
                                <button
                                    onClick={() => onEdit(client)}
                                    className="p-2 hover:bg-bg-elevated rounded-lg text-text-secondary hover:text-primary transition-colors"
                                    title="Edit Organization"
                                >
                                    <Edit className="w-4 h-4" />
                                </button>
                            </div>
                        </div>

                        {/* Stats */}
                        <div className="grid grid-cols-2 gap-3 py-3 border-t border-b border-border-subtle/50">
                            <div className="flex items-center gap-2 text-sm text-text-secondary">
                                <Users className="w-4 h-4 text-text-tertiary" />
                                <span><span className="font-semibold text-text-primary">{client.users?.length || 0}</span> / {client.maxUsers} Users</span>
                            </div>
                            <div className="flex items-center gap-2 text-sm text-text-secondary">
                                <Shield className="w-4 h-4 text-text-tertiary" />
                                <span><span className="font-semibold text-text-primary">{client.sensors?.filter((s: any) => s.status !== 'decommissioned').length || 0}</span> / {client.maxSensors} Sensors</span>
                            </div>
                        </div>

                        {/* Footer / Status */}
                        <div className="flex justify-between items-center pt-1">
                            <div>
                                <div className="flex items-center gap-2 mb-1">
                                    <span className={`w-2 h-2 rounded-full ${client.subscriptionStatus === 'active' ? 'bg-status-success' : 'bg-status-warning'}`}></span>
                                    <span className="text-xs font-semibold text-text-primary capitalize">{client.subscriptionPlan}</span>
                                </div>
                                <div className="text-[10px] text-text-tertiary flex items-center gap-1">
                                    <Calendar className="w-3 h-3" />
                                    {client.expiresAt ? new Date(client.expiresAt).toLocaleDateString() : 'No expiry'}
                                </div>
                            </div>

                            <button
                                onClick={(e) => { e.stopPropagation(); onToggleStatus(client); }}
                                className={`flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-bold transition-colors ${client.isActive
                                    ? 'bg-status-success/10 text-status-success hover:bg-status-critical/10 hover:text-status-critical'
                                    : 'bg-status-critical/10 text-status-critical hover:bg-status-success/10 hover:text-status-success'
                                    }`}
                            >
                                <Power className="w-3 h-3" />
                                {client.isActive ? 'Active' : 'Disabled'}
                            </button>
                        </div>
                    </div>
                </div>
            ))}

            {/* Add New Card */}
            {/* Can be added as the last item or separate button in page header */}
        </div>
    );
}
