'use client';

import { mockReports } from '@/lib/mock-reports';
import Link from 'next/link';
import { FileText, Clock, TrendingUp } from 'lucide-react';
import styles from './reports.module.css';

export default function ReportsPage() {
    const formatTimeAgo = (date: Date) => {
        const seconds = Math.floor((Date.now() - date.getTime()) / 1000);
        if (seconds < 60) return 'just now';
        const minutes = Math.floor(seconds / 60);
        if (minutes < 60) return `${minutes}m ago`;
        const hours = Math.floor(minutes / 60);
        if (hours < 24) return `${hours}h ago`;
        const days = Math.floor(hours / 24);
        return `${days}d ago`;
    };

    const getSeverityColor = (severity: string) => {
        switch (severity) {
            case 'high': return 'var(--status-critical)';
            case 'medium': return 'var(--status-warning)';
            case 'low': return 'var(--status-success)';
            default: return 'var(--text-secondary)';
        }
    };

    const latestUpdate = mockReports.length > 0
        ? formatTimeAgo(new Date(Math.max(...mockReports.map(r => r.generatedAt.getTime()))))
        : 'No reports';

    return (
        <div className={styles.container}>
            <div className={styles.header}>
                <div>
                    <h1 className={styles.title}>Security Reports</h1>
                    <p className={styles.subtitle}>
                        AI-generated summaries of system activity, threats, and security posture
                    </p>
                </div>
                <div className={styles.headerActions}>
                    <div className={styles.metadata}>
                        <div className={styles.metadataItem}>
                            <Clock size={16} />
                            <span>Last updated: {latestUpdate}</span>
                        </div>
                    </div>
                    <button
                        className={styles.generateBtn}
                        onClick={() => alert('Report generation triggered. This would call your SLM API in production.')}
                    >
                        <TrendingUp size={16} />
                        Generate Report
                    </button>
                </div>
            </div>

            <div className={styles.reportsList}>
                {mockReports.map((report) => (
                    <Link
                        key={report.id}
                        href={`/reports/${report.id}`}
                        className={styles.reportCard}
                    >
                        <div className={styles.cardHeader}>
                            <div className={styles.cardIcon}>
                                <FileText size={24} />
                            </div>
                            <div className={styles.cardContent}>
                                <h3 className={styles.reportTitle}>{report.title}</h3>
                                <p className={styles.reportPeriod}>{report.period}</p>
                            </div>
                            <div
                                className={styles.severityBadge}
                                style={{ color: getSeverityColor(report.severity) }}
                            >
                                {report.severity.toUpperCase()}
                            </div>
                        </div>

                        <div className={styles.cardFooter}>
                            <div className={styles.footerMeta}>
                                <span>{report.metadata.alertCount} alerts</span>
                                <span>•</span>
                                <span>{report.metadata.sensorCount} sensors</span>
                            </div>
                            <div className={styles.timestamp}>
                                Generated {formatTimeAgo(report.generatedAt)}
                            </div>
                        </div>

                        <div className={styles.viewButton}>
                            View Report →
                        </div>
                    </Link>
                ))}
            </div>

            {mockReports.length === 0 && (
                <div className={styles.emptyState}>
                    <FileText size={48} />
                    <p>No reports available</p>
                </div>
            )}
        </div>
    );
}
