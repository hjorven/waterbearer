// Plan v2 c.3: goalsOf() reads the city, gives the expected chapter, progress in [0, 1], and the
// shown scale never runs backwards inside a chapter. The economy stays bit-identical.
import { describe, expect, it } from 'vitest';
import { families, goalOf, goalsOf, phaseOf, ratchet } from '../../src/core/phases';
import { newCity } from '../../src/core/state';
import { runBot } from '../parity/bot';

const MINUTES = [0, 3, 10, 34, 69, 95, 131];

describe('goalsOf (plan v2 c.3)', () => {
  it('families: three at the start', () => {
    expect(families(newCity(1, 0, 1))).toBe(3);
  });

  it('parity minutes: chapter = phase, progress in [0, 1], town progress in step', () => {
    for (const m of MINUTES) {
      const c = runBot({ maxT: m * 60 }).city;
      const before = JSON.stringify(c);
      const g = goalsOf(c, 0);
      const g2 = goalsOf(c, 60);
      expect(JSON.stringify(c), `minute ${m} unchanged`).toBe(before);
      expect(g.chapter.chapter, `minute ${m}`).toBe(phaseOf(c));
      for (const x of [g.town, g.chapter]) {
        expect(x.progress).toBeGreaterThanOrEqual(0);
        expect(x.progress).toBeLessThanOrEqual(1);
      }
      const ph = phaseOf(c);
      expect(g.town.progress!).toBeGreaterThanOrEqual((ph - 1) / 5 - 1e-9);
      expect(g.town.progress!).toBeLessThanOrEqual(ph / 5 + 1e-9);
      expect(g.town.vars!.n).toBe(families(c));
      if (ph <= 2) expect(g.now).not.toBeNull();
      if (ph >= 3) expect(g.now).toBeNull();
      expect(g2.now === null).toBe(c.complete);
      // goalOf stays as it was
      expect(goalOf(c).key).toBeTruthy();
    }
  });

  it('minute 0 crank, minute 3 hire a carrier, minute 10 helpers', () => {
    expect(goalsOf(runBot({ maxT: 0 }).city, 0).now!.key).toBe('goal.now.crank');
    expect(goalsOf(runBot({ maxT: 60 }).city, 0).chapter.key).toBe('goal.ch1');
    expect(goalsOf(runBot({ maxT: 600 }).city, 0).chapter.chapter).toBe(2);
  });

  it('the shown scale never runs backwards inside one chapter (N4)', () => {
    let mem: { key: string; p: number } | null = null;
    let lastPhase = 0;
    for (let s = 0; s <= 140 * 60; s += 45) {
      const c = runBot({ maxT: s }).city;
      const g = goalsOf(c, 0);
      const next = ratchet(mem, g.chapter);
      if (mem && mem.key === next.key) expect(next.p, `t=${s}`).toBeGreaterThanOrEqual(mem.p);
      expect(phaseOf(c)).toBeGreaterThanOrEqual(lastPhase);
      lastPhase = phaseOf(c);
      mem = next;
    }
  }, 120_000);
});
