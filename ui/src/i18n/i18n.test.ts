import { createInstance } from 'i18next';
import { describe, expect, it } from 'vitest';
import errorCodes from '../ipc/contract/error_codes.json';
import en from './en.json';
import es from './es.json';
import i18n, { detectLang } from './index';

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

describe('translations', () => {
  const flatEn = flatten(en as Tree);
  const flatEs = flatten(es as Tree);

  it('have the same keys in English and Spanish', () => {
    expect(Object.keys(flatEs).sort()).toEqual(Object.keys(flatEn).sort());
  });

  it('use the same placeholders in both languages', () => {
    for (const [key, text] of Object.entries(flatEn)) {
      expect(placeholders(flatEs[key] ?? ''), key).toEqual(placeholders(text));
    }
  });

  it('translate every error code the core can produce', () => {
    for (const code of errorCodes) {
      expect(flatEn[`errors.${code}.message`], code).toBeTruthy();
      expect(flatEs[`errors.${code}.message`], code).toBeTruthy();
    }
  });

  it('say offline accounts exist only in development builds, with no unlock to hint at', () => {
    expect(flatEn['errors.offline_locked.message']).toBe('Offline accounts are only available in development builds.');
    expect(flatEs['errors.offline_locked.message']).toBe('Las cuentas sin conexión solo están disponibles en las versiones de desarrollo.');
    for (const flat of [flatEn, flatEs]) expect(flat['errors.offline_locked.message']).not.toMatch(/unlock|desbloque/i);
  });

  it('never leave a Spanish string identical to a long English one by accident', () => {
    const same = Object.keys(flatEn).filter(
      // A bare web address (a placeholder naming a real site) reads the same in every language.
      (k) => flatEn[k] === flatEs[k] && (flatEn[k]?.length ?? 0) > 24 && !k.startsWith('app.') && !/^https:\/\/\S+$/.test(flatEn[k] ?? ''),
    );
    expect(same).toEqual([]);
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

describe('detectLang', () => {
  it('picks Spanish for any Spanish locale and English otherwise', () => {
    expect(detectLang('es-AR')).toBe('es');
    expect(detectLang('ES')).toBe('es');
    expect(detectLang('en-US')).toBe('en');
    expect(detectLang('pt-BR')).toBe('en');
    expect(detectLang(undefined)).toBe('en');
  });
});

describe('page language', () => {
  // Screen readers pick their voice from <html lang>, which index.html fixes to "en" (WCAG 3.1.1).
  it('follows the interface language', async () => {
    await i18n.changeLanguage('es');
    expect(document.documentElement.lang).toBe('es');
    await i18n.changeLanguage('en');
    expect(document.documentElement.lang).toBe('en');
  });

  it('uses the short code for a regional Spanish locale', async () => {
    await i18n.changeLanguage('es-419');
    expect(document.documentElement.lang).toBe('es');
    await i18n.changeLanguage('en');
  });
});
