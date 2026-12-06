import { createInstance } from 'i18next';
import { afterEach, describe, expect, it } from 'vitest';
import errorCodes from '../ipc/contract/error_codes.json';
import { lang as langSchema } from '../ipc/schema';
import ca from './ca.json';
import de from './de.json';
import en from './en.json';
import es from './es.json';
import fr from './fr.json';
import i18n, { detectLang, LANGUAGES } from './index';
import itLang from './it.json';
import pt from './pt.json';
import ru from './ru.json';

type Tree = { [key: string]: string | Tree };

function flatten(tree: Tree, prefix = ''): Record<string, string> {
  return Object.entries(tree).reduce<Record<string, string>>((out, [key, value]) => {
    const path = prefix ? `${prefix}.${key}` : key;
    if (typeof value === 'string') out[path] = value;
    else Object.assign(out, flatten(value, path));
    return out;
  }, {});
}

const placeholders = (text: string) => [...text.matchAll(/{{(\w+)}}/g)].map((m) => m[1]).sort();
const PLURAL = /_(zero|one|two|few|many|other)$/;

const flatEn = flatten(en as Tree);
const flatEs = flatten(es as Tree);
const translations = { es, ca, fr, de, it: itLang, pt, ru } as Record<string, Tree>;
const pluralBases = [...new Set(Object.keys(flatEn).filter((k) => PLURAL.test(k)).map((k) => k.replace(PLURAL, '')))];

/**
 * The plural forms a language must write. Russian needs every form for every count; in the Romance
 * languages "many" is only exact multiples of a million, written where Spanish writes it (where a count
 * can get that high); without a form, i18next falls back to English.
 */
function pluralKeys(lang: string): string[] {
  const forms = new Intl.PluralRules(lang).resolvedOptions().pluralCategories;
  return pluralBases.flatMap((base) =>
    forms.filter((f) => f !== 'many' || lang === 'ru' || `${base}_many` in flatEs).map((f) => `${base}_${f}`),
  );
}

describe('the language list', () => {
  it('matches the languages settings.json may hold, each with its translations', () => {
    expect(LANGUAGES.map((l) => l.lang).sort()).toEqual([...langSchema.options].sort());
    for (const { lang } of LANGUAGES) if (lang !== 'en') expect(translations[lang], lang).toBeDefined();
  });
});

describe.each(Object.keys(translations))('%s translations', (lang) => {
  const flat = flatten(translations[lang]!);

  it('have every English key, with the plural forms the language needs', () => {
    const want = new Set([...Object.keys(flatEn).filter((k) => !PLURAL.test(k)), ...pluralKeys(lang)]);
    const missing = [...want].filter((k) => !(k in flat));
    const extra = Object.keys(flat).filter((k) => !want.has(k) && !(PLURAL.test(k) && pluralBases.includes(k.replace(PLURAL, ''))));
    expect(missing).toEqual([]);
    expect(extra).toEqual([]);
  });

  it('keep the English placeholders', () => {
    for (const [key, text] of Object.entries(flat)) {
      const base = key.replace(PLURAL, '');
      if (PLURAL.test(key) && pluralBases.includes(base)) {
        const allowed = new Set(placeholders(`${flatEn[`${base}_one`] ?? ''} ${flatEn[`${base}_other`] ?? ''}`));
        for (const p of placeholders(text)) expect(allowed.has(p), `${key}: {{${p}}}`).toBe(true);
      } else {
        expect(placeholders(text), key).toEqual(placeholders(flatEn[key] ?? ''));
      }
    }
  });

  it('translate every error code the core can produce', () => {
    for (const code of errorCodes) expect(flat[`errors.${code}.message`], code).toBeTruthy();
  });

  it('never leave a string identical to a long English one by accident', () => {
    // A bare web address (a placeholder naming a real site) reads the same in every language, and
    // so does "Online" in the languages that borrow it.
    const borrowed = new Set(['server.onlinePlayers']);
    const same = Object.keys(flatEn).filter(
      (k) =>
        flatEn[k] === flat[k] &&
        (flatEn[k]?.length ?? 0) > 24 &&
        !k.startsWith('app.') &&
        !borrowed.has(k) &&
        !/^https:\/\/\S+$/.test(flatEn[k] ?? ''),
    );
    expect(same).toEqual([]);
  });
});

describe('offline accounts', () => {
  it('are said to exist only in development builds, with no unlock to hint at', () => {
    expect(flatEn['errors.offline_locked.message']).toBe('Offline accounts are only available in development builds.');
    expect(flatEs['errors.offline_locked.message']).toBe('Las cuentas sin conexión solo están disponibles en las versiones de desarrollo.');
    for (const flat of [flatEn, flatEs]) expect(flat['errors.offline_locked.message']).not.toMatch(/unlock|desbloque/i);
  });
});

describe('Spanish counts', () => {
  // Spanish has a "many" plural for exact multiples of a million; without it i18next falls back to English.
  it('stay Spanish at a million', async () => {
    const i18n = createInstance();
    await i18n.init({ resources: { en: { translation: en }, es: { translation: es } }, lng: 'es', fallbackLng: 'en' });
    expect(i18n.t('browse.downloads', { count: 1000000, shown: '1 M' })).toBe('1 M descargas');
    expect(i18n.t('browse.follows', { count: 2000000, shown: '2 M' })).toBe('2 M seguidores');
    expect(i18n.t('browse.results', { count: 1000000, shown: '1.000.000' })).toBe('1.000.000 resultados');
    expect(i18n.t('install.addedMore', { count: 1000000, name: 'Sodium', instance: 'Asalith' })).toBe('Se agregó Sodium y 1000000 más a Asalith');
  });
});

describe('Russian counts', () => {
  it('never fall back to English for 1, 2, 5 or 21', async () => {
    const i18n = createInstance();
    await i18n.init({ resources: { en: { translation: en }, ru: { translation: ru } }, lng: 'ru', fallbackLng: 'en' });
    for (const count of [1, 2, 5, 21]) {
      expect(i18n.t('browse.downloads', { count, shown: String(count) })).not.toBe(`${count} downloads`);
    }
  });
});

describe('detectLang', () => {
  it('picks a launcher language by the primary subtag, English otherwise', () => {
    expect(detectLang('es-AR')).toBe('es');
    expect(detectLang('ES')).toBe('es');
    expect(detectLang('en-US')).toBe('en');
    expect(detectLang('pt-BR')).toBe('pt');
    expect(detectLang('fr_CA')).toBe('fr');
    expect(detectLang('ca')).toBe('ca');
    expect(detectLang('de-AT')).toBe('de');
    expect(detectLang('ru')).toBe('ru');
    expect(detectLang('it-CH')).toBe('it');
    expect(detectLang('nl')).toBe('en');
    expect(detectLang(undefined)).toBe('en');
  });
});

describe('page language', () => {
  // Screen readers pick their voice from <html lang>, which index.html fixes to "en" (WCAG 3.1.1).
  afterEach(() => i18n.changeLanguage('en'));

  it.each(LANGUAGES.map((l) => l.lang))('declares %s on the page', async (lang) => {
    await i18n.changeLanguage(lang);
    expect(document.documentElement.lang).toBe(lang);
  });

  it('uses the short code for a regional Spanish locale', async () => {
    await i18n.changeLanguage('es-419');
    expect(document.documentElement.lang).toBe('es');
  });

  it('uses the short code for a regional Portuguese locale', async () => {
    await i18n.changeLanguage('pt-BR');
    expect(document.documentElement.lang).toBe('pt');
  });
});
