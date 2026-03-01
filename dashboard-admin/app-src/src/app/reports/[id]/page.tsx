'use client';

import { use } from 'react';
import { getReportById } from '@/lib/mock-reports';
import Link from 'next/link';
import { ArrowLeft, Info, Shield, AlertTriangle, Activity, FileText, Download } from 'lucide-react';
import styles from './report-detail.module.css';

export default function ReportDetailPage({
    params
}: {
    params: Promise<{ id: string }>;
}) {
    const { id } = use(params);
    const report = getReportById(id);

    const getSeverityColor = (severity: string) => {
        switch (severity) {
            case 'critical': return 'var(--status-critical)';
            case 'high': return 'var(--status-critical)';
            case 'moderate': return 'var(--status-warning)';
            case 'medium': return 'var(--status-warning)';
            case 'low': return 'var(--status-success)';
            default: return 'var(--text-secondary)';
        }
    };

    const formatDate = (date: Date) => {
        return new Intl.DateTimeFormat('en-US', {
            month: 'long',
            day: 'numeric',
            year: 'numeric',
            hour: '2-digit',
            minute: '2-digit'
        }).format(date);
    };

    const handleDownloadPDF = () => {
        if (!report) return;

        // Dynamically import jsPDF
        import('jspdf').then(({ jsPDF }) => {
            const doc = new jsPDF({
                orientation: 'portrait',
                unit: 'mm',
                format: 'a4'
            });

            // Set serif font (Times New Roman equivalent)
            doc.setFont('times', 'normal');

            const pageWidth = doc.internal.pageSize.getWidth();
            const pageHeight = doc.internal.pageSize.getHeight();
            const margin = 20;
            const contentWidth = pageWidth - (margin * 2);
            let yPos = margin;

            // Helper to add text with word wrap
            const addText = (text: string, fontSize: number, isBold: boolean = false) => {
                doc.setFontSize(fontSize);
                doc.setFont('times', isBold ? 'bold' : 'normal');
                const lines = doc.splitTextToSize(text, contentWidth);

                lines.forEach((line: string) => {
                    if (yPos > pageHeight - margin) {
                        doc.addPage();
                        yPos = margin;
                    }
                    doc.text(line, margin, yPos);
                    yPos += fontSize * 0.5;
                });
                yPos += 3;
            };

            // Title
            doc.setFontSize(20);
            doc.setFont('times', 'bold');
            doc.text('SECURITY REPORT', pageWidth / 2, yPos, { align: 'center' });
            yPos += 12;

            // Report metadata
            doc.setFontSize(14);
            doc.setFont('times', 'bold');
            doc.text(report.title, pageWidth / 2, yPos, { align: 'center' });
            yPos += 8;

            doc.setFontSize(10);
            doc.setFont('times', 'normal');
            const metaText = `${report.period} | ${report.severity.toUpperCase()} Severity | Generated: ${formatDate(report.generatedAt)}`;
            doc.text(metaText, pageWidth / 2, yPos, { align: 'center' });
            yPos += 10;

            // Divider line
            doc.setLineWidth(0.5);
            doc.line(margin, yPos, pageWidth - margin, yPos);
            yPos += 8;

            // Executive Summary
            addText('EXECUTIVE SUMMARY', 14, true);
            addText(report.sections.executiveSummary, 11);
            yPos += 5;

            // Detected Activity
            addText('DETECTED ACTIVITY OVERVIEW', 14, true);
            addText(report.sections.detectedActivity, 11);
            yPos += 5;

            // Alert Interpretation
            addText('ALERT INTERPRETATION', 14, true);
            addText(report.sections.alertInterpretation, 11);
            yPos += 5;

            // Sensor Observations
            addText('SENSOR OBSERVATIONS', 14, true);
            addText(report.sections.sensorObservations, 11);
            yPos += 5;

            // Risk Assessment
            addText('RISK ASSESSMENT', 14, true);
            addText(`Risk Level: ${report.sections.riskAssessment.level.toUpperCase()}`, 11, true);
            addText(report.sections.riskAssessment.summary, 11);
            yPos += 5;

            // Recommended Actions
            addText('RECOMMENDED ACTIONS', 14, true);
            report.sections.recommendedActions.forEach((action, i) => {
                addText(`${i + 1}. ${action}`, 11);
            });

            // Footer
            if (yPos > pageHeight - 40) {
                doc.addPage();
                yPos = margin;
            }
            yPos = pageHeight - 30;
            doc.setLineWidth(0.5);
            doc.line(margin, yPos, pageWidth - margin, yPos);
            yPos += 5;

            doc.setFontSize(9);
            doc.setFont('times', 'italic');
            addText('This report was generated automatically using AI analysis.', 9);
            addText(`Report ID: ${report.id} | Alerts: ${report.metadata.alertCount} | Sensors: ${report.metadata.sensorCount}`, 9);

            // Save the PDF
            doc.save(`security-report-${report.id}-${Date.now()}.pdf`);
        }).catch(err => {
            console.error('Failed to load jsPDF:', err);
            alert('Failed to generate PDF. Please try again.');
        });
    };

    if (!report) {
        return (
            <div className={styles.container}>
                <div className={styles.notFound}>
                    <h1>Report Not Found</h1>
                    <Link href="/reports" className={styles.backLink}>
                        ← Back to Reports
                    </Link>
                </div>
            </div>
        );
    }

    return (
        <div className={styles.container}>
            <Link href="/reports" className={styles.backLink}>
                <ArrowLeft size={16} />
                Back to Reports
            </Link>

            <div className={styles.reportHeader}>
                <div className={styles.headerTop}>
                    <div>
                        <h1 className={styles.reportTitle}>{report.title}</h1>
                        <div className={styles.reportMeta}>
                            <span className={styles.period}>{report.period}</span>
                            <span className={styles.separator}>•</span>
                            <span
                                className={styles.severity}
                                style={{ color: getSeverityColor(report.severity) }}
                            >
                                {report.severity.charAt(0).toUpperCase() + report.severity.slice(1)} Severity
                            </span>
                        </div>
                        <div className={styles.timestamp}>
                            Generated on {formatDate(report.generatedAt)}
                        </div>
                    </div>
                    <button
                        className={styles.downloadBtn}
                        onClick={handleDownloadPDF}
                    >
                        <Download size={16} />
                        Download PDF
                    </button>
                </div>
            </div>

            <div className={styles.reportBody}>
                {/* Executive Summary */}
                <section className={styles.section}>
                    <div className={styles.sectionHeader}>
                        <Shield size={20} />
                        <h2>Executive Summary</h2>
                    </div>
                    <p className={styles.sectionContent}>{report.sections.executiveSummary}</p>
                </section>

                {/* Detected Activity */}
                <section className={styles.section}>
                    <div className={styles.sectionHeader}>
                        <Activity size={20} />
                        <h2>Detected Activity Overview</h2>
                    </div>
                    <p className={styles.sectionContent}>{report.sections.detectedActivity}</p>
                </section>

                {/* Alert Interpretation */}
                <section className={styles.section}>
                    <div className={styles.sectionHeader}>
                        <AlertTriangle size={20} />
                        <h2>Alert Interpretation</h2>
                    </div>
                    <p className={styles.sectionContent}>{report.sections.alertInterpretation}</p>
                </section>

                {/* Sensor Observations */}
                <section className={styles.section}>
                    <div className={styles.sectionHeader}>
                        <FileText size={20} />
                        <h2>Sensor Observations</h2>
                    </div>
                    <p className={styles.sectionContent}>{report.sections.sensorObservations}</p>
                </section>

                {/* Risk Assessment */}
                <section className={styles.section}>
                    <div className={styles.sectionHeader}>
                        <Shield size={20} />
                        <h2>Risk Assessment</h2>
                    </div>
                    <div className={styles.riskIndicator}>
                        <div
                            className={styles.riskLevel}
                            style={{ color: getSeverityColor(report.sections.riskAssessment.level) }}
                        >
                            Risk Level: {report.sections.riskAssessment.level.toUpperCase()}
                        </div>
                    </div>
                    <p className={styles.sectionContent}>{report.sections.riskAssessment.summary}</p>
                </section>

                {/* Recommended Actions */}
                <section className={styles.section}>
                    <div className={styles.sectionHeader}>
                        <Info size={20} />
                        <h2>Recommended Actions</h2>
                    </div>
                    <ul className={styles.actionsList}>
                        {report.sections.recommendedActions.map((action, index) => (
                            <li key={index}>{action}</li>
                        ))}
                    </ul>
                </section>

                {/* Trust Cues */}
                <div className={styles.trustCues}>
                    <div className={styles.infoBox}>
                        <Info size={16} />
                        <div>
                            <h3>How this report was generated</h3>
                            <p>
                                This security report was automatically generated by analyzing aggregated data from
                                {' '}{report.metadata.alertCount} alerts and {report.metadata.sensorCount} sensors
                                over a {report.metadata.timeframe} period. The analysis includes detection engine outputs,
                                network traffic patterns, host telemetry, and alert correlations.
                            </p>
                        </div>
                    </div>
                    <p className={styles.disclaimer}>
                        ⚠️ This report assists human decision-making and does not replace security expertise.
                        All recommendations should be reviewed by qualified security personnel before implementation.
                    </p>
                </div>
            </div>
        </div>
    );
}
