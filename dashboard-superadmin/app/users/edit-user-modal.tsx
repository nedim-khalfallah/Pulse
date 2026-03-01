'use client';

import { useState, useEffect } from 'react';
import { X, Save, User, Mail, Lock, AlertCircle } from 'lucide-react';

interface EditUserModalProps {
    isOpen: boolean;
    onClose: () => void;
    onSave: (userId: number, data: { fullName: string; email: string; password?: string }) => Promise<void>;
    user: {
        id: string;
        email: string;
        fullName: string;
        client?: { name: string };
    } | null;
}

export default function EditUserModal({ isOpen, onClose, onSave, user }: EditUserModalProps) {
    const [formData, setFormData] = useState({
        fullName: '',
        email: '',
        password: '',
    });
    const [loading, setLoading] = useState(false);
    const [error, setError] = useState('');

    useEffect(() => {
        if (user) {
            setFormData({
                fullName: user.fullName,
                email: user.email,
                password: '', // Don't populate password
            });
            setError('');
        }
    }, [user]);

    if (!isOpen || !user) return null;

    const handleSubmit = async (e: React.FormEvent) => {
        e.preventDefault();
        setError('');
        setLoading(true);

        try {
            const updateData: any = {
                fullName: formData.fullName,
                email: formData.email,
            };

            // Only include password if provided
            if (formData.password) {
                updateData.password = formData.password;
            }

            await onSave(parseInt(user.id), updateData);
            onClose();
        } catch (err: any) {
            console.error('Failed to update user:', err);
            setError(err.response?.data?.message || 'Failed to update user');
        } finally {
            setLoading(false);
        }
    };

    return (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 backdrop-blur-sm animate-fade-in">
            <div className="bg-bg-secondary w-full max-w-md rounded-2xl border border-border-medium shadow-2xl p-6" onClick={e => e.stopPropagation()}>
                <div className="flex justify-between items-center mb-6">
                    <div>
                        <h2 className="text-xl font-bold text-text-primary">Edit User</h2>
                        <p className="text-sm text-text-tertiary">
                            Cleaning up details for {user.client?.name || 'User'}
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
                            />
                        </div>
                    </div>

                    <div className="space-y-2">
                        <div className="flex justify-between items-center">
                            <label className="text-sm font-medium text-text-secondary">New Password</label>
                            <span className="text-xs text-text-tertiary">(Optional)</span>
                        </div>
                        <div className="relative group">
                            <Lock className="absolute left-3 top-1/2 transform -translate-y-1/2 text-text-tertiary w-4 h-4 group-focus-within:text-text-primary transition-colors" />
                            <input
                                type="password"
                                value={formData.password}
                                onChange={e => setFormData({ ...formData, password: e.target.value })}
                                className="w-full pl-10 bg-bg-tertiary border border-border-medium rounded-lg px-3 py-2.5 text-text-primary focus:border-text-primary focus:outline-none transition-colors"
                                placeholder="Leave blank to keep current"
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
                            {loading ? 'Saving...' : 'Save Changes'}
                        </button>
                    </div>
                </form>
            </div>
        </div>
    );
}
