'use client';

import { useState, useEffect } from 'react';
import { reportsService } from '@/lib/api-services';
import { Download, FileText, Loader2, Plus, Trash2, X, ChevronRight, Activity, Calendar } from 'lucide-react';

export default function ReportsPage() {
    const [reports, setReports] = useState<any[]>([]);
    const [loading, setLoading] = useState(true);
    const [showCreateModal, setShowCreateModal] = useState(false);

    // Form state
    const [formData, setFormData] = useState({
        name: '',
        type: 'system_health',
        format: 'csv',
        parameters: {
            startDate: new Date(Date.now() - 30 * 24 * 60 * 60 * 1000).toISOString().split('T')[0],
            endDate: new Date().toISOString().split('T')[0],
            severities: [] as string[],
            limit: 1000,
        }
    });

    useEffect(() => {
        loadReports();
        // Auto-refresh every 5 seconds
        const interval = setInterval(loadReports, 5000);
        return () => clearInterval(interval);
    }, []);

    const loadReports = async () => {
        try {
            const data = await reportsService.getAll();
            setReports(data);
        } catch (error) {
            console.error('Failed to load reports:', error);
        } finally {
            setLoading(false);
        }
    };

    const handleCreate = async (e: React.FormEvent) => {
        e.preventDefault();
        try {
            const reportData = {
                ...formData,
                parameters: formData.parameters,
            };
            await reportsService.create(reportData);
            setShowCreateModal(false);
            setFormData({
                name: '',
                type: 'system_health',
                format: 'csv',
                parameters: {
                    startDate: new Date(Date.now() - 30 * 24 * 60 * 60 * 1000).toISOString().split('T')[0],
                    endDate: new Date().toISOString().split('T')[0],
                    severities: [],
                    limit: 1000,
                }
            });
            loadReports();
        } catch (error) {
            console.error('Failed to create report:', error);
            alert('Failed to create report');
        }
    };

    const handleDownload = async (report: any) => {
        const fileName = `${report.name.replace(/[^a-z0-9]/gi, '_')}_${report.id}.${report.format}`;
        await reportsService.download(report.id, fileName);
    };

    const handleDelete = async (id: number) => {
        if (confirm('Are you sure you want to delete this report?')) {
            try {
                await reportsService.delete(id);
                loadReports();
            } catch (error) {
                console.error('Failed to delete report:', error);
                alert('Failed to delete report');
            }
        }
    };

    const getStatusColor = (status: string) => {
        switch (status) {
            case 'completed': return 'text-status-success bg-status-success/10 border-status-success/20';
            case 'generating': return 'text-status-warning bg-status-warning/10 border-status-warning/20 animate-pulse';
            case 'pending': return 'text-text-secondary bg-bg-tertiary border-border-medium';
            case 'failed': return 'text-status-danger bg-status-danger/10 border-status-danger/20';
            default: return 'text-text-tertiary bg-bg-secondary border-border-subtle';
        }
    };

    const formatFileSize = (bytes: number) => {
        if (!bytes) return 'N/A';
        const kb = bytes / 1024;
        if (kb < 1024) return `${kb.toFixed(1)} KB`;
        const mb = kb / 1024;
        return `${mb.toFixed(2)} MB`;
    };

    const formatDate = (date: string) => {
        return new Date(date).toLocaleString();
    };

    return (
        <div className="space-y-6 animate-fade-in relative">
            {/* Header */}
            <div className="flex flex-col md:flex-row md:items-end justify-between gap-4">
                <div>
                    <h1 className="text-2xl font-bold text-text-primary flex items-center gap-3">
                        Reports
                        {!loading && reports.length > 0 && (
                            <span className="text-xs font-semibold text-brand-teal bg-brand-teal/10 border border-brand-teal/20 px-2.5 py-0.5 rounded-full flex items-center gap-1">
                                <FileText className="w-3.5 h-3.5" /> {reports.length} Generated
                            </span>
                        )}
                    </h1>
                    <p className="text-text-tertiary text-sm mt-1">Generate, track, and download system reports</p>
                </div>
                <button
                    onClick={() => setShowCreateModal(true)}
                    className="btn btn-primary flex items-center gap-2"
                >
                    <Plus className="w-4 h-4" />
                    Generate Report
                </button>
            </div>

            {/* Reports List */}
            <div className="card overflow-hidden">
                {loading ? (
                    <div className="flex items-center justify-center py-24 text-text-tertiary text-sm">
                        <Loader2 className="w-5 h-5 animate-spin mr-2" /> Loading reports...
                    </div>
                ) : (
                    <div className="overflow-x-auto">
                        <table className="w-full text-left border-collapse">
                            <thead>
                                <tr>
                                    <th>Name</th>
                                    <th>Type</th>
                                    <th>Format</th>
                                    <th>Status</th>
                                    <th>Size</th>
                                    <th>Created</th>
                                    <th>Actions</th>
                                    <th></th>
                                </tr>
                            </thead>
                            <tbody>
                                {reports.length === 0 ? (
                                    <tr>
                                        <td colSpan={8} className="text-center py-24 text-text-tertiary">
                                            <FileText className="w-12 h-12 mx-auto mb-4 opacity-20" />
                                            <p className="text-base font-medium text-text-secondary">No reports yet</p>
                                            <p className="text-sm mt-1">Generate your first report to get started.</p>
                                        </td>
                                    </tr>
                                ) : (
                                    reports.map((report) => (
                                        <tr key={report.id} className="hover:bg-bg-tertiary/50 transition-colors group">
                                            <td>
                                                <div className="text-sm font-medium text-text-primary">{report.name}</div>
                                            </td>
                                            <td>
                                                <span className="text-xs text-text-secondary capitalize font-medium">
                                                    {report.type.replace(/_/g, ' ')}
                                                </span>
                                            </td>
                                            <td>
                                                <span className="text-[11px] font-mono text-text-secondary bg-bg-tertiary px-2 py-1 rounded border border-border-medium uppercase">
                                                    {report.format}
                                                </span>
                                            </td>
                                            <td>
                                                <span className={`px-2 py-0.5 rounded-full border text-xs font-semibold inline-flex items-center gap-1.5 ${getStatusColor(report.status)}`}>
                                                    {report.status === 'generating' && <Loader2 className="w-3 h-3 animate-spin" />}
                                                    {report.status}
                                                </span>
                                            </td>
                                            <td className="text-sm text-text-secondary font-mono text-xs">
                                                {formatFileSize(report.fileSizeBytes)}
                                            </td>
                                            <td className="text-xs text-text-secondary font-mono">
                                                {formatDate(report.createdAt)}
                                            </td>
                                            <td>
                                                <div className="flex gap-2">
                                                    {report.status === 'completed' && (
                                                        <button
                                                            onClick={(e) => { e.stopPropagation(); handleDownload(report); }}
                                                            className="p-1.5 bg-bg-tertiary text-text-secondary border border-border-medium hover:bg-brand-sage/10 hover:text-brand-sage hover:border-brand-sage/30 rounded transition-colors cursor-pointer"
                                                            title="Download"
                                                        >
                                                            <Download className="w-4 h-4" />
                                                        </button>
                                                    )}
                                                    <button
                                                        onClick={(e) => { e.stopPropagation(); handleDelete(report.id); }}
                                                        className="p-1.5 bg-bg-tertiary text-text-secondary border border-border-medium hover:bg-status-danger/10 hover:text-status-danger hover:border-status-danger/30 rounded transition-colors cursor-pointer"
                                                        title="Delete"
                                                    >
                                                        <Trash2 className="w-4 h-4" />
                                                    </button>
                                                </div>
                                            </td>
                                            <td className="w-10">
                                                {/* Empty cell to match the ChevronRight layout on other tables, though actions are inline here */}
                                            </td>
                                        </tr>
                                    ))
                                )}
                            </tbody>
                        </table>
                    </div>
                )}
            </div>

            {/* Create Modal */}
            {showCreateModal && (
                <div className="fixed inset-0 bg-black/40 backdrop-blur-sm flex items-center justify-center z-50 p-4">
                    <div className="relative w-full max-w-2xl max-h-[90vh] bg-bg-secondary border border-border-medium rounded-[var(--radius-lg)] flex flex-col shadow-2xl animate-fade-in overflow-hidden">
                        
                        <div className="px-6 py-5 border-b border-border-subtle bg-bg-primary shrink-0">
                            <div className="flex justify-between items-center">
                                <div className="flex items-center gap-3">
                                    <FileText className="w-5 h-5 text-brand-teal" />
                                    <h2 className="text-xl font-bold text-text-primary">Generate Report</h2>
                                </div>
                                <button
                                    onClick={() => setShowCreateModal(false)}
                                    className="p-2 -mr-2 text-text-tertiary hover:text-text-primary hover:bg-bg-tertiary rounded-full transition-colors cursor-pointer"
                                >
                                    <X className="w-5 h-5" />
                                </button>
                            </div>
                        </div>

                        <div className="flex-1 overflow-y-auto p-6">
                            <form id="create-report-form" onSubmit={handleCreate} className="space-y-6">
                                {/* Name */}
                                <div>
                                    <label className="block text-xs font-semibold text-text-tertiary uppercase tracking-wider mb-2">
                                        Report Name
                                    </label>
                                    <input
                                        type="text"
                                        value={formData.name}
                                        onChange={(e) => setFormData({ ...formData, name: e.target.value })}
                                        className="w-full"
                                        placeholder="E.g., Monthly System Health Report"
                                        required
                                    />
                                </div>

                                <div className="grid grid-cols-2 gap-6">
                                    {/* Type */}
                                    <div>
                                        <label className="block text-xs font-semibold text-text-tertiary uppercase tracking-wider mb-2">
                                            Report Type
                                        </label>
                                        <select
                                            value={formData.type}
                                            onChange={(e) => setFormData({ ...formData, type: e.target.value })}
                                            className="w-full"
                                        >
                                            <option value="system_health">System Health</option>
                                            <option value="alerts_summary">Alerts Summary</option>
                                            <option value="sensor_status">Sensor Status</option>
                                            <option value="client_activity">Client Activity</option>
                                        </select>
                                    </div>

                                    {/* Format */}
                                    <div>
                                        <label className="block text-xs font-semibold text-text-tertiary uppercase tracking-wider mb-2">
                                            Export Format
                                        </label>
                                        <select
                                            value={formData.format}
                                            onChange={(e) => setFormData({ ...formData, format: e.target.value })}
                                            className="w-full"
                                        >
                                            <option value="csv">CSV</option>
                                            <option value="json">JSON</option>
                                            <option value="html">HTML</option>
                                            <option value="pdf">PDF (Text)</option>
                                        </select>
                                    </div>
                                </div>

                                {/* Date Range */}
                                <div className="grid grid-cols-2 gap-6">
                                    <div>
                                        <label className="block text-xs font-semibold text-text-tertiary uppercase tracking-wider mb-2">
                                            Start Date
                                        </label>
                                        <div className="relative">
                                            <Calendar className="absolute left-3 top-1/2 transform -translate-y-1/2 text-text-tertiary w-4 h-4" />
                                            <input
                                                type="date"
                                                value={formData.parameters.startDate}
                                                onChange={(e) => setFormData({
                                                    ...formData,
                                                    parameters: { ...formData.parameters, startDate: e.target.value }
                                                })}
                                                className="w-full pl-10"
                                            />
                                        </div>
                                    </div>
                                    <div>
                                        <label className="block text-xs font-semibold text-text-tertiary uppercase tracking-wider mb-2">
                                            End Date
                                        </label>
                                        <div className="relative">
                                            <Calendar className="absolute left-3 top-1/2 transform -translate-y-1/2 text-text-tertiary w-4 h-4" />
                                            <input
                                                type="date"
                                                value={formData.parameters.endDate}
                                                onChange={(e) => setFormData({
                                                    ...formData,
                                                    parameters: { ...formData.parameters, endDate: e.target.value }
                                                })}
                                                className="w-full pl-10"
                                            />
                                        </div>
                                    </div>
                                </div>

                                {/* Conditional filters */}
                                {formData.type === 'alerts_summary' && (
                                    <div className="bg-bg-tertiary p-4 rounded-[var(--radius-md)] border border-border-medium">
                                        <label className="block text-xs font-semibold text-text-tertiary uppercase tracking-wider mb-3">
                                            Severity Filters (Optional)
                                        </label>
                                        <div className="flex flex-wrap gap-4">
                                            {['critical', 'high', 'medium', 'low'].map(severity => (
                                                <label key={severity} className="flex items-center gap-2 cursor-pointer">
                                                    <input
                                                        type="checkbox"
                                                        checked={formData.parameters.severities.includes(severity)}
                                                        onChange={(e) => {
                                                            const severities = e.target.checked
                                                                ? [...formData.parameters.severities, severity]
                                                                : formData.parameters.severities.filter(s => s !== severity);
                                                            setFormData({
                                                                ...formData,
                                                                parameters: { ...formData.parameters, severities }
                                                            });
                                                        }}
                                                        className="w-4 h-4 rounded border-border-strong text-brand-teal focus:ring-brand-teal/30 bg-bg-primary"
                                                    />
                                                    <span className="text-sm font-medium text-text-secondary capitalize">{severity}</span>
                                                </label>
                                            ))}
                                        </div>
                                    </div>
                                )}
                            </form>
                        </div>
                        
                        <div className="px-6 py-4 border-t border-border-subtle bg-bg-primary flex justify-end gap-3 shrink-0">
                            <button
                                type="button"
                                onClick={() => setShowCreateModal(false)}
                                className="btn btn-secondary"
                            >
                                Cancel
                            </button>
                            <button type="submit" form="create-report-form" className="btn btn-primary">
                                Generate Report
                            </button>
                        </div>
                    </div>
                </div>
            )}
        </div>
    );
}
