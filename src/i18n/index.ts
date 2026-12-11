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

export const LANGUAGE_STORAGE_KEY = 'fretboard-designer.language';

/** Language used until the user picks one (decided 2026-12-11). */
export const DEFAULT_LANGUAGE: Language = 'de';

/** The stored language, or the default if none (or an unknown one) is stored. */
export function initialLanguage(): Language {
  try {
    const stored = localStorage.getItem(LANGUAGE_STORAGE_KEY);
    return supportedLanguages.find((l) => l === stored) ?? DEFAULT_LANGUAGE;
  } catch {
    return DEFAULT_LANGUAGE;
  }
}

void i18n.use(initReactI18next).init({
  resources,
  lng: initialLanguage(),
  fallbackLng: 'en',
  interpolation: { escapeValue: false },
});

i18n.on('languageChanged', (lng) => {
  try {
    localStorage.setItem(LANGUAGE_STORAGE_KEY, lng);
    document.documentElement.lang = lng;
  } catch {
    // Storage may be unavailable (private mode); the language then just isn't remembered.
  }
});

document.documentElement.lang = i18n.language;

export default i18n;
