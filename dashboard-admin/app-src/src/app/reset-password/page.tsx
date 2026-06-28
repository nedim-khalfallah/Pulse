'use client';

import { Suspense } from 'react';
import { useState, useEffect } from 'react';
import { useRouter, useSearchParams } from 'next/navigation';
import { Lock, Eye, EyeOff, CheckCircle, XCircle } from 'lucide-react';
import Image from 'next/image';
import styles from '../login/login.module.css';
import { useTranslation } from '@/i18n/provider';

function ResetPasswordContent() {
    const { t } = useTranslation();
    const router = useRouter();
    const searchParams = useSearchParams();
    const token = searchParams.get('token') || '';
    const email = searchParams.get('email') || '';

    const [newPassword, setNewPassword] = useState('');
    const [confirmPassword, setConfirmPassword] = useState('');
    const [showPassword, setShowPassword] = useState(false);
    const [loading, setLoading] = useState(false);
    const [result, setResult] = useState<{ ok: boolean; msg: string } | null>(null);
    const [validationError, setValidationError] = useState('');

    // Validate token presence
    const isValidLink = !!(token && email);

    const handleSubmit = async (e: React.FormEvent) => {
        e.preventDefault();
        setValidationError('');

        if (newPassword.length < 8) {
            setValidationError(t('auth.passwordLengthError'));
            return;
        }
        if (newPassword !== confirmPassword) {
            setValidationError(t('auth.passwordsDoNotMatch'));
            return;
        }

        setLoading(true);
        try {
            const { authService } = await import('@/lib/api-services');
            const res = await authService.resetPassword(email, token, newPassword);
            setResult({ ok: true, msg: res.message || t('auth.passwordResetSuccess') });
        } catch (err: any) {
            const msg = err.response?.data?.message || t('auth.resetFailedExpiredOrInvalid');
            setResult({ ok: false, msg });
        } finally {
            setLoading(false);
        }
    };

    return (
        <div className={styles.loginPage}>
            <div className={styles.loginCard}>
                {/* Logo */}
                <div className={styles.logoSection}>
                    <div className={styles.logo}>
                        <Image
                            src="/pulse-logo-icon.png"
                            alt={t('auth.brandName')}
                            width={64}
                            height={64}
                            className="object-contain"
                        />
                    </div>
                    <h1 className={styles.title}>{t('auth.brandName')}</h1>
                    <p className={styles.subtitle}>{t('auth.passwordResetTitle')}</p>
                </div>

                {!isValidLink ? (
                    <div style={{ textAlign: 'center', padding: '1rem 0' }}>
                        <XCircle size={48} style={{ color: 'var(--status-critical)', margin: '0 auto 1rem' }} />
                        <p style={{ color: 'var(--text-secondary)', fontSize: '0.9375rem', marginBottom: '1.5rem' }}>
                            {t('auth.invalidOrExpiredLink')}
                        </p>
                        <button onClick={() => router.push('/login')} className={styles.submitButton}>
                            {t('auth.backToSignIn')}
                        </button>
                    </div>
                ) : result ? (
                    <div style={{ textAlign: 'center', padding: '1rem 0' }}>
                        {result.ok
                            ? <CheckCircle size={48} style={{ color: 'var(--status-success)', margin: '0 auto 1rem' }} />
                            : <XCircle size={48} style={{ color: 'var(--status-critical)', margin: '0 auto 1rem' }} />
                        }
                        <p style={{ color: 'var(--text-secondary)', fontSize: '0.9375rem', marginBottom: '1.5rem', lineHeight: 1.5 }}>
                            {result.msg}
                        </p>
                        {result.ok
                            ? <button onClick={() => router.push('/login')} className={styles.submitButton}>{t('auth.signIn')}</button>
                            : <button onClick={() => setResult(null)} className={styles.submitButton}>{t('auth.tryAgain')}</button>
                        }
                    </div>
                ) : (
                    <form onSubmit={handleSubmit} className={styles.form} noValidate>
                        <p style={{ color: 'var(--text-tertiary)', fontSize: '0.875rem', textAlign: 'center', marginTop: '-0.5rem' }}>
                            {t('auth.resettingPasswordFor')}<strong style={{ color: 'var(--text-primary)' }}>{email}</strong>
                        </p>
                        <div className={styles.inputGroup}>
                            <label htmlFor="new-password" className={styles.label}>{t('auth.newPassword')}</label>
                            <div className={styles.inputWrapper}>
                                <Lock size={18} className={styles.inputIcon} />
                                <input
                                    id="new-password"
                                    type={showPassword ? 'text' : 'password'}
                                    value={newPassword}
                                    onChange={e => setNewPassword(e.target.value)}
                                    className={styles.input}
                                    placeholder={t('auth.newPasswordPlaceholder')}
                                    required
                                    autoComplete="new-password"
                                />
                                <button
                                    type="button"
                                    onClick={() => setShowPassword(v => !v)}
                                    className={styles.passwordToggle}
                                >
                                    {showPassword ? <EyeOff size={18} /> : <Eye size={18} />}
                                </button>
                            </div>
                        </div>

                        <div className={styles.inputGroup}>
                            <label htmlFor="confirm-password" className={styles.label}>{t('auth.confirmPassword')}</label>
                            <div className={styles.inputWrapper}>
                                <Lock size={18} className={styles.inputIcon} />
                                <input
                                    id="confirm-password"
                                    type={showPassword ? 'text' : 'password'}
                                    value={confirmPassword}
                                    onChange={e => setConfirmPassword(e.target.value)}
                                    className={styles.input}
                                    placeholder={t('auth.repeatPasswordPlaceholder')}
                                    required
                                    autoComplete="new-password"
                                />
                            </div>
                        </div>

                        {validationError && (
                            <div className={styles.errorBox}>{validationError}</div>
                        )}

                        <button type="submit" disabled={loading} className={styles.submitButton}>
                            {loading ? t('auth.resetting') : t('auth.resetPassword')}
                        </button>
                    </form>
                )}

                <div className={styles.footer}>
                    <p>{t('auth.secureAccessOnly')}</p>
                </div>
            </div>
        </div>
    );
}

export default function ResetPasswordPage() {
    return (
        <Suspense fallback={<div style={{ minHeight: '100vh', background: 'var(--bg-primary)' }} />}>
            <ResetPasswordContent />
        </Suspense>
    );
}
