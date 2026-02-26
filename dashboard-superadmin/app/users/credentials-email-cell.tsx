'use client';

import { useState } from 'react';
import { Send, Check, Loader2, AlertCircle, Mail, Clock } from 'lucide-react';

interface CredentialsEmailCellProps {
    client: any;
    onEmailSent: () => void;
}

export default function CredentialsEmailCell({ client, onEmailSent }: CredentialsEmailCellProps) {
    const [isSending, setIsSending] = useState(false);
    const [error, setError] = useState('');
    const [showForm, setShowForm] = useState(false);
    const [email, setEmail] = useState(client.contactEmail || '');
    const [backendUrl, setBackendUrl] = useState('http://localhost:3001');

    const API_URL = process.env.NEXT_PUBLIC_API_URL || 'http://localhost:3001';

    // Mock tracking - in production, this would come from database
    const [lastSent] = useState<Date | null>(null);
    const [sentTo] = useState<string | null>(null);

    const handleSend = async () => {
        if (!email) {
            setError('Email is required');
            return;
        }

        if (!client.apiKey) {
            setError('API key must be generated first');
            return;
        }

        setIsSending(true);
        setError('');

        try {
            const res = await fetch(`${API_URL}/api/clients/${client.id}/send-installer`, {
                method: 'POST',
                headers: {
                    'Content-Type': 'application/json',
                    'Authorization': `Bearer ${localStorage.getItem('superadmin_token')}`,
                },
                body: JSON.stringify({
                    email: email,
                    backendUrl: backendUrl,
                }),
            });

            if (!res.ok) {
                const errorData = await res.json().catch(() => ({ message: 'Unknown error' }));
                throw new Error(errorData.message || 'Failed to send email');
            }

            onEmailSent();
            setShowForm(false);
        } catch (err: any) {
            console.error('Failed to send credentials:', err);
            setError(err.message || 'Failed to send credentials');
        } finally {
            setIsSending(false);
        }
    };

    if (!client.apiKey) {
        return (
            <div className="min-w-[200px]">
                <div className="flex items-center gap-2 text-text-tertiary text-xs">
                    <AlertCircle className="w-3.5 h-3.5" />
                    <span>Generate API key first</span>
                </div>
            </div>
        );
    }

    if (showForm) {
        return (
            <div className="min-w-[280px] space-y-2 bg-bg-elevated p-3 rounded-lg border border-border-medium animate-fade-in">
                <div className="space-y-2">
                    <div>
                        <label className="text-[10px] font-semibold text-text-tertiary uppercase tracking-wider block mb-1">
                            Recipient Email
                        </label>
                        <input
                            type="email"
                            value={email}
                            onChange={(e) => setEmail(e.target.value)}
                            placeholder="client@example.com"
                            className="w-full px-2 py-1.5 bg-bg-secondary border border-border-subtle rounded text-xs text-text-primary placeholder:text-text-tertiary focus:border-primary focus:outline-none transition-colors"
                        />
                    </div>

                    <div>
                        <label className="text-[10px] font-semibold text-text-tertiary uppercase tracking-wider block mb-1">
                            Backend URL
                        </label>
                        <input
                            type="text"
                            value={backendUrl}
                            onChange={(e) => setBackendUrl(e.target.value)}
                            placeholder="http://localhost:3001"
                            className="w-full px-2 py-1.5 bg-bg-secondary border border-border-subtle rounded text-xs text-text-primary font-mono placeholder:text-text-tertiary focus:border-primary focus:outline-none transition-colors"
                        />
                    </div>
                </div>

                {error && (
                    <div className="flex items-center gap-1.5 text-status-critical text-[10px]">
                        <AlertCircle className="w-3 h-3" />
                        <span>{error}</span>
                    </div>
                )}

                <div className="flex gap-2 pt-1">
                    <button
                        onClick={handleSend}
                        disabled={isSending || !email}
                        className="flex-1 btn-sm bg-primary text-white hover:bg-primary-hover disabled:opacity-50 disabled:cursor-not-allowed flex items-center justify-center gap-1.5 transition-all hover:scale-105"
                    >
                        {isSending ? (
                            <>
                                <Loader2 className="w-3 h-3 animate-spin" />
                                <span>Sending...</span>
                            </>
                        ) : (
                            <>
                                <Send className="w-3 h-3" />
                                <span>Send</span>
                            </>
                        )}
                    </button>
                    <button
                        onClick={() => setShowForm(false)}
                        disabled={isSending}
                        className="btn-sm bg-bg-secondary text-text-secondary hover:bg-bg-elevated border border-border-subtle"
                    >
                        Cancel
                    </button>
                </div>
            </div>
        );
    }

    if (lastSent && sentTo) {
        return (
            <div className="min-w-[200px] space-y-1.5">
                <div className="flex items-center gap-2">
                    <div className="flex items-center gap-1.5 text-status-success text-xs">
                        <Check className="w-3.5 h-3.5" />
                        <span className="font-semibold">Sent</span>
                    </div>
                </div>

                <div className="flex items-center gap-1.5 text-[10px] text-text-tertiary">
                    <Mail className="w-3 h-3" />
                    <span className="truncate max-w-[120px]">{sentTo}</span>
                </div>

                <div className="flex items-center gap-1.5 text-[10px] text-text-tertiary">
                    <Clock className="w-3 h-3" />
                    <span>{new Date(lastSent).toLocaleDateString()}</span>
                </div>

                <button
                    onClick={() => setShowForm(true)}
                    className="mt-1 btn-sm bg-bg-elevated text-text-secondary hover:bg-bg-secondary hover:text-text-primary border border-border-subtle transition-all hover:scale-105 flex items-center gap-1.5"
                >
                    <Send className="w-3 h-3" />
                    Resend
                </button>
            </div>
        );
    }

    return (
        <div className="min-w-[200px]">
            <div className="flex items-center gap-2">
                <div className="flex items-center gap-1.5 text-text-tertiary text-xs">
                    <AlertCircle className="w-3.5 h-3.5" />
                    <span>Not Sent</span>
                </div>
                <button
                    onClick={() => setShowForm(true)}
                    className="btn-sm bg-primary/10 text-primary hover:bg-primary/20 border border-primary/20 flex items-center gap-1.5 transition-all hover:scale-105"
                >
                    <Send className="w-3 h-3" />
                    Send
                </button>
            </div>
        </div>
    );
}
