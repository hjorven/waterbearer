// Dictionaries and the text helper (design 7.1). Texts never live in code, only here in en.json / de.json.
import en from './en.json';
import de from './de.json';
import {
  formatCoins, formatCount, formatDuration, formatPrice, formatIn, formatNum, formatRate, type Lang,
} from './format';

export type { Lang };
type Dict = { [k: string]: string | Dict };

const DICTS: Record<Lang, Dict> = { en: en as Dict, de: de as Dict };

let cur: Lang = 'en';
let fullNumbers = false;
const plural: Record<Lang, Intl.PluralRules> = {
  en: new Intl.PluralRules('en'),
  de: new Intl.PluralRules('de'),
};

/** Flattened view: 'lane.S.name' -> text. */
export function flatten(d: Dict, prefix = '', out: Record<string, string> = {}): Record<string, string> {
  for (const [k, v] of Object.entries(d)) {
    const key = prefix ? `${prefix}.${k}` : k;
    if (typeof v === 'string') out[key] = v;
    else flatten(v, key, out);
  }
  return out;
}

const FLAT: Record<Lang, Record<string, string>> = { en: flatten(DICTS.en), de: flatten(DICTS.de) };

export function setLang(l: Lang) {
  cur = l;
  if (typeof document !== 'undefined') document.documentElement.lang = l;
}

export function lang(): Lang {
  return cur;
}

export function setFullNumbers(on: boolean) {
  fullNumbers = on;
}

/** First language: ?lang=, saved choice, then navigator.languages ('de*' -> German). */
export function detectLang(saved: Lang | null, search: string, languages: readonly string[]): Lang {
  const p = new URLSearchParams(search).get('lang');
  if (p === 'de' || p === 'en') return p;
  if (saved) return saved;
  const first = languages[0] ?? 'en';
  return first.toLowerCase().startsWith('de') ? 'de' : 'en';
}

export function has(key: string, l: Lang = cur): boolean {
  return key in FLAT[l];
}

/** Text for a key with {placeholders}. Missing keys fall back to English, then to the key. */
export function t(key: string, vars?: Record<string, string | number>, l: Lang = cur): string {
  let s = FLAT[l][key] ?? FLAT.en[key] ?? key;
  if (vars) {
    for (const [k, v] of Object.entries(vars)) s = s.split(`{${k}}`).join(String(v));
  }
  return s;
}

/** Plural form: key.one / key.other, with {n}. */
export function tn(key: string, n: number, vars: Record<string, string | number> = {}): string {
  const form = plural[cur].select(n) === 'one' ? 'one' : 'other';
  return t(`${key}.${form}`, { n, ...vars });
}

export const num = (n: number) => formatNum(n, cur, fullNumbers);
export const rate = (n: number) => formatRate(n, cur, fullNumbers);
export const coins = (n: number) => formatCoins(n, cur, fullNumbers);
export const price = (n: number) => formatPrice(n, cur, fullNumbers);
export const count = (n: number) => formatCount(n, cur, fullNumbers);

function words() {
  return { s: t('time.s'), min: t('time.min'), h: t('time.h'), overDay: t('time.overDay'), inX: t('time.in') };
}
export const inTime = (s: number) => formatIn(s, words());
export const duration = (s: number) => formatDuration(s, words());

export function dict(l: Lang) {
  return FLAT[l];
}

/** Name of town nr (review 2 M6): the six landscapes by name; the towns of the league (7 and on) have a
 *  name of their own ("League town 1"), not the name of the first town again. */
export function townName(nr: number, land: string): string {
  return nr >= 7 ? t('land.leagueTown', { n: nr - 6 }) : t(`land.${land}.name`);
}
