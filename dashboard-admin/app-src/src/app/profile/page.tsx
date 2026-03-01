'use client';

import { useState, useEffect } from 'react';
import { User, Mail, Key, Save, AlertCircle, CheckCircle, Edit2, X } from 'lucide-react';
import { getUser } from '@/lib/api-client';
import { authService } from '@/lib/api-services';
import styles from './profile.module.css';

export default function ProfilePage() {
    const [user, setUser] = useState<any>(null);

    // Profile edit state
    const [editingProfile, setEditingProfile] = useState(false);
    const [editName, setEditName] = useState('');
    const [editEmail, setEditEmail] = useState('');
    const [profileLoading, setProfileLoading] = useState(false);
    const [profileError, setProfileError] = useState('');
    const [profileSuccess, setProfileSuccess] = useState('');

    // Password state
    const [currentPassword, setCurrentPassword] = useState('');
    const [newPassword, setNewPassword] = useState('');
    const [confirmPassword, setConfirmPassword] = useState('');
    const [pwLoading, setPwLoading] = useState(false);
    const [pwError, setPwError] = useState('');
    const [pwSuccess, setPwSuccess] = useState('');

    useEffect(() => {
        const currentUser = getUser();
        if (currentUser) {
            setUser(currentUser);
            setEditName(currentUser.fullName || '');
            setEditEmail(currentUser.email || '');
        } else {
            authService.getProfile().then(userData => {
                setUser(userData);
                setEditName(userData.fullName || '');
                setEditEmail(userData.email || '');
            }).catch(console.error);
        }
    }, []);

    const handleStartEdit = () => {
        setEditName(user.fullName || '');
        setEditEmail(user.email || '');
        setEditingProfile(true);
        setProfileError('');
        setProfileSuccess('');
    };

    const handleCancelEdit = () => {
        setEditingProfile(false);
        setProfileError('');
    };

    const handleSaveProfile = async (e: React.FormEvent) => {
        e.preventDefault();
        setProfileError('');
        setProfileSuccess('');

        if (!editEmail.trim()) {
            setProfileError('Email cannot be empty');
            return;
        }

        setProfileLoading(true);
        try {
            await authService.updateProfile({ fullName: editName.trim(), email: editEmail.trim() });
            setUser((prev: any) => ({ ...prev, fullName: editName.trim(), email: editEmail.trim() }));
            setProfileSuccess('Profile updated successfully');
            setEditingProfile(false);
        } catch (err: any) {
            setProfileError(err.response?.data?.message || 'Failed to update profile');
        } finally {
            setProfileLoading(false);
        }
    };

    const handleChangePassword = async (e: React.FormEvent) => {
        e.preventDefault();
        setPwError('');
        setPwSuccess('');

        if (newPassword.length < 8) {
            setPwError('New password must be at least 8 characters long');
            return;
        }
        if (newPassword !== confirmPassword) {
            setPwError('New password and confirmation do not match');
            return;
        }

        setPwLoading(true);
        try {
            await authService.changePassword(currentPassword, newPassword);
            setPwSuccess('Password changed successfully');
            setCurrentPassword('');
            setNewPassword('');
            setConfirmPassword('');
        } catch (err: any) {
            setPwError(err.response?.data?.message || 'Failed to change password');
        } finally {
            setPwLoading(false);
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
                    <div className={styles.sectionHeader}>
                        <h2 className={styles.sectionTitle}>Profile Information</h2>
                        {!editingProfile && (
                            <button className={styles.editBtn} onClick={handleStartEdit}>
                                <Edit2 size={14} /> Edit
                            </button>
                        )}
                    </div>

                    {profileError && (
                        <div className={styles.alertError}>
                            <AlertCircle size={16} />{profileError}
                        </div>
                    )}
                    {profileSuccess && (
                        <div className={styles.alertSuccess}>
                            <CheckCircle size={16} />{profileSuccess}
                        </div>
                    )}

                    {editingProfile ? (
                        <form onSubmit={handleSaveProfile} className={styles.form}>
                            <div className={styles.formGroup}>
                                <label className={styles.label}>Full Name</label>
                                <input
                                    type="text"
                                    className={styles.input}
                                    value={editName}
                                    onChange={(e) => setEditName(e.target.value)}
                                    disabled={profileLoading}
                                    placeholder="Your full name"
                                />
                            </div>
                            <div className={styles.formGroup}>
                                <label className={styles.label}>Email</label>
                                <input
                                    type="email"
                                    className={styles.input}
                                    value={editEmail}
                                    onChange={(e) => setEditEmail(e.target.value)}
                                    required
                                    disabled={profileLoading}
                                />
                            </div>
                            <div className={styles.formActions}>
                                <button type="button" className={styles.cancelEditBtn} onClick={handleCancelEdit} disabled={profileLoading}>
                                    <X size={14} /> Cancel
                                </button>
                                <button type="submit" className={styles.submitBtn} disabled={profileLoading}>
                                    <Save size={16} />
                                    {profileLoading ? 'Saving...' : 'Save Changes'}
                                </button>
                            </div>
                        </form>
                    ) : (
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
                    )}
                </div>

                {/* Change Password */}
                <div className={styles.section}>
                    <h2 className={styles.sectionTitle}>Security</h2>

                    {pwError && (
                        <div className={styles.alertError}>
                            <AlertCircle size={16} />{pwError}
                        </div>
                    )}
                    {pwSuccess && (
                        <div className={styles.alertSuccess}>
                            <CheckCircle size={16} />{pwSuccess}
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
                                disabled={pwLoading}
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
                                disabled={pwLoading}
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
                                disabled={pwLoading}
                            />
                        </div>
                        <button type="submit" className={styles.submitBtn} disabled={pwLoading}>
                            <Save size={16} />
                            {pwLoading ? 'Updating...' : 'Update Password'}
                        </button>
                    </form>
                </div>
            </div>
        </div>
    );
}
