'use client';

import { useState } from 'react';
import { X, User, Mail, Lock, AlertCircle, Building } from 'lucide-react';

interface Client {
    id: string;
    name: string;
}

interface CreateUserModalProps {
    isOpen: boolean;
    onClose: () => void;
    onSave: (data: { clientId: string; email: string; fullName: string; password?: string }) => Promise<void>;
    clients: Client[];
    preSelectedClientId?: string;
}

export default function CreateUserModal({ isOpen, onClose, onSave, clients, preSelectedClientId }: CreateUserModalProps) {
    const [formData, setFormData] = useState({
        clientId: preSelectedClientId || (clients.length > 0 ? clients[0].id : ''),
        fullName: '',
        email: '',
        password: '',
    });
    const [loading, setLoading] = useState(false);
    const [error, setError] = useState('');

    // Update clientId if preSelected changes
    if (preSelectedClientId && formData.clientId !== preSelectedClientId) {
        setFormData(prev => ({ ...prev, clientId: preSelectedClientId }));
    }

    if (!isOpen) return null;

    const handleSubmit = async (e: React.FormEvent) => {
        e.preventDefault();
        setError('');

        if (!formData.clientId) {
            setError('Please select a client organization');
            return;
        }

        setLoading(true);

        try {
            await onSave(formData);
            onClose();
            // Reset
            setFormData({
                clientId: preSelectedClientId || (clients.length > 0 ? clients[0].id : ''),
                fullName: '',
                email: '',
                password: '',
            });
        } catch (err: any) {
            console.error('Failed to create user:', err);
            setError(err.response?.data?.message || 'Failed to create user');
        } finally {
            setLoading(false);
        }
    };

    return (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 backdrop-blur-sm animate-fade-in">
            <div className="bg-bg-secondary w-full max-w-md rounded-2xl border border-border-medium shadow-2xl p-6" onClick={e => e.stopPropagation()}>
                <div className="flex justify-between items-center mb-6">
                    <div>
                        <h2 className="text-xl font-bold text-text-primary">Add New User</h2>
                        <p className="text-sm text-text-tertiary">
                            Create a new user account
                        </p>
                    </div>
                    <button
                        onClick={onClose}
                        className="p-2 hover:bg-bg-tertiary rounded-full transition-colors text-text-secondary"
                    >
                        <X className="w-5 h-5" />
                    </button>
                </div>

                <form onSubmit={handleSubmit} className="space-y-4">
                    {error && (
                        <div className="p-3 rounded-lg bg-status-critical/10 border border-status-critical/20 flex items-start">
                            <AlertCircle className="w-4 h-4 text-status-critical mr-2 mt-0.5" />
                            <p className="text-sm text-status-critical">{error}</p>
                        </div>
                    )}

                    {!preSelectedClientId && (
                        <div className="space-y-2">
                            <label className="text-sm font-medium text-text-secondary">Organization</label>
                            <div className="relative group">
                                <Building className="absolute left-3 top-1/2 transform -translate-y-1/2 text-text-tertiary w-4 h-4 group-focus-within:text-text-primary transition-colors" />
                                <select
                                    value={formData.clientId}
                                    onChange={e => setFormData({ ...formData, clientId: e.target.value })}
                                    className="w-full pl-10 bg-bg-tertiary border border-border-medium rounded-lg px-3 py-2.5 text-text-primary focus:border-text-primary focus:outline-none transition-colors appearance-none"
                                    required
                                >
                                    <option value="" disabled>Select Organization</option>
                                    {clients.map(client => (
                                        <option key={client.id} value={client.id}>{client.name}</option>
                                    ))}
                                </select>
                            </div>
                        </div>
                    )}

                    <div className="space-y-2">
                        <label className="text-sm font-medium text-text-secondary">Full Name</label>
                        <div className="relative group">
                            <User className="absolute left-3 top-1/2 transform -translate-y-1/2 text-text-tertiary w-4 h-4 group-focus-within:text-text-primary transition-colors" />
                            <input
                                type="text"
                                value={formData.fullName}
                                onChange={e => setFormData({ ...formData, fullName: e.target.value })}
                                className="w-full pl-10 bg-bg-tertiary border border-border-medium rounded-lg px-3 py-2.5 text-text-primary focus:border-text-primary focus:outline-none transition-colors"
                                required
                                placeholder="John Doe"
                            />
                        </div>
                    </div>

                    <div className="space-y-2">
                        <label className="text-sm font-medium text-text-secondary">Email Address</label>
                        <div className="relative group">
                            <Mail className="absolute left-3 top-1/2 transform -translate-y-1/2 text-text-tertiary w-4 h-4 group-focus-within:text-text-primary transition-colors" />
                            <input
                                type="email"
                                value={formData.email}
                                onChange={e => setFormData({ ...formData, email: e.target.value })}
                                className="w-full pl-10 bg-bg-tertiary border border-border-medium rounded-lg px-3 py-2.5 text-text-primary focus:border-text-primary focus:outline-none transition-colors"
                                required
                                placeholder="john@example.com"
                            />
                        </div>
                    </div>

                    <div className="space-y-2">
                        <label className="text-sm font-medium text-text-secondary">Password</label>
                        <div className="relative group">
                            <Lock className="absolute left-3 top-1/2 transform -translate-y-1/2 text-text-tertiary w-4 h-4 group-focus-within:text-text-primary transition-colors" />
                            <input
                                type="password"
                                value={formData.password}
                                onChange={e => setFormData({ ...formData, password: e.target.value })}
                                className="w-full pl-10 bg-bg-tertiary border border-border-medium rounded-lg px-3 py-2.5 text-text-primary focus:border-text-primary focus:outline-none transition-colors"
                                required
                                placeholder="••••••••"
                                minLength={6}
                            />
                        </div>
                    </div>

                    <div className="pt-4 flex justify-end gap-3">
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
                            {loading ? 'Creating...' : 'Create User'}
                        </button>
                    </div>
                </form>
            </div>
        </div>
    );
}
