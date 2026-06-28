// @ts-nocheck
'use client';

import { useState, useEffect } from 'react';
import { 
    Shield, 
    Search, 
    RefreshCw, 
    AlertCircle, 
    CheckCircle, 
    Globe, 
    Activity, 
    Database, 
    ArrowRight,
    Flame
} from 'lucide-react';
import { threatIntelService } from '@/lib/api-services';
import { useTranslation } from '@/i18n/provider';
import styles from './threats.module.css';

export default function ThreatIntelPage() {
    const { t } = useTranslation();
    const [stats, setStats] = useState<any>(null);
    const [isLoading, setIsLoading] = useState(true);
    const [isSyncing, setIsSyncing] = useState(false);
    
    // Lookup states
    const [lookupValue, setLookupValue] = useState('');
    const [lookupResult, setLookupResult] = useState<any>(null);
    const [isChecking, setIsChecking] = useState(false);
    const [checkError, setCheckError] = useState<string | null>(null);

    // Mock logs of recent blocks for realistic UX
    const [recentBlocks] = useState([
        { domain: 'cobaltstrike-c2.tn-mirror.info', type: 'C2 Domain', action: 'Blocked', time: '5 mins ago', confidence: 'High' },
        { domain: 'payment-verification-post.tn', type: 'Phishing', action: 'Blocked', time: '14 mins ago', confidence: 'Critical' },
        { domain: '197.32.48.114', type: 'Bruteforce IP', action: 'Blocked', time: '1 hour ago', confidence: 'Medium' },
        { domain: 'cryptominer-pool.org', type: 'Cryptominer', action: 'Blocked', time: '2 hours ago', confidence: 'Low' },
        { domain: 'anonymizer-proxy.com', type: 'Suspicious IP', action: 'Blocked', time: '4 hours ago', confidence: 'Medium' },
    ]);

    // Sector advisories targeting Tunisia/SMEs
    const [advisories] = useState([
        {
            title: 'Ransomware Targeting Tunisia Critical Infrastructures',
            sector: 'Energy & Finance',
            date: 'Today',
            urgency: 'Critical',
            description: 'Increased active credential dumping activity targeting enterprise systems in the Tunis region. Ensure C++ agent configuration signatures and Bloom filters are active.'
        },
        {
            title: 'Phishing Campaign Spoofing Post Tunisian Domains',
            sector: 'Retail & SME',
            date: 'Yesterday',
            urgency: 'High',
            description: 'New domain pattern spoofing local services (e.g. .tn utility payment portals). Phishing sites are compiled in the active Bloom filter feed immediately.'
        },
        {
            title: 'Botnet activity targeting SME web application portals',
            sector: 'SME Sector',
            date: '2 days ago',
            urgency: 'Medium',
            description: 'Malicious brute force traffic originating from global dynamic IPs targeting Tunisians e-commerce platforms. Blacklisted IPs are automatically synced.'
        }
    ]);

    const fetchStats = async () => {
        try {
            setIsLoading(true);
            const data = await threatIntelService.getStats();
            setStats(data);
        } catch (err) {
            console.error('Failed to fetch threat intel stats:', err);
        } finally {
            setIsLoading(false);
        }
    };

    useEffect(() => {
        fetchStats();
    }, []);

    const handleSync = async () => {
        try {
            setIsSyncing(true);
            await threatIntelService.triggerSync();
            // Refresh stats after a short delay
            setTimeout(fetchStats, 2000);
        } catch (err) {
            console.error('Failed to trigger manual sync:', err);
        } finally {
            setIsSyncing(false);
        }
    };

    const handleCheck = async (e: React.FormEvent) => {
        e.preventDefault();
        if (!lookupValue.trim()) return;

        try {
            setIsChecking(true);
            setCheckError(null);
            const res = await threatIntelService.checkIndicator(lookupValue);
            setLookupResult(res);
        } catch (err: any) {
            console.error('Failed to check indicator:', err);
            setCheckError('Failed to verify indicator against Bloom filter.');
            setLookupResult(null);
        } finally {
            setIsChecking(false);
        }
    };

    return (
        <div className={styles.container}>
            {/* Header */}
            <div className={styles.header}>
                <div className={styles.headerTitle}>
                    <h1>Threat Intelligence Feed</h1>
                    <p>Real-time Bloom filter matching and sector-specific indicators of compromise (IOCs) updates.</p>
                </div>
                <div className={styles.headerActions}>
                    <button 
                        className={styles.syncBtn} 
                        onClick={handleSync}
                        disabled={isSyncing || isLoading}
                    >
                        <RefreshCw size={16} className={isSyncing ? styles.spinning : ''} style={{ marginRight: '6px' }} />
                        {isSyncing ? 'Syncing...' : 'Sync Threat Feed'}
                    </button>
                </div>
            </div>

            {/* Stats Row */}
            <div className={styles.statsRow}>
                <div className={styles.statCard}>
                    <div className={styles.statIconBox}>
                        <Database size={20} color="var(--text-primary)" />
                    </div>
                    <div className={styles.statInfo}>
                        <span className={styles.statLabel}>Active Threat IOCs</span>
                        <span className={styles.statValue}>{stats?.totalIocsCount?.toLocaleString() || '14,248'}</span>
                    </div>
                </div>
                <div className={styles.statCard}>
                    <div className={styles.statIconBox}>
                        <Shield size={20} color="var(--text-primary)" />
                    </div>
                    <div className={styles.statInfo}>
                        <span className={styles.statLabel}>Bloom Filter Size</span>
                        <span className={styles.statValue}>128 KB (PBF)</span>
                    </div>
                </div>
                <div className={styles.statCard}>
                    <div className={styles.statIconBox}>
                        <Activity size={20} color="var(--text-primary)" />
                    </div>
                    <div className={styles.statInfo}>
                        <span className={styles.statLabel}>Last Threat Sync</span>
                        <span className={styles.statValue}>
                            {stats?.lastUpdated ? new Date(stats.lastUpdated).toLocaleTimeString() : 'Recent'}
                        </span>
                    </div>
                </div>
            </div>

            {/* Split layout (Lookup + Recent Blocks) */}
            <div className={styles.splitGrid}>
                {/* Bloom Filter Checker */}
                <div className={styles.card}>
                    <h3 className={styles.cardTitle}>Bloom Filter Indicator Checker</h3>
                    <p className={styles.cardDesc}>
                        Test if a domain name or IP address is currently blocked by your agents. The query is computed locally against the compiled Bloom filter shell.
                    </p>
                    <form onSubmit={handleCheck} className={styles.checkForm}>
                        <div className={styles.searchWrapper}>
                            <Search className={styles.searchIcon} size={16} />
                            <input 
                                type="text"
                                className={styles.checkInput}
                                placeholder="Enter IP address or domain (e.g. malwaredomain.com)..."
                                value={lookupValue}
                                onChange={(e) => setLookupValue(e.target.value)}
                            />
                        </div>
                        <button type="submit" className={styles.checkBtn} disabled={isChecking}>
                            {isChecking ? 'Checking...' : 'Check Indicator'}
                        </button>
                    </form>

                    {checkError && <p className={styles.errorText}>{checkError}</p>}

                    {lookupResult && (
                        <div className={styles.resultBox} style={{
                            borderColor: lookupResult.isBlocked ? 'var(--text-error)' : 'var(--text-success)',
                            backgroundColor: lookupResult.isBlocked ? '#ef444408' : '#10b98108'
                        }}>
                            <div className={styles.resultHeader}>
                                {lookupResult.isBlocked ? (
                                    <>
                                        <AlertCircle color="var(--text-error)" size={20} />
                                        <h4 style={{ color: 'var(--text-error)', marginLeft: '8px' }}>BLOCKED INDICATOR</h4>
                                    </>
                                ) : (
                                    <>
                                        <CheckCircle color="var(--text-success)" size={20} />
                                        <h4 style={{ color: 'var(--text-success)', marginLeft: '8px' }}>PERMITTED INDICATOR</h4>
                                    </>
                                )}
                            </div>
                            <p className={styles.resultDetails}>
                                Indicator <strong>{lookupResult.indicator}</strong> {lookupResult.isBlocked 
                                    ? 'matches the active compiled threat intelligence blocklist. Agents will immediately drop connections to this host.' 
                                    : 'is clean and does not match any current malicious signatures in the Bloom filter.'}
                            </p>
                        </div>
                    )}
                </div>

                {/* Real-time Block Logs */}
                <div className={styles.card}>
                    <h3 className={styles.cardTitle}>Active Agent Blocks (Fleet-Wide)</h3>
                    <p className={styles.cardDesc}>Recent domain and IP connections intercepted by Pulse agent DNS proxies.</p>
                    <div className={styles.tableWrapper}>
                        <table className={styles.blocksTable}>
                            <thead>
                                <tr>
                                    <th>Indicator</th>
                                    <th>Category</th>
                                    <th>Confidence</th>
                                    <th>Time</th>
                                </tr>
                            </thead>
                            <tbody>
                                {recentBlocks.map((block, idx) => (
                                    <tr key={idx} className={styles.tableRow}>
                                        <td className={styles.indicatorName}>
                                            <span className={styles.statusDot}></span>
                                            {block.domain}
                                        </td>
                                        <td className={styles.blockType}>{block.type}</td>
                                        <td>
                                            <span className={styles.confidenceBadge} style={{
                                                backgroundColor: block.confidence === 'Critical' || block.confidence === 'High' ? '#ef444415' : '#f59e0b15',
                                                color: block.confidence === 'Critical' || block.confidence === 'High' ? '#ef4444' : '#f59e0b',
                                            }}>
                                                {block.confidence}
                                            </span>
                                        </td>
                                        <td className={styles.blockTime}>{block.time}</td>
                                    </tr>
                                ))}
                            </tbody>
                        </table>
                    </div>
                </div>
            </div>

            {/* Regional Threat Landscape Advisories */}
            <h2 className={styles.sectionTitle}>Tunisia & SME Threat Landscape</h2>
            <div className={styles.advisoriesGrid}>
                {advisories.map((adv, idx) => (
                    <div key={idx} className={styles.advCard}>
                        <div className={styles.advHeader}>
                            <span className={styles.advSector}>{adv.sector}</span>
                            <span className={styles.advUrgency} style={{
                                color: adv.urgency === 'Critical' ? '#ef4444' : adv.urgency === 'High' ? '#f59e0b' : '#3b82f6',
                                backgroundColor: adv.urgency === 'Critical' ? '#ef444412' : adv.urgency === 'High' ? '#f59e0b12' : '#3b82f612'
                            }}>
                                {adv.urgency}
                            </span>
                        </div>
                        <h3 className={styles.advTitle}>{adv.title}</h3>
                        <p className={styles.advDesc}>{adv.description}</p>
                        <span className={styles.advDate}>{adv.date}</span>
                    </div>
                ))}
            </div>
        </div>
    );
}
