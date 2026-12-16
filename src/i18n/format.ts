// Own number and time formatting (design 4.7). Intl compact does not abbreviate thousands in German
// and differs between browsers, so the short forms are built here.
export type Lang = 'en' | 'de';

const SUFFIX: Record<Lang, string[]> = {
  en: ['', 'K', 'M', 'B', 'T'],
  de: ['', '\u00a0Tsd.', '\u00a0Mio.', '\u00a0Mrd.', '\u00a0Bio.'], // no-break space: "1,05 Mio." never splits
};

function sep(lang: Lang) {
  return lang === 'de' ? { dec: ',', group: '.' } : { dec: '.', group: ',' };
}

function fixed(n: number, digits: number, lang: Lang): string {
  const s = n.toFixed(digits);
  return lang === 'de' ? s.replace('.', ',') : s;
}

/** Whole number with grouping: 48,230 / 48.230. */
export function formatFull(n: number, lang: Lang): string {
  const neg = n < 0;
  const s = Math.floor(Math.abs(n) + 1e-9).toString();
  const out = s.replace(/\B(?=(\d{3})+(?!\d))/g, sep(lang).group);
  return neg ? '-' + out : out;
}

/** Three significant digits with suffix from 1,000 on: 3.15K, 48.2K, 482K, 1.24M. */
export function formatShort(n: number, lang: Lang): string {
  const a = Math.abs(n);
  const sign = n < 0 ? '-' : '';
  if (a < 999.5) return sign + formatSmall(a, lang);
  let e = Math.floor(Math.log10(a) / 3);
  let v = a / Math.pow(1000, e);
  // rounding can carry over: 999.95K -> 1.00M
  if (Number(v.toPrecision(3)) >= 1000) {
    e += 1;
    v = a / Math.pow(1000, e);
  }
  if (e >= SUFFIX[lang].length) {
    const exp = Math.floor(Math.log10(a));
    return sign + fixed(a / Math.pow(10, exp), 2, lang) + 'e' + exp;
  }
  const digits = v >= 100 ? 0 : v >= 10 ? 1 : 2;
  return sign + fixed(v, digits, lang) + SUFFIX[lang][e];
}

/** Under 1,000: whole numbers; under 100 one decimal unless whole. */
function formatSmall(a: number, lang: Lang): string {
  if (a >= 99.95 || Math.abs(a - Math.round(a)) < 0.05) return String(Math.round(a));
  return fixed(a, 1, lang);
}

/** Prices and amounts. `full` = number format setting "full". */
export function formatNum(n: number, lang: Lang, full = false): string {
  if (full && Math.abs(n) >= 1000) return formatFull(n, lang);
  return formatShort(n, lang);
}

/** Rates: under 100 with one decimal (under 0.1 with two), so 0.4/s and 12.5/s. */
export function formatRate(n: number, lang: Lang, full = false): string {
  const a = Math.abs(n);
  const sign = n < 0 ? '-' : '';
  if (a === 0) return '0';
  if (a < 0.1) return sign + fixed(a, 2, lang);
  if (a < 100) return sign + fixed(a, 1, lang);
  return formatNum(n, lang, full);
}

/** The coin counter: all digits up to 999,999, one decimal under 100. */
export function formatCoins(n: number, lang: Lang, full = false): string {
  const a = Math.max(0, n);
  if (a < 100) return fixed(Math.floor(a * 10) / 10, 1, lang);
  if (a < 1e6 || full) return formatFull(a, lang);
  return formatShort(a, lang);
}

/** Prices (plates, ledger, signs, jug): always whole coins, rounded up so the shown price is never below
 *  the real one ("29.4" -> "30", review 2 M2); full digits up to 999,999, then the short form. */
export function formatPrice(n: number, lang: Lang, full = false): string {
  const a = Math.max(0, n);
  if (a < 999.5) return String(Math.ceil(a - 1e-6));
  if (a < 1e6 || full) return formatFull(a, lang);
  return formatShort(a, lang);
}

/** Counts of people (families): full digits up to 99,999, then the short form ("121K"). */
export function formatCount(n: number, lang: Lang, full = false): string {
  const a = Math.max(0, Math.round(n));
  if (a < 1e5 || full) return formatFull(a, lang);
  return formatShort(a, lang);
}

export interface TimeWords { s: string; min: string; h: string; overDay: string; inX: string }

/** "in 40 s", "in 3 min", "in 1 h 20 min", "over a day". */
export function formatIn(seconds: number, w: TimeWords): string {
  if (!isFinite(seconds) || seconds >= 86400) return w.overDay;
  return w.inX.replace('{t}', formatDuration(seconds, w));
}

/** 40 s / 3 min / 1 h 20 min. */
export function formatDuration(seconds: number, w: Pick<TimeWords, 's' | 'min' | 'h'>): string {
  const s = Math.max(0, Math.ceil(seconds));
  if (s < 60) return `${s} ${w.s}`;
  const tot = Math.ceil(s / 60);
  if (tot < 60) return `${tot} ${w.min}`;
  const h = Math.floor(tot / 60);
  const m = tot % 60;
  return m ? `${h} ${w.h} ${m} ${w.min}` : `${h} ${w.h}`;
}
