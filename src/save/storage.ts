// Save game in localStorage (design 8.5): version, checksum, a copy of the previous save.
import { SAVE_VERSION, type Game } from '../core/state';
import { canonical, fnv1a } from './checksum';
import { migrate, upgradeUi2, type Raw } from './migrate';

export const KEY = 'waterbearer:save';
export const KEY_PREV = 'waterbearer:save:prev';
export const KEY_DEBUG = 'waterbearer:save:debug';

export interface KV {
  getItem(k: string): string | null;
  setItem(k: string, v: string): void;
  removeItem(k: string): void;
}

export interface SaveRecord {
  v: number;
  savedAt: number;
  seed: number;
  hiddenAt: number | null;
  debug?: boolean;
  city: Game['city'];
  meta: Game['meta'];
  settings: Game['settings'];
  checksum?: string;
}

export function toRecord(g: Game, now = Date.now()): SaveRecord {
  const r: SaveRecord = {
    v: SAVE_VERSION,
    savedAt: now,
    seed: g.city.seed,
    hiddenAt: g.hiddenAt,
    city: g.city,
    meta: g.meta,
    settings: g.settings,
  };
  if (g.debug) r.debug = true;
  return r;
}

export function sign(r: SaveRecord): SaveRecord {
  const { checksum: _c, ...rest } = r;
  void _c;
  return { ...rest, checksum: fnv1a(canonical(rest)) };
}

export function serialize(g: Game, now = Date.now()): string {
  return canonical(sign(toRecord(g, now)));
}

export type ParseResult =
  | { ok: true; game: Game }
  | { ok: false; reason: 'empty' | 'corrupt' | 'newer' };

/** Check checksum and version, migrate, return a Game. */
export function parse(text: string | null): ParseResult {
  if (!text) return { ok: false, reason: 'empty' };
  let raw: Raw;
  try {
    raw = JSON.parse(text);
  } catch {
    return { ok: false, reason: 'corrupt' };
  }
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return { ok: false, reason: 'corrupt' };
  const v = typeof raw.v === 'number' ? raw.v : 0;
  if (v > SAVE_VERSION) return { ok: false, reason: 'newer' };
  if (v >= 1) {
    const { checksum, ...rest } = raw;
    if (typeof checksum !== 'string' || checksum !== fnv1a(canonical(rest))) return { ok: false, reason: 'corrupt' };
  }
  try {
    const r = migrate(raw);
    const city = r.city as Game['city'];
    if (!city || typeof city.coins !== 'number' || !city.count) return { ok: false, reason: 'corrupt' };
    const game: Game = {
      v: SAVE_VERSION,
      savedAt: typeof r.savedAt === 'number' ? r.savedAt : Date.now(),
      hiddenAt: typeof r.hiddenAt === 'number' ? r.hiddenAt : null,
      city,
      meta: r.meta as Game['meta'],
      settings: r.settings as Game['settings'],
    };
    if (r.debug) game.debug = true;
    upgradeUi2(game);
    return { ok: true, game };
  } catch {
    return { ok: false, reason: 'corrupt' };
  }
}

export type LoadResult =
  | { status: 'ok'; game: Game }
  | { status: 'prev'; game: Game }
  | { status: 'none' }
  /** Both saves exist but neither can be read: the raw texts, to be kept before anything is overwritten. */
  | { status: 'corrupt'; raw: string[] }
  | { status: 'newer' }
  | { status: 'blocked' };

export function load(kv: KV | null, key = KEY): LoadResult {
  if (!kv) return { status: 'blocked' };
  let main: string | null;
  let prev: string | null;
  try {
    main = kv.getItem(key);
    prev = kv.getItem(key === KEY ? KEY_PREV : key + ':prev');
  } catch {
    return { status: 'blocked' };
  }
  const a = parse(main);
  if (a.ok) return { status: 'ok', game: a.game };
  if (a.reason === 'newer') return { status: 'newer' };
  const b = parse(prev);
  if (b.ok) return { status: 'prev', game: b.game };
  if (!b.ok && b.reason === 'newer') return { status: 'newer' };
  const raw = [main, prev].filter((x): x is string => !!x);
  if (raw.length) return { status: 'corrupt', raw };
  return { status: 'none' };
}

export const KEY_CORRUPT = 'waterbearer:save:corrupt-';

/** Keep unreadable save texts under their own key, so the next write cannot destroy them (M3). */
export function keepCorrupt(kv: KV | null, raw: string[], now = Date.now()): string | null {
  if (!kv || !raw.length) return null;
  const key = KEY_CORRUPT + now;
  try {
    kv.setItem(key, raw.join('\n'));
    return key;
  } catch {
    return null;
  }
}

export type WriteResult = 'ok' | 'quota' | 'blocked';

/** Write the save; the old one becomes the previous copy. */
export function write(kv: KV | null, g: Game, now = Date.now()): WriteResult {
  if (!kv) return 'blocked';
  const key = g.debug ? KEY_DEBUG : KEY;
  const prevKey = key === KEY ? KEY_PREV : key + ':prev';
  const text = serialize(g, now);
  try {
    const old = kv.getItem(key);
    if (old && parse(old).ok) kv.setItem(prevKey, old);
    kv.setItem(key, text);
    g.savedAt = now;
    return 'ok';
  } catch (e) {
    return e instanceof DOMException && (e.name === 'QuotaExceededError' || e.code === 22) ? 'quota' : 'blocked';
  }
}

/** localStorage, or null if the browser blocks it (cookies off, some private modes). */
export function browserStore(): KV | null {
  try {
    const s = window.localStorage;
    const k = 'waterbearer:probe';
    s.setItem(k, '1');
    s.removeItem(k);
    return s;
  } catch {
    return null;
  }
}
