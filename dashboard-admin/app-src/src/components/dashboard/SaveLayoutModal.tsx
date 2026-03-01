'use client';

import { useState } from 'react';
import { Save, X } from 'lucide-react';
import { useTranslation } from '@/i18n/provider';

interface SaveLayoutModalProps {
    isOpen: boolean;
    onClose: () => void;
    onSave: (name: string) => void;
}

export default function SaveLayoutModal({ isOpen, onClose, onSave }: SaveLayoutModalProps) {
    const [layoutName, setLayoutName] = useState('');
    const [error, setError] = useState('');
    const { t } = useTranslation();

    if (!isOpen) return null;

    const handleSave = () => {
        if (!layoutName.trim()) {
            setError('Layout name is required');
            return;
        }

        onSave(layoutName.trim());
        setLayoutName('');
        setError('');
    };

    const handleClose = () => {
        setLayoutName('');
        setError('');
        onClose();
    };

    return (
        <div style={{
            position: 'fixed',
            inset: 0,
            background: 'rgba(0, 0, 0, 0.7)',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            zIndex: 9999,
            backdropFilter: 'blur(4px)'
        }}>
            <div style={{
                background: 'var(--bg-secondary)',
                border: '1px solid var(--border-medium)',
                borderRadius: 'var(--radius-lg)',
                padding: '2rem',
                width: '90%',
                maxWidth: '400px',
                boxShadow: 'var(--shadow-lg)'
            }}>
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '1.5rem' }}>
                    <h2 style={{ fontSize: '1.25rem', fontWeight: 600, margin: 0 }}>Save Custom Layout</h2>
                    <button
                        onClick={handleClose}
                        style={{
                            background: 'none',
                            border: 'none',
                            color: 'var(--text-tertiary)',
                            cursor: 'pointer',
                            padding: '4px'
                        }}
                    >
                        <X size={20} />
                    </button>
                </div>

                <div style={{ marginBottom: '1.5rem' }}>
                    <label style={{ display: 'block', fontSize: '0.875rem', fontWeight: 500, marginBottom: '0.5rem', color: 'var(--text-secondary)' }}>
                        Layout Name
                    </label>
                    <input
                        type="text"
                        value={layoutName}
                        onChange={(e) => {
                            setLayoutName(e.target.value);
                            setError('');
                        }}
                        placeholder="e.g., My SOC View"
                        style={{
                            width: '100%',
                            padding: '0.75rem',
                            background: 'var(--bg-tertiary)',
                            border: `1px solid ${error ? 'var(--status-critical)' : 'var(--border-medium)'}`,
                            borderRadius: 'var(--radius-md)',
                            color: 'var(--text-primary)',
                            fontSize: '0.9375rem',
                            outline: 'none'
                        }}
                        onKeyDown={(e) => e.key === 'Enter' && handleSave()}
                        autoFocus
                    />
                    {error && (
                        <p style={{ color: 'var(--status-critical)', fontSize: '0.75rem', marginTop: '0.5rem', margin: 0 }}>
                            {error}
                        </p>
                    )}
                </div>

                <div style={{ display: 'flex', gap: '0.75rem', justifyContent: 'flex-end' }}>
                    <button
                        onClick={handleClose}
                        style={{
                            padding: '0.625rem 1.25rem',
                            background: 'var(--bg-tertiary)',
                            border: '1px solid var(--border-medium)',
                            borderRadius: 'var(--radius-md)',
                            color: 'var(--text-secondary)',
                            fontSize: '0.875rem',
                            cursor: 'pointer',
                            fontWeight: 500
                        }}
                    >
                        {t('common.cancel')}
                    </button>
                    <button
                        onClick={handleSave}
                        style={{
                            padding: '0.625rem 1.25rem',
                            background: 'var(--accent-primary)',
                            border: 'none',
                            borderRadius: 'var(--radius-md)',
                            color: 'white',
                            fontSize: '0.875rem',
                            cursor: 'pointer',
                            fontWeight: 500,
                            display: 'flex',
                            alignItems: 'center',
                            gap: '0.5rem'
                        }}
                    >
                        <Save size={16} />
                        {t('modals.saveLayout.save')}
                    </button>
                </div>
            </div>
        </div>
    );
}
