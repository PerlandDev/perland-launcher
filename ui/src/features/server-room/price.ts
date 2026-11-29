import i18n from '../../i18n';

/** The locale prices are formatted in: Spanish is the neutral Latin American kind the launcher writes. */
export function intlLocale(lang: string): string {
  return lang.toLowerCase().startsWith('es') ? 'es-419' : 'en';
}

function currencyFormat(currency: string, lang: string): Intl.NumberFormat {
  return new Intl.NumberFormat(intlLocale(lang), { style: 'currency', currency: currency.toUpperCase() });
}

/** `minor` units of `currency` (lower-case ISO 4217), in the player's locale: 999 usd → "$9.99". */
export function formatAmount(minor: number, currency: string, lang: string): string {
  try {
    const format = currencyFormat(currency, lang);
    const digits = format.resolvedOptions().maximumFractionDigits ?? 2;
    return format.format(minor / 10 ** digits);
  } catch {
    // A currency code Intl doesn't know: the number and the code, never a guess at its symbol.
    return `${(minor / 100).toFixed(2)} ${currency.toUpperCase()}`;
  }
}

/** The currency's name in the plural, for "Prices in US dollars": read from Intl, so it follows the locale. */
export function currencyName(currency: string, lang: string): string {
  try {
    const parts = new Intl.NumberFormat(intlLocale(lang), { style: 'currency', currency: currency.toUpperCase(), currencyDisplay: 'name' }).formatToParts(2);
    return parts.find((p) => p.type === 'currency')?.value ?? currency.toUpperCase();
  } catch {
    return currency.toUpperCase();
  }
}

type Interval = 'week' | 'month' | 'year';
const asInterval = (interval: string | null | undefined): Interval => (interval === 'week' || interval === 'year' ? interval : 'month');

/** What the price buys, as a key and count under `serverRoom.store.<group>`: every month, for 30 days, one time. */
function termKey(kind: string, interval?: string | null, durationDays?: number | null): { key: string; count?: number } {
  if (kind === 'recurring') return { key: `every_${asInterval(interval)}` };
  if (kind === 'fixed' && durationDays) return { key: 'days', count: durationDays };
  return { key: 'once' };
}

/** "every month", "for 30 days" or "one time", in `lang`. */
export function priceTerm(kind: string, lang: string, interval?: string | null, durationDays?: number | null): string {
  const { key, count } = termKey(kind, interval, durationDays);
  return i18n.getFixedT(lang)(`serverRoom.store.term.${key}`, { count });
}

/** The package's renewal as a tag: "Renews every month", "Lasts 30 days", "One time". */
export function renewalTag(kind: string, lang: string, interval?: string | null, durationDays?: number | null): string {
  const { key, count } = termKey(kind, interval, durationDays);
  return i18n.getFixedT(lang)(`serverRoom.store.renews.${key}`, { count });
}

/** The words under Buy: how a subscription is canceled and when it renews, or that it doesn't. */
export function renewalTerms(kind: string, lang: string, interval?: string | null): string {
  const key = kind === 'recurring' ? asInterval(interval) : kind === 'fixed' ? 'days' : 'once';
  return i18n.getFixedT(lang)(`serverRoom.store.terms.${key}`);
}

/** A price with what it buys, in the player's locale and the store's currency: "$9.99 every month". */
export function formatPrice(
  minor: number,
  currency: string,
  locale: string,
  kind: string,
  interval?: string | null,
  durationDays?: number | null,
): string {
  return `${formatAmount(minor, currency, locale)} ${priceTerm(kind, locale, interval, durationDays)}`;
}
