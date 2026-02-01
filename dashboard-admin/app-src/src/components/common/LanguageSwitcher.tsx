'use client';

import { useState, useRef, useEffect } from 'react';
import { Globe } from 'lucide-react';
import { useTranslation } from '@/i18n/provider';
import { Locale, localeNames } from '@/i18n/config';
import styles from './LanguageSwitcher.module.css';

export default function LanguageSwitcher() {
    const { locale, setLocale, t } = useTranslation();
    const [isOpen, setIsOpen] = useState(false);
    const menuRef = useRef<HTMLDivElement>(null);

    useEffect(() => {
        const handleClickOutside = (event: MouseEvent) => {
            if (menuRef.current && !menuRef.current.contains(event.target as Node)) {
                setIsOpen(false);
            }
        };

        document.addEventListener('mousedown', handleClickOutside);
        return () => document.removeEventListener('mousedown', handleClickOutside);
    }, []);

    const handleLocaleChange = (newLocale: Locale) => {
        setLocale(newLocale);
        setIsOpen(false);
    };

    return (
        <div className={styles.languageSwitcher} ref={menuRef}>
            <button
                className={`${styles.languageButton} ${isOpen ? styles.active : ''}`}
                onClick={() => setIsOpen(!isOpen)}
                title="Change language"
            >
                <Globe size={18} />
                <span className={styles.currentLocale}>{locale.toUpperCase()}</span>
            </button>

            {isOpen && (
                <div className={styles.languageMenu}>
                    <button
                        className={`${styles.languageOption} ${locale === 'en' ? styles.selected : ''}`}
                        onClick={() => handleLocaleChange('en')}
                    >
                        <span className={styles.flag}>🇬🇧</span>
                        <span>{localeNames.en}</span>
                    </button>
                    <button
                        className={`${styles.languageOption} ${locale === 'fr' ? styles.selected : ''}`}
                        onClick={() => handleLocaleChange('fr')}
                    >
                        <span className={styles.flag}>🇫🇷</span>
                        <span>{localeNames.fr}</span>
                    </button>
                </div>
            )}
        </div>
    );
}
