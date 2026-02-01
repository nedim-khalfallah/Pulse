import enTranslations from './locales/en.json';
import frTranslations from './locales/fr.json';

export type Locale = 'en' | 'fr';

export interface Translations {
    [key: string]: any;
}

export const translations: Record<Locale, Translations> = {
    en: enTranslations,
    fr: frTranslations,
};

export const defaultLocale: Locale = 'en';

export const locales: Locale[] = ['en', 'fr'];

export const localeNames: Record<Locale, string> = {
    en: 'English',
    fr: 'Français',
};
