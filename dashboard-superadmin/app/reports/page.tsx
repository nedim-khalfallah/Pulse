'use client';

import { useState, useEffect } from 'react';
import { reportsService } from '@/lib/api-services';
import { Download, FileText, Loader2, Plus, Trash2, X } from 'lucide-react';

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
            case 'completed': return 'text-text-primary bg-bg-elevated border border-border-medium';
            case 'generating': return 'text-text-secondary bg-bg-tertiary border border-border-subtle animate-pulse';
            case 'pending': return 'text-text-tertiary bg-bg-secondary border border-border-subtle';
            case 'failed': return 'text-text-secondary bg-bg-elevated border border-border-strong';
            default: return 'text-text-tertiary bg-bg-secondary border border-border-subtle';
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

    if (loading) {
        return (
            <div className="flex items-center justify-center h-screen">
                <Loader2 className="w-8 h-8 animate-spin text-text-tertiary" />
            </div>
        );
    }

    return (
        <div className="space-y-6">
            {/* Header */}
            <div className="flex justify-between items-center">
                <div>
                    <h1 className="text-3xl font-bold text-text-primary">Reports</h1>
                    <p className="text-text-tertiary mt-1">Generate and download system reports</p>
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
            <div className="card">
                <div className="overflow-x-auto">
                    <table className="w-full">
                        <thead>
                            <tr className="border-b border-white/10">
                                <th className="text-left py-3 px-4 text-gray-400 font-medium">Name</th>
                                <th className="text-left py-3 px-4 text-gray-400 font-medium">Type</th>
                                <th className="text-left py-3 px-4 text-gray-400 font-medium">Format</th>
                                <th className="text-left py-3 px-4 text-gray-400 font-medium">Status</th>
                                <th className="text-left py-3 px-4 text-gray-400 font-medium">Size</th>
                                <th className="text-left py-3 px-4 text-gray-400 font-medium">Created</th>
                                <th className="text-left py-3 px-4 text-gray-400 font-medium">Actions</th>
                            </tr>
                        </thead>
                        <tbody>
                            {reports.length === 0 ? (
                                <tr>
                                    <td colSpan={7} className="text-center py-8 text-gray-400">
                                        <FileText className="w-12 h-12 mx-auto mb-2 opacity-50" />
                                        No reports yet. Generate your first report to get started.
                                    </td>
                                </tr>
                            ) : (
                                reports.map((report) => (
                                    <tr key={report.id} className="border-b border-white/5 hover:bg-white/5">
                                        <td className="py-3 px-4 text-white">{report.name}</td>
                                        <td className="py-3 px-4">
                                            <span className="text-gray-300 capitalize">
                                                {report.type.replace(/_/g, ' ')}
                                            </span>
                                        </td>
                                        <td className="py-3 px-4">
                                            <span className="text-gray-300 uppercase">{report.format}</span>
                                        </td>
                                        <td className="py-3 px-4">
                                            <span className={`px-2 py-1 rounded text-xs font-medium ${getStatusColor(report.status)}`}>
                                                {report.status}
                                            </span>
                                        </td>
                                        <td className="py-3 px-4 text-gray-300">
                                            {formatFileSize(report.fileSizeBytes)}
                                        </td>
                                        <td className="py-3 px-4 text-gray-400 text-sm">
                                            {formatDate(report.createdAt)}
                                        </td>
                                        <td className="py-3 px-4">
                                            <div className="flex gap-2">
                                                {report.status === 'completed' && (
                                                    <button
                                                        onClick={() => handleDownload(report)}
                                                        className="p-1 text-text-tertiary hover:text-text-primary transition-colors cursor-pointer"
                                                        title="Download"
                                                    >
                                                        <Download className="w-4 h-4" />
                                                    </button>
                                                )}
                                                {report.status === 'generating' && (
                                                    <Loader2 className="w-4 h-4 animate-spin text-text-tertiary" />
                                                )}
                                                <button
                                                    onClick={() => handleDelete(report.id)}
                                                    className="p-1 text-text-tertiary hover:text-text-primary transition-colors cursor-pointer"
                                                    title="Delete"
                                                >
                                                    <Trash2 className="w-4 h-4" />
                                                </button>
                                            </div>
                                        </td>
                                    </tr>
                                ))
                            )}
                        </tbody>
                    </table>
                </div>
            </div>

            {/* Create Modal */}
            {showCreateModal && (
                <div className="fixed inset-0 bg-black/50 backdrop-blur-sm flex items-center justify-center z-50">
                    <div className="bg-gray-900 rounded-lg border border-white/10 p-6 w-full max-w-2xl max-h-[90vh] overflow-y-auto">
                        <div className="flex justify-between items-center mb-6">
                            <h2 className="text-2xl font-bold text-white">Generate Report</h2>
                            <button
                                onClick={() => setShowCreateModal(false)}
                                className="text-gray-400 hover:text-white transition-colors"
                            >
                                <X className="w-5 h-5" />
                            </button>
                        </div>

                        <form onSubmit={handleCreate} className="space-y-4">
                            {/* Name */}
                            <div>
                                <label className="block text-sm font-medium text-gray-300 mb-2">
                                    Report Name
                                </label>
                                <input
                                    type="text"
                                    value={formData.name}
                                    onChange={(e) => setFormData({ ...formData, name: e.target.value })}
                                    className="input w-full"
                                    placeholder="Monthly System Health Report"
                                    required
                                />
                            </div>

                            {/* Type */}
                            <div>
                                <label className="block text-sm font-medium text-gray-300 mb-2">
                                    Report Type
                                </label>
                                <select
                                    value={formData.type}
                                    onChange={(e) => setFormData({ ...formData, type: e.target.value })}
                                    className="input w-full"
                                >
                                    <option value="system_health">System Health</option>
                                    <option value="alerts_summary">Alerts Summary</option>
                                    <option value="sensor_status">Sensor Status</option>
                                    <option value="client_activity">Client Activity</option>
                                </select>
                            </div>

                            {/* Format */}
                            <div>
                                <label className="block text-sm font-medium text-gray-300 mb-2">
                                    Export Format
                                </label>
                                <select
                                    value={formData.format}
                                    onChange={(e) => setFormData({ ...formData, format: e.target.value })}
                                    className="input w-full"
                                >
                                    <option value="csv">CSV</option>
                                    <option value="json">JSON</option>
                                    <option value="html">HTML</option>
                                    <option value="pdf">PDF (Text)</option>
                                </select>
                            </div>

                            {/* Date Range */}
                            <div className="grid grid-cols-2 gap-4">
                                <div>
                                    <label className="block text-sm font-medium text-gray-300 mb-2">
                                        Start Date
                                    </label>
                                    <input
                                        type="date"
                                        value={formData.parameters.startDate}
                                        onChange={(e) => setFormData({
                                            ...formData,
                                            parameters: { ...formData.parameters, startDate: e.target.value }
                                        })}
                                        className="input w-full"
                                    />
                                </div>
                                <div>
                                    <label className="block text-sm font-medium text-gray-300 mb-2">
                                        End Date
                                    </label>
                                    <input
                                        type="date"
                                        value={formData.parameters.endDate}
                                        onChange={(e) => setFormData({
                                            ...formData,
                                            parameters: { ...formData.parameters, endDate: e.target.value }
                                        })}
                                        className="input w-full"
                                    />
                                </div>
                            </div>

                            {/* Conditional filters */}
                            {formData.type === 'alerts_summary' && (
                                <div>
                                    <label className="block text-sm font-medium text-gray-300 mb-2">
                                        Severity Filters (Optional)
                                    </label>
                                    <div className="flex gap-4">
                                        {['critical', 'high', 'medium', 'low'].map(severity => (
                                            <label key={severity} className="flex items-center gap-2">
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
                                                    className="rounded bg-gray-800 border-gray-700"
                                                />
                                                <span className="text-sm text-gray-300 capitalize">{severity}</span>
                                            </label>
                                        ))}
                                    </div>
                                </div>
                            )}

                            {/* Submit */}
                            <div className="flex justify-end gap-3 pt-4">
                                <button
                                    type="button"
                                    onClick={() => setShowCreateModal(false)}
                                    className="btn btn-secondary"
                                >
                                    Cancel
                                </button>
                                <button type="submit" className="btn btn-primary">
                                    Generate Report
                                </button>
                            </div>
                        </form>
                    </div>
                </div>
            )}
        </div>
    );
}
