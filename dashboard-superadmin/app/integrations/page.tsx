'use client';

import { useState, useEffect } from 'react';
import { Plus, Webhook, MessageSquare, Share2, AlertCircle, CheckCircle, XCircle, Settings, Trash2, Play, Activity, Clock, TrendingUp, TrendingDown } from 'lucide-react';
import { integrationsService } from '@/lib/api-services';

type IntegrationType = 'webhook' | 'slack' | 'microsoft_teams' | 'pagerduty' | 'email';
type IntegrationStatus = 'active' | 'inactive' | 'error';

interface Integration {
    id: number;
    name: string;
    description: string | null;
    type: IntegrationType;
    config: Record<string, any>;
    eventFilters: Record<string, any> | null;
    status: IntegrationStatus;
    isEnabled: boolean;
    lastTriggeredAt: string | null;
    lastSuccessAt: string | null;
    lastErrorAt: string | null;
    lastErrorMessage: string | null;
    successCount: number;
    failureCount: number;
    createdAt: string;
}

interface Delivery {
    id: number;
    integrationId: number;
    eventType: string;
    success: boolean;
    statusCode: number | null;
    errorMessage: string | null;
    deliveredAt: string;
    responseDurationMs: number | null;
}

export default function IntegrationsPage() {
    const [integrations, setIntegrations] = useState<Integration[]>([]);
    const [selectedIntegration, setSelectedIntegration] = useState<Integration | null>(null);
    const [showCreateModal, setShowCreateModal] = useState(false);
    const [showDeleteModal, setShowDeleteModal] = useState<number | null>(null);
    const [deliveries, setDeliveries] = useState<Delivery[]>([]);
    const [loading, setLoading] = useState(true);
    const [testingId, setTestingId] = useState<number | null>(null);

    // Form state
    const [formStep, setFormStep] = useState(1);
    const [formData, setFormData] = useState({
        name: '',
        description: '',
        type: 'webhook' as IntegrationType,
        config: {} as Record<string, any>,
        eventFilters: {
            severities: [] as string[],
            categories: [] as string[],
        },
        isEnabled: true,
    });

    useEffect(() => {
        loadIntegrations();
    }, []);

    useEffect(() => {
        if (selectedIntegration) {
            loadDeliveries(selectedIntegration.id);
        }
    }, [selectedIntegration]);

    const loadIntegrations = async () => {
        try {
            setLoading(true);
            const data = await integrationsService.getAll();
            setIntegrations(data);
        } catch (error) {
            console.error('Failed to load integrations:', error);
        } finally {
            setLoading(false);
        }
    };

    const loadDeliveries = async (integrationId: number) => {
        try {
            const data = await integrationsService.getDeliveries(integrationId, 20);
            setDeliveries(data);
        } catch (error) {
            console.error('Failed to load deliveries:', error);
        }
    };

    const handleCreateIntegration = async () => {
        try {
            await integrationsService.create(formData);
            setShowCreateModal(false);
            resetForm();
            loadIntegrations();
        } catch (error) {
            console.error('Failed to create integration:', error);
        }
    };

    const handleDeleteIntegration = async (id: number) => {
        try {
            await integrationsService.delete(id);
            setShowDeleteModal(null);
            loadIntegrations();
            if (selectedIntegration?.id === id) {
                setSelectedIntegration(null);
            }
        } catch (error) {
            console.error('Failed to delete integration:', error);
        }
    };

    const handleToggleEnabled = async (integration: Integration) => {
        try {
            await integrationsService.update(integration.id, { isEnabled: !integration.isEnabled });
            loadIntegrations();
        } catch (error) {
            console.error('Failed to toggle integration:', error);
        }
    };

    const handleTestIntegration = async (id: number) => {
        try {
            setTestingId(id);
            const result = await integrationsService.test(id);
            alert(result.success ? '✅ Test successful!' : `❌ Test failed: ${result.message}`);
            loadIntegrations();
        } catch (error) {
            console.error('Test failed:', error);
            alert('❌ Test failed');
        } finally {
            setTestingId(null);
        }
    };

    const resetForm = () => {
        setFormStep(1);
        setFormData({
            name: '',
            description: '',
            type: 'webhook',
            config: {},
            eventFilters: { severities: [], categories: [] },
            isEnabled: true,
        });
    };

    const getIntegrationIcon = (type: IntegrationType) => {
        switch (type) {
            case 'webhook': return <Webhook className="w-5 h-5" />;
            case 'slack': return <MessageSquare className="w-5 h-5" />;
            case 'microsoft_teams': return <Share2 className="w-5 h-5" />;
            case 'pagerduty': return <AlertCircle className="w-5 h-5" />;
            default: return <Webhook className="w-5 h-5" />;
        }
    };

    const getStatusBadge = (status: IntegrationStatus, isEnabled: boolean) => {
        if (!isEnabled) {
            return <span className="badge badge-secondary">Disabled</span>;
        }
        switch (status) {
            case 'active':
                return <span className="badge badge-success">Active</span>;
            case 'error':
                return <span className="badge badge-danger">Error</span>;
            default:
                return <span className="badge badge-secondary">Inactive</span>;
        }
    };

    const renderConfigStep = () => {
        switch (formData.type) {
            case 'webhook':
                return (
                    <>
                        <div>
                            <label className="block text-sm font-medium text-text-primary mb-2">Webhook URL *</label>
                            <input
                                type="url"
                                required
                                value={formData.config.url || ''}
                                onChange={(e) => setFormData({ ...formData, config: { ...formData.config, url: e.target.value } })}
                                placeholder="https://your-webhook-endpoint.com/webhook"
                                className="w-full"
                            />
                        </div>
                        <div>
                            <label className="block text-sm font-medium text-text-primary mb-2">Method</label>
                            <select
                                value={formData.config.method || 'POST'}
                                onChange={(e) => setFormData({ ...formData, config: { ...formData.config, method: e.target.value } })}
                                className="w-full"
                            >
                                <option value="POST">POST</option>
                                <option value="PUT">PUT</option>
                            </select>
                        </div>
                    </>
                );
            case 'slack':
                return (
                    <div>
                        <label className="block text-sm font-medium text-text-primary mb-2">Slack Webhook URL *</label>
                        <input
                            type="url"
                            required
                            value={formData.config.webhookUrl || ''}
                            onChange={(e) => setFormData({ ...formData, config: { webhookUrl: e.target.value } })}
                            placeholder="https://hooks.slack.com/services/..."
                            className="w-full"
                        />
                        <p className="text-xs text-text-secondary mt-2">
                            Get your webhook URL from Slack: Workspace Settings → Integrations → Incoming Webhooks
                        </p>
                    </div>
                );
            case 'microsoft_teams':
                return (
                    <div>
                        <label className="block text-sm font-medium text-text-primary mb-2">Teams Webhook URL *</label>
                        <input
                            type="url"
                            required
                            value={formData.config.webhookUrl || ''}
                            onChange={(e) => setFormData({ ...formData, config: { webhookUrl: e.target.value } })}
                            placeholder="https://outlook.office.com/webhook/..."
                            className="w-full"
                        />
                        <p className="text-xs text-text-secondary mt-2">
                            Get your webhook URL from Teams: Channel → Connectors → Incoming Webhook
                        </p>
                    </div>
                );
            case 'pagerduty':
                return (
                    <div>
                        <label className="block text-sm font-medium text-text-primary mb-2">Integration Key *</label>
                        <input
                            type="text"
                            required
                            value={formData.config.integrationKey || ''}
                            onChange={(e) => setFormData({ ...formData, config: { integrationKey: e.target.value } })}
                            placeholder="R************"
                            className="w-full"
                        />
                        <p className="text-xs text-text-secondary mt-2">
                            Get your integration key from PagerDuty: Services → Events API V2
                        </p>
                    </div>
                );
        }
    };

    if (loading) {
        return <div className="flex items-center justify-center h-64"><div className="spinner"></div></div>;
    }

    return (
        <div className="space-y-6">
            {/* Header */}
            <div className="flex justify-between items-center">
                <div>
                    <h1 className="text-3xl font-bold text-text-primary">Integrations</h1>
                    <p className="text-text-secondary mt-1">Manage external notification channels</p>
                </div>
                <button onClick={() => setShowCreateModal(true)} className="btn btn-primary">
                    <Plus className="w-4 h-4" />
                    Add Integration
                </button>
            </div>

            {/* Integrations Grid */}
            <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6">
                {integrations.map((integration) => (
                    <div
                        key={integration.id}
                        className="card p-6 cursor-pointer hover:border-accent-primary transition-colors"
                        onClick={() => setSelectedIntegration(integration)}
                    >
                        <div className="flex items-start justify-between mb-4">
                            <div className="flex items-center gap-3">
                                <div className={`p-3 rounded-lg ${integration.isEnabled ? 'bg-accent-primary/10 text-accent-primary' : 'bg-bg-elevated text-text-secondary'}`}>
                                    {getIntegrationIcon(integration.type)}
                                </div>
                                <div>
                                    <h3 className="font-semibold text-text-primary">{integration.name}</h3>
                                    <p className="text-xs text-text-secondary capitalize">{integration.type.replace('_', ' ')}</p>
                                </div>
                            </div>
                            {getStatusBadge(integration.status, integration.isEnabled)}
                        </div>

                        {integration.description && (
                            <p className="text-sm text-text-secondary mb-4 line-clamp-2">{integration.description}</p>
                        )}

                        <div className="grid grid-cols-2 gap-4 mb-4">
                            <div>
                                <div className="flex items-center gap-2 text-text-primary mb-1">
                                    <TrendingUp className="w-4 h-4" />
                                    <span className="text-sm font-medium">{integration.successCount}</span>
                                </div>
                                <p className="text-xs text-text-secondary">Successful</p>
                            </div>
                            <div>
                                <div className="flex items-center gap-2 text-text-tertiary mb-1">
                                    <TrendingDown className="w-4 h-4" />
                                    <span className="text-sm font-medium">{integration.failureCount}</span>
                                </div>
                                <p className="text-xs text-text-secondary">Failed</p>
                            </div>
                        </div>

                        {integration.lastTriggeredAt && (
                            <div className="text-xs text-text-secondary">
                                Last triggered: {new Date(integration.lastTriggeredAt).toLocaleString()}
                            </div>
                        )}

                        <div className="flex gap-2 mt-4 pt-4 border-t border-border" onClick={(e) => e.stopPropagation()}>
                            <button
                                onClick={() => handleTestIntegration(integration.id)}
                                disabled={testingId === integration.id}
                                className="btn btn-sm btn-secondary flex-1"
                            >
                                <Play className="w-3 h-3" />
                                {testingId === integration.id ? 'Testing...' : 'Test'}
                            </button>
                            <button
                                onClick={() => handleToggleEnabled(integration)}
                                className="btn btn-sm btn-secondary"
                            >
                                {integration.isEnabled ? 'Disable' : 'Enable'}
                            </button>
                            <button
                                onClick={() => setShowDeleteModal(integration.id)}
                                className="btn btn-sm btn-danger"
                            >
                                <Trash2 className="w-3 h-3" />
                            </button>
                        </div>
                    </div>
                ))}

                {integrations.length === 0 && (
                    <div className="col-span-full card p-12 flex flex-col items-center justify-center text-center">
                        <div className="w-16 h-16 bg-bg-elevated rounded-full flex items-center justify-center mb-6">
                            <Webhook className="w-8 h-8 text-text-secondary" />
                        </div>
                        <h3 className="text-lg font-semibold text-text-primary">No integrations yet</h3>
                        <p className="text-text-secondary mt-2 max-w-sm">
                            Get started by adding your first integration to receive notifications.
                        </p>
                        <button onClick={() => setShowCreateModal(true)} className="btn btn-primary mt-6">
                            <Plus className="w-4 h-4" />
                            Add Integration
                        </button>
                    </div>
                )}
            </div>

            {/* Create Modal */}
            {showCreateModal && (
                <div className="modal-overlay" onClick={() => setShowCreateModal(false)}>
                    <div className="modal-content max-w-2xl" onClick={(e) => e.stopPropagation()}>
                        <h2 className="text-2xl font-bold text-text-primary mb-6">Add Integration</h2>

                        {/* Step Indicator */}
                        <div className="flex items-center justify-center mb-8">
                            {[1, 2, 3].map((step) => (
                                <div key={step} className="flex items-center">
                                    <div className={`w-8 h-8 rounded-full flex items-center justify-center ${formStep >= step ? 'bg-accent-primary text-white' : 'bg-bg-elevated text-text-secondary'}`}>
                                        {step}
                                    </div>
                                    {step < 3 && <div className={`w-16 h-0.5 ${formStep > step ? 'bg-accent-primary' : 'bg-bg-elevated'}`} />}
                                </div>
                            ))}
                        </div>

                        <form onSubmit={(e) => { e.preventDefault(); formStep === 3 ? handleCreateIntegration() : setFormStep(formStep + 1); }} className="space-y-6">
                            {/* Step 1: Basic Info & Type */}
                            {formStep === 1 && (
                                <>
                                    <div>
                                        <label className="block text-sm font-medium text-text-primary mb-2">Integration Type *</label>
                                        <div className="grid grid-cols-2 gap-3">
                                            {[
                                                { value: 'webhook', label: 'Custom Webhook', icon: Webhook },
                                                { value: 'slack', label: 'Slack', icon: MessageSquare },
                                                { value: 'microsoft_teams', label: 'Microsoft Teams', icon: Share2 },
                                                { value: 'pagerduty', label: 'PagerDuty', icon: AlertCircle },
                                            ].map(({ value, label, icon: Icon }) => (
                                                <button
                                                    key={value}
                                                    type="button"
                                                    onClick={() => setFormData({ ...formData, type: value as IntegrationType })}
                                                    className={`p-4 rounded-lg border-2 transition-colors ${formData.type === value
                                                        ? 'border-accent-primary bg-accent-primary/10'
                                                        : 'border-border hover:border-accent-primary/50'
                                                        }`}
                                                >
                                                    <Icon className="w-6 h-6 mx-auto mb-2" />
                                                    <span className="text-sm font-medium">{label}</span>
                                                </button>
                                            ))}
                                        </div>
                                    </div>
                                    <div>
                                        <label className="block text-sm font-medium text-text-primary mb-2">Name *</label>
                                        <input
                                            type="text"
                                            required
                                            value={formData.name}
                                            onChange={(e) => setFormData({ ...formData, name: e.target.value })}
                                            placeholder="My Integration"
                                            className="w-full"
                                        />
                                    </div>
                                    <div>
                                        <label className="block text-sm font-medium text-text-primary mb-2">Description</label>
                                        <textarea
                                            value={formData.description}
                                            onChange={(e) => setFormData({ ...formData, description: e.target.value })}
                                            placeholder="Optional description"
                                            rows={3}
                                            className="w-full"
                                        />
                                    </div>
                                </>
                            )}

                            {/* Step 2: Configuration */}
                            {formStep === 2 && <div className="space-y-4">{renderConfigStep()}</div>}

                            {/* Step 3: Event Filters */}
                            {formStep === 3 && (
                                <>
                                    <div>
                                        <label className="block text-sm font-medium text-text-primary mb-2">Severity Filters</label>
                                        <p className="text-xs text-text-secondary mb-3">Select which alert severities trigger this integration (leave empty for all)</p>
                                        <div className="flex flex-wrap gap-2">
                                            {['critical', 'high', 'medium', 'low'].map((severity) => (
                                                <label key={severity} className="flex items-center gap-2 cursor-pointer">
                                                    <input
                                                        type="checkbox"
                                                        checked={formData.eventFilters.severities.includes(severity)}
                                                        onChange={(e) => {
                                                            const newSeverities = e.target.checked
                                                                ? [...formData.eventFilters.severities, severity]
                                                                : formData.eventFilters.severities.filter(s => s !== severity);
                                                            setFormData({
                                                                ...formData,
                                                                eventFilters: { ...formData.eventFilters, severities: newSeverities }
                                                            });
                                                        }}
                                                    />
                                                    <span className="capitalize">{severity}</span>
                                                </label>
                                            ))}
                                        </div>
                                    </div>
                                </>
                            )}

                            {/* Modal Actions */}
                            <div className="flex gap-3 pt-4">
                                <button type="button" onClick={() => formStep > 1 ? setFormStep(formStep - 1) : setShowCreateModal(false)} className="btn btn-secondary flex-1">
                                    {formStep > 1 ? 'Back' : 'Cancel'}
                                </button>
                                <button type="submit" className="btn btn-primary flex-1">
                                    {formStep === 3 ? 'Create Integration' : 'Next'}
                                </button>
                            </div>
                        </form>
                    </div>
                </div>
            )}

            {/* Delete Confirmation Modal */}
            {showDeleteModal && (
                <div className="modal-overlay" onClick={() => setShowDeleteModal(null)}>
                    <div className="modal-content max-w-md" onClick={(e) => e.stopPropagation()}>
                        <h2 className="text-xl font-bold text-text-primary mb-4">Delete Integration</h2>
                        <p className="text-text-secondary mb-6">
                            Are you sure you want to delete this integration? This action cannot be undone.
                        </p>
                        <div className="flex gap-3">
                            <button onClick={() => setShowDeleteModal(null)} className="btn btn-secondary flex-1">
                                Cancel
                            </button>
                            <button onClick={() => handleDeleteIntegration(showDeleteModal)} className="btn btn-danger flex-1">
                                Delete
                            </button>
                        </div>
                    </div>
                </div>
            )}

            {/* Details Panel */}
            {selectedIntegration && (
                <div className="modal-overlay" onClick={() => setSelectedIntegration(null)}>
                    <div className="modal-content max-w-4xl max-h-[90vh] overflow-y-auto" onClick={(e) => e.stopPropagation()}>
                        <h2 className="text-2xl font-bold text-text-primary mb-6">{selectedIntegration.name}</h2>

                        <div className="space-y-6">
                            {/* Health Metrics */}
                            <div className="grid grid-cols-3 gap-4">
                                <div className="card p-4">
                                    <div className="flex items-center gap-2 text-text-primary mb-2">
                                        <CheckCircle className="w-5 h-5" />
                                        <span className="text-2xl font-bold">{selectedIntegration.successCount}</span>
                                    </div>
                                    <p className="text-sm text-text-secondary">Successful Deliveries</p>
                                </div>
                                <div className="card p-4">
                                    <div className="flex items-center gap-2 text-text-tertiary mb-2">
                                        <XCircle className="w-5 h-5" />
                                        <span className="text-2xl font-bold">{selectedIntegration.failureCount}</span>
                                    </div>
                                    <p className="text-sm text-text-secondary">Failed Deliveries</p>
                                </div>
                                <div className="card p-4">
                                    <div className="flex items-center gap-2 text-text-secondary mb-2">
                                        <Activity className="w-5 h-5" />
                                        <span className="text-2xl font-bold">
                                            {selectedIntegration.successCount + selectedIntegration.failureCount}
                                        </span>
                                    </div>
                                    <p className="text-sm text-text-secondary">Total Deliveries</p>
                                </div>
                            </div>

                            {/* Recent Deliveries */}
                            <div>
                                <h3 className="text-lg font-semibold text-text-primary mb-4">Recent Deliveries</h3>
                                <div className="space-y-2">
                                    {deliveries.map((delivery) => (
                                        <div key={delivery.id} className="card p-4 flex items-center justify-between">
                                            <div className="flex items-center gap-3">
                                                {delivery.success ? (
                                                    <CheckCircle className="w-5 h-5 text-text-primary" />
                                                ) : (
                                                    <XCircle className="w-5 h-5 text-text-tertiary" />
                                                )}
                                                <div>
                                                    <p className="text-sm font-medium text-text-primary">{delivery.eventType}</p>
                                                    {delivery.errorMessage && (
                                                        <p className="text-xs text-text-tertiary">{delivery.errorMessage}</p>
                                                    )}
                                                </div>
                                            </div>
                                            <div className="text-right">
                                                {delivery.statusCode && (
                                                    <span className="text-xs text-text-secondary mr-3">
                                                        HTTP {delivery.statusCode}
                                                    </span>
                                                )}
                                                {delivery.responseDurationMs && (
                                                    <span className="text-xs text-text-secondary mr-3">
                                                        {delivery.responseDurationMs}ms
                                                    </span>
                                                )}
                                                <span className="text-xs text-text-secondary">
                                                    {new Date(delivery.deliveredAt).toLocaleString()}
                                                </span>
                                            </div>
                                        </div>
                                    ))}

                                    {deliveries.length === 0 && (
                                        <div className="text-center text-text-secondary py-8">
                                            No deliveries yet
                                        </div>
                                    )}
                                </div>
                            </div>
                        </div>

                        <div className="flex gap-3 mt-6 pt-6 border-t border-border">
                            <button onClick={() => setSelectedIntegration(null)} className="btn btn-secondary flex-1">
                                Close
                            </button>
                            <button onClick={() => handleTestIntegration(selectedIntegration.id)} className="btn btn-primary">
                                <Play className="w-4 h-4" />
                                Test Integration
                            </button>
                        </div>
                    </div>
                </div>
            )}
        </div>
    );
}
