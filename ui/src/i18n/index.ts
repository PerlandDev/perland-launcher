import i18n from 'i18next';
import { initReactI18next } from 'react-i18next';
import type { Lang } from '../ipc/schema';
import en from './en.json';
import es from './es.json';

/** The OS language decides until the player picks one: any Spanish locale gets Spanish. */
export function detectLang(language: string | undefined): Lang {
  return language?.toLowerCase().startsWith('es') ? 'es' : 'en';
}

/** Keeps `<html lang>` in step with the interface, so screen readers use the right voice (WCAG 3.1.1). */
export function syncDocumentLang(language: string) {
  if (typeof document !== 'undefined') document.documentElement.lang = detectLang(language);
}

i18n.on('languageChanged', syncDocumentLang);

void i18n.use(initReactI18next).init({
  resources: { en: { translation: en }, es: { translation: es } },
  lng: detectLang(typeof navigator === 'undefined' ? undefined : navigator.language),
  fallbackLng: 'en',
  interpolation: { escapeValue: false },
});

/** Use the player's choice, or the computer's language when they haven't picked one. */
export function applyLanguage(lang: Lang | null) {
  const target = lang ?? detectLang(typeof navigator === 'undefined' ? undefined : navigator.language);
  if (i18n.language !== target) void i18n.changeLanguage(target);
}

export default i18n;
