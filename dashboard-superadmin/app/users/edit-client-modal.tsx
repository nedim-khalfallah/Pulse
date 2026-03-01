'use client';

import { useState, useEffect } from 'react';
import { X, Building, Mail, Phone, Hash, Shield, Users, Activity } from 'lucide-react';

interface EditClientModalProps {
    isOpen: boolean;
    onClose: () => void;
    onSave: (id: string, data: any) => Promise<void>;
    client: any;
}

export default function EditClientModal({ isOpen, onClose, onSave, client }: EditClientModalProps) {
    const [formData, setFormData] = useState({
        name: '',
        slug: '',
        contactEmail: '',
        contactPhone: '',
        subscriptionPlan: 'basic',
        subscriptionStatus: 'active',
        maxUsers: 5,
        maxSensors: 10,
        isActive: true
    });
    const [loading, setLoading] = useState(false);
    const [error, setError] = useState('');

    useEffect(() => {
        if (client) {
            setFormData({
                name: client.name || '',
                slug: client.slug || '',
                contactEmail: client.contactEmail || '',
                contactPhone: client.contactPhone || '',
                subscriptionPlan: client.subscriptionPlan || 'basic',
                subscriptionStatus: client.subscriptionStatus || 'active',
                maxUsers: client.maxUsers || 5,
                maxSensors: client.maxSensors || 10,
                isActive: client.isActive ?? true
            });
        }
    }, [client]);

    if (!isOpen || !client) return null;

    const handleSubmit = async (e: React.FormEvent) => {
        e.preventDefault();
        setError('');
        setLoading(true);

        try {
            await onSave(client.id, formData);
            onClose();
        } catch (err: any) {
            console.error('Failed to update client:', err);
            setError(err.response?.data?.message || 'Failed to update client');
        } finally {
            setLoading(false);
        }
    };

    return (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 backdrop-blur-sm animate-fade-in">
            <div className="bg-bg-secondary w-full max-w-2xl rounded-2xl border border-border-medium shadow-2xl p-6 relative" onClick={e => e.stopPropagation()}>
                <button
                    onClick={onClose}
                    className="absolute top-4 right-4 p-2 hover:bg-bg-tertiary rounded-full transition-colors text-text-secondary"
                >
                    <X className="w-5 h-5" />
                </button>

                <div className="mb-6">
                    <h2 className="text-xl font-bold text-text-primary flex items-center gap-2">
                        <Building className="w-6 h-6 text-primary" />
                        Edit Organization: {client.name}
                    </h2>
                    <p className="text-sm text-text-tertiary mt-1">
                        Update client details and subscription limits.
                    </p>
                </div>

                <form onSubmit={handleSubmit} className="space-y-6">
                    {error && (
                        <div className="p-3 rounded-lg bg-status-critical/10 border border-status-critical/20 text-status-critical text-sm">
                            {error}
                        </div>
                    )}

                    <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
                        {/* Basic Info */}
                        <div className="space-y-4">
                            <h3 className="text-sm font-semibold text-text-secondary uppercase tracking-wider">Organization Details</h3>

                            <div className="space-y-2">
                                <label className="text-sm font-medium text-text-secondary">Client Name</label>
                                <input
                                    type="text"
                                    value={formData.name}
                                    onChange={e => setFormData({ ...formData, name: e.target.value })}
                                    className="w-full bg-bg-tertiary border border-border-medium rounded-lg px-3 py-2.5 text-text-primary focus:border-primary focus:outline-none transition-colors"
                                    required
                                />
                            </div>

                            <div className="space-y-2">
                                <label className="text-sm font-medium text-text-secondary">Client Slug</label>
                                <div className="relative">
                                    <Hash className="absolute left-3 top-1/2 transform -translate-y-1/2 text-text-tertiary w-4 h-4" />
                                    <input
                                        type="text"
                                        value={formData.slug}
                                        onChange={e => setFormData({ ...formData, slug: e.target.value })}
                                        className="w-full pl-10 bg-bg-tertiary border border-border-medium rounded-lg px-3 py-2.5 text-text-primary focus:border-primary focus:outline-none transition-colors"
                                        required
                                    />
                                </div>
                            </div>

                            <div className="space-y-2">
                                <label className="text-sm font-medium text-text-secondary">Contact Email</label>
                                <div className="relative">
                                    <Mail className="absolute left-3 top-1/2 transform -translate-y-1/2 text-text-tertiary w-4 h-4" />
                                    <input
                                        type="email"
                                        value={formData.contactEmail}
                                        onChange={e => setFormData({ ...formData, contactEmail: e.target.value })}
                                        className="w-full pl-10 bg-bg-tertiary border border-border-medium rounded-lg px-3 py-2.5 text-text-primary focus:border-primary focus:outline-none transition-colors"
                                    />
                                </div>
                            </div>

                            <div className="flex items-center gap-3 pt-2">
                                <label className="relative inline-flex items-center cursor-pointer">
                                    <input
                                        type="checkbox"
                                        checked={formData.isActive}
                                        onChange={e => setFormData({ ...formData, isActive: e.target.checked })}
                                        className="sr-only peer"
                                    />
                                    <div className="w-11 h-6 bg-bg-tertiary peer-focus:outline-none peer-focus:ring-4 peer-focus:ring-primary/20 rounded-full peer peer-checked:after:translate-x-full peer-checked:after:border-white after:content-[''] after:absolute after:top-[2px] after:left-[2px] after:bg-white after:border-gray-300 after:border after:rounded-full after:h-5 after:w-5 after:transition-all peer-checked:bg-primary"></div>
                                    <span className="ml-3 text-sm font-medium text-text-secondary">Organization Active</span>
                                </label>
                            </div>
                        </div>

                        {/* Subscription & Limits */}
                        <div className="space-y-4">
                            <h3 className="text-sm font-semibold text-text-secondary uppercase tracking-wider">Subscription & Limits</h3>

                            <div className="space-y-2">
                                <label className="text-sm font-medium text-text-secondary">Plan</label>
                                <select
                                    value={formData.subscriptionPlan}
                                    onChange={e => setFormData({ ...formData, subscriptionPlan: e.target.value })}
                                    className="w-full bg-bg-tertiary border border-border-medium rounded-lg px-3 py-2.5 text-text-primary focus:border-primary focus:outline-none transition-colors appearance-none"
                                >
                                    <option value="basic">Basic (Starter)</option>
                                    <option value="pro">Pro (Business)</option>
                                    <option value="enterprise">Enterprise</option>
                                </select>
                            </div>

                            <div className="space-y-2">
                                <label className="text-sm font-medium text-text-secondary">Status</label>
                                <select
                                    value={formData.subscriptionStatus}
                                    onChange={e => setFormData({ ...formData, subscriptionStatus: e.target.value })}
                                    className="w-full bg-bg-tertiary border border-border-medium rounded-lg px-3 py-2.5 text-text-primary focus:border-primary focus:outline-none transition-colors appearance-none"
                                >
                                    <option value="active">Active</option>
                                    <option value="inactive">Inactive</option>
                                    <option value="suspended">Suspended</option>
                                </select>
                            </div>

                            <div className="grid grid-cols-2 gap-4">
                                <div className="space-y-2">
                                    <label className="text-sm font-medium text-text-secondary">Max Users</label>
                                    <div className="relative">
                                        <Users className="absolute left-3 top-1/2 transform -translate-y-1/2 text-text-tertiary w-4 h-4" />
                                        <input
                                            type="number"
                                            value={formData.maxUsers}
                                            onChange={e => setFormData({ ...formData, maxUsers: parseInt(e.target.value) })}
                                            className="w-full pl-10 bg-bg-tertiary border border-border-medium rounded-lg px-3 py-2.5 text-text-primary focus:border-primary focus:outline-none transition-colors"
                                            min="1"
                                        />
                                    </div>
                                </div>

                                <div className="space-y-2">
                                    <label className="text-sm font-medium text-text-secondary">Max Sensors</label>
                                    <div className="relative">
                                        <Shield className="absolute left-3 top-1/2 transform -translate-y-1/2 text-text-tertiary w-4 h-4" />
                                        <input
                                            type="number"
                                            value={formData.maxSensors}
                                            onChange={e => setFormData({ ...formData, maxSensors: parseInt(e.target.value) })}
                                            className="w-full pl-10 bg-bg-tertiary border border-border-medium rounded-lg px-3 py-2.5 text-text-primary focus:border-primary focus:outline-none transition-colors"
                                            min="1"
                                        />
                                    </div>
                                </div>
                            </div>
                        </div>
                    </div>

                    <div className="pt-6 border-t border-border-subtle flex justify-end gap-3">
                        <button
                            type="button"
                            onClick={onClose}
                            className="btn btn-secondary"
                            disabled={loading}
                        >
                            Cancel
                        </button>
                        <button
                            type="submit"
                            className="btn btn-primary"
                            disabled={loading}
                        >
                            {loading ? 'Saving...' : 'Save Changes'}
                        </button>
                    </div>
                </form>
            </div>
        </div>
    );
}
