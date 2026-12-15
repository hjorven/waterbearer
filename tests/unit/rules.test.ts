// Shell rules on top of the core (design 8.6, 4.5.6, 10.2).
import { describe, expect, it } from 'vitest';
import { TYPES, UPGRADES, UPGRADE } from '../../src/core/config';
import { newCity, type City } from '../../src/core/state';
import { applyAway } from '../../src/core/offline';
import { phaseOf } from '../../src/core/phases';
import { pressBestBuy, savingTarget, buyOne, spentByPlayer } from '../../src/core/buy';
import { runForemen } from '../../src/core/automation';
import { tick } from '../../src/core/tick';
import { upgradeCost, typeVisible } from '../../src/core/economy';
import { mulberry32Next } from '../../src/core/rng';

function rng(seed: number) {
  let s = seed;
  return () => { const [n, r] = mulberry32Next(s); s = n; return r; };
}

/** A random town state reached by random purchases. */
function randomCity(seed: number): City {
  const r = rng(seed);
  const c = newCity(1 + Math.floor(r() * 3), Math.floor(r() * 60), seed);
  c.opened = true;
  const budget = Math.pow(10, 1 + r() * 8);
  c.life = budget * (1 + r());
  c.coins = budget;
  for (let i = 0; i < 300; i++) {
    const t = TYPES[Math.floor(r() * TYPES.length)];
    buyOne(c, t.id, []);
    if (r() < 0.05) {
      const u = UPGRADES[Math.floor(r() * (UPGRADES.length - 1))];
      if (!c.upgrades.includes(u.id) && c.coins > upgradeCost(c, u)) { c.coins -= upgradeCost(c, u); c.upgrades.push(u.id); }
    }
  }
  c.coins = r() * budget;
  c.cistern = r() < 0.5 ? r() * c.coins : 0;
  c.t = Math.floor(r() * 5000);
  return c;
}

describe('absence', () => {
  it('never buys, unlocks a type, changes phase or completes a town', () => {
    for (let i = 0; i < 400; i++) {
      const c = randomCity(1000 + i);
      const counts = JSON.stringify(c.count);
      const ups = c.upgrades.join();
      const vis = TYPES.map((t) => c.count[t.id] > 0).join();
      const phase = phaseOf(c);
      const r = rng(i);
      const secs = [0, 30, 599, 600, 601, 3599, 3600, 7200, 43200, 86400, 200000][i % 11] + Math.floor(r() * 50);
      const coins = c.coins;
      const res = applyAway(c, secs);
      expect(JSON.stringify(c.count)).toBe(counts);
      expect(c.upgrades.join()).toBe(ups);
      expect(TYPES.map((t) => c.count[t.id] > 0).join()).toBe(vis);
      expect(phaseOf(c)).toBe(phase);
      expect(c.complete).toBe(false);
      expect(c.coins).toBeCloseTo(coins + res.total, 6);
      expect(res.total).toBeGreaterThanOrEqual(0);
    }
  });
  it('treats negative absence as zero', () => {
    const c = randomCity(5);
    const coins = c.coins;
    const res = applyAway(c, -5000);
    expect(res.total).toBe(0);
    expect(c.coins).toBe(coins);
  });
  it('puts the yield into the cistern', () => {
    const c = randomCity(9);
    c.cistern = 0;
    const res = applyAway(c, 3000);
    expect(c.cistern).toBeCloseTo(res.total);
    spentByPlayer(c, res.total / 2);
    expect(c.cistern).toBeCloseTo(res.total / 2);
  });
});

describe('foremen', () => {
  it('never spend below the saving target or the cistern', () => {
    let checked = 0;
    for (let i = 0; i < 400; i++) {
      const c = randomCity(5000 + i);
      c.upgrades = c.upgrades.filter((u) => u !== 'masterBuilder');
      for (const id of ['foremanS', 'foremanC', 'foremanT'] as const) if (!c.upgrades.includes(id)) c.upgrades.push(id);
      const s = savingTarget(c);
      const reserve = Math.max(s ? upgradeCost(c, UPGRADE[s]) : 0, c.cistern);
      const before = c.coins;
      const n = runForemen(c, [], { enabled: { S: true, C: true, T: true }, builder: true, builderSaves: true });
      if (n > 0) {
        checked++;
        expect(c.coins).toBeGreaterThanOrEqual(Math.min(before, reserve) - 1e-6);
      }
    }
    expect(checked).toBeGreaterThan(20);
  });
  it('master builder leaves the cistern alone', () => {
    for (let i = 0; i < 200; i++) {
      const c = randomCity(9000 + i);
      if (!c.upgrades.includes('masterBuilder')) c.upgrades.push('masterBuilder');
      c.cistern = c.coins * 0.7;
      const reserve = c.cistern;
      runForemen(c, [], { enabled: { S: true, C: true, T: true }, builder: true, builderSaves: true });
      expect(c.coins).toBeGreaterThanOrEqual(reserve - 1e-6);
    }
  });
  it('do not buy while hidden: tick is the only place they run', () => {
    const c = randomCity(77);
    c.upgrades.push('foremanS', 'foremanC', 'foremanT');
    const counts = JSON.stringify(c.count);
    applyAway(c, 5000);
    expect(JSON.stringify(c.count)).toBe(counts);
    tick(c, []);
    expect(typeVisible(c, TYPES[0])).toBe(true);
  });
});

describe('jug button', () => {
  it('buys nothing while saving and not affordable', () => {
    let saw = 0;
    for (let i = 0; i < 400; i++) {
      const c = randomCity(20000 + i);
      const s = savingTarget(c);
      if (!s) continue;
      const cost = upgradeCost(c, UPGRADE[s]);
      if (c.coins >= cost) c.coins = cost * 0.5;
      const counts = JSON.stringify(c.count);
      const ups = c.upgrades.join();
      const coins = c.coins;
      const ev: unknown[] = [];
      expect(pressBestBuy(c, ev as never)).toBe('saving');
      expect(JSON.stringify(c.count)).toBe(counts);
      expect(c.upgrades.join()).toBe(ups);
      expect(c.coins).toBe(coins);
      expect(ev.length).toBe(0);
      saw++;
    }
    expect(saw).toBeGreaterThan(10);
  });
});
