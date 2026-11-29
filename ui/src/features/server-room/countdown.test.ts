import { afterAll, describe, expect, it } from 'vitest';
import i18n from '../../i18n';
import { countdownWords } from './countdown';

const MIN = 60_000;
const HOUR = 60 * MIN;
const DAY = 24 * HOUR;

describe('countdownWords', () => {
  afterAll(async () => {
    await i18n.changeLanguage('en');
  });

  const now = new Date('2026-11-29T10:00:00Z');
  const at = (ms: number) => new Date(now.getTime() + ms);

  it('gives "in 2 h 14 min", "in 7 days" and "now" in English', async () => {
    await i18n.changeLanguage('en');
    const t = i18n.t.bind(i18n);
    expect(countdownWords(now, at(2 * HOUR + 14 * MIN), t)).toBe('in 2 h 14 min');
    expect(countdownWords(now, at(7 * DAY), t)).toBe('in 7 days');
    expect(countdownWords(now, at(0), t)).toBe('now');
    expect(countdownWords(now, at(-5 * MIN), t)).toBe('now');
    expect(countdownWords(now, at(40 * MIN), t)).toBe('in 40 min');
    expect(countdownWords(now, at(3 * HOUR), t)).toBe('in 3 h');
    expect(countdownWords(now, at(DAY + HOUR), t)).toBe('in 1 day');
  });

  it('gives "en 2 h 14 min", "en 7 días" and "ahora" in Spanish', async () => {
    await i18n.changeLanguage('es');
    const t = i18n.t.bind(i18n);
    expect(countdownWords(now, at(2 * HOUR + 14 * MIN), t)).toBe('en 2 h 14 min');
    expect(countdownWords(now, at(7 * DAY), t)).toBe('en 7 días');
    expect(countdownWords(now, at(0), t)).toBe('ahora');
    expect(countdownWords(now, at(DAY + HOUR), t)).toBe('en 1 día');
  });
});
