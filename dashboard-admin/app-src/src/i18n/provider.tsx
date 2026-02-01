'use client';

import React, { createContext, useContext, useState, useEffect, ReactNode } from 'react';
import { Locale, defaultLocale, translations, Translations } from './config';

interface I18nContextType {
    locale: Locale;
    setLocale: (locale: Locale) => void;
    t: (key: string, params?: Record<string, string | number>) => string;
}

const I18nContext = createContext<I18nContextType | undefined>(undefined);

const LOCALE_STORAGE_KEY = 'vetraguard-locale';

// Helper function to get nested translation by key path
function getNestedTranslation(obj: Translations, path: string): string {
    const keys = path.split('.');
    let result: any = obj;

    for (const key of keys) {
        if (result && typeof result === 'object' && key in result) {
            result = result[key];
        } else {
            return path; // Return key if not found
        }
    }

    return typeof result === 'string' ? result : path;
}

// Helper function to replace parameters in translation strings
function replaceParams(text: string, params?: Record<string, string | number>): string {
    if (!params) return text;

    let result = text;
    Object.entries(params).forEach(([key, value]) => {
        result = result.replace(new RegExp(`\\{${key}\\}`, 'g'), String(value));
    });

    return result;
}

export function I18nProvider({ children }: { children: ReactNode }) {
    const [locale, setLocaleState] = useState<Locale>(defaultLocale);
    const [mounted, setMounted] = useState(false);

    // Load saved locale from localStorage on mount
    useEffect(() => {
        const savedLocale = localStorage.getItem(LOCALE_STORAGE_KEY) as Locale;
        if (savedLocale && (savedLocale === 'en' || savedLocale === 'fr')) {
            setLocaleState(savedLocale);
        }
        setMounted(true);
    }, []);

    // Translation function
    const t = (key: string, params?: Record<string, string | number>): string => {
        const translation = getNestedTranslation(translations[locale], key);
        return replaceParams(translation, params);
    };

    // Set locale and persist to localStorage
    const setLocale = (newLocale: Locale) => {
        setLocaleState(newLocale);
        if (mounted) {
            localStorage.setItem(LOCALE_STORAGE_KEY, newLocale);
        }
    };

    // Always provide context - use default locale before mount
    return (
        <I18nContext.Provider value={{ locale, setLocale, t }}>
            {children}
        </I18nContext.Provider>
    );
}

export function useTranslation() {
    const context = useContext(I18nContext);
    if (!context) {
        throw new Error('useTranslation must be used within I18nProvider');
    }
    return context;
}
