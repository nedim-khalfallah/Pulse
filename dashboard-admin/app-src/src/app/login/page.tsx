'use client';

import { useState, useEffect } from 'react';
import { useRouter } from 'next/navigation';
import { Mail, Lock, Eye, EyeOff, ArrowLeft, CheckCircle } from 'lucide-react';
import Image from 'next/image';
import styles from './login.module.css';

// ─── Forgot Password Panel ────────────────────────────────────────────────────

function ForgotPasswordPanel({ onBack }: { onBack: () => void }) {
    const [email, setEmail] = useState('');
    const [loading, setLoading] = useState(false);
    const [sent, setSent] = useState(false);
    const [devResetUrl, setDevResetUrl] = useState('');
    const [error, setError] = useState('');

    const handleSubmit = async (e: React.FormEvent) => {
        e.preventDefault();
        setLoading(true);
        setError('');
        try {
            const { authService } = await import('@/lib/api-services');
            const res = await authService.forgotPassword(email);
            setSent(true);
            // Dev mode: backend returns the reset URL directly when email isn't sent
            if (res.resetUrl) setDevResetUrl(res.resetUrl);
        } catch (err: any) {
            const msg = err?.response?.data?.message || err?.message || 'Something went wrong. Please try again.';
            setError(msg);
        } finally {
            setLoading(false);
        }
    };

    if (sent) {
        return (
            <div className={styles.forgotPanel}>
                <div className={styles.successIcon}>
                    <CheckCircle size={36} />
                </div>
                <h2 className={styles.forgotTitle}>Check your email</h2>
                <p className={styles.forgotSubtitle}>
                    If an account exists for <strong>{email}</strong>, a password reset link has been sent. Check your inbox and follow the instructions.
                </p>
                {devResetUrl && (
                    <div style={{
                        background: 'rgba(255,255,255,0.04)',
                        border: '1px solid rgba(255,255,255,0.12)',
                        borderRadius: '10px',
                        padding: '0.875rem 1rem',
                    }}>
                        <p style={{ fontSize: '0.75rem', color: 'rgba(255,255,255,0.4)', marginBottom: '0.5rem', fontWeight: 600, textTransform: 'uppercase', letterSpacing: '0.05em' }}>
                            ⚙️ Dev mode — Email not configured
                        </p>
                        <p style={{ fontSize: '0.8125rem', color: 'rgba(255,255,255,0.5)', marginBottom: '0.625rem', lineHeight: 1.5 }}>
                            Use this link to reset the password directly:
                        </p>
                        <a
                            href={devResetUrl}
                            style={{
                                display: 'block',
                                fontSize: '0.8rem',
                                color: 'rgba(255,255,255,0.7)',
                                wordBreak: 'break-all',
                                textDecoration: 'underline',
                                lineHeight: 1.6,
                            }}
                        >
                            {devResetUrl}
                        </a>
                    </div>
                )}
                <button onClick={onBack} className={styles.submitButton} style={{ marginTop: devResetUrl ? '0' : '1.5rem' }}>
                    Back to Sign In
                </button>
            </div>
        );
    }

    return (
        <div className={styles.forgotPanel}>
            <button onClick={onBack} className={styles.backLink}>
                <ArrowLeft size={16} /> Back to Sign In
            </button>
            <h2 className={styles.forgotTitle}>Reset your password</h2>
            <p className={styles.forgotSubtitle}>
                Enter the email address associated with your account and we'll send you a reset link.
            </p>
            <form onSubmit={handleSubmit} className={styles.form}>
                <div className={styles.inputGroup}>
                    <label htmlFor="reset-email" className={styles.label}>Email Address</label>
                    <div className={styles.inputWrapper}>
                        <Mail size={18} className={styles.inputIcon} />
                        <input
                            id="reset-email"
                            type="email"
                            value={email}
                            onChange={e => setEmail(e.target.value)}
                            className={styles.input}
                            placeholder="admin@company.com"
                            required
                            autoComplete="email"
                        />
                    </div>
                </div>
                {error && <div className={styles.errorBox}>{error}</div>}
                <button type="submit" disabled={loading} className={styles.submitButton}>
                    {loading ? 'Sending…' : 'Send Reset Link'}
                </button>
            </form>
        </div>
    );
}

