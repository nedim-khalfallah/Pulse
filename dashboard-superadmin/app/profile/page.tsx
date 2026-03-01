'use client';

import { useState, useEffect } from 'react';
import { User, Save, Lock, Mail, AlertTriangle, Building, Calendar, ShieldCheck } from 'lucide-react';
import { authService } from '@/lib/api-services';
import { useRouter } from 'next/navigation';

export default function ProfilePage() {
    const router = useRouter();
    const [user, setUser] = useState<any>(null);
    const [loading, setLoading] = useState(true);
    const [saving, setSaving] = useState(false);

    // Form States
    const [formData, setFormData] = useState({ fullName: '', email: '' });
    const [passwordData, setPasswordData] = useState({ currentPassword: '', newPassword: '', confirmPassword: '' });

    // Status Messages
    const [message, setMessage] = useState<{ type: 'success' | 'error', text: string } | null>(null);

    useEffect(() => {
        fetchProfile();
    }, []);

    const fetchProfile = async () => {
        try {
            const profile = await authService.getProfile();
            setUser(profile);
            setFormData({ fullName: profile.fullName, email: profile.email });
        } catch (error) {
            console.error('Failed to fetch profile:', error);
        } finally {
            setLoading(false);
        }
    };

    const handleProfileUpdate = async (e: React.FormEvent) => {
        e.preventDefault();
        setMessage(null);
        setSaving(true);

        try {
            await authService.updateProfile(formData);
            setMessage({ type: 'success', text: 'Profile updated successfully' });
            // Refresh local user data
            setUser({ ...user, ...formData });
        } catch (error: any) {
            setMessage({ type: 'error', text: error.response?.data?.message || 'Failed to update profile' });
        } finally {
            setSaving(false);
        }
    };

    const handlePasswordChange = async (e: React.FormEvent) => {
        e.preventDefault();
        setMessage(null);

        if (passwordData.newPassword !== passwordData.confirmPassword) {
            setMessage({ type: 'error', text: 'New passwords do not match' });
            return;
        }

        if (passwordData.newPassword.length < 6) {
            setMessage({ type: 'error', text: 'Password must be at least 6 characters' });
            return;
        }

        setSaving(true);
        try {
            await authService.changePassword(passwordData.currentPassword, passwordData.newPassword);
            setMessage({ type: 'success', text: 'Password changed successfully' });
            setPasswordData({ currentPassword: '', newPassword: '', confirmPassword: '' });
        } catch (error: any) {
            setMessage({ type: 'error', text: error.response?.data?.message || 'Failed to change password' });
        } finally {
            setSaving(false);
        }
    };

    if (loading) {
        return (
            <div className="flex items-center justify-center h-full">
                <div className="text-lg text-text-secondary animate-pulse">Loading profile...</div>
            </div>
        );
    }

    return (
        <div className="max-w-4xl mx-auto space-y-8">
            <div>
                <h1 className="text-3xl font-bold text-text-primary">My Profile</h1>
                <p className="text-text-secondary mt-1">Manage your account settings and security</p>
            </div>

            {message && (
                <div className={`p-4 rounded-[var(--radius-md)] flex items-center gap-3 ${message.type === 'success' ? 'bg-status-success/10 text-status-success' : 'bg-status-critical/10 text-status-critical'
                    }`}>
                    {message.type === 'error' && <AlertTriangle className="w-5 h-5 flex-shrink-0" />}
                    <p className="font-medium">{message.text}</p>
                </div>
            )}

            <div className="grid grid-cols-1 md:grid-cols-3 gap-6">
                {/* Profile Card */}
                <div className="md:col-span-2 space-y-6">
                    {/* Personal Info */}
                    <div className="card p-6">
                        <div className="flex items-center gap-3 mb-6">
                            <div className="p-2 bg-bg-elevated rounded-[var(--radius-md)]">
                                <User className="w-5 h-5 text-text-primary" />
                            </div>
                            <h2 className="text-lg font-bold text-text-primary">Personal Information</h2>
                        </div>

                        <form onSubmit={handleProfileUpdate} className="space-y-4">
                            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                                <div>
                                    <label className="block text-sm font-medium text-text-secondary mb-1">Full Name</label>
                                    <input
                                        type="text"
                                        value={formData.fullName}
                                        onChange={(e) => setFormData({ ...formData, fullName: e.target.value })}
                                        className="input w-full"
                                        required
                                    />
                                </div>
                                <div>
                                    <label className="block text-sm font-medium text-text-secondary mb-1">Email Address</label>
                                    <div className="relative">
                                        <Mail className="absolute left-3 top-2.5 w-4 h-4 text-text-tertiary" />
                                        <input
                                            type="email"
                                            value={formData.email}
                                            onChange={(e) => setFormData({ ...formData, email: e.target.value })}
                                            className="input w-full pl-9"
                                            required
                                        />
                                    </div>
                                </div>
                            </div>

                            <div className="flex justify-end pt-2">
                                <button type="submit" className="btn btn-primary" disabled={saving}>
                                    {saving ? 'Saving...' : 'Save Changes'}
                                </button>
                            </div>
                        </form>
                    </div>

                    {/* Security */}
                    <div className="card p-6">
                        <div className="flex items-center gap-3 mb-6">
                            <div className="p-2 bg-bg-elevated rounded-[var(--radius-md)]">
                                <Lock className="w-5 h-5 text-text-primary" />
                            </div>
                            <h2 className="text-lg font-bold text-text-primary">Security</h2>
                        </div>

                        <form onSubmit={handlePasswordChange} className="space-y-4">
                            <div>
                                <label className="block text-sm font-medium text-text-secondary mb-1">Current Password</label>
                                <input
                                    type="password"
                                    value={passwordData.currentPassword}
                                    onChange={(e) => setPasswordData({ ...passwordData, currentPassword: e.target.value })}
                                    className="input w-full"
                                    required
                                />
                            </div>
                            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                                <div>
                                    <label className="block text-sm font-medium text-text-secondary mb-1">New Password</label>
                                    <input
                                        type="password"
                                        value={passwordData.newPassword}
                                        onChange={(e) => setPasswordData({ ...passwordData, newPassword: e.target.value })}
                                        className="input w-full"
                                        required
                                        minLength={6}
                                    />
                                </div>
                                <div>
                                    <label className="block text-sm font-medium text-text-secondary mb-1">Confirm New Password</label>
                                    <input
                                        type="password"
                                        value={passwordData.confirmPassword}
                                        onChange={(e) => setPasswordData({ ...passwordData, confirmPassword: e.target.value })}
                                        className="input w-full"
                                        required
                                    />
                                </div>
                            </div>
                            <div className="flex justify-end pt-2">
                                <button type="submit" className="btn btn-secondary" disabled={saving}>
                                    Update Password
                                </button>
                            </div>
                        </form>
                    </div>
                </div>

                {/* Sidebar / Info */}
                <div className="space-y-6">
                    <div className="rounded-[var(--radius-lg)] overflow-hidden border border-border-subtle bg-bg-elevated shadow-sm">
                        {/* Gradient Header */}
                        <div className="h-24 bg-gradient-to-r from-brand-primary/20 to-brand-secondary/20"></div>

                        <div className="px-6 pb-6 text-center -mt-10">
                            <div className="w-20 h-20 bg-bg-elevated rounded-full flex items-center justify-center mx-auto mb-3 border-4 border-bg-elevated shadow-md">
                                <span className="text-3xl font-bold text-brand-primary">
                                    {user?.fullName?.charAt(0) || 'U'}
                                </span>
                            </div>

                            <h3 className="text-xl font-bold text-text-primary">{user?.fullName}</h3>
                            <p className="text-sm text-text-secondary flex items-center justify-center gap-2 mt-1">
                                <span className="w-2 h-2 rounded-full bg-status-success"></span>
                                {user?.email}
                            </p>

                            <div className="flex justify-center gap-2 mt-4 mb-6">
                                <span className="px-3 py-1 bg-brand-primary/10 text-brand-primary text-xs font-semibold rounded-full border border-brand-primary/20">
                                    Super Admin
                                </span>
                            </div>

                            <div className="space-y-4 pt-4 border-t border-border-subtle text-left">
                                <div>
                                    <span className="text-text-secondary text-xs flex items-center gap-2 mb-1">
                                        <Building className="w-3.5 h-3.5" /> Organization
                                    </span>
                                    <p className="text-text-primary font-medium text-sm pl-6 truncate" title={user?.clientName || 'VetraGuard HQ'}>
                                        {user?.clientName || 'VetraGuard HQ'}
                                    </p>
                                </div>

                                <div className="grid grid-cols-2 gap-4">
                                    <div>
                                        <span className="text-text-secondary text-xs flex items-center gap-2 mb-1">
                                            <Calendar className="w-3.5 h-3.5" /> Joined
                                        </span>
                                        <p className="text-text-primary font-medium text-sm pl-6">
                                            Jan 2024
                                        </p>
                                    </div>
                                    <div>
                                        <span className="text-text-secondary text-xs flex items-center gap-2 mb-1">
                                            <ShieldCheck className="w-3.5 h-3.5" /> Status
                                        </span>
                                        <p className="text-status-success font-medium text-sm pl-6">
                                            Active
                                        </p>
                                    </div>
                                </div>
                            </div>
                        </div>
                    </div>
                </div>
            </div>
        </div>
    );
}
