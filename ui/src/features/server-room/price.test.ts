import { describe, expect, it } from 'vitest';
import { formatAmount, formatPrice, intlLocale } from './price';

describe('formatPrice', () => {
  it('a monthly subscription in English', () => {
    expect(formatPrice(999, 'usd', 'en', 'recurring', 'month')).toBe('$9.99 every month');
  });

  it('in Spanish, through Intl for Latin American Spanish', () => {
    const amount = new Intl.NumberFormat('es-419', { style: 'currency', currency: 'USD' }).format(9.99);
    expect(formatPrice(999, 'usd', 'es', 'recurring', 'month')).toBe(`${amount} cada mes`);
  });

  it('days, one time and a currency without cents', () => {
    expect(formatPrice(499, 'usd', 'en', 'fixed', null, 30)).toBe('$4.99 for 30 days');
    expect(formatPrice(99, 'eur', 'en', 'one_time')).toBe('€0.99 one time');
    expect(formatAmount(500, 'jpy', 'en')).toBe(new Intl.NumberFormat('en', { style: 'currency', currency: 'JPY' }).format(500));
    expect(intlLocale('es')).toBe('es-419');
  });
});
