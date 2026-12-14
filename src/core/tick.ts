import { EV } from './config';
import { runForemen, DEFAULT_FOREMEN, type ForemanOptions } from './automation';
import { complete, has, income } from './economy';
import type { Sink } from './events';
import { phaseOf } from './phases';
import { uniform, rand } from './rng';
import type { City } from './state';

export interface TickOptions {
  foremen: ForemanOptions;
  /** Simulated player for tests: reacts after `reaction` s, catches `catchRate`. */
  bot?: { reaction: number; catchRate: number; active: boolean };
}

export const DEFAULT_TICK: TickOptions = { foremen: DEFAULT_FOREMEN };

export function bonus(c: City, seconds: number): number {
  const b = income(c) * seconds;
  c.coins += b;
  c.life += b;
  return b;
}

function leakInterval(c: City) {
  return uniform(c, EV.leakMin, EV.leakMax) / (c.land === 'steppe' ? 2 : 1);
}

/** Events of one second (9). Mirrors ereignis_tick of the reference. */
export function eventsTick(c: City, ev: Sink, o: TickOptions) {
  const bot = o.bot;
  // thirsty house: expires
  if (c.thirst && c.t >= c.thirst.until) {
    c.thirst = null;
    ev.push({ type: 'thirstMissed' });
  }
  if (c.cloud && c.t >= c.cloud.until) c.cloud = null;

  const phase3 = c.count.channel > 0;
  if (c.count.carrier > 0) {
    if (c.nextThirst === null) c.nextThirst = c.t + uniform(c, EV.thirstMin, EV.thirstMax);
    if (c.t >= c.nextThirst) {
      if (!c.thirst) {
        const houses = Math.max(1, c.count.house);
        const house = Math.floor(rand(c) * houses);
        c.thirst = { id: c.nextId++, house, until: c.t + EV.thirstVisible };
        ev.push({ type: 'thirst', house });
        if (bot && bot.active && rand(c) < bot.catchRate) {
          // the reference pays at once; the bot does the same
          c.thirst = null;
          bonus(c, EV.thirstReward);
          c.stats.thirsty++;
        }
      }
      c.nextThirst = c.t + uniform(c, EV.thirstMin, EV.thirstMax);
    }
  }
  if (!phase3) return;
  if (c.nextLeak === null) {
    c.nextLeak = c.t + leakInterval(c);
    c.nextCloud = c.t + uniform(c, EV.cloudMin, EV.cloudMax);
  }
  if (c.t >= c.nextLeak) {
    if (c.leaks.length < EV.leakMax_n) {
      const used = new Set(c.leaks.map((l) => l.slot));
      let slot = Math.floor(rand(c) * 8);
      while (used.has(slot)) slot = (slot + 1) % 8;
      c.leaks.push({ id: c.nextId++, t0: c.t, slot });
      ev.push({ type: 'leak', slot });
    }
    c.nextLeak = c.t + leakInterval(c);
  }
  // repairs: bot by hand after its reaction time, repair crew after 20 s
  c.leaks = c.leaks.filter((l) => {
    const age = c.t - l.t0;
    if (bot && bot.active && age >= bot.reaction) {
      c.stats.leaksFixed++;
      ev.push({ type: 'leakFixed', auto: false });
      return false;
    }
    if (has(c, 'repairCrew') && age >= EV.repairCrewDelay) {
      c.stats.leaksAuto++;
      ev.push({ type: 'leakFixed', auto: true });
      return false;
    }
    return true;
  });
  if (c.nextCloud !== null && c.t >= c.nextCloud) {
    if (bot) {
      if (bot.active && rand(c) < bot.catchRate) {
        c.rainUntil = c.t + EV.rainSeconds;
        c.stats.clouds++;
      }
    } else if (!c.cloud) {
      c.cloud = { id: c.nextId++, until: c.t + EV.cloudVisible, x: rand(c) };
      ev.push({ type: 'cloud' });
    }
    c.nextCloud = c.t + uniform(c, EV.cloudMin, EV.cloudMax);
  }
}

/** One economy step of one second while the game is visible. */
export function tick(c: City, ev: Sink, o: TickOptions = DEFAULT_TICK) {
  const phase0 = phaseOf(c);
  const inc = income(c);
  c.coins += inc;
  c.life += inc;
  c.t += 1;
  if (c.handQueue.length) c.handQueue.shift();

  // open inaugurations: a carrier does it after 60 s, without reward
  if (c.inaug.length) {
    c.inaug = c.inaug.filter((i) => {
      if (c.t - i.since >= EV.inaugurationAuto) {
        ev.push({ type: 'inaugurated', id: i.type, byHand: false });
        return false;
      }
      return true;
    });
  }

  if (c.opened) runForemen(c, ev, o.foremen);
  eventsTick(c, ev, o);

  const phase1 = phaseOf(c);
  if (phase1 !== phase0) ev.push({ type: 'phase', phase: phase1 });
  if (!c.complete && complete(c)) {
    c.complete = true;
    c.completedAt = c.t;
    ev.push({ type: 'complete' });
  }
}
