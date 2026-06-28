'use client';

import { useState, useEffect } from 'react';
import { useAuth } from '@/lib/auth-context';
import { 
    subscriptionService, 
    accountService, 
    usersService, 
    sensorsService 
} from '@/lib/api-services';
import { 
    Building, CreditCard, Users, Download, Plus, Trash, 
    Loader2, CheckCircle2, XCircle, AlertCircle, Key, RefreshCw,
    HelpCircle, Mail, MapPin, Phone, Shield, FileText, Check, X,
    ChevronRight, ArrowUpRight, UserPlus, Edit2, Trash2
} from 'lucide-react';
import Badge from '@/components/ui/Badge';
import { useTranslation } from '@/i18n/provider';
import styles from './settings.module.css';

type TabType = 'org' | 'billing' | 'users' | 'agents';

export default function SettingsPage() {
    const { user } = useAuth();
    const { t } = useTranslation();
    const [activeTab, setActiveTab] = useState<TabType>('org');
    
    // Core data states
    const [clientData, setClientData] = useState<any>(null);
    const [invoices, setInvoices] = useState<any[]>([]);
    const [usage, setUsage] = useState<any>(null);
    const [users, setUsers] = useState<any[]>([]);
    const [loading, setLoading] = useState(true);
    const [error, setError] = useState('');
    
    // User management Modal / Form states
    const [modalMode, setModalMode] = useState<'create' | 'edit' | null>(null);
    const [editingUser, setEditingUser] = useState<any | null>(null);
    const [deleteConfirm, setDeleteConfirm] = useState<string | null>(null);
    const [actionLoading, setActionLoading] = useState(false);
    
    const [formEmail, setFormEmail] = useState('');
    const [formPassword, setFormPassword] = useState('');
    const [formFullName, setFormFullName] = useState('');
    const [formRole, setFormRole] = useState('admin');
    const [formError, setFormError] = useState('');

    // Upgrade/Cancel Modal / Form states
    const [upgradePlan, setUpgradePlan] = useState('business');
    const [upgradeNotes, setUpgradeNotes] = useState('');
    const [upgradeLoading, setUpgradeLoading] = useState(false);
    const [upgradeMessage, setUpgradeMessage] = useState({ type: '', text: '' });
    const [showUpgradeModal, setShowUpgradeModal] = useState(false);
    
    const [cancelReason, setCancelReason] = useState('');
    const [cancelLoading, setCancelLoading] = useState(false);
    const [cancelMessage, setCancelMessage] = useState({ type: '', text: '' });
    const [showCancelModal, setShowCancelModal] = useState(false);
    
    const [installerLink, setInstallerLink] = useState('');
    const [installerLoading, setInstallerLoading] = useState(false);
    const [installerExpiry, setInstallerExpiry] = useState<string | null>(null);

    // Expected Countries configuration states
    const [expectedCountries, setExpectedCountries] = useState<string[]>([]);
    const [newCountryCode, setNewCountryCode] = useState('');
    const [settingsSaveLoading, setSettingsSaveLoading] = useState(false);
    const [settingsMessage, setSettingsMessage] = useState({ type: '', text: '' });

    const handleAddCountry = () => {
        const code = newCountryCode.trim().toUpperCase();
        if (!code) return;
        if (code.length !== 2) {
            alert(t('settings.geolocation.alerts.lengthError'));
            return;
        }
        if (expectedCountries.includes(code)) {
            alert(t('settings.geolocation.alerts.alreadyExists'));
            return;
        }
        setExpectedCountries([...expectedCountries, code]);
        setNewCountryCode('');
    };

    const handleRemoveCountry = (code: string) => {
        setExpectedCountries(expectedCountries.filter(c => c !== code));
    };

    const handleSaveSettings = async () => {
        if (!user?.clientId) return;
        setSettingsSaveLoading(true);
        setSettingsMessage({ type: '', text: '' });
        try {
            await subscriptionService.updateClientSettings(user.clientId, {
                expectedCountries
            });
            setSettingsMessage({ type: 'success', text: t('settings.geolocation.alerts.saveSuccess') });
            setTimeout(() => setSettingsMessage({ type: '', text: '' }), 4000);
        } catch (err: any) {
            console.error(t('settings.errors.saveSettingsFailed'), err);
            setSettingsMessage({ type: 'error', text: err.message || t('settings.geolocation.alerts.saveError') });
        } finally {
            setSettingsSaveLoading(false);
        }
    };

    // Refresh function
    const fetchData = async () => {
        if (!user?.clientId) return;
        try {
            setError('');
            const [client, invoiceList, usageStats] = await Promise.all([
                subscriptionService.getClientSubscription(user.clientId),
                accountService.getInvoices(),
                accountService.getUsage()
            ]);
            setClientData(client);
            setInvoices(invoiceList);
            setUsage(usageStats);
            setExpectedCountries(client.settings?.expected_countries || ["GB", "US", "DE", "NL", "IE", "FR", "AU", "CA", "SE", "NO", "DK", "FI"]);
            
            // Fetch full users list defensively
            try {
                const usersList = await usersService.getUsers();
                setUsers(usersList);
            } catch (err) {
                console.error(t('settings.errors.loadUsersFailed'), err);
                if (client.users) {
                    setUsers(client.users.map((u: any) => ({
                        id: u.id,
                        email: u.email,
                        username: u.fullName || u.email.split('@')[0],
                        role: u.role || 'user',
                        createdAt: u.createdAt,
                        lastLogin: u.lastLogin
                    })));
                }
            }
        } catch (err: any) {
            console.error(t('settings.errors.loadSettingsFailed'), err);
            setError(err?.message || t('settings.unexpectedErrorLoading'));
        } finally {
            setLoading(false);
        }
    };

    useEffect(() => {
        fetchData();
    }, [user]);

    // User management modal actions
    const openCreate = () => {
        setFormEmail('');
        setFormPassword('');
        setFormFullName('');
        setFormRole('admin');
        setFormError('');
        setEditingUser(null);
        setModalMode('create');
    };

    const openEdit = (u: any) => {
        setFormEmail(u.email);
        setFormPassword('');
        setFormFullName(u.fullName || u.username || '');
        setFormRole(u.role);
        setFormError('');
        setEditingUser(u);
        setModalMode('edit');
    };

    const closeModal = () => {
        setModalMode(null);
        setEditingUser(null);
        setFormError('');
    };

    const handleUserSubmit = async (e: React.FormEvent) => {
        e.preventDefault();
        setFormError('');
        setActionLoading(true);

        try {
            if (modalMode === 'create') {
                if (!formEmail || !formPassword) {
                    setFormError(t('settings.modals.user.emailPasswordRequired'));
                    setActionLoading(false);
                    return;
                }
                const newUser = await usersService.createUser({
                    email: formEmail,
                    password: formPassword,
                    fullName: formFullName || undefined,
                    role: formRole,
                });
                setUsers(prev => [newUser, ...prev]);
            } else if (modalMode === 'edit' && editingUser) {
                const updated = await usersService.updateUser(editingUser.id, {
                    fullName: formFullName || undefined,
                    role: formRole,
                    email: formEmail !== editingUser.email ? formEmail : undefined,
                });
                setUsers(prev => prev.map(u => u.id === updated.id ? updated : u));
            }
            closeModal();
            await fetchData(); // refresh seat quota usage
        } catch (err: any) {
            setFormError(err.response?.data?.message || err?.message || t('settings.modals.user.operationFailed'));
        } finally {
            setActionLoading(false);
        }
    };

    const handleUserDelete = async (userId: string) => {
        setActionLoading(true);
        try {
            await usersService.deleteUser(userId);
            setUsers(prev => prev.filter(u => u.id !== userId));
            setDeleteConfirm(null);
            await fetchData(); // refresh seat quota usage
        } catch (err: any) {
            alert(err.response?.data?.message || err?.message || t('settings.users.deleteFailed'));
        } finally {
            setActionLoading(false);
        }
    };

    // Remove Agent
    const handleRemoveAgent = async (sensorId: number, hostname: string) => {
        if (!window.confirm(t('settings.agents.decommissionConfirm', { hostname }))) return;
        try {
            await sensorsService.deleteSensor(sensorId);
            await fetchData();
        } catch (err: any) {
            alert(err?.message || t('settings.agents.decommissionFailed'));
        }
    };

    // Request Upgrade
    const handleRequestUpgrade = async (e: React.FormEvent) => {
        e.preventDefault();
        setUpgradeLoading(true);
        setUpgradeMessage({ type: '', text: '' });
        try {
            await accountService.requestUpgrade(upgradePlan, upgradeNotes);
            setUpgradeMessage({ type: 'success', text: t('settings.modals.upgrade.successMessage') });
            setUpgradeNotes('');
            setTimeout(() => {
                setShowUpgradeModal(false);
                setUpgradeMessage({ type: '', text: '' });
            }, 3000);
        } catch (err: any) {
            setUpgradeMessage({ type: 'error', text: err?.message || t('settings.modals.upgrade.errorMessage') });
        } finally {
            setUpgradeLoading(false);
        }
    };

    // Request Cancellation
    const handleRequestCancellation = async (e: React.FormEvent) => {
        e.preventDefault();
        setCancelLoading(true);
        setCancelMessage({ type: '', text: '' });
        try {
            await accountService.requestCancellation(cancelReason);
            setCancelMessage({ type: 'success', text: t('settings.modals.cancel.successMessage') });
            setCancelReason('');
            setTimeout(() => {
                setShowCancelModal(false);
                setCancelMessage({ type: '', text: '' });
            }, 3000);
        } catch (err: any) {
            setCancelMessage({ type: 'error', text: err?.message || t('settings.modals.cancel.errorMessage') });
        } finally {
            setCancelLoading(false);
        }
    };

    // Generate Installer Link
    const handleGenerateInstallerLink = async () => {
        setInstallerLoading(true);
        try {
            const data = await accountService.generateInstallerLink();
            setInstallerLink(data.downloadUrl);
            if (data.expiresAt) {
                setInstallerExpiry(new Date(data.expiresAt).toLocaleString());
            }
        } catch (err: any) {
            alert(t('settings.agents.generateFailed') + (err?.message || 'Unknown error'));
        } finally {
            setInstallerLoading(false);
        }
    };

    const getRoleBadgeVariant = (role: string) => {
        if (role === 'superadmin') return 'critical';
        if (role === 'admin') return 'high';
        return 'default';
    };

    if (loading) {
        return (
            <div className={styles.loadingPage}>
                <Loader2 className={styles.spinner} size={48} />
                <p>{t('settings.loadingWorkspaceSettings')}</p>
            </div>
        );
    }

    if (error || !clientData) {
        return (
            <div className={styles.settingsContainer}>
                <div className={styles.errorBanner}>
                    <AlertCircle size={24} />
                    <div>
                        <h3>{t('settings.failedToLoadSettings')}</h3>
                        <p>{error || t('settings.unexpectedErrorLoading')}</p>
                    </div>
                </div>
            </div>
        );
    }

    // Plan stats
    const plan = clientData.pricingPlan || {};
    const overrides = clientData.customPlanOverrides || {};
    const maxSensors = overrides.maxSensors ?? clientData.maxSensors ?? plan.sensors ?? 10;
    const maxUsers = overrides.maxUsers ?? clientData.maxUsers ?? plan.users ?? 5;
    const activeSensors = clientData.sensors?.length || 0;
    const activeUsers = users.length || clientData.users?.length || 0;

    return (
        <div className={styles.settingsContainer}>
            {/* Header */}
            <div className={styles.titleContainer}>
                <h1 className={styles.pageTitle}>{t('settings.pageTitle')}</h1>
                <p className={styles.pageSubtitle}>
                    {t('settings.pageSubtitle')}
                </p>
            </div>

            {/* Horizontal Top Tabs */}
            <div className={styles.topFilterBar}>
                <div className={styles.statusTabs}>
                    {(['org', 'billing', 'users', 'agents'] as const).map(tab => (
                        <button
                            key={tab}
                            className={`${styles.tabBtn} ${activeTab === tab ? styles.tabBtnActive : ''}`}
                            onClick={() => setActiveTab(tab)}
                        >
                            {tab === 'org' && t('settings.tabs.org')}
                            {tab === 'billing' && t('settings.tabs.billing')}
                            {tab === 'users' && t('settings.tabs.users')}
                            {tab === 'agents' && t('settings.tabs.agents')}
                        </button>
                    ))}
                </div>
            </div>

            {/* Tab content area */}
            <div className={styles.tabContent}>
                {/* 1. ORG TAB */}
                {activeTab === 'org' && (
                    <div className={styles.tabStack}>
                        <div className={styles.card}>
                            <h2 className={styles.cardTitle}>{t('settings.org.title')}</h2>
                            <p className={styles.cardSubtitle}>{t('settings.org.subtitle')}</p>
                            
                            <div className={styles.orgGrid}>
                                <div className={styles.orgLogoSection}>
                                    <div className={styles.avatarPlaceholder}>
                                        {clientData.name.charAt(0).toUpperCase()}
                                    </div>
                                    <div>
                                        <h3 className={styles.orgName}>{clientData.name}</h3>
                                        <p className={styles.orgSlug}>{t('settings.org.workspaceSlug')}: <strong className={styles.monospace}>{clientData.slug}</strong></p>
                                    </div>
                                </div>

                                <div className={styles.divider} />

                                <div className={styles.detailsList}>
                                    <div className={styles.detailItem}>
                                        <Mail className={styles.detailIcon} size={16} />
                                        <div>
                                            <span className={styles.detailLabel}>{t('settings.org.primaryContactEmail')}</span>
                                            <span className={styles.detailValue}>{clientData.contactEmail || t('settings.org.notConfigured')}</span>
                                        </div>
                                    </div>
                                    <div className={styles.detailItem}>
                                        <Phone className={styles.detailIcon} size={16} />
                                        <div>
                                            <span className={styles.detailLabel}>{t('settings.org.contactPhone')}</span>
                                            <span className={styles.detailValue}>{clientData.contactPhone || t('settings.org.notConfigured')}</span>
                                        </div>
                                    </div>
                                    <div className={styles.detailItem}>
                                        <MapPin className={styles.detailIcon} size={16} />
                                        <div>
                                            <span className={styles.detailLabel}>{t('settings.org.businessAddress')}</span>
                                            <span className={styles.detailValue}>{clientData.address || t('settings.org.notConfigured')}</span>
                                        </div>
                                    </div>
                                    <div className={styles.detailItem}>
                                        <Key className={styles.detailIcon} size={16} />
                                        <div>
                                            <span className={styles.detailLabel}>{t('settings.org.apiRegistrationKey')}</span>
                                            <span className={`${styles.detailValue} ${styles.monospace}`}>{clientData.apiKey || t('settings.org.none')}</span>
                                        </div>
                                    </div>
                                </div>
                            </div>
                        </div>

                        {/* Expected Geolocation Rules */}
                        <div className={styles.card}>
                            <h2 className={styles.cardTitle}>{t('settings.geolocation.title')}</h2>
                            <p className={styles.cardSubtitle}>
                                {t('settings.geolocation.subtitle')}
                            </p>
                            
                            <div className={styles.expectedCountriesWidget}>
                                <div className={styles.countryBadgesGrid}>
                                    {expectedCountries.map((code) => (
                                        <span key={code} className={styles.countryBadge}>
                                            <span>{code}</span>
                                            <button 
                                                type="button" 
                                                className={styles.countryBadgeRemove}
                                                onClick={() => handleRemoveCountry(code)}
                                            >
                                                <X size={12} />
                                            </button>
                                        </span>
                                    ))}
                                </div>

                                <div className={styles.addCountryForm}>
                                    <div className={styles.addCountryInputWrapper}>
                                        <label className={styles.label}>{t('settings.geolocation.addCountryCodeLabel')}</label>
                                        <div style={{ display: 'flex', gap: '8px' }}>
                                            <input 
                                                type="text" 
                                                className={styles.input}
                                                placeholder={t('settings.geolocation.countryCodePlaceholder')} 
                                                maxLength={2}
                                                value={newCountryCode}
                                                onChange={(e) => setNewCountryCode(e.target.value)}
                                            />
                                            <button 
                                                type="button" 
                                                className={styles.secondaryBtn}
                                                onClick={handleAddCountry}
                                            >
                                                {t('settings.geolocation.addButton')}
                                            </button>
                                        </div>
                                    </div>
                                </div>

                                {settingsMessage.text && (
                                    <div className={`${styles.inlineAlert} ${
                                        settingsMessage.type === 'success' ? styles.alertSuccess : styles.alertError
                                    }`} style={{ marginTop: '1rem' }}>
                                        {settingsMessage.type === 'success' ? <CheckCircle2 size={16} /> : <XCircle size={16} />}
                                        <span>{settingsMessage.text}</span>
                                    </div>
                                )}

                                <button 
                                    type="button" 
                                    className={styles.primaryBtn}
                                    disabled={settingsSaveLoading}
                                    onClick={handleSaveSettings}
                                    style={{ marginTop: '1.5rem', alignSelf: 'flex-start' }}
                                >
                                    {settingsSaveLoading ? <Loader2 className={styles.spin} size={14} /> : <Check size={14} />}
                                    <span>{t('settings.geolocation.saveButton')}</span>
                                </button>
                            </div>
                        </div>
                    </div>
                )}

                {/* 2. SUBSCRIPTION & BILLING TAB */}
                {activeTab === 'billing' && (
                    <div className={styles.tabStack}>
                        {/* Current Plan status */}
                        <div className={styles.card}>
                            <div className={styles.planHeaderBlock}>
                                <div>
                                    <h2 className={styles.cardTitle}>{t('settings.billing.currentSubscription')}</h2>
                                    <p className={styles.cardSubtitle}>{t('settings.billing.subscriptionSubtitle')}</p>
                                </div>
                                <span className={`${styles.statusBadge} ${clientData.isActive ? styles.statusBadgeActive : styles.statusBadgeSuspended}`}>
                                    {clientData.subscriptionStatus ? t('settings.billing.subscriptionStatuses.' + clientData.subscriptionStatus.toLowerCase()) : ''}
                                </span>
                            </div>

                            <div className={styles.planSummaryGrid}>
                                <div className={styles.planMetric}>
                                    <span className={styles.metricLabel}>{t('settings.billing.planLevel')}</span>
                                    <span className={styles.metricValue}>
                                        {t('settings.billing.planNames.' + (plan.name || 'starter').toLowerCase())}
                                    </span>
                                </div>
                                <div className={styles.planMetric}>
                                    <span className={styles.metricLabel}>{t('settings.billing.cycle')}</span>
                                    <span className={styles.metricValue}>
                                        {clientData.subscriptionInterval === 'yr' ? t('settings.billing.yearly') : t('settings.billing.monthly')}
                                    </span>
                                </div>
                                <div className={styles.planMetric}>
                                    <span className={styles.metricLabel}>{t('settings.billing.renewalOrExpiry')}</span>
                                    <span className={styles.metricValue}>
                                        {clientData.expiresAt ? new Date(clientData.expiresAt).toLocaleDateString() : t('settings.billing.na')}
                                    </span>
                                </div>
                            </div>

                            <div className={styles.buttonGroup}>
                                <button 
                                    className={styles.primaryBtn}
                                    onClick={() => setShowUpgradeModal(true)}
                                >
                                    <RefreshCw size={14} />
                                    <span>{t('settings.billing.requestUpgradeBtn')}</span>
                                </button>
                                <button 
                                    className={styles.dangerBtnOutline}
                                    onClick={() => setShowCancelModal(true)}
                                >
                                    <X size={14} />
                                    <span>{t('settings.billing.cancelSubscriptionBtn')}</span>
                                </button>
                            </div>
                        </div>

                        {/* Invoices */}
                        <div className={styles.card}>
                            <h2 className={styles.cardTitle}>{t('settings.billing.billingAndInvoices')}</h2>
                            <p className={styles.cardSubtitle}>{t('settings.billing.billingSubtitle')}</p>

                            {invoices.length === 0 ? (
                                <div className={styles.emptyState}>
                                    <FileText size={48} className={styles.emptyStateIcon} />
                                    <p>{t('settings.billing.noInvoices')}</p>
                                </div>
                            ) : (
                                <div className={styles.tableWrapper}>
                                    <table className={styles.table}>
                                        <thead>
                                            <tr>
                                                <th>{t('settings.billing.invoiceId')}</th>
                                                <th>{t('settings.billing.date')}</th>
                                                <th>{t('settings.billing.plan')}</th>
                                                <th>{t('settings.billing.amount')}</th>
                                                <th>{t('settings.billing.status')}</th>
                                                <th>{t('settings.billing.actions')}</th>
                                            </tr>
                                        </thead>
                                        <tbody>
                                            {invoices.map((inv) => (
                                                <tr key={inv.id}>
                                                    <td className={styles.monospace}>{inv.id}</td>
                                                    <td>{inv.date}</td>
                                                    <td>{t('settings.billing.planNames.' + (inv.planName || 'starter').toLowerCase())}</td>
                                                    <td>{t('settings.billing.amountFormat', { amount: inv.amount.toFixed(2) })}</td>
                                                    <td>
                                                        <span className={`${styles.badge} ${
                                                            inv.status === 'paid' ? styles.badgePaid :
                                                            inv.status === 'pending' ? styles.badgePending : styles.badgeFailed
                                                        }`}>
                                                            {t('settings.billing.invoiceStatuses.' + inv.status)}
                                                        </span>
                                                    </td>
                                                    <td>
                                                        <button 
                                                            className={styles.actionLink}
                                                            onClick={() => alert(t('settings.billing.downloadingAlert', { id: inv.id }))}
                                                        >
                                                            <ArrowUpRight size={14} />
                                                            <span>{t('settings.billing.download')}</span>
                                                        </button>
                                                    </td>
                                                </tr>
                                            ))}
                                        </tbody>
                                    </table>
                                </div>
                            )}
                        </div>
                    </div>
                )}

                {/* 3. USER MANAGEMENT TAB */}
                {activeTab === 'users' && (
                    <div className={styles.tabStack}>
                        <div className={styles.card}>
                            <div className={styles.quotaHeaderBlock}>
                                <div>
                                    <h2 className={styles.cardTitle}>{t('settings.users.title')}</h2>
                                    <p className={styles.cardSubtitle}>{t('settings.users.subtitle')}</p>
                                </div>
                                <div style={{ display: 'flex', alignItems: 'center', gap: '20px', flexWrap: 'wrap' }}>
                                    {usage && (
                                        <div className={styles.usageMeter}>
                                            <span className={styles.meterText}>{t('settings.users.seatQuotaLabel')}: <strong>{activeUsers} / {maxUsers}</strong></span>
                                            <div className={styles.meterBar}>
                                                <div 
                                                    className={styles.meterFill} 
                                                    style={{ width: `${Math.min(100, (activeUsers / maxUsers) * 100)}%` }}
                                                />
                                            </div>
                                        </div>
                                    )}
                                    <button className={styles.primaryBtn} onClick={openCreate}>
                                        <UserPlus size={16} />
                                        <span>{t('settings.users.addUserBtn')}</span>
                                    </button>
                                </div>
                            </div>

                            {users.length === 0 ? (
                                <div className={styles.emptyState}>
                                    <Users size={48} className={styles.emptyStateIcon} />
                                    <p>{t('settings.users.noUsers')}</p>
                                </div>
                            ) : (
                                <div className={styles.tableWrapper}>
                                    <table className={styles.table}>
                                        <thead>
                                            <tr>
                                                <th>{t('settings.users.table.userName')}</th>
                                                <th>{t('settings.users.table.emailAddress')}</th>
                                                <th>{t('settings.users.table.role')}</th>
                                                <th>{t('settings.users.table.lastLogin')}</th>
                                                <th>{t('settings.users.table.created')}</th>
                                                <th>{t('settings.users.table.actions')}</th>
                                            </tr>
                                        </thead>
                                        <tbody>
                                            {users.map((u: any) => (
                                                <tr key={u.id}>
                                                    <td>
                                                        <div className={styles.userCell}>
                                                            <div className={styles.avatar}>
                                                                {(u.username || u.fullName || u.email).charAt(0).toUpperCase()}
                                                            </div>
                                                            <span style={{ fontWeight: 500 }}>{u.fullName || u.username || '—'}</span>
                                                        </div>
                                                    </td>
                                                    <td>{u.email}</td>
                                                    <td>
                                                        <Badge variant={getRoleBadgeVariant(u.role)}>
                                                            {t('settings.users.roles.' + u.role)}
                                                        </Badge>
                                                    </td>
                                                    <td>
                                                        {u.lastLogin ? new Date(u.lastLogin).toLocaleDateString() : '—'}
                                                    </td>
                                                    <td>
                                                        {u.createdAt ? new Date(u.createdAt).toLocaleDateString() : '—'}
                                                    </td>
                                                    <td>
                                                        <div className={styles.actions}>
                                                            <button 
                                                                className={styles.actionBtn}
                                                                onClick={() => openEdit(u)}
                                                                title={t('settings.users.editUserTitle')}
                                                            >
                                                                <Edit2 size={14} />
                                                            </button>
                                                            {u.email !== user?.email ? (
                                                                <>
                                                                    {deleteConfirm === u.id ? (
                                                                        <div className={styles.confirmDelete}>
                                                                            <span>{t('settings.users.deleteConfirm')}</span>
                                                                            <button 
                                                                                className={styles.confirmYes}
                                                                                onClick={() => handleUserDelete(u.id)}
                                                                                disabled={actionLoading}
                                                                            >
                                                                                <Check size={12} />
                                                                            </button>
                                                                            <button 
                                                                                className={styles.confirmNo}
                                                                                onClick={() => setDeleteConfirm(null)}
                                                                            >
                                                                                <X size={12} />
                                                                            </button>
                                                                        </div>
                                                                    ) : (
                                                                        <button 
                                                                            className={styles.actionBtnDelete}
                                                                            onClick={() => setDeleteConfirm(u.id)}
                                                                            title={t('settings.users.deleteUserTitle')}
                                                                        >
                                                                            <Trash2 size={14} />
                                                                        </button>
                                                                    )}
                                                                </>
                                                            ) : (
                                                                <span className={styles.disabledText}>{t('settings.users.activeSession')}</span>
                                                            )}
                                                        </div>
                                                    </td>
                                                </tr>
                                            ))}
                                        </tbody>
                                    </table>
                                </div>
                            )}
                        </div>
                    </div>
                )}

                {/* 4. AGENT DEPLOYMENT TAB */}
                {activeTab === 'agents' && (
                    <div className={styles.tabStack}>
                        {/* Deployment tools */}
                        <div className={styles.card}>
                            <h2 className={styles.cardTitle}>{t('settings.agents.installationTitle')}</h2>
                            <p className={styles.cardSubtitle}>{t('settings.agents.installationSubtitle')}</p>

                            <div className={styles.deploymentActionBlock}>
                                <div className={styles.installerCtaBlock}>
                                    <button 
                                        className={styles.primaryBtn}
                                        onClick={handleGenerateInstallerLink}
                                        disabled={installerLoading}
                                        style={{ alignSelf: 'flex-start' }}
                                    >
                                        {installerLoading ? <Loader2 className={styles.spin} size={14} /> : <Download size={14} />}
                                        <span>{t('settings.agents.generateLinkBtn')}</span>
                                    </button>
                                    <p className={styles.helpText}>
                                        {t('settings.agents.installerHelpText')}
                                    </p>
                                </div>

                                {installerLink && (
                                    <div className={styles.installerLinkResult}>
                                        <div className={styles.inputGroup}>
                                            <label className={styles.label}>{t('settings.agents.copyLinkTitle')}</label>
                                            <div className={styles.copyRow}>
                                                <input 
                                                    type="text" 
                                                    readOnly 
                                                    className={`${styles.input} ${styles.monospace}`}
                                                    value={installerLink} 
                                                />
                                                <button 
                                                    className={styles.secondaryBtn}
                                                    onClick={() => {
                                                        navigator.clipboard.writeText(installerLink);
                                                        alert(t('settings.agents.copiedToClipboard'));
                                                    }}
                                                >
                                                    {t('settings.agents.copyBtn')}
                                                </button>
                                            </div>
                                        </div>
                                        {installerExpiry && (
                                            <p className={styles.expiryDisclaimer}>
                                                {t('settings.agents.expiryTextPrefix')} <strong>{installerExpiry}</strong>
                                            </p>
                                        )}
                                    </div>
                                )}
                            </div>
                        </div>

                        {/* Installed Agents */}
                        <div className={styles.card}>
                            <div className={styles.quotaHeaderBlock}>
                                <div>
                                    <h2 className={styles.cardTitle}>{t('settings.agents.connectedDevicesTitle')}</h2>
                                    <p className={styles.cardSubtitle}>{t('settings.agents.connectedDevicesSubtitle')}</p>
                                </div>
                                <div className={styles.usageMeter}>
                                    <span className={styles.meterText}>{t('settings.agents.endpointsQuotaLabel')}: <strong>{activeSensors} / {maxSensors}</strong></span>
                                    <div className={styles.meterBar}>
                                        <div 
                                            className={styles.meterFill} 
                                            style={{ width: `${Math.min(100, (activeSensors / maxSensors) * 100)}%` }}
                                        />
                                    </div>
                                </div>
                            </div>

                            {clientData.sensors?.length === 0 ? (
                                <div className={styles.emptyState}>
                                    <Shield size={48} className={styles.emptyStateIcon} />
                                    <p>{t('settings.agents.noDevices')}</p>
                                </div>
                            ) : (
                                <div className={styles.tableWrapper}>
                                    <table className={styles.table}>
                                        <thead>
                                            <tr>
                                                <th>{t('settings.agents.table.hostname')}</th>
                                                <th>{t('settings.agents.table.ip')}</th>
                                                <th>{t('settings.agents.table.os')}</th>
                                                <th>{t('settings.agents.table.status')}</th>
                                                <th>{t('settings.agents.table.actions')}</th>
                                            </tr>
                                        </thead>
                                        <tbody>
                                            {clientData.sensors?.map((s: any) => (
                                                <tr key={s.id}>
                                                    <td style={{ fontWeight: 500 }}>
                                                        {s.hostname || t('settings.agents.unknownHost')}
                                                    </td>
                                                    <td className={styles.monospace}>{s.ipAddress || 'N/A'}</td>
                                                    <td>{s.metadata?.os_name || t('settings.agents.windowsHost')}</td>
                                                    <td>
                                                        <span className={`${styles.badge} ${
                                                            s.status === 'active' ? styles.badgePaid :
                                                            s.status === 'maintenance' ? styles.badgePending : styles.badgeFailed
                                                        }`}>
                                                            {t('settings.agents.status.' + s.status)}
                                                        </span>
                                                    </td>
                                                    <td>
                                                        <button 
                                                            className={styles.actionBtnDelete}
                                                            title={t('settings.agents.decommissionTooltip')}
                                                            onClick={() => handleRemoveAgent(s.id, s.hostname)}
                                                        >
                                                            <Trash2 size={14} />
                                                        </button>
                                                    </td>
                                                </tr>
                                            ))}
                                        </tbody>
                                    </table>
                                </div>
                            )}
                        </div>
                    </div>
                )}
            </div>

            {/* MODALS */}
            
            {/* 1. UPGRADE MODAL */}
            {showUpgradeModal && (
                <div className={styles.modalOverlay}>
                    <div className={styles.modal}>
                        <div className={styles.modalHeader}>
                            <h3>{t('settings.modals.upgrade.title')}</h3>
                            <button className={styles.closeModalBtn} onClick={() => setShowUpgradeModal(false)}>
                                <X size={20} />
                            </button>
                        </div>
                        <form onSubmit={handleRequestUpgrade} className={styles.modalForm}>
                            <div className={styles.inputGroup}>
                                <label className={styles.label}>{t('settings.modals.upgrade.selectPlan')}</label>
                                <select 
                                    className={styles.select}
                                    value={upgradePlan}
                                    onChange={(e) => setUpgradePlan(e.target.value)}
                                >
                                    <option value="business">{t('settings.modals.upgrade.businessPlan')}</option>
                                    <option value="enterprise">{t('settings.modals.upgrade.enterprisePlan')}</option>
                                </select>
                            </div>
                            <div className={styles.inputGroup}>
                                <label className={styles.label}>{t('settings.modals.upgrade.requirementsLabel')}</label>
                                <textarea 
                                    className={styles.textarea}
                                    rows={4}
                                    placeholder={t('settings.modals.upgrade.placeholder')}
                                    value={upgradeNotes}
                                    onChange={(e) => setUpgradeNotes(e.target.value)}
                                />
                            </div>

                            {upgradeMessage.text && (
                                <div className={`${styles.inlineAlert} ${
                                    upgradeMessage.type === 'success' ? styles.alertSuccess : styles.alertError
                                }`}>
                                    {upgradeMessage.type === 'success' ? <CheckCircle2 size={16} /> : <XCircle size={16} />}
                                    <span>{upgradeMessage.text}</span>
                                </div>
                            )}

                            <div className={styles.modalFooter}>
                                <button type="button" className={styles.secondaryBtn} onClick={() => setShowUpgradeModal(false)}>
                                    {t('common.cancel')}
                                </button>
                                <button type="submit" className={styles.primaryBtn} disabled={upgradeLoading}>
                                    {upgradeLoading ? <Loader2 className={styles.spin} size={14} /> : null}
                                    <span>{t('settings.modals.upgrade.submit')}</span>
                                </button>
                            </div>
                        </form>
                    </div>
                </div>
            )}

            {/* 2. CANCELLATION MODAL */}
            {showCancelModal && (
                <div className={styles.modalOverlay}>
                    <div className={styles.modal}>
                        <div className={styles.modalHeader}>
                            <h3>{t('settings.modals.cancel.title')}</h3>
                            <button className={styles.closeModalBtn} onClick={() => setShowCancelModal(false)}>
                                <X size={20} />
                            </button>
                        </div>
                        <form onSubmit={handleRequestCancellation} className={styles.modalForm}>
                            <div className={styles.modalWarningBox}>
                                <AlertCircle size={20} />
                                <div>
                                    <h4>{t('settings.modals.cancel.warningTitle')}</h4>
                                    <p>{t('settings.modals.cancel.warningText')}</p>
                                </div>
                            </div>
                            <div className={styles.inputGroup}>
                                <label className={styles.label}>{t('settings.modals.cancel.reasonLabel')}</label>
                                <textarea 
                                    className={styles.textarea}
                                    rows={4}
                                    required
                                    placeholder={t('settings.modals.cancel.placeholder')}
                                    value={cancelReason}
                                    onChange={(e) => setCancelReason(e.target.value)}
                                />
                            </div>

                            {cancelMessage.text && (
                                <div className={`${styles.inlineAlert} ${
                                    cancelMessage.type === 'success' ? styles.alertSuccess : styles.alertError
                                }`}>
                                    {cancelMessage.type === 'success' ? <CheckCircle2 size={16} /> : <XCircle size={16} />}
                                    <span>{cancelMessage.text}</span>
                                </div>
                            )}

                            <div className={styles.modalFooter}>
                                <button type="button" className={styles.secondaryBtn} onClick={() => setShowCancelModal(false)}>
                                    {t('settings.modals.cancel.keepProtection')}
                                </button>
                                <button type="submit" className={styles.dangerBtn} disabled={cancelLoading}>
                                    {cancelLoading ? <Loader2 className={styles.spin} size={14} /> : null}
                                    <span>{t('settings.modals.cancel.submit')}</span>
                                </button>
                            </div>
                        </form>
                    </div>
                </div>
            )}

            {/* 3. ADD / EDIT USER MODAL */}
            {modalMode && (
                <div className={styles.modalOverlay} onClick={closeModal}>
                    <div className={styles.modal} onClick={(e) => e.stopPropagation()}>
                        <div className={styles.modalHeader}>
                            <h3>{modalMode === 'create' ? t('settings.modals.user.titleAdd') : t('settings.modals.user.titleEdit')}</h3>
                            <button className={styles.closeModalBtn} onClick={closeModal}>
                                <X size={20} />
                            </button>
                        </div>

                        <form onSubmit={handleUserSubmit} className={styles.modalForm}>
                            {formError && (
                                <div className={styles.inlineAlert + ' ' + styles.alertError}>
                                    <AlertCircle size={14} />
                                    <span>{formError}</span>
                                </div>
                            )}

                            <div className={styles.inputGroup}>
                                <label className={styles.label}>{t('settings.modals.user.fullName')}</label>
                                <input
                                    type="text"
                                    className={styles.input}
                                    value={formFullName}
                                    onChange={(e) => setFormFullName(e.target.value)}
                                    placeholder={t('settings.modals.user.fullNamePlaceholder')}
                                />
                            </div>

                            <div className={styles.inputGroup}>
                                <label className={styles.label}>{t('settings.modals.user.email')}</label>
                                <input
                                    type="email"
                                    className={styles.input}
                                    value={formEmail}
                                    onChange={(e) => setFormEmail(e.target.value)}
                                    placeholder={t('settings.modals.user.emailPlaceholder')}
                                    required
                                />
                            </div>

                            {modalMode === 'create' && (
                                <div className={styles.inputGroup}>
                                    <label className={styles.label}>{t('settings.modals.user.password')}</label>
                                    <input
                                        type="password"
                                        className={styles.input}
                                        value={formPassword}
                                        onChange={(e) => setFormPassword(e.target.value)}
                                        placeholder={t('settings.modals.user.passwordPlaceholder')}
                                        minLength={8}
                                        required
                                    />
                                </div>
                            )}

                            <div className={styles.inputGroup}>
                                <label className={styles.label}>{t('settings.modals.user.role')}</label>
                                <select
                                    className={styles.select}
                                    value={formRole}
                                    onChange={(e) => setFormRole(e.target.value)}
                                >
                                    <option value="admin">{t('settings.modals.user.roleAdmin')}</option>
                                    <option value="viewer">{t('settings.modals.user.roleViewer')}</option>
                                </select>
                            </div>

                            <div className={styles.modalFooter}>
                                <button type="button" className={styles.secondaryBtn} onClick={closeModal}>
                                    {t('common.cancel')}
                                </button>
                                <button type="submit" className={styles.primaryBtn} disabled={actionLoading}>
                                    {actionLoading ? <Loader2 className={styles.spin} size={14} /> : null}
                                    <span>{modalMode === 'create' ? t('settings.modals.user.createBtn') : t('settings.modals.user.saveBtn')}</span>
                                </button>
                            </div>
                        </form>
                    </div>
                </div>
            )}
        </div>
    );
}
