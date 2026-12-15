import { describe, expect, it } from 'vitest';
import { TYPES, UPGRADES, type TypeId } from '../../src/core/config';
import { typeVisible } from '../../src/core/economy';
import { newCity, type City } from '../../src/core/state';
import { siteSpecs } from '../../src/render/sites';
import { TYPE_KIND, layout } from '../../src/render/world';

function city(phase: number): City {
  const c = newCity(1, 0, 1234);
  c.land = 'river';
  const set = (n: Partial<Record<TypeId, number>>) => { for (const [k, v] of Object.entries(n)) { c.count[k as TypeId] = v!; c.bought[k as TypeId] = v!; } };
  set({ well: 1, house: 3 });
  c.life = 30;
  if (phase >= 2) { set({ well: 4, wheel: 1, carrier: 8, cart: 1, house: 12, alley: 1 }); c.life = 6000; c.sections = 3; }
  if (phase >= 3) { set({ well: 5, wheel: 2, spring: 1, carrier: 20, cart: 4, channel: 2, house: 20, alley: 3, market: 1 }); c.sections = 0; c.life = 1e5; }
  if (phase >= 4) { set({ pump: 1, pipe: 1, bath: 1 }); c.life = 1e6; }
  if (phase >= 5) { set({ dam: 1, aqueduct: 1, newtown: 1 }); c.life = 1e9; c.upgrades = UPGRADES.map((u) => u.id).filter((u) => u !== 'treatment'); }
  return c;
}

describe('build sites (plan v2 e.7, R1-3)', () => {
  for (let ph = 1; ph <= 5; ph++) {
    it(`phase ${ph}: one site per visible type, lane order S, C, T and type order, stable`, () => {
      const c = city(ph);
      const a = siteSpecs(c);
      const want = (['S', 'C', 'T'] as const).flatMap((l) => TYPES.filter((t) => t.lane === l && typeVisible(c, t)).map((t) => t.id));
      expect(a.map((s) => s.type)).toEqual(want);
      // stable: same city, same answer (it never depends on the camera or on the bottleneck)
      expect(siteSpecs(c)).toEqual(a);
      const flowChanged = { ...c, coins: c.coins + 1e6 };
      expect(siteSpecs(flowChanged)).toEqual(a);
    });
  }

  it('the site is where the next building grows, and moves on after a purchase', () => {
    for (let ph = 1; ph <= 5; ph++) {
      const c = city(ph);
      for (const s of siteSpecs(c)) {
        const kind = TYPE_KIND[s.type];
        if (!kind || s.type === 'dam') continue;
        const before = layout(c, ph).objs.filter((o) => o.k === kind).length;
        const c2: City = { ...c, count: { ...c.count, [s.type]: c.count[s.type] + 1 }, bought: { ...c.bought } };
        const objs = layout(c2, ph).objs.filter((o) => o.k === kind);
        if (objs.length === before) continue; // visible count did not grow (dense log range)
        expect(objs.some((o) => Math.abs(o.x - s.x) < 1e-9 && Math.abs(o.e - s.e) < 1e-9), `${s.type} grows at its site`).toBe(true);
        const next = siteSpecs(c2).find((x) => x.type === s.type)!;
        expect(next.x === s.x && next.e === s.e, `${s.type} site moves on`).toBe(false);
      }
    }
  });

  it('the great channel site is the next section, upgrades have no site', () => {
    const c = city(2);
    const ch = siteSpecs(c).find((s) => s.type === 'channel')!;
    expect(ch.k).toBe('section');
    const c2: City = { ...c, sections: c.sections + 1 };
    const ch2 = siteSpecs(c2).find((s) => s.type === 'channel')!;
    expect(ch2.x).toBeGreaterThan(ch.x);
    expect(siteSpecs(c).every((s) => TYPES.some((t) => t.id === s.type))).toBe(true);
  });
});
