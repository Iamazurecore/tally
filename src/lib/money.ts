import type { Minor } from './types';

export const CURRENCIES = [
  ['GBP', 'British pound'], ['EUR', 'Euro'], ['USD', 'US dollar'], ['NGN', 'Nigerian naira'],
  ['CAD', 'Canadian dollar'], ['AUD', 'Australian dollar'], ['NZD', 'New Zealand dollar'],
  ['CHF', 'Swiss franc'], ['SEK', 'Swedish krona'], ['NOK', 'Norwegian krone'],
  ['DKK', 'Danish krone'], ['PLN', 'Polish zloty'], ['INR', 'Indian rupee'],
  ['PKR', 'Pakistani rupee'], ['NPR', 'Nepalese rupee'], ['BDT', 'Bangladeshi taka'],
  ['GHS', 'Ghanaian cedi'], ['KES', 'Kenyan shilling'], ['ZAR', 'South African rand'],
  ['AED', 'UAE dirham'], ['SAR', 'Saudi riyal'], ['SGD', 'Singapore dollar'],
  ['HKD', 'Hong Kong dollar'], ['JPY', 'Japanese yen'], ['BRL', 'Brazilian real'],
  ['MXN', 'Mexican peso'], ['TRY', 'Turkish lira'],
] as const;

const cache = new Map<string, Intl.NumberFormat>();
function formatter(currency: string, whole: boolean) {
  const key = `${currency}${whole}`;
  let f = cache.get(key);
  if (!f) {
    f = new Intl.NumberFormat('en-GB', {
      style: 'currency', currency, currencyDisplay: 'narrowSymbol',
      ...(whole ? { maximumFractionDigits: 0, minimumFractionDigits: 0 } : {}),
    });
    cache.set(key, f);
  }
  return f;
}

/** `whole` drops pence only when there are none to hide. */
export function money(v: Minor, currency: string, opts: { whole?: boolean; sign?: boolean } = {}) {
  const text = formatter(currency, !!opts.whole && v % 100 === 0).format(Math.abs(v) / 100);
  const sign = v < 0 ? '−' : opts.sign && v > 0 ? '+' : '';
  return sign + text;
}

/** Rounded to whole units, for chart axes. */
export const moneyRound = (v: Minor, currency: string) =>
  (v < 0 ? '−' : '') + formatter(currency, true).format(Math.abs(v) / 100);

export const currencySymbol = (currency: string) =>
  formatter(currency, true).formatToParts(0).find((p) => p.type === 'currency')?.value ?? currency;

const MAX = 99_999_999_999;

/** Reads "1,234.56", "1234,56" and "£12". Returns null for anything that isn't a clear amount. */
export function parseAmount(input: string): Minor | null {
  let s = input.replace(/[^\d.,-]/g, '');
  const negative = s.startsWith('-');
  s = s.replace(/-/g, '');
  if (!/\d/.test(s)) return null;
  const dot = s.lastIndexOf('.');
  const comma = s.lastIndexOf(',');
  if (dot >= 0 && comma >= 0) {
    s = dot > comma ? s.replace(/,/g, '') : s.replace(/\./g, '').replace(',', '.');
  } else if (comma >= 0) {
    s = /^\d+,\d{1,2}$/.test(s) ? s.replace(',', '.') : s.replace(/,/g, '');
  }
  if (!/^\d*\.?\d{0,2}$/.test(s)) return null;
  const [whole, frac = ''] = s.split('.');
  const v = Number(whole || 0) * 100 + Number(frac.padEnd(2, '0'));
  if (!Number.isSafeInteger(v) || v > MAX) return null;
  return negative ? -v : v;
}

/** Plain text for editing: 1250 -> "12.50", 45000 -> "450". */
export const amountInput = (v: Minor) => (v % 100 === 0 ? String(v / 100) : (v / 100).toFixed(2));

export const percent = (n: number) => `${Math.round(n * 100)}%`;
