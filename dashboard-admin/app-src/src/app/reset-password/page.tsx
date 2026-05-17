'use client';

import { Suspense } from 'react';
import { useState, useEffect } from 'react';
import { useRouter, useSearchParams } from 'next/navigation';
import { Lock, Eye, EyeOff, CheckCircle, XCircle } from 'lucide-react';
import Image from 'next/image';
import styles from '../login/login.module.css';

function ResetPasswordContent() {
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
            setValidationError('Password must be at least 8 characters.');
            return;
        }
        if (newPassword !== confirmPassword) {
            setValidationError('Passwords do not match.');
            return;
        }

        setLoading(true);
        try {
            const { authService } = await import('@/lib/api-services');
            const res = await authService.resetPassword(email, token, newPassword);
            setResult({ ok: true, msg: res.message || 'Password reset successfully.' });
        } catch (err: any) {
            const msg = err.response?.data?.message || 'Reset failed. The link may be expired or invalid.';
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
                            alt="Pulse"
                            width={64}
                            height={64}
                            className="object-contain"
                        />
                    </div>
                    <h1 className={styles.title}>Pulse</h1>
                    <p className={styles.subtitle}>Password Reset</p>
                </div>

                {!isValidLink ? (
                    <div style={{ textAlign: 'center', padding: '1rem 0' }}>
                        <XCircle size={48} style={{ color: 'rgba(239,68,68,0.7)', margin: '0 auto 1rem' }} />
                        <p style={{ color: 'rgba(255,255,255,0.6)', fontSize: '0.9375rem', marginBottom: '1.5rem' }}>
                            This reset link is invalid or has expired. Please request a new one.
                        </p>
                        <button onClick={() => router.push('/login')} className={styles.submitButton}>
                            Back to Sign In
                        </button>
                    </div>
                ) : result ? (
                    <div style={{ textAlign: 'center', padding: '1rem 0' }}>
                        {result.ok
                            ? <CheckCircle size={48} style={{ color: 'rgba(74,222,128,0.8)', margin: '0 auto 1rem' }} />
                            : <XCircle size={48} style={{ color: 'rgba(239,68,68,0.7)', margin: '0 auto 1rem' }} />
                        }
                        <p style={{ color: 'rgba(255,255,255,0.7)', fontSize: '0.9375rem', marginBottom: '1.5rem', lineHeight: 1.5 }}>
                            {result.msg}
                        </p>
                        {result.ok
                            ? <button onClick={() => router.push('/login')} className={styles.submitButton}>Sign In</button>
                            : <button onClick={() => setResult(null)} className={styles.submitButton}>Try Again</button>
                        }
                    </div>
                ) : (
                    <form onSubmit={handleSubmit} className={styles.form} noValidate>
                        <p style={{ color: 'rgba(255,255,255,0.5)', fontSize: '0.875rem', textAlign: 'center', marginTop: '-0.5rem' }}>
                            Resetting password for <strong style={{ color: 'rgba(255,255,255,0.8)' }}>{email}</strong>
                        </p>

                        <div className={styles.inputGroup}>
                            <label htmlFor="new-password" className={styles.label}>New Password</label>
                            <div className={styles.inputWrapper}>
                                <Lock size={18} className={styles.inputIcon} />
                                <input
                                    id="new-password"
                                    type={showPassword ? 'text' : 'password'}
                                    value={newPassword}
                                    onChange={e => setNewPassword(e.target.value)}
                                    className={styles.input}
                                    placeholder="Min. 8 characters"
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
                            <label htmlFor="confirm-password" className={styles.label}>Confirm Password</label>
                            <div className={styles.inputWrapper}>
                                <Lock size={18} className={styles.inputIcon} />
                                <input
                                    id="confirm-password"
                                    type={showPassword ? 'text' : 'password'}
                                    value={confirmPassword}
                                    onChange={e => setConfirmPassword(e.target.value)}
                                    className={styles.input}
                                    placeholder="Repeat password"
                                    required
                                    autoComplete="new-password"
                                />
                            </div>
                        </div>

                        {validationError && (
                            <div className={styles.errorBox}>{validationError}</div>
                        )}

                        <button type="submit" disabled={loading} className={styles.submitButton}>
                            {loading ? 'Resetting…' : 'Reset Password'}
                        </button>
                    </form>
                )}

                <div className={styles.footer}>
                    <p>Secure access for authorized personnel only</p>
                </div>
            </div>
        </div>
    );
}

export default function ResetPasswordPage() {
    return (
        <Suspense fallback={<div style={{ minHeight: '100vh', background: '#000' }} />}>
            <ResetPasswordContent />
        </Suspense>
    );
}
