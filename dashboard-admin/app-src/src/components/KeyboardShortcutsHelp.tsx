'use client';

import React, { useEffect, useState } from 'react';
import { KEYBOARD_SHORTCUTS } from '../hooks/useKeyboardShortcuts';

export function KeyboardShortcutsHelp() {
    const [isOpen, setIsOpen] = useState(false);

    useEffect(() => {
        const handleShow = () => setIsOpen(true);
        const handleClose = () => setIsOpen(false);

        window.addEventListener('showKeyboardHelp', handleShow);
        window.addEventListener('closeModal', handleClose);

        return () => {
            window.removeEventListener('showKeyboardHelp', handleShow);
            window.removeEventListener('closeModal', handleClose);
        };
    }, []);

    if (!isOpen) return null;

    return (
        <div className="fixed inset-0 bg-black/50 backdrop-blur-sm z-50 flex items-center justify-center">
            <div className="bg-gray-900 border border-gray-700 rounded-lg shadow-xl w-full max-w-md p-6">
                <div className="flex items-center justify-between mb-4">
                    <h2 className="text-xl font-semibold text-white">Keyboard Shortcuts</h2>
                    <button
                        onClick={() => setIsOpen(false)}
                        className="text-gray-400 hover:text-white transition-colors"
                    >
                        <svg className="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                            <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M6 18L18 6M6 6l12 12" />
                        </svg>
                    </button>
                </div>

                <div className="space-y-2">
                    {KEYBOARD_SHORTCUTS.map((shortcut, index) => (
                        <div
                            key={index}
                            className="flex items-center justify-between py-2 px-3 bg-gray-800/50 rounded hover:bg-gray-800 transition-colors"
                        >
                            <span className="text-gray-300 text-sm">{shortcut.description}</span>
                            <kbd className="px-2 py-1 bg-gray-700 text-gray-200 text-xs font-mono rounded border border-gray-600">
                                {shortcut.keys}
                            </kbd>
                        </div>
                    ))}
                </div>

                <div className="mt-4 pt-4 border-t border-gray-700">
                    <p className="text-xs text-gray-400 text-center">
                        Press <kbd className="px-1 bg-gray-700 rounded">ESC</kbd> or{' '}
                        <kbd className="px-1 bg-gray-700 rounded">?</kbd> to close
                    </p>
                </div>
            </div>
        </div>
    );
}