// ─── Login Form ───────────────────────────────────────────────────────────────

export default function LoginPage() {
    const router = useRouter();
    const [email, setEmail] = useState('');
    const [password, setPassword] = useState('');
    const [showPassword, setShowPassword] = useState(false);
    const [isLoading, setIsLoading] = useState(false);
    const [error, setError] = useState('');
    const [shake, setShake] = useState(false);
    const [showForgot, setShowForgot] = useState(false);

    // Pre-fill stored email if browser provides it
    useEffect(() => {
        const stored = localStorage.getItem('vg_last_email');
        if (stored) setEmail(stored);
    }, []);

    const triggerShake = () => {
        setShake(true);
        setTimeout(() => setShake(false), 600);
    };

    const handleSubmit = async (e: React.FormEvent) => {
        e.preventDefault();
        setIsLoading(true);
        setError('');

        try {
            const { authService } = await import('@/lib/api-services');
            const { setToken, setUser } = await import('@/lib/api-client');

            const response = await authService.login(email, password);

            // Remember the email for next login
            localStorage.setItem('vg_last_email', email);

            setToken(response.access_token);
            setUser(response.user);
            router.push('/');
        } catch (err: any) {
            const msg = err.response?.data?.message || 'Invalid email or password. Please try again.';
            setError(msg);
            setIsLoading(false);
            triggerShake();
        }
    };

    return (
        <div className={styles.loginPage}>
            <div className={`${styles.loginCard} ${shake ? styles.shake : ''}`}>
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
                    <p className={styles.subtitle}>Security Operations Platform</p>
                </div>

                {showForgot ? (
                    <ForgotPasswordPanel onBack={() => setShowForgot(false)} />
                ) : (
                    <form onSubmit={handleSubmit} className={styles.form} noValidate>
                        <div className={styles.inputGroup}>
                            <label htmlFor="email" className={styles.label}>Email Address</label>
                            <div className={styles.inputWrapper}>
                                <Mail size={18} className={styles.inputIcon} />
                                <input
                                    id="email"
                                    type="email"
                                    name="email"
                                    value={email}
                                    onChange={e => setEmail(e.target.value)}
                                    className={styles.input}
                                    placeholder="admin@company.com"
                                    required
                                    autoComplete="email"
                                />
                            </div>
                        </div>

                        <div className={styles.inputGroup}>
                            <div className={styles.labelRow}>
                                <label htmlFor="password" className={styles.label}>Password</label>
                                <button
                                    type="button"
                                    onClick={() => setShowForgot(true)}
                                    className={styles.forgotLink}
                                >
                                    Forgot password?
                                </button>
                            </div>
                            <div className={styles.inputWrapper}>
                                <Lock size={18} className={styles.inputIcon} />
                                <input
                                    id="password"
                                    type={showPassword ? 'text' : 'password'}
                                    name="password"
                                    value={password}
                                    onChange={e => setPassword(e.target.value)}
                                    className={styles.input}
                                    placeholder="••••••••"
                                    required
                                    autoComplete="current-password"
                                />
                                <button
                                    type="button"
                                    onClick={() => setShowPassword(v => !v)}
                                    className={styles.passwordToggle}
                                    title={showPassword ? 'Hide password' : 'Show password'}
                                >
                                    {showPassword ? <EyeOff size={18} /> : <Eye size={18} />}
                                </button>
                            </div>
                        </div>

                        {error && (
                            <div className={styles.errorBox}>
                                {error}
                            </div>
                        )}

                        <button
                            type="submit"
                            className={styles.submitButton}
                            disabled={isLoading}
                        >
                            {isLoading ? 'Signing in…' : 'Sign In'}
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
