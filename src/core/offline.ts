import { OFFLINE } from './config';
import { cisternHours, has, income, talents } from './economy';
import type { City } from './state';

export interface AwayResult {
  seconds: number;
  full: number; // coins from the first 10 min at full rate
  band1: number;
  band2: number;
  band3: number;
  total: number;
  rate1: number; // share in band 1
  hours1: number; // length of band 1
}

/**
 * Yield of an absence (10.2 and design 8.6): first 10 min full, then the bands,
 * counted from the start of the absence. No purchases, no new events.
 */
export function awayYield(c: City, seconds: number, fullSeconds = OFFLINE.fullSeconds): AwayResult {
  const s = Math.max(0, seconds);
  // without rain and leaks: a storm caught before leaving must not double the whole absence,
  // and leaks are repaired by the time the cisterns are counted
  const inc = income({ ...c, rainUntil: -1, leaks: [], handQueue: [] }, c.count, false);
  const hours1 = cisternHours(c);
  const t = talents(c);
  const rate1 = t.has('offline100') ? OFFLINE.band1Talent100 : t.has('clearWater') ? OFFLINE.band1Talent : OFFLINE.band1;
  const g1 = hours1 * 3600;
  const v = Math.min(s, fullSeconds);
  const a = Math.max(0, Math.min(s, g1) - v);
  const b = Math.min(Math.max(s - g1, 0), Math.max(OFFLINE.band2Until * 3600 - g1, 0));
  const cc = Math.min(Math.max(s - OFFLINE.band2Until * 3600, 0), (OFFLINE.band3Until - OFFLINE.band2Until) * 3600);
  const full = inc * v;
  const band1 = inc * a * rate1;
  const band2 = inc * b * OFFLINE.band2;
  const band3 = inc * cc * OFFLINE.band3;
  return { seconds: s, full, band1, band2, band3, total: full + band1 + band2 + band3, rate1, hours1 };
}

/** Apply an absence: coins go into the cistern that only the player spends. */
export function applyAway(c: City, seconds: number, fullSeconds = OFFLINE.fullSeconds): AwayResult {
  const r = awayYield(c, seconds, fullSeconds);
  c.coins += r.total;
  c.life += r.total;
  c.cistern += r.total;
  // time passes: running rain ends, repair crew fixes, thirsty house leaves
  const sec = Math.floor(r.seconds);
  c.t += sec;
  // event timers move with the absence, so returning does not trigger everything at once
  if (c.nextLeak !== null) c.nextLeak += sec;
  if (c.nextCloud !== null) c.nextCloud += sec;
  if (c.nextThirst !== null) c.nextThirst += sec;
  if (has(c, 'repairCrew')) c.leaks = [];
  c.handQueue = [];
  if (c.thirst && c.t >= c.thirst.until) c.thirst = null;
  if (c.cloud && c.t >= c.cloud.until) c.cloud = null;
  return r;
}
