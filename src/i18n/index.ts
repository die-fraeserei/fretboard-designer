import i18n from 'i18next';
import { initReactI18next } from 'react-i18next';
import en from './locales/en.json';
import de from './locales/de.json';

/** English is the source language; every key must exist in `en`. Other locales may be partial and fall back to English. */
export const resources = {
  en: { translation: en },
  de: { translation: de },
} as const;

export const supportedLanguages = Object.keys(resources) as (keyof typeof resources)[];
export type Language = (typeof supportedLanguages)[number];

void i18n.use(initReactI18next).init({
  resources,
  lng: 'en',
  fallbackLng: 'en',
  interpolation: { escapeValue: false },
});

export default i18n;
