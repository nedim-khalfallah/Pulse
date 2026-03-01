'use client';

import { useState } from 'react';
import { Key, Eye, Copy, RefreshCw, Check, Loader2, AlertCircle, ChevronDown } from 'lucide-react';

interface ApiKeyCellProps {
    client: any;
    onKeyGenerated: () => void;
}

export default function ApiKeyCell({ client, onKeyGenerated }: ApiKeyCellProps) {
    const [isGenerating, setIsGenerating] = useState(false);
    const [showKey, setShowKey] = useState(false);
    const [error, setError] = useState('');
    const [copied, setCopied] = useState(false);
    const [showMenu, setShowMenu] = useState(false);

    const API_URL = process.env.NEXT_PUBLIC_API_URL || 'http://localhost:3001';

    const handleGenerate = async () => {
        setIsGenerating(true);
        setError('');

        try {
            const res = await fetch(`${API_URL}/api/clients/${client.id}/generate-api-key`, {
                method: 'POST',
                headers: {
                    'Authorization': `Bearer ${localStorage.getItem('superadmin_token')}`,
                },
            });

            if (!res.ok) throw new Error('Failed to generate API key');

            await res.json();
            onKeyGenerated();
        } catch (err: any) {
            console.error('Failed to generate API key:', err);
            setError(err.message || 'Failed to generate key');
        } finally {
            setIsGenerating(false);
        }
    };

    const handleRegenerate = async () => {
        setIsGenerating(true);
        setError('');

        try {
            const res = await fetch(`${API_URL}/api/clients/${client.id}/regenerate-api-key`, {
                method: 'POST',
                headers: {
                    'Authorization': `Bearer ${localStorage.getItem('superadmin_token')}`,
                },
            });

            if (!res.ok) throw new Error('Failed to regenerate API key');

            await res.json();
            onKeyGenerated();
            setShowMenu(false);
        } catch (err: any) {
            console.error('Failed to regenerate API key:', err);
            setError(err.message || 'Failed to regenerate key');
        } finally {
            setIsGenerating(false);
        }
    };

    const handleCopy = () => {
        if (client.apiKey) {
            navigator.clipboard.writeText(client.apiKey);
            setCopied(true);
            setTimeout(() => setCopied(false), 2000);
        }
    };

    const maskKey = (key: string) => {
        if (!key) return '';
        return key.substring(0, 12) + '...';
    };

    if (!client.apiKey) {
        return (
            <div className="min-w-[200px]">
                {error ? (
                    <div className="space-y-2">
                        <div className="flex items-center gap-2 text-status-critical text-xs">
                            <AlertCircle className="w-3 h-3" />
                            <span>Generation failed</span>
                        </div>
                        <button
                            onClick={handleGenerate}
                            disabled={isGenerating}
                            className="btn-sm bg-status-critical/10 text-status-critical hover:bg-status-critical/20 border border-status-critical/20"
                        >
                            Retry
                        </button>
                    </div>
                ) : (
                    <div className="flex items-center gap-2">
                        <div className="flex items-center gap-1.5 text-status-warning text-xs">
                            <AlertCircle className="w-3.5 h-3.5" />
                            <span className="font-medium">Not Set</span>
                        </div>
                        <button
                            onClick={handleGenerate}
                            disabled={isGenerating}
                            className="btn-sm bg-primary/10 text-primary hover:bg-primary/20 border border-primary/20 flex items-center gap-1.5 transition-all hover:scale-105"
                        >
                            {isGenerating ? (
                                <>
                                    <Loader2 className="w-3 h-3 animate-spin" />
                                    <span>Generating...</span>
                                </>
                            ) : (
                                <>
                                    <Key className="w-3 h-3" />
                                    <span>Generate</span>
                                </>
                            )}
                        </button>
                    </div>
                )}
            </div>
        );
    }

    return (
        <div className="min-w-[200px] relative" onMouseLeave={() => setShowMenu(false)}>
            <div className="space-y-1.5">
                {/* Status Badge */}
                <div className="flex items-center gap-2">
                    <div className="flex items-center gap-1.5 text-status-success text-xs">
                        <Check className="w-3.5 h-3.5" />
                        <span className="font-semibold">Active</span>
                    </div>
                </div>

                {/* API Key Display */}
                <div className="flex items-center gap-1.5">
                    <div className="flex-1 bg-bg-elevated px-2 py-1 rounded border border-border-subtle">
                        <code className="text-xs text-text-primary font-mono">
                            {showKey ? client.apiKey : maskKey(client.apiKey)}
                        </code>
                    </div>

                    <div className="flex items-center gap-0.5">
                        <button
                            onClick={() => setShowKey(!showKey)}
                            className="p-1.5 hover:bg-bg-elevated rounded text-text-secondary hover:text-text-primary transition-colors"
                            title={showKey ? 'Hide key' : 'Show key'}
                        >
                            <Eye className="w-3.5 h-3.5" />
                        </button>

                        <button
                            onClick={handleCopy}
                            className="p-1.5 hover:bg-bg-elevated rounded text-text-secondary hover:text-primary transition-all hover:scale-110"
                            title="Copy to clipboard"
                        >
                            {copied ? (
                                <Check className="w-3.5 h-3.5 text-status-success" />
                            ) : (
                                <Copy className="w-3.5 h-3.5" />
                            )}
                        </button>

                        <div className="relative">
                            <button
                                onClick={() => setShowMenu(!showMenu)}
                                disabled={isGenerating}
                                className="p-1.5 hover:bg-bg-elevated rounded text-text-secondary hover:text-text-primary transition-colors"
                                title="More actions"
                            >
                                {isGenerating ? (
                                    <Loader2 className="w-3.5 h-3.5 animate-spin" />
                                ) : (
                                    <ChevronDown className="w-3.5 h-3.5" />
                                )}
                            </button>

                            {showMenu && (
                                <div className="absolute right-0 top-full mt-1 bg-bg-secondary border border-border-medium rounded-lg shadow-xl z-20 py-1 min-w-[140px] animate-fade-in">
                                    <button
                                        onClick={handleRegenerate}
                                        className="w-full px-3 py-2 text-left text-sm text-text-primary hover:bg-bg-elevated transition-colors flex items-center gap-2"
                                    >
                                        <RefreshCw className="w-3.5 h-3.5" />
                                        Regenerate Key
                                    </button>
                                </div>
                            )}
                        </div>
                    </div>
                </div>

                {/* Last Used Info */}
                <div className="text-[10px] text-text-tertiary">
                    Last used: Never {/* TODO: Implement last used tracking */}
                </div>
            </div>
        </div>
    );
}
