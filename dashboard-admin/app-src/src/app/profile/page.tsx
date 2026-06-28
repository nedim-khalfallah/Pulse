'use client';

import { useState, useEffect } from 'react';
import { User, Mail, Key, Save, AlertCircle, CheckCircle, Edit2, X } from 'lucide-react';
import { getUser } from '@/lib/api-client';
import { authService } from '@/lib/api-services';
import { useTranslation } from '@/i18n/provider';
import styles from './profile.module.css';

export default function ProfilePage() {
    const { t } = useTranslation();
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
            setProfileError(t('profile.emailEmptyError'));
            return;
        }

        setProfileLoading(true);
        try {
            await authService.updateProfile({ fullName: editName.trim(), email: editEmail.trim() });
            setUser((prev: any) => ({ ...prev, fullName: editName.trim(), email: editEmail.trim() }));
            setProfileSuccess(t('profile.updateSuccess'));
            setEditingProfile(false);
        } catch (err: any) {
            setProfileError(err.response?.data?.message || t('profile.updateError'));
        } finally {
            setProfileLoading(false);
        }
    };

    const handleChangePassword = async (e: React.FormEvent) => {
        e.preventDefault();
        setPwError('');
        setPwSuccess('');

        if (newPassword.length < 8) {
            setPwError(t('profile.passwordLengthError'));
            return;
        }
        if (newPassword !== confirmPassword) {
            setPwError(t('profile.passwordMatchError'));
            return;
        }

        setPwLoading(true);
        try {
            await authService.changePassword(currentPassword, newPassword);
            setPwSuccess(t('profile.passwordChangeSuccess'));
            setCurrentPassword('');
            setNewPassword('');
            setConfirmPassword('');
        } catch (err: any) {
            setPwError(err.response?.data?.message || t('profile.passwordChangeError'));
        } finally {
            setPwLoading(false);
        }
    };

    if (!user) {
        return (
            <div className={styles.page}>
                <div className={styles.header}>
                    <h1 className={styles.title}>{t('profile.loading')}</h1>
                </div>
            </div>
        );
    }

    return (
        <div className={styles.page}>
            <div className={styles.header}>
                <h1 className={styles.title}>{t('profile.title')}</h1>
                <p className={styles.subtitle}>{t('profile.subtitle')}</p>
            </div>

            <div className={styles.content}>
                {/* Profile Info */}
                <div className={styles.section}>
                    <div className={styles.sectionHeader}>
                        <h2 className={styles.sectionTitle}>{t('profile.sectionTitle')}</h2>
                        {!editingProfile && (
                            <button className={styles.editBtn} onClick={handleStartEdit}>
                                <Edit2 size={14} /> {t('profile.editBtn')}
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
                                <label className={styles.label}>{t('profile.fullName')}</label>
                                <input
                                    type="text"
                                    className={styles.input}
                                    value={editName}
                                    onChange={(e) => setEditName(e.target.value)}
                                    disabled={profileLoading}
                                    placeholder={t('profile.placeholderFullName')}
                                />
                            </div>
                            <div className={styles.formGroup}>
                                <label className={styles.label}>{t('profile.email')}</label>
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
                                    <X size={14} /> {t('profile.cancelBtn')}
                                </button>
                                <button type="submit" className={styles.submitBtn} disabled={profileLoading}>
                                    <Save size={16} />
                                    {profileLoading ? t('profile.saving') : t('profile.saveChanges')}
                                </button>
                            </div>
                        </form>
                    ) : (
                        <div className={styles.infoGrid}>
                            <div className={styles.infoRow}>
                                <div className={styles.infoLabel}>
                                    <User size={16} />
                                    {t('profile.fullName')}
                                </div>
                                <div className={styles.infoValue}>{user.fullName || t('profile.notAvailable')}</div>
                            </div>
                            <div className={styles.infoRow}>
                                <div className={styles.infoLabel}>
                                    <Mail size={16} />
                                    {t('profile.email')}
                                </div>
                                <div className={styles.infoValue}>{user.email}</div>
                            </div>
                            <div className={styles.infoRow}>
                                <div className={styles.infoLabel}>
                                    <Key size={16} />
                                    {t('profile.userId')}
                                </div>
                                <div className={styles.infoValue}>{user.userId}</div>
                            </div>
                        </div>
                    )}
                </div>

                {/* Change Password */}
                <div className={styles.section}>
                    <h2 className={styles.sectionTitle}>{t('profile.securityTitle')}</h2>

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
                            <label className={styles.label}>{t('profile.currentPassword')}</label>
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
                            <label className={styles.label}>{t('profile.newPasswordLabel')}</label>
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
                            <label className={styles.label}>{t('profile.confirmNewPassword')}</label>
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
                            {pwLoading ? t('profile.updating') : t('profile.updatePassword')}
                        </button>
                    </form>
                </div>
            </div>
        </div>
    );
}
