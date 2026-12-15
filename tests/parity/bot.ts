// Simulated player with the same assumptions as 01-gameplay.md 16.2, mirroring
// Stadt.run of tools/sim/sim_pruefung.py and Stadt4.run of tools/sim/sim_stufe4.py.
import { referenceBuys, runForemen } from '../../src/core/automation';
import { spentByPlayer } from '../../src/core/buy';
import { EV, type UpgradeId } from '../../src/core/config';
import { complete, handBucket, income } from '../../src/core/economy';
import type { GameEvent } from '../../src/core/events';
import { awayYield } from '../../src/core/offline';
import { newCity, type City } from '../../src/core/state';
import { bonus, eventsTick } from '../../src/core/tick';

export type Mode = 'aktiv' | 'offen' | 'zu';

export interface BotOptions {
  nr?: number;
  knowledge?: number;
  saves?: boolean;
  events?: boolean;
  plan?: (t: number) => Mode;
  /** 'referenz': foremen only when the player is away (old reference). 'zisterne': game rules. */
  foremen?: 'referenz' | 'zisterne';
  fullSeconds?: number;
  maxT?: number;
  seed?: number;
}

export interface BotResult {
  done: number | null;
  first: Record<string, number>;
  income: [number, number][];
  zeroGain: number;
  pause: number;
  city: City;
}

export function runBot(o: BotOptions = {}): BotResult {
  const nr = o.nr ?? 1;
  const c = newCity(nr, o.knowledge ?? 0, o.seed ?? nr);
  const saves = o.saves ?? false;
  const handSek = (nr === 1 ? 25 : 10) * 60;
  const vaMode = o.foremen ?? 'referenz';
  const fullSeconds = o.fullSeconds ?? 0;
  const maxT = o.maxT ?? 6 * 3600;
  const ev: GameEvent[] = [];
  const first: Record<string, number> = {};
  const log: [number, number][] = [];
  let zeroGain = 0;
  let lastBuy = 0;
  let pause = 0;
  let zuSeit: number | null = null;
  c.opened = true;
  // the reference starts every town with its talent carriers at once
  if (nr > 1 && c.knowledge >= 20) c.count.carrier += 5;
  const builderSaves = saves;

  while (c.t < maxT) {
    const mode: Mode = o.plan ? o.plan(c.t) : 'aktiv';
    const active = mode === 'aktiv';
    if (mode === 'zu') {
      if (zuSeit === null) zuSeit = c.t;
      c.t += 1;
      continue;
    }
    if (zuSeit !== null) {
      const r = awayYield(c, c.t - zuSeit, fullSeconds);
      c.coins += r.total;
      c.life += r.total;
      if (vaMode === 'zisterne') c.cistern += r.total;
      zuSeit = null;
    }
    c.handQueue = active && c.t < handSek ? [(handBucket(c) / 4) * 0.8] : [];
    const inc = income(c);
    c.coins += inc;
    c.life += inc;
    c.t += 1;
    const n0 = ev.length;
    const foremen = {
      enabled: { S: true, C: true, T: true },
      builder: true,
      builderSaves,
      reserveRule: vaMode === 'zisterne',
    };
    if (active) {
      if (vaMode !== 'referenz') runForemen(c, ev, foremen);
      const c0 = c.coins;
      referenceBuys(c, ev, saves);
      spentByPlayer(c, c0 - c.coins);
    } else {
      runForemen(c, ev, foremen);
    }
    // inaugurations by hand at once while active (the reference pays at purchase)
    if (c.inaug.length) {
      if (o.events && active) {
        for (let k = 0; k < c.inaug.length; k++) bonus(c, EV.inaugurationReward);
      }
      c.inaug = [];
    }
    if (o.events) {
      eventsTick(c, ev, { foremen, bot: { reaction: 8, catchRate: 0.8, active } });
    }
    const bought = ev.slice(n0).filter((e) => e.type === 'bought' || e.type === 'upgrade');
    if (bought.length) {
      if (active) pause = Math.max(pause, c.t - lastBuy);
      lastBuy = c.t;
      for (const e of bought) {
        const id = (e as { id: string }).id;
        if (first[id] === undefined) first[id] = c.t;
      }
    }
    if (c.t % 600 === 0) log.push([c.t / 60, inc]);
    ev.length = 0;
    if (complete(c)) return { done: c.t, first, income: log, zeroGain, pause, city: c };
  }
  return { done: null, first, income: log, zeroGain, pause, city: c };
}

/** Twenty towns with fixed knowledge, factor capped after the oasis. */
export function runChain(n: number, saves: boolean, foremen: 'referenz' | 'zisterne', events = false): (number | null)[] {
  let knowledge = 0;
  const out: (number | null)[] = [];
  for (let nr = 1; nr <= n; nr++) {
    const r = runBot({ nr, knowledge, saves, foremen, events, maxT: 12 * 3600, seed: nr });
    out.push(r.done);
    if (r.done === null) break;
    knowledge += nr <= 6 ? [35, 11, 11, 11, 11, 11][nr - 1] : 3;
  }
  return out;
}

export const UPGRADE_NAMES_DE: Record<string, UpgradeId | string> = {
  Ledereimer: 'bucket', Tragjoch: 'yoke', Brunnen: 'well', Traeger: 'carrier', Haus: 'house',
};

export function plans(): [string, (t: number) => Mode][] {
  const alle = (n: number, erste = 0, zwischen: Mode = 'offen') => (t: number): Mode =>
    t < erste || (t - erste) % (n * 60) < 30 ? 'aktiv' : zwischen;
  const gelegentlich = (t: number): Mode => {
    if (t < 1800) return 'aktiv';
    const r = (t - 1800) % (4 * 3600);
    return r >= 4 * 3600 - 300 ? 'aktiv' : 'zu';
  };
  const zweimal = (t: number): Mode => {
    if (t < 1800) return 'aktiv';
    const r = (t - 1800) % (12 * 3600);
    return r >= 12 * 3600 - 600 ? 'aktiv' : 'zu';
  };
  return [
    ['Alle 5 min, Fenster sichtbar', alle(5)],
    ['Alle 5 min, Tab verdeckt', alle(5, 0, 'zu')],
    ['Alle 30 min, Fenster sichtbar', alle(30, 600)],
    ['Alle 30 min, Tab verdeckt', alle(30, 600, 'zu')],
    ['Gelegentlich 4 h', gelegentlich],
    ['Zweimal taeglich', zweimal],
  ];
}
