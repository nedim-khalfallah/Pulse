'use client';

import { useState } from 'react';
import { User, Mail, Key, Save } from 'lucide-react';
import { mockCurrentUser } from '@/lib/mock-data';
import styles from './profile.module.css';

export default function ProfilePage() {
    const [currentPassword, setCurrentPassword] = useState('');
    const [newPassword, setNewPassword] = useState('');
    const [confirmPassword, setConfirmPassword] = useState('');

    const handleChangePassword = (e: React.FormEvent) => {
        e.preventDefault();
        console.log('Password change requested');
        alert('Password updated successfully');
        setCurrentPassword('');
        setNewPassword('');
        setConfirmPassword('');
    };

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
                                Username
                            </div>
                            <div className={styles.infoValue}>{mockCurrentUser.username}</div>
                        </div>
                        <div className={styles.infoRow}>
                            <div className={styles.infoLabel}>
                                <Mail size={16} />
                                Email
                            </div>
                            <div className={styles.infoValue}>{mockCurrentUser.email}</div>
                        </div>
                        <div className={styles.infoRow}>
                            <div className={styles.infoLabel}>
                                <Key size={16} />
                                Role
                            </div>
                            <div className={styles.infoValue}>{mockCurrentUser.role}</div>
                        </div>
                        <div className={styles.infoRow}>
                            <div className={styles.infoLabel}>
                                Last Login
                            </div>
                            <div className={styles.infoValue}>
                                {new Date(mockCurrentUser.lastLogin).toLocaleString()}
                            </div>
                        </div>
                    </div>
                </div>

                {/* Change Password */}
                <div className={styles.section}>
                    <h2 className={styles.sectionTitle}>Security</h2>
                    <form onSubmit={handleChangePassword} className={styles.form}>
                        <div className={styles.formGroup}>
                            <label className={styles.label}>Current Password</label>
                            <input
                                type="password"
                                className={styles.input}
                                value={currentPassword}
                                onChange={(e) => setCurrentPassword(e.target.value)}
                                required
                            />
                        </div>
                        <div className={styles.formGroup}>
                            <label className={styles.label}>New Password</label>
                            <input
                                type="password"
                                className={styles.input}
                                value={newPassword}
                                onChange={(e) => setNewPassword(e.target.value)}
                                required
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
                            />
                        </div>
                        <button type="submit" className={styles.submitBtn}>
                            <Save size={16} />
                            Update Password
                        </button>
                    </form>
                </div>
            </div>
        </div>
    );
}
