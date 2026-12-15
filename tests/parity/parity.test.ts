import { describe, expect, it } from 'vitest';
import golden from './golden.json';
import { plans, runBot, runChain } from './bot';

const G = golden as Record<string, any>;
const NAMES: Record<string, string> = {
  Ledereimer: 'bucket', Tragjoch: 'yoke', Brunnen: 'well', Traeger: 'carrier', Haus: 'house',
};

describe('parity with sim_pruefung.py --neu (design 10.1)', () => {
  const greedy = runBot({ saves: false });

  it('first purchases of town 1 within 1 s', () => {
    for (const [de, id] of Object.entries(NAMES)) {
      expect(Math.abs(greedy.first[id] - G.town1_greedy.first[de]), de).toBeLessThanOrEqual(1);
    }
  });

  it('income every 10 minutes within 2 %', () => {
    for (const [m, inc] of G.town1_greedy.income as [number, number][]) {
      const mine = greedy.income.find((x) => x[0] === m);
      expect(mine, `minute ${m}`).toBeTruthy();
      expect(Math.abs(mine![1] / inc - 1), `minute ${m}`).toBeLessThan(0.02);
    }
  });

  it('town 1 complete within 1 %', () => {
    expect(Math.abs(greedy.done! / G.town1_greedy.done - 1)).toBeLessThan(0.01);
  });

  it('town 1 saving player within 1 %', () => {
    const r = runBot({ saves: true });
    expect(Math.abs(r.done! / G.town1_saving.done - 1)).toBeLessThan(0.01);
  });

  it('town 1 with events within 5 % (different random generator)', () => {
    const times = [1, 2, 3, 4, 5].map((seed) => runBot({ saves: false, events: true, seed }).done!);
    const avg = times.reduce((a, b) => a + b) / times.length;
    expect(Math.abs(avg / G.town1_greedy_events.done - 1)).toBeLessThan(0.05);
  });
});

describe.runIf(!!G.chain_greedy)('twenty towns (design 10.1)', () => {
  for (const key of ['greedy', 'saving'] as const) {
    it(`reference chain ${key} within 3 %`, () => {
      const mine = runChain(20, key === 'saving', 'referenz');
      (G['chain_' + key] as number[]).forEach((t, i) => {
        expect(Math.abs(mine[i]! / t - 1), `town ${i + 1}`).toBeLessThan(0.03);
      });
    });
    it(`game rules chain ${key} (sim_stufe4 --vorarbeiter) within 3 %`, () => {
      const mine = runChain(20, key === 'saving', 'zisterne');
      (G['chain4_' + key] as number[]).forEach((t, i) => {
        expect(Math.abs(mine[i]! / t - 1), `town ${i + 1}`).toBeLessThan(0.03);
      });
    });
    it(`player types ${key} (sim_stufe4 --spieler)`, () => {
      for (const [name, plan] of plans()) {
        const ref = G['types_' + key][name] as number;
        const r = runBot({ saves: key === 'saving', plan, foremen: 'zisterne', fullSeconds: 600, maxT: 6 * 24 * 3600 });
        // values jump in visit steps: same visit, or within 3 %
        expect(Math.abs(r.done! / ref - 1), name).toBeLessThan(0.03);
      }
    });
  }
});
