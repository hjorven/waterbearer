// Achievements and masterpieces (design 11): no effect on the economy.
import { TYPES } from './config';
import { lanes } from './economy';
import type { Game } from './state';

export interface Achievement { id: string; test: (g: Game) => boolean }

const D = (g: Game) => lanes(g.city).D;

export const ACHIEVEMENTS: Achievement[] = [
  { id: 'firstBucket', test: (g) => g.city.stats.buckets >= 1 || g.meta.towns > 0 },
  { id: 'perfect10', test: (g) => g.city.stats.perfect >= 10 },
  { id: 'bucket100', test: (g) => g.city.stats.buckets >= 100 },
  { id: 'bathtub', test: (g) => D(g) >= 150 }, // a bathtub per second
  { id: 'fireEngine', test: (g) => D(g) >= 1000 },
  { id: 'rome', test: (g) => D(g) >= 11600 }, // as much as Rome, by ancient accounts
  { id: 'thirsty25', test: (g) => g.city.stats.thirsty >= 25 },
  { id: 'storm5', test: (g) => g.city.stats.clouds >= 5 },
  { id: 'noLeakLeft', test: (g) => g.city.stats.leaksFixed >= 30 && g.city.stats.leaksAuto === 0 },
  { id: 'every25', test: (g) => TYPES.every((t) => g.city.count[t.id] >= 25) },
  { id: 'chain', test: (g) => g.city.count.carrier >= 25 },
  { id: 'firstTown', test: (g) => g.meta.towns >= 1 || g.city.complete },
  { id: 'sixTowns', test: (g) => g.meta.towns >= 6 },
  { id: 'league', test: (g) => g.meta.towns >= 7 },
  { id: 'knowledge100', test: (g) => g.meta.knowledge >= 100 },
];

export function newAchievements(g: Game): string[] {
  const out: string[] = [];
  for (const a of ACHIEVEMENTS) {
    if (!g.meta.achievements.includes(a.id) && a.test(g)) {
      g.meta.achievements.push(a.id);
      out.push(a.id);
    }
  }
  return out;
}
