'use client';

import { useState } from 'react';
import { useRouter } from 'next/navigation';
import { Mail, Lock, Eye, EyeOff, ArrowLeft, CheckCircle } from 'lucide-react';
import Image from 'next/image';
import styles from './login.module.css';
import { useAuth } from '@/lib/auth-context';
import { useTranslation } from '@/i18n/provider';

// ─── Forgot Password Panel ────────────────────────────────────────────────────

function ForgotPasswordPanel({ onBack }: { onBack: () => void }) {
    const { t } = useTranslation();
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
            const msg = err?.response?.data?.message || err?.message || t('auth.somethingWentWrong');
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
                <h2 className={styles.forgotTitle}>{t('auth.checkYourEmail')}</h2>
                <p className={styles.forgotSubtitle}>
                    {t('auth.resetLinkSentBefore')}<strong>{email}</strong>{t('auth.resetLinkSentAfter')}
                </p>
                 {devResetUrl && (
                    <div style={{
                        background: 'var(--bg-tertiary)',
                        border: '1px solid var(--border-secondary)',
                        borderRadius: '10px',
                        padding: '0.875rem 1rem',
                    }}>
                        <p style={{ fontSize: '0.75rem', color: 'var(--text-tertiary)', marginBottom: '0.5rem', fontWeight: 600, textTransform: 'uppercase', letterSpacing: '0.05em' }}>
                            {t('auth.devModeEmailNotConfigured')}
                        </p>
                        <p style={{ fontSize: '0.8125rem', color: 'var(--text-secondary)', marginBottom: '0.625rem', lineHeight: 1.5 }}>
                            {t('auth.useLinkToResetDirectly')}
                        </p>
                        <a
                            href={devResetUrl}
                            style={{
                                display: 'block',
                                fontSize: '0.8rem',
                                color: 'var(--color-sage)',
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
                    {t('auth.backToSignIn')}
                </button>
            </div>
        );
    }

    return (
        <div className={styles.forgotPanel}>
            <button onClick={onBack} className={styles.backLink}>
                <ArrowLeft size={16} /> {t('auth.backToSignIn')}
            </button>
            <h2 className={styles.forgotTitle}>{t('auth.resetYourPassword')}</h2>
            <p className={styles.forgotSubtitle}>
                {t('auth.enterEmailResetLink')}
            </p>
            <form onSubmit={handleSubmit} className={styles.form}>
                <div className={styles.inputGroup}>
                    <label htmlFor="reset-email" className={styles.label}>{t('auth.emailAddress')}</label>
                    <div className={styles.inputWrapper}>
                        <Mail size={18} className={styles.inputIcon} />
                        <input
                            id="reset-email"
                            type="email"
                            name="email"
                            value={email}
                            onChange={e => setEmail(e.target.value)}
                            className={styles.input}
                            placeholder={t('auth.emailPlaceholder')}
                            required
                            autoComplete="email"
                        />
                    </div>
                </div>
                {error && <div className={styles.errorBox}>{error}</div>}
                <button type="submit" disabled={loading} className={styles.submitButton}>
                    {loading ? t('auth.sending') : t('auth.sendResetLink')}
                </button>
            </form>
        </div>
    );
}

// ─── Login Form ───────────────────────────────────────────────────────────────

export default function LoginPage() {
    const { t } = useTranslation();
    const router = useRouter();
    const { login } = useAuth();
    const [email, setEmail] = useState('');
    const [password, setPassword] = useState('');
    const [showPassword, setShowPassword] = useState(false);
    const [isLoading, setIsLoading] = useState(false);
    const [error, setError] = useState('');
    const [shake, setShake] = useState(false);
    const [showForgot, setShowForgot] = useState(false);

    const triggerShake = () => {
        setShake(true);
        setTimeout(() => setShake(false), 600);
    };

    const handleSubmit = async (e: React.FormEvent) => {
        e.preventDefault();
        setIsLoading(true);
        setError('');

        try {
            await login(email, password);

            router.push('/');
        } catch (err: any) {
            const msg = err.response?.data?.message || t('auth.invalidEmailOrPassword');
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
                            alt={t('auth.brandName')}
                            width={64}
                            height={64}
                            className="object-contain"
                        />
                    </div>
                    <h1 className={styles.title}>{t('auth.brandName')}</h1>
                    <p className={styles.subtitle}>{t('auth.securityOperationsPlatform')}</p>
                </div>

                {showForgot ? (
                    <ForgotPasswordPanel onBack={() => setShowForgot(false)} />
                ) : (
                    <form onSubmit={handleSubmit} className={styles.form} noValidate>
                        <div className={styles.inputGroup}>
                            <label htmlFor="email" className={styles.label}>{t('auth.emailAddress')}</label>
                            <div className={styles.inputWrapper}>
                                <Mail size={18} className={styles.inputIcon} />
                                <input
                                    id="email"
                                    type="email"
                                    name="email"
                                    value={email}
                                    onChange={e => setEmail(e.target.value)}
                                    className={styles.input}
                                    placeholder={t('auth.emailPlaceholder')}
                                    required
                                    autoComplete="username"
                                />
                            </div>
                        </div>

                        <div className={styles.inputGroup}>
                            <div className={styles.labelRow}>
                                <label htmlFor="password" className={styles.label}>{t('auth.passwordLabel')}</label>
                                <button
                                    type="button"
                                    onClick={() => setShowForgot(true)}
                                    className={styles.forgotLink}
                                >
                                    {t('auth.forgotPasswordLink')}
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
                                    placeholder={t('auth.passwordPlaceholder')}
                                    required
                                    autoComplete="current-password"
                                />
                                <button
                                    type="button"
                                    onClick={() => setShowPassword(v => !v)}
                                    className={styles.passwordToggle}
                                    title={showPassword ? t('auth.hidePassword') : t('auth.showPassword')}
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
                            {isLoading ? t('auth.signingIn') : t('auth.signIn')}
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
