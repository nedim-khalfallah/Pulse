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
    ChevronRight, ArrowUpRight
} from 'lucide-react';
import styles from './settings.module.css';

type TabType = 'org' | 'billing' | 'team' | 'agents';

export default function SettingsPage() {
    const { user } = useAuth();
    const [activeTab, setActiveTab] = useState<TabType>('org');
    
    // Core data states
    const [clientData, setClientData] = useState<any>(null);
    const [invoices, setInvoices] = useState<any[]>([]);
    const [usage, setUsage] = useState<any>(null);
    const [loading, setLoading] = useState(true);
    const [error, setError] = useState('');
    
    // Action / Modal / Form states
    const [inviteEmail, setInviteEmail] = useState('');
    const [inviteName, setInviteName] = useState('');
    const [inviteRole, setInviteRole] = useState('user');
    const [inviteLoading, setInviteLoading] = useState(false);
    const [inviteMessage, setInviteMessage] = useState({ type: '', text: '' });
    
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
            alert('Country code must be exactly 2 characters (e.g. TN)');
            return;
        }
        if (expectedCountries.includes(code)) {
            alert('Country code already exists in the list.');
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
            setSettingsMessage({ type: 'success', text: 'Geolocation settings saved successfully.' });
            setTimeout(() => setSettingsMessage({ type: '', text: '' }), 4000);
        } catch (err: any) {
            console.error('Failed to save settings:', err);
            setSettingsMessage({ type: 'error', text: err.message || 'Failed to save settings.' });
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
        } catch (err: any) {
            console.error('Failed to load settings data:', err);
            setError(err?.message || 'Failed to load settings data. Please try again.');
        } finally {
            setLoading(false);
        }
    };

    useEffect(() => {
        fetchData();
    }, [user]);

    // Invite User
    const handleInviteUser = async (e: React.FormEvent) => {
        e.preventDefault();
        if (!inviteEmail) return;
        setInviteLoading(true);
        setInviteMessage({ type: '', text: '' });
        try {
            // Check quota
            if (usage && usage.users_used >= usage.users_max) {
                throw new Error('User seats quota exceeded. Please upgrade your plan.');
            }
            await usersService.createUser({
                email: inviteEmail,
                password: 'TempPassword123!', // Temp password requirement
                fullName: inviteName,
                role: inviteRole
            });
            setInviteMessage({ type: 'success', text: `User ${inviteEmail} invited successfully.` });
            setInviteEmail('');
            setInviteName('');
            await fetchData();
        } catch (err: any) {
            setInviteMessage({ type: 'error', text: err?.message || 'Failed to invite user.' });
        } finally {
            setInviteLoading(false);
        }
    };

    // Revoke User
    const handleRevokeUser = async (userId: string, email: string) => {
        if (!window.confirm(`Are you sure you want to revoke access for ${email}?`)) return;
        try {
            await usersService.deleteUser(userId);
            await fetchData();
        } catch (err: any) {
            alert(err?.message || 'Failed to revoke user access.');
        }
    };

    // Remove Agent
    const handleRemoveAgent = async (sensorId: number, hostname: string) => {
        if (!window.confirm(`Are you sure you want to remove the agent on ${hostname}? This will stop active telemetry sync.`)) return;
        try {
            await sensorsService.deleteSensor(sensorId);
            await fetchData();
        } catch (err: any) {
            alert(err?.message || 'Failed to delete sensor.');
        }
    };

    // Request Upgrade
    const handleRequestUpgrade = async (e: React.FormEvent) => {
        e.preventDefault();
        setUpgradeLoading(true);
        setUpgradeMessage({ type: '', text: '' });
        try {
            await accountService.requestUpgrade(upgradePlan, upgradeNotes);
            setUpgradeMessage({ type: 'success', text: 'Upgrade request submitted! Sales will contact you shortly.' });
            setUpgradeNotes('');
            setTimeout(() => {
                setShowUpgradeModal(false);
                setUpgradeMessage({ type: '', text: '' });
            }, 3000);
        } catch (err: any) {
            setUpgradeMessage({ type: 'error', text: err?.message || 'Failed to request upgrade.' });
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
            setCancelMessage({ type: 'success', text: 'Cancellation request submitted. Support will contact you shortly.' });
            setCancelReason('');
            setTimeout(() => {
                setShowCancelModal(false);
                setCancelMessage({ type: '', text: '' });
            }, 3000);
        } catch (err: any) {
            setCancelMessage({ type: 'error', text: err?.message || 'Failed to submit cancellation request.' });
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
            alert('Failed to generate installer link: ' + (err?.message || 'Unknown error'));
        } finally {
            setInstallerLoading(false);
        }
    };

    if (loading) {
        return (
            <div className={styles.loadingPage}>
                <Loader2 className={styles.spinner} size={48} />
                <p>Loading Workspace Settings...</p>
            </div>
        );
    }

    if (error || !clientData) {
        return (
            <div className={styles.page}>
                <div className={styles.errorBanner}>
                    <AlertCircle size={24} />
                    <div>
                        <h3>Failed to Load Settings</h3>
                        <p>{error || 'An unexpected error occurred while loading settings.'}</p>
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
    const activeUsers = clientData.users?.length || 0;

    return (
        <div className={styles.page}>
            {/* Header */}
            <div className={styles.header}>
                <h1 className={styles.title}>Workspace Settings</h1>
                <p className={styles.subtitle}>
                    Manage your organization profile, team members, endpoint deployments, and subscription plans
                </p>
            </div>

            {/* Main view grid */}
            <div className={styles.mainLayout}>
                {/* Sidebar Menu */}
                <div className={styles.navMenu}>
                    <button 
                        className={`${styles.navBtn} ${activeTab === 'org' ? styles.navBtnActive : ''}`}
                        onClick={() => setActiveTab('org')}
                    >
                        <Building size={18} />
                        <span>Organization Profile</span>
                    </button>
                    <button 
                        className={`${styles.navBtn} ${activeTab === 'billing' ? styles.navBtnActive : ''}`}
                        onClick={() => setActiveTab('billing')}
                    >
                        <CreditCard size={18} />
                        <span>Subscription & Billing</span>
                    </button>
                    <button 
                        className={`${styles.navBtn} ${activeTab === 'team' ? styles.navBtnActive : ''}`}
                        onClick={() => setActiveTab('team')}
                    >
                        <Users size={18} />
                        <span>Team Management</span>
                        {usage && (
                            <span className={styles.navBadge}>{activeUsers}/{maxUsers}</span>
                        )}
                    </button>
                    <button 
                        className={`${styles.navBtn} ${activeTab === 'agents' ? styles.navBtnActive : ''}`}
                        onClick={() => setActiveTab('agents')}
                    >
                        <Download size={18} />
                        <span>Agent Deployment</span>
                        {usage && (
                            <span className={styles.navBadge}>{activeSensors}/{maxSensors}</span>
                        )}
                    </button>
                </div>

                {/* Tab content area */}
                <div className={styles.tabContent}>
                    {/* 1. ORG TAB */}
                    {activeTab === 'org' && (
                        <div className={styles.tabStack}>
                            <div className={styles.card}>
                                <h2 className={styles.cardTitle}>Organization Profile</h2>
                                <p className={styles.cardSubtitle}>General organization details registered with VetraGuard</p>
                                
                                <div className={styles.orgGrid}>
                                    <div className={styles.orgLogoSection}>
                                        <div className={styles.avatarPlaceholder}>
                                            {clientData.name.charAt(0).toUpperCase()}
                                        </div>
                                        <div>
                                            <h3 className={styles.orgName}>{clientData.name}</h3>
                                            <p className={styles.orgSlug}>Workspace Slug: <strong className={styles.monospace}>{clientData.slug}</strong></p>
                                        </div>
                                    </div>

                                    <div className={styles.divider} />

                                    <div className={styles.detailsList}>
                                        <div className={styles.detailItem}>
                                            <Mail className={styles.detailIcon} size={16} />
                                            <div>
                                                <span className={styles.detailLabel}>Primary Contact Email</span>
                                                <span className={styles.detailValue}>{clientData.contactEmail || 'Not configured'}</span>
                                            </div>
                                        </div>
                                        <div className={styles.detailItem}>
                                            <Phone className={styles.detailIcon} size={16} />
                                            <div>
                                                <span className={styles.detailLabel}>Contact Phone</span>
                                                <span className={styles.detailValue}>{clientData.contactPhone || 'Not configured'}</span>
                                            </div>
                                        </div>
                                        <div className={styles.detailItem}>
                                            <MapPin className={styles.detailIcon} size={16} />
                                            <div>
                                                <span className={styles.detailLabel}>Business Address</span>
                                                <span className={styles.detailValue}>{clientData.address || 'Not configured'}</span>
                                            </div>
                                        </div>
                                        <div className={styles.detailItem}>
                                            <Key className={styles.detailIcon} size={16} />
                                            <div>
                                                <span className={styles.detailLabel}>API Registration Key</span>
                                                <span className={`${styles.detailValue} ${styles.monospace}`}>{clientData.apiKey || 'None'}</span>
                                            </div>
                                        </div>
                                    </div>
                                </div>
                            </div>

                            {/* Expected Geolocation Rules */}
                            <div className={styles.card}>
                                <h2 className={styles.cardTitle}>Expected Geolocation Rules</h2>
                                <p className={styles.cardSubtitle}>
                                    Configure expected 2-letter country codes (ISO 3166-1 alpha-2) for network telemetry. Detections or events to/from countries outside this list will trigger alerts or escalate ML threat scores.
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
                                            <label className={styles.label}>Add Country Code</label>
                                            <div style={{ display: 'flex', gap: '8px' }}>
                                                <input 
                                                    type="text" 
                                                    className={styles.input}
                                                    placeholder="e.g. TN" 
                                                    maxLength={2}
                                                    value={newCountryCode}
                                                    onChange={(e) => setNewCountryCode(e.target.value)}
                                                />
                                                <button 
                                                    type="button" 
                                                    className="btn btn-secondary"
                                                    onClick={handleAddCountry}
                                                    style={{ border: '1px solid var(--border-primary)', padding: '0 16px', background: 'var(--bg-tertiary)', borderRadius: 'var(--radius-md)', cursor: 'pointer' }}
                                                >
                                                    Add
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
                                        className={`${styles.primaryBtn} ${styles.settingsActionBtn}`}
                                        disabled={settingsSaveLoading}
                                        onClick={handleSaveSettings}
                                        style={{ marginTop: '1.5rem' }}
                                    >
                                        {settingsSaveLoading ? <Loader2 className={styles.spin} size={14} /> : <Check size={14} />}
                                        <span>Save Geolocation Settings</span>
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
                                        <h2 className={styles.cardTitle}>Current Subscription</h2>
                                        <p className={styles.cardSubtitle}>Your current license tier and renewal conditions</p>
                                    </div>
                                    <span className={`${styles.statusBadge} ${clientData.isActive ? styles.statusBadgeActive : styles.statusBadgeSuspended}`}>
                                        {clientData.subscriptionStatus}
                                    </span>
                                </div>

                                <div className={styles.planSummaryGrid}>
                                    <div className={styles.planMetric}>
                                        <span className={styles.metricLabel}>Plan Level</span>
                                        <span className={styles.metricValue}>{plan.name || 'Starter'}</span>
                                    </div>
                                    <div className={styles.planMetric}>
                                        <span className={styles.metricLabel}>Cycle</span>
                                        <span className={styles.metricValue}>{clientData.subscriptionInterval === 'yr' ? 'Yearly' : 'Monthly'}</span>
                                    </div>
                                    <div className={styles.planMetric}>
                                        <span className={styles.metricLabel}>Renewal/Expiry Date</span>
                                        <span className={styles.metricValue}>
                                            {clientData.expiresAt ? new Date(clientData.expiresAt).toLocaleDateString() : 'N/A'}
                                        </span>
                                    </div>
                                </div>

                                <div className={styles.buttonGroup}>
                                    <button 
                                        className={styles.primaryBtn}
                                        onClick={() => setShowUpgradeModal(true)}
                                    >
                                        <RefreshCw size={14} />
                                        <span>Request Plan Upgrade</span>
                                    </button>
                                    <button 
                                        className={styles.dangerBtnOutline}
                                        onClick={() => setShowCancelModal(true)}
                                    >
                                        <X size={14} />
                                        <span>Cancel Subscription</span>
                                    </button>
                                </div>
                            </div>

                            {/* Invoices */}
                            <div className={styles.card}>
                                <h2 className={styles.cardTitle}>Billing & Invoices</h2>
                                <p className={styles.cardSubtitle}>Download PDF billing records from your account history</p>

                                {invoices.length === 0 ? (
                                    <div className={styles.emptyState}>
                                        <FileText size={48} className={styles.emptyStateIcon} />
                                        <p>No invoices generated yet.</p>
                                    </div>
                                ) : (
                                    <div className={styles.tableWrapper}>
                                        <table className={styles.table}>
                                            <thead>
                                                <tr>
                                                    <th>Invoice ID</th>
                                                    <th>Date</th>
                                                    <th>Plan</th>
                                                    <th>Amount</th>
                                                    <th>Status</th>
                                                    <th>Actions</th>
                                                </tr>
                                            </thead>
                                            <tbody>
                                                {invoices.map((inv) => (
                                                    <tr key={inv.id}>
                                                        <td className={styles.monospace}>{inv.id}</td>
                                                        <td>{inv.date}</td>
                                                        <td>{inv.planName}</td>
                                                        <td>{inv.amount.toFixed(2)} TND</td>
                                                        <td>
                                                            <span className={`${styles.badge} ${
                                                                inv.status === 'paid' ? styles.badgePaid :
                                                                inv.status === 'pending' ? styles.badgePending : styles.badgeFailed
                                                            }`}>
                                                                {inv.status}
                                                            </span>
                                                        </td>
                                                        <td>
                                                            <button 
                                                                className={styles.actionLink}
                                                                onClick={() => alert(`Downloading Invoice ${inv.id} (PDF)...`)}
                                                            >
                                                                <ArrowUpRight size={14} />
                                                                <span>Download</span>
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

                    {/* 3. TEAM MANAGEMENT TAB */}
                    {activeTab === 'team' && (
                        <div className={styles.tabStack}>
                            {/* Invitation form */}
                            <div className={styles.card}>
                                <h2 className={styles.cardTitle}>Invite Team Member</h2>
                                <p className={styles.cardSubtitle}>Add new administrators or security analysts to your workspace</p>

                                <form onSubmit={handleInviteUser} className={styles.inviteForm}>
                                    <div className={styles.formRow}>
                                        <div className={styles.inputGroup}>
                                            <label className={styles.label}>Full Name</label>
                                            <input 
                                                type="text" 
                                                className={styles.input}
                                                placeholder="e.g. Salim Ben Ali" 
                                                value={inviteName}
                                                onChange={(e) => setInviteName(e.target.value)}
                                            />
                                        </div>
                                        <div className={styles.inputGroup}>
                                            <label className={styles.label}>Email Address</label>
                                            <input 
                                                type="email" 
                                                className={styles.input}
                                                required
                                                placeholder="analyst@organization.com" 
                                                value={inviteEmail}
                                                onChange={(e) => setInviteEmail(e.target.value)}
                                            />
                                        </div>
                                        <div className={styles.inputGroup}>
                                            <label className={styles.label}>Workspace Role</label>
                                            <select 
                                                className={styles.select}
                                                value={inviteRole}
                                                onChange={(e) => setInviteRole(e.target.value)}
                                            >
                                                <option value="user">Security Analyst</option>
                                                <option value="admin">Administrator</option>
                                            </select>
                                        </div>
                                    </div>

                                    {inviteMessage.text && (
                                        <div className={`${styles.inlineAlert} ${
                                            inviteMessage.type === 'success' ? styles.alertSuccess : styles.alertError
                                        }`}>
                                            {inviteMessage.type === 'success' ? <CheckCircle2 size={16} /> : <XCircle size={16} />}
                                            <span>{inviteMessage.text}</span>
                                        </div>
                                    )}

                                    <button 
                                        type="submit" 
                                        className={styles.primaryBtn}
                                        disabled={inviteLoading}
                                    >
                                        {inviteLoading ? <Loader2 className={styles.spin} size={14} /> : <Plus size={14} />}
                                        <span>Send Workspace Invite</span>
                                    </button>
                                </form>
                            </div>

                            {/* Active Users */}
                            <div className={styles.card}>
                                <div className={styles.quotaHeaderBlock}>
                                    <div>
                                        <h2 className={styles.cardTitle}>Active Seats</h2>
                                        <p className={styles.cardSubtitle}>Registered accounts currently possessing workspace access</p>
                                    </div>
                                    <div className={styles.usageMeter}>
                                        <span className={styles.meterText}>Seat Quota: <strong>{activeUsers} / {maxUsers}</strong></span>
                                        <div className={styles.meterBar}>
                                            <div 
                                                className={styles.meterFill} 
                                                style={{ width: `${Math.min(100, (activeUsers / maxUsers) * 100)}%` }}
                                            />
                                        </div>
                                    </div>
                                </div>

                                <div className={styles.tableWrapper}>
                                    <table className={styles.table}>
                                        <thead>
                                            <tr>
                                                <th>User Name</th>
                                                <th>Email Address</th>
                                                <th>Workspace Role</th>
                                                <th>Status</th>
                                                <th>Actions</th>
                                            </tr>
                                        </thead>
                                        <tbody>
                                            {clientData.users?.map((u: any) => (
                                                <tr key={u.id}>
                                                    <td style={{ fontWeight: 500 }}>{u.fullName || 'Unnamed User'}</td>
                                                    <td>{u.email}</td>
                                                    <td>
                                                        <span className={`${styles.badge} ${
                                                            u.role === 'admin' ? styles.badgeAdmin : styles.badgeAnalyst
                                                        }`}>
                                                            {u.role || 'user'}
                                                        </span>
                                                    </td>
                                                    <td>
                                                        <span className={styles.activeDot}>Active</span>
                                                    </td>
                                                    <td>
                                                        {u.email !== user?.email ? (
                                                            <button 
                                                                className={styles.actionBtnRevoke}
                                                                title="Revoke dashboard access"
                                                                onClick={() => handleRevokeUser(u.id, u.email)}
                                                            >
                                                                <Trash size={14} />
                                                                <span>Revoke</span>
                                                            </button>
                                                        ) : (
                                                            <span className={styles.disabledText}>Active Session</span>
                                                        )}
                                                    </td>
                                                </tr>
                                            ))}
                                        </tbody>
                                    </table>
                                </div>
                            </div>
                        </div>
                    )}

                    {/* 4. AGENT DEPLOYMENT TAB */}
                    {activeTab === 'agents' && (
                        <div className={styles.tabStack}>
                            {/* Deployment tools */}
                            <div className={styles.card}>
                                <h2 className={styles.cardTitle}>Agent Installation</h2>
                                <p className={styles.cardSubtitle}>Provision new Windows endpoints securely via dynamic signed links</p>

                                <div className={styles.deploymentActionBlock}>
                                    <div className={styles.installerCtaBlock}>
                                        <button 
                                            className={styles.primaryBtn}
                                            onClick={handleGenerateInstallerLink}
                                            disabled={installerLoading}
                                        >
                                            {installerLoading ? <Loader2 className={styles.spin} size={14} /> : <Download size={14} />}
                                            <span>Generate Installer Download Link</span>
                                        </button>
                                        <p className={styles.helpText}>
                                            Creates a 7-day secure download link for installing the unified VetraGuard Pulse agent.
                                        </p>
                                    </div>

                                    {installerLink && (
                                        <div className={styles.installerLinkResult}>
                                            <div className={styles.inputGroup}>
                                                <label className={styles.label}>Copy Installer Link</label>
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
                                                            alert('Link copied to clipboard!');
                                                        }}
                                                    >
                                                        Copy
                                                    </button>
                                                </div>
                                            </div>
                                            {installerExpiry && (
                                                <p className={styles.expiryDisclaimer}>
                                                    Link security signature expires on: <strong>{installerExpiry}</strong>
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
                                        <h2 className={styles.cardTitle}>Connected Host Devices</h2>
                                        <p className={styles.cardSubtitle}>Active hardware endpoints running Pulse monitoring</p>
                                    </div>
                                    <div className={styles.usageMeter}>
                                        <span className={styles.meterText}>Endpoints Quota: <strong>{activeSensors} / {maxSensors}</strong></span>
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
                                        <p>No devices connected yet. Run the installer to protect your first host.</p>
                                    </div>
                                ) : (
                                    <div className={styles.tableWrapper}>
                                        <table className={styles.table}>
                                            <thead>
                                                <tr>
                                                    <th>Device Hostname</th>
                                                    <th>IP Address</th>
                                                    <th>Operating System</th>
                                                    <th>Status</th>
                                                    <th>Actions</th>
                                                </tr>
                                            </thead>
                                            <tbody>
                                                {clientData.sensors?.map((s: any) => (
                                                    <tr key={s.id}>
                                                        <td style={{ fontWeight: 500 }}>
                                                            {s.hostname || 'Unknown Host'}
                                                        </td>
                                                        <td className={styles.monospace}>{s.ipAddress || 'N/A'}</td>
                                                        <td>{s.metadata?.os_name || 'Windows Host'}</td>
                                                        <td>
                                                            <span className={`${styles.badge} ${
                                                                s.status === 'active' ? styles.badgePaid :
                                                                s.status === 'maintenance' ? styles.badgePending : styles.badgeFailed
                                                            }`}>
                                                                {s.status}
                                                            </span>
                                                        </td>
                                                        <td>
                                                            <button 
                                                                className={styles.actionBtnDelete}
                                                                title="Revoke provisioning and uninstall agent"
                                                                onClick={() => handleRemoveAgent(s.id, s.hostname)}
                                                            >
                                                                <Trash size={14} />
                                                                <span>Decommission</span>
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
            </div>

            {/* MODALS */}
            
            {/* 1. UPGRADE MODAL */}
            {showUpgradeModal && (
                <div className={styles.modalOverlay}>
                    <div className={styles.modal}>
                        <div className={styles.modalHeader}>
                            <h3>Request Plan Upgrade</h3>
                            <button className={styles.closeModalBtn} onClick={() => setShowUpgradeModal(false)}>
                                <X size={20} />
                            </button>
                        </div>
                        <form onSubmit={handleRequestUpgrade} className={styles.modalForm}>
                            <div className={styles.inputGroup}>
                                <label className={styles.label}>Select Target Plan</label>
                                <select 
                                    className={styles.select}
                                    value={upgradePlan}
                                    onChange={(e) => setUpgradePlan(e.target.value)}
                                >
                                    <option value="business">Business Plan (Up to 25 Devices)</option>
                                    <option value="enterprise">Enterprise Plan (Unlimited Devices)</option>
                                </select>
                            </div>
                            <div className={styles.inputGroup}>
                                <label className={styles.label}>Additional Requirements / Comments</label>
                                <textarea 
                                    className={styles.textarea}
                                    rows={4}
                                    placeholder="Enter details about your fleet growth or cold storage requirements..."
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
                                    Cancel
                                </button>
                                <button type="submit" className={styles.primaryBtn} disabled={upgradeLoading}>
                                    {upgradeLoading ? <Loader2 className={styles.spin} size={14} /> : null}
                                    <span>Submit Upgrade Request</span>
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
                            <h3>Cancel subscription</h3>
                            <button className={styles.closeModalBtn} onClick={() => setShowCancelModal(false)}>
                                <X size={20} />
                            </button>
                        </div>
                        <form onSubmit={handleRequestCancellation} className={styles.modalForm}>
                            <div className={styles.modalWarningBox}>
                                <AlertCircle size={20} />
                                <div>
                                    <h4>Important Notice</h4>
                                    <p>Cancelling your plan suspends security monitoring across all agent collectors immediately. Threat logging will cease.</p>
                                </div>
                            </div>
                            <div className={styles.inputGroup}>
                                <label className={styles.label}>Reason for cancellation</label>
                                <textarea 
                                    className={styles.textarea}
                                    rows={4}
                                    required
                                    placeholder="Please tell us why you are cancelling. Your feedback is highly valued."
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
                                    Keep Protection
                                </button>
                                <button type="submit" className={styles.dangerBtn} disabled={cancelLoading}>
                                    {cancelLoading ? <Loader2 className={styles.spin} size={14} /> : null}
                                    <span>Request Cancellation</span>
                                </button>
                            </div>
                        </form>
                    </div>
                </div>
            )}
        </div>
    );
}
