import { useEffect, useCallback } from 'react';
import { useRouter } from 'next/navigation';

interface KeyboardShortcuts {
    [key: string]: () => void;
}

/**
 * Custom hook for keyboard shortcuts
 * Supports navigation shortcuts and modal control
 */
export function useKeyboardShortcuts(customShortcuts?: KeyboardShortcuts) {
    const router = useRouter();

    const handleKeyPress = useCallback((event: KeyboardEvent) => {
        // Ignore if user is typing in input/textarea
        const target = event.target as HTMLElement;
        if (target.tagName === 'INPUT' || target.tagName === 'TEXTAREA') {
            // Allow ESC to blur input fields
            if (event.key === 'Escape') {
                target.blur();
            }
            return;
        }

        // Check for custom shortcuts first
        if (customShortcuts) {
            const shortcutKey = `${event.ctrlKey ? 'Ctrl+' : ''}${event.shiftKey ? 'Shift+' : ''}${event.altKey ? 'Alt+' : ''}${event.key}`;
            if (customShortcuts[shortcutKey]) {
                event.preventDefault();
                customShortcuts[shortcutKey]();
                return;
            }
        }

        // Navigation shortcuts (G + key pattern)
        if (event.key === 'g' || event.key === 'G') {
            const secondKeyHandler = (secondEvent: KeyboardEvent) => {
                secondEvent.preventDefault();

                switch (secondEvent.key.toLowerCase()) {
                    case 'd':
                        router.push('/');
                        break;
                    case 'a':
                        router.push('/alerts');
                        break;
                    case 's':
                        router.push('/sensors');
                        break;
                    case 'u':
                        router.push('/settings');
                        break;
                    case 'l':
                        router.push('/logs');
                        break;
                    case 'h':
                        router.push('/help');
                        break;
                }

                // Remove listener after use
                window.removeEventListener('keydown', secondKeyHandler);
            };

            // Listen for second key press
            window.addEventListener('keydown', secondKeyHandler, { once: true });

            // Remove listener after 2 seconds if no second key
            setTimeout(() => {
                window.removeEventListener('keydown', secondKeyHandler);
            }, 2000);
        }

        // Search focus shortcut
        if (event.key === '/') {
            event.preventDefault();
            const searchInput = document.querySelector<HTMLInputElement>('input[type="search"], input[placeholder*="Search"]');
            if (searchInput) {
                searchInput.focus();
            }
        }

        // Close modals on ESC
        if (event.key === 'Escape') {
            // Dispatch custom event that modals can listen to
            window.dispatchEvent(new CustomEvent('closeModal'));
        }

        // Show keyboard shortcuts help
        if (event.key === '?' || (event.shiftKey && event.key === '/')) {
            event.preventDefault();
            window.dispatchEvent(new CustomEvent('showKeyboardHelp'));
        }
    }, [router, customShortcuts]);

    useEffect(() => {
        window.addEventListener('keydown', handleKeyPress);
        return () => {
            window.removeEventListener('keydown', handleKeyPress);
        };
    }, [handleKeyPress]);
}

/**
 * Get list of available keyboard shortcuts
 */
export const KEYBOARD_SHORTCUTS = [
    { keys: 'G then D', description: 'Go to Dashboard' },
    { keys: 'G then A', description: 'Go to Alerts' },
    { keys: 'G then S', description: 'Go to Sensors' },
    { keys: 'G then U', description: 'Go to Settings' },
    { keys: 'G then L', description: 'Go to Logs' },
    { keys: 'G then H', description: 'Go to Help' },
    { keys: '/', description: 'Focus search' },
    { keys: 'ESC', description: 'Close modal / Blur input' },
    { keys: '?', description: 'Show this help' },
];
