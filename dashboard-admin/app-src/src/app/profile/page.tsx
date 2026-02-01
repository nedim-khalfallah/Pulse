'use client';

import { useState, useEffect } from 'react';
import { User, Mail, Key, Save, AlertCircle, CheckCircle } from 'lucide-react';
import { getUser } from '@/lib/api-client';
import apiClient from '@/lib/api-client';
import styles from './profile.module.css';

export default function ProfilePage() {
    const [user, setUser] = useState<any>(null);
    const [currentPassword, setCurrentPassword] = useState('');
    const [newPassword, setNewPassword] = useState('');
    const [confirmPassword, setConfirmPassword] = useState('');
    const [loading, setLoading] = useState(false);
    const [error, setError] = useState('');
    const [success, setSuccess] = useState('');

    useEffect(() => {
        // Try to get user from localStorage first
        const currentUser = getUser();
        if (currentUser) {
            setUser(currentUser);
        } else {
            // If not in localStorage, fetch from API (for existing logged-in users)
            const fetchUser = async () => {
                try {
                    const { authService } = await import('@/lib/api-services');
                    const userData = await authService.getProfile();
                    setUser(userData);
                } catch (error) {
                    console.error('Failed to fetch user profile:', error);
                    // If API call fails, user might not be logged in
                }
            };
            fetchUser();
        }
    }, []);

    const handleChangePassword = async (e: React.FormEvent) => {
        e.preventDefault();
        setError('');
        setSuccess('');

        // Validation
        if (newPassword.length < 8) {
            setError('New password must be at least 8 characters long');
            return;
        }

        if (newPassword !== confirmPassword) {
            setError('New password and confirmation do not match');
            return;
        }

        setLoading(true);

        try {
            const response = await apiClient.post('/auth/change-password', {
                currentPassword,
                newPassword,
            });

            setSuccess(response.data.message || 'Password changed successfully');
            setCurrentPassword('');
            setNewPassword('');
            setConfirmPassword('');
        } catch (err: any) {
            const errorMessage = err.response?.data?.message || 'Failed to change password';
            setError(errorMessage);
        } finally {
            setLoading(false);
        }
    };

    if (!user) {
        return (
            <div className={styles.page}>
                <div className={styles.header}>
                    <h1 className={styles.title}>Loading...</h1>
                </div>
            </div>
        );
    }

    return (
        <div className={styles.page}>
            <div className={styles.header}>
                <h1 className={styles.title}>Account Settings</h1>
                <p className={styles.subtitle}>Manage your profile and security preferences</p>
            </div>

            <div className={styles.content}>
                {/* Profile Info */}
                <div className={styles.section}>
                    <h2 className={styles.sectionTitle}>Profile Information</h2>
                    <div className={styles.infoGrid}>
                        <div className={styles.infoRow}>
                            <div className={styles.infoLabel}>
                                <User size={16} />
                                Full Name
                            </div>
                            <div className={styles.infoValue}>{user.fullName || 'N/A'}</div>
                        </div>
                        <div className={styles.infoRow}>
                            <div className={styles.infoLabel}>
                                <Mail size={16} />
                                Email
                            </div>
                            <div className={styles.infoValue}>{user.email}</div>
                        </div>
                        <div className={styles.infoRow}>
                            <div className={styles.infoLabel}>
                                <Key size={16} />
                                User ID
                            </div>
                            <div className={styles.infoValue}>{user.userId}</div>
                        </div>
                    </div>
                </div>

                {/* Change Password */}
                <div className={styles.section}>
                    <h2 className={styles.sectionTitle}>Security</h2>

                    {error && (
                        <div style={{
                            padding: '12px',
                            marginBottom: '16px',
                            backgroundColor: 'rgba(239, 68, 68, 0.1)',
                            border: '1px solid rgba(239, 68, 68, 0.3)',
                            borderRadius: '8px',
                            display: 'flex',
                            alignItems: 'center',
                            gap: '8px',
                            color: '#ef4444'
                        }}>
                            <AlertCircle size={16} />
                            {error}
                        </div>
                    )}

                    {success && (
                        <div style={{
                            padding: '12px',
                            marginBottom: '16px',
                            backgroundColor: 'rgba(34, 197, 94, 0.1)',
                            border: '1px solid rgba(34, 197, 94, 0.3)',
                            borderRadius: '8px',
                            display: 'flex',
                            alignItems: 'center',
                            gap: '8px',
                            color: '#22c55e'
                        }}>
                            <CheckCircle size={16} />
                            {success}
                        </div>
                    )}

                    <form onSubmit={handleChangePassword} className={styles.form}>
                        <div className={styles.formGroup}>
                            <label className={styles.label}>Current Password</label>
                            <input
                                type="password"
                                className={styles.input}
                                value={currentPassword}
                                onChange={(e) => setCurrentPassword(e.target.value)}
                                required
                                disabled={loading}
                            />
                        </div>
                        <div className={styles.formGroup}>
                            <label className={styles.label}>New Password (min 8 characters)</label>
                            <input
                                type="password"
                                className={styles.input}
                                value={newPassword}
                                onChange={(e) => setNewPassword(e.target.value)}
                                required
                                disabled={loading}
                                minLength={8}
                            />
                        </div>
                        <div className={styles.formGroup}>
                            <label className={styles.label}>Confirm New Password</label>
                            <input
                                type="password"
                                className={styles.input}
                                value={confirmPassword}
                                onChange={(e) => setConfirmPassword(e.target.value)}
                                required
                                disabled={loading}
                            />
                        </div>
                        <button type="submit" className={styles.submitBtn} disabled={loading}>
                            <Save size={16} />
                            {loading ? 'Updating...' : 'Update Password'}
                        </button>
                    </form>
                </div>
            </div>
        </div>
    );
}
