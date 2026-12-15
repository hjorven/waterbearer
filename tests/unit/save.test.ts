import { describe, expect, it } from 'vitest';
import { newGame, SAVE_VERSION } from '../../src/core/state';
import { buyOne } from '../../src/core/buy';
import { KEY, KEY_CORRUPT, KEY_DEBUG, KEY_PREV, keepCorrupt, load, parse, serialize, sign, toRecord, write, type KV } from '../../src/save/storage';
import { exportFileName, exportText, importText, preview } from '../../src/save/exportimport';
import { canonical, fnv1a } from '../../src/save/checksum';

function mem(): KV & { m: Map<string, string> } {
  const m = new Map<string, string>();
  return { m, getItem: (k) => m.get(k) ?? null, setItem: (k, v) => void m.set(k, v), removeItem: (k) => void m.delete(k) };
}

function played() {
  const g = newGame(42);
  g.city.coins = 500;
  g.city.life = 500;
  buyOne(g.city, 'well', []);
  buyOne(g.city, 'house', []);
  g.meta.chronicle.push({ day: 1, town: 1, key: 'chronicle.firstBucket' });
  return g;
}

describe('checksum', () => {
  it('is independent of key order', () => {
    expect(canonical({ b: 1, a: [1, { d: 2, c: 3 }] })).toBe(canonical({ a: [1, { c: 3, d: 2 }], b: 1 }));
    expect(fnv1a('')).toBe('811c9dc5');
    expect(fnv1a('a')).toBe('e40c292c');
  });
});

describe('save', () => {
  it('round trip keeps the game', () => {
    const g = played();
    const r = parse(serialize(g));
    expect(r.ok).toBe(true);
    if (r.ok) {
      expect(r.game.city.count.well).toBe(2);
      expect(r.game.city.coins).toBeCloseTo(g.city.coins);
      expect(r.game.meta.chronicle.length).toBe(1);
      expect(r.game.city.cistern).toBe(0);
    }
  });
  it('keeps the cistern amount', () => {
    const g = played();
    g.city.cistern = 1234;
    const r = parse(serialize(g));
    expect(r.ok && r.game.city.cistern).toBe(1234);
  });
  it('rejects a changed save and loads the previous one', () => {
    const kv = mem();
    const g = played();
    expect(write(kv, g)).toBe('ok');
    g.city.coins = 999;
    expect(write(kv, g)).toBe('ok');
    expect(kv.m.get(KEY_PREV)).toBeTruthy();
    kv.m.set(KEY, kv.m.get(KEY)!.replace('"coins":999', '"coins":99999'));
    const l = load(kv);
    expect(l.status).toBe('prev');
    if (l.status === 'prev') expect(l.game.city.coins).not.toBe(99999);
  });
  it('does not load a newer version', () => {
    const kv = mem();
    kv.setItem(KEY, JSON.stringify({ v: 99, city: {} }));
    expect(load(kv).status).toBe('newer');
  });
  it('reports a blocked store', () => {
    const kv: KV = { getItem: () => { throw new Error('blocked'); }, setItem: () => { throw new Error('x'); }, removeItem: () => undefined };
    expect(load(kv).status).toBe('blocked');
    expect(load(null).status).toBe('blocked');
  });
  it('catches quota errors', () => {
    const kv: KV = { getItem: () => null, setItem: () => { throw new DOMException('full', 'QuotaExceededError'); }, removeItem: () => undefined };
    expect(write(kv, played())).toBe('quota');
  });
  it('writes debug saves separately', () => {
    const kv = mem();
    const g = played();
    g.debug = true;
    write(kv, g);
    expect(kv.m.has(KEY_DEBUG)).toBe(true);
    expect(kv.m.has(KEY)).toBe(false);
  });
  it('migrates a v0 save', () => {
    const v0 = { seed: 7, coins: 77, city: { nr: 2, count: { well: 3, wheel: 0, spring: 0, pump: 0, dam: 0, carrier: 1, cart: 0, channel: 0, pipe: 0, aqueduct: 0, house: 4, alley: 0, market: 0, bath: 0, newtown: 0 } }, meta: { knowledge: 35 } };
    const r = parse(JSON.stringify(v0));
    expect(r.ok).toBe(true);
    if (r.ok) {
      expect(r.game.v).toBe(SAVE_VERSION);
      expect(r.game.meta.momentsPending).toEqual([]);
      expect(r.game.city.coins).toBe(77);
      expect(r.game.city.count.well).toBe(3);
      expect(r.game.city.cistern).toBe(0);
      expect(r.game.meta.knowledge).toBe(35);
      expect(r.game.meta.achievements).toEqual([]);
      expect(r.game.settings.fps).toBe(60);
    }
  });
});

describe('save v2 and broken saves', () => {
  it('migrates a v1 save: pending moments start empty', () => {
    const g = played();
    const rec = toRecord(g) as unknown as Record<string, unknown>;
    rec.v = 1;
    delete (rec.meta as Record<string, unknown>).momentsPending;
    const signed = sign(rec as never);
    const r = parse(canonical(signed));
    expect(r.ok).toBe(true);
    if (r.ok) {
      expect(r.game.v).toBe(2);
      expect(r.game.meta.momentsPending).toEqual([]);
      expect(r.game.city.coins).toBe(g.city.coins);
    }
  });
  it('keeps pending moments through a save', () => {
    const g = played();
    g.meta.momentsPending.push({ kind: 'firstWater', data: 0 });
    const r = parse(serialize(g));
    expect(r.ok && r.game.meta.momentsPending).toEqual([{ kind: 'firstWater', data: 0 }]);
  });
  it('reports two broken saves with their raw text and keeps it', () => {
    const kv = mem();
    kv.setItem(KEY, '{"v":2,"broken');
    kv.setItem(KEY_PREV, 'garbage');
    const r = load(kv);
    expect(r.status).toBe('corrupt');
    if (r.status !== 'corrupt') return;
    expect(r.raw).toEqual(['{"v":2,"broken', 'garbage']);
    const key = keepCorrupt(kv, r.raw, 1234);
    expect(key).toBe(KEY_CORRUPT + '1234');
    expect(kv.getItem(key!)).toContain('broken');
    write(kv, played());
    expect(kv.getItem(KEY_CORRUPT + '1234')).toContain('garbage');
  });
  it('an empty store is new, not broken', () => {
    expect(load(mem()).status).toBe('none');
  });
});

describe('export and import', () => {
  it('round trips the text code with preview', () => {
    const g = played();
    g.city.nr = 3;
    g.meta.knowledge = 46;
    const code = exportText(g);
    expect(code.startsWith('WB1.')).toBe(true);
    expect(code).toMatch(/^WB1\.[A-Za-z0-9_-]+$/);
    const r = importText(code);
    expect(r.ok).toBe(true);
    if (r.ok) expect(preview(r.game)).toEqual({ town: 3, knowledge: 46 });
  });
  it('accepts the file JSON', () => {
    const r = importText(serialize(played()));
    expect(r.ok).toBe(true);
  });
  it('rejects bad text', () => {
    for (const s of ['', 'hello', 'WB1.', 'WB1.!!!!', 'WB1.' + btoa('{"v":1}'), '{"v":1,"city":{}}', '[1,2]']) {
      expect(importText(s).ok, s).toBe(false);
    }
  });
  it('names the file by date', () => {
    expect(exportFileName(new Date(2026, 11, 4))).toBe('waterbearer-save-2026-12-04.json');
  });
});
