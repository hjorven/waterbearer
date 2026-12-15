// Review 06 H5/H6/M2/H7: one next step that only names plates that are there, a next plate that is
// always shown in the early game, prices without ".0", family counts that stay short.
import { describe, expect, it } from 'vitest';
import { newGame } from '../../src/core/state';
import { buyUpgrade } from '../../src/core/buy';
import { offers, upcoming } from '../../src/ui/offers';
import { nextStep } from '../../src/ui/nextstep';
import { formatCount, formatPrice } from '../../src/i18n/format';

function early(life: number, coins: number, bucket = true) {
  const g = newGame(1);
  const c = g.city;
  c.opened = true;
  c.stats.buckets = 3;
  c.life = 5;
  c.coins = 5;
  offers(g); // the bucket is seen
  if (bucket) buyUpgrade(c, 'bucket', []);
  c.life = life;
  c.coins = coins;
  return g;
}

describe('next step (review 06 H5)', () => {
  it('right after the leather bucket: no yoke named, the next plate is shown dashed', () => {
    const g = early(6, 1);
    const shown = offers(g);
    const s = nextStep(g, shown, false, 0);
    expect(s.goal?.key).toBe('goal.now.earn');
    expect(s.key).toBeNull();
    const up = upcoming(g);
    expect(up).not.toBeNull();
    expect(up!.preview).toBe(true);
    expect(up!.unlockAt).toBeGreaterThan(g.city.life);
  });

  it('the yoke is named only once its plate is there', () => {
    const g = early(31, 26);
    const shown = offers(g);
    expect(shown.some((o) => o.key === 'up:yoke')).toBe(true);
    const s = nextStep(g, shown, false, 0);
    expect(s.key).toBe('up:yoke');
    expect(s.goal?.key).toBe('goal.now.yoke');
  });

  it('an affordable carrier is the next step in chapter I (matches the chapter goal)', () => {
    const g = early(60, 20);
    const shown = offers(g);
    expect(shown.some((o) => o.key === 'type:carrier' && o.ok)).toBe(true);
    const s = nextStep(g, shown, false, 0);
    expect(s.key).toBe('type:carrier');
  });

  it('every named plate is one of the shown plates', () => {
    for (const [life, coins] of [[6, 1], [20, 3], [31, 26], [45, 8], [60, 20], [200, 150]]) {
      const g = early(life, coins);
      const shown = offers(g);
      const s = nextStep(g, shown, false, 0);
      if (s.key) expect(shown.map((o) => o.key)).toContain(s.key);
    }
  });

  it('holding a bucket: carry first', () => {
    const g = early(31, 26);
    expect(nextStep(g, offers(g), true, 0).goal?.key).toBe('goal.now.carry');
  });
});

describe('numbers (review 06 M2, H7)', () => {
  it('prices: whole coins, rounded up (review 2 M2)', () => {
    expect(formatPrice(5, 'en')).toBe('5');
    expect(formatPrice(26.0, 'en')).toBe('26');
    expect(formatPrice(22.5, 'en')).toBe('23');
    expect(formatPrice(29.4, 'de')).toBe('30');
    expect(formatPrice(10735, 'en')).toBe('10,735');
    expect(formatPrice(2.71e6, 'de')).toBe('2,71 Mio.');
  });
  it('family counts: full up to 99,999, then short', () => {
    expect(formatCount(1174, 'en')).toBe('1,174');
    expect(formatCount(121174, 'en')).toBe('121K');
    expect(formatCount(121174, 'de')).toBe('121 Tsd.');
  });
});

describe('chapter line agrees with the next step (review 3)', () => {
  it('town start: crank the well in both lines; later the carrier chapter', async () => {
    const { goalsOf } = await import('../../src/core/phases');
    const { chapterKey } = await import('../../src/ui/nextstep');
    const g = newGame(1);
    g.city.opened = true;
    const s = nextStep(g, offers(g), false, 0);
    expect(s.goal?.key).toBe('goal.now.crank');
    expect(chapterKey(s, goalsOf(g.city, 0).chapter)).toBe('goal.ch1start');
    const carry = nextStep(g, offers(g), true, 0);
    expect(chapterKey(carry, goalsOf(g.city, 0).chapter)).toBe('goal.ch1start');
    const later = early(6, 1);
    const s2 = nextStep(later, offers(later), false, 0);
    expect(chapterKey(s2, goalsOf(later.city, 0).chapter)).toBe('goal.ch1');
  });
});
