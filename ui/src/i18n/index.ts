import i18n from 'i18next';
import { initReactI18next } from 'react-i18next';
import type { Lang } from '../ipc/schema';
import ca from './ca.json';
import de from './de.json';
import en from './en.json';
import es from './es.json';
import fr from './fr.json';
import it from './it.json';
import pt from './pt.json';
import ru from './ru.json';

/** The launcher's languages, each named in itself (a player looking for theirs reads its own name). */
export const LANGUAGES: readonly { lang: Lang; name: string }[] = [
  { lang: 'en', name: 'English' },
  { lang: 'es', name: 'Español' },
  { lang: 'ca', name: 'Català' },
  { lang: 'fr', name: 'Français' },
  { lang: 'de', name: 'Deutsch' },
  { lang: 'it', name: 'Italiano' },
  { lang: 'pt', name: 'Português' },
  { lang: 'ru', name: 'Русский' },
];

const known = new Set<string>(LANGUAGES.map((l) => l.lang));

/** The OS language decides until the player picks one, by its primary subtag (`es-AR` is Spanish, `pt-BR` Portuguese). */
export function detectLang(language: string | undefined): Lang {
  const primary = language?.toLowerCase().split(/[-_]/)[0] ?? '';
  return known.has(primary) ? (primary as Lang) : 'en';
}

/** The language of the current UI, as one of the launcher's own. */
export function currentLang(): Lang {
  return detectLang(i18n.language);
}

/** Keeps `<html lang>` in step with the interface, so screen readers use the right voice (WCAG 3.1.1). */
export function syncDocumentLang(language: string) {
  if (typeof document !== 'undefined') document.documentElement.lang = detectLang(language);
}

i18n.on('languageChanged', syncDocumentLang);

void i18n.use(initReactI18next).init({
  resources: {
    en: { translation: en },
    es: { translation: es },
    ca: { translation: ca },
    fr: { translation: fr },
    de: { translation: de },
    it: { translation: it },
    pt: { translation: pt },
    ru: { translation: ru },
  },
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
