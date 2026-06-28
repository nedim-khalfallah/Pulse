'use client';

import { use } from 'react';
import { getReportById } from '@/lib/mock-reports';
import Link from 'next/link';
import { ArrowLeft, Info, Shield, AlertTriangle, Activity, FileText, Download } from 'lucide-react';
import { useTranslation } from '@/i18n/provider';
import styles from './report-detail.module.css';

export default function ReportDetailPage({
    params
}: {
    params: Promise<{ id: string }>;
}) {
    const { t, locale } = useTranslation();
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
        return new Intl.DateTimeFormat(locale === 'en' ? 'en-US' : 'fr-FR', {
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
            doc.text(t('reports.detail.pdf.security_report'), pageWidth / 2, yPos, { align: 'center' });
            yPos += 12;

            // Report metadata
            doc.setFontSize(14);
            doc.setFont('times', 'bold');
            doc.text(report.title, pageWidth / 2, yPos, { align: 'center' });
            yPos += 8;

            doc.setFontSize(10);
            doc.setFont('times', 'normal');
            const metaText = `${report.period} | ${t(`reports.detail.severities.${report.severity}`).toUpperCase()} ${t('reports.detail.pdf.severity_label')} | ${t('reports.detail.pdf.generated_label')}: ${formatDate(report.generatedAt)}`;
            doc.text(metaText, pageWidth / 2, yPos, { align: 'center' });
            yPos += 10;

            // Divider line
            doc.setLineWidth(0.5);
            doc.line(margin, yPos, pageWidth - margin, yPos);
            yPos += 8;

            // Executive Summary
            addText(t('reports.detail.sections.executive_summary_title'), 14, true);
            addText(report.sections.executiveSummary, 11);
            yPos += 5;

            // Detected Activity
            addText(t('reports.detail.sections.detected_activity_title'), 14, true);
            addText(report.sections.detectedActivity, 11);
            yPos += 5;

            // Alert Interpretation
            addText(t('reports.detail.sections.alert_interpretation_title'), 14, true);
            addText(report.sections.alertInterpretation, 11);
            yPos += 5;

            // Sensor Observations
            addText(t('reports.detail.sections.sensor_observations_title'), 14, true);
            addText(report.sections.sensorObservations, 11);
            yPos += 5;

            // Risk Assessment
            addText(t('reports.detail.sections.risk_assessment_title'), 14, true);
            addText(`${t('reports.detail.sections.risk_level')}: ${t(`reports.detail.severities.${report.sections.riskAssessment.level}`).toUpperCase()}`, 11, true);
            addText(report.sections.riskAssessment.summary, 11);
            yPos += 5;

            // Recommended Actions
            addText(t('reports.detail.sections.recommended_actions_title'), 14, true);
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
            addText(t('reports.detail.pdf.disclaimer'), 9);
            addText(t('reports.detail.pdf.metadata_footer', { id: report.id, alerts: report.metadata.alertCount, sensors: report.metadata.sensorCount }), 9);

            // Save the PDF
            doc.save(`security-report-${report.id}-${Date.now()}.pdf`);
        }).catch(err => {
            console.error(t('reports.detail.logs.jspdf_load_failed'), err);
            alert(t('reports.detail.errors.pdf_generation_failed'));
        });
    };

    if (!report) {
        return (
            <div className={styles.page}>
                <div className={styles.notFound}>
                    <h1>{t('reports.detail.report_not_found')}</h1>
                    <Link href="/reports" className={styles.backLink}>
                        {t('reports.detail.back_to_reports_arrow')}
                    </Link>
                </div>
            </div>
        );
    }

    return (
        <div className={styles.page}>
            <Link href="/reports" className={styles.backLink}>
                <ArrowLeft size={16} />
                {t('reports.detail.back_to_reports')}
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
                                {t('reports.detail.severity_display', { severity: t(`reports.detail.severities.${report.severity}`) })}
                            </span>
                        </div>
                        <div className={styles.timestamp}>
                            {t('reports.detail.generated_on', { date: formatDate(report.generatedAt) })}
                        </div>
                    </div>
                    <button
                        className={styles.downloadBtn}
                        onClick={handleDownloadPDF}
                    >
                        <Download size={16} />
                        {t('reports.detail.download_pdf')}
                    </button>
                </div>
            </div>

            <div className={styles.reportBody}>
                {/* Executive Summary */}
                <section className={styles.section}>
                    <div className={styles.sectionHeader}>
                        <Shield size={20} />
                        <h2>{t('reports.detail.headers.executive_summary')}</h2>
                    </div>
                    <p className={styles.sectionContent}>{report.sections.executiveSummary}</p>
                </section>

                {/* Detected Activity */}
                <section className={styles.section}>
                    <div className={styles.sectionHeader}>
                        <Activity size={20} />
                        <h2>{t('reports.detail.headers.detected_activity')}</h2>
                    </div>
                    <p className={styles.sectionContent}>{report.sections.detectedActivity}</p>
                </section>

                {/* Alert Interpretation */}
                <section className={styles.section}>
                    <div className={styles.sectionHeader}>
                        <AlertTriangle size={20} />
                        <h2>{t('reports.detail.headers.alert_interpretation')}</h2>
                    </div>
                    <p className={styles.sectionContent}>{report.sections.alertInterpretation}</p>
                </section>

                {/* Sensor Observations */}
                <section className={styles.section}>
                    <div className={styles.sectionHeader}>
                        <FileText size={20} />
                        <h2>{t('reports.detail.headers.sensor_observations')}</h2>
                    </div>
                    <p className={styles.sectionContent}>{report.sections.sensorObservations}</p>
                </section>

                {/* Risk Assessment */}
                <section className={styles.section}>
                    <div className={styles.sectionHeader}>
                        <Shield size={20} />
                        <h2>{t('reports.detail.headers.risk_assessment')}</h2>
                    </div>
                    <div className={styles.riskIndicator}>
                        <div
                            className={styles.riskLevel}
                            style={{ color: getSeverityColor(report.sections.riskAssessment.level) }}
                        >
                            {t('reports.detail.sections.risk_level')}: {t(`reports.detail.severities.${report.sections.riskAssessment.level}`).toUpperCase()}
                        </div>
                    </div>
                    <p className={styles.sectionContent}>{report.sections.riskAssessment.summary}</p>
                </section>

                {/* Recommended Actions */}
                <section className={styles.section}>
                    <div className={styles.sectionHeader}>
                        <Info size={20} />
                        <h2>{t('reports.detail.headers.recommended_actions')}</h2>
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
                            <h3>{t('reports.detail.trust_cues.title')}</h3>
                            <p>
                                {t('reports.detail.trust_cues.description', { 
                                    alertCount: report.metadata.alertCount, 
                                    sensorCount: report.metadata.sensorCount, 
                                    timeframe: report.metadata.timeframe 
                                })}
                            </p>
                        </div>
                    </div>
                    <p className={styles.disclaimer}>
                        {t('reports.detail.trust_cues.disclaimer')}
                    </p>
                </div>
            </div>
        </div>
    );
}
