import {
  GROWTH, KNOWLEDGE_PRICE, PRICE0, RESERVE, TYPE, TYPES, UPGRADE, UPGRADES, UPGRADE_VISIBLE,
  EV, BUCKET_L, milestoneMult,
  type BuildingType, type Lane, type TypeId, type Upgrade, type UpgradeId,
} from './config';
import { talentsFor, type City } from './state';

export type Counts = Record<TypeId, number>;

export function has(c: City, u: UpgradeId): boolean {
  return c.upgrades.includes(u);
}

export function talents(c: City) {
  return talentsFor(c.knowledge);
}

export function discount(c: City): number {
  return talents(c).has('discount') ? 0.9 : 1;
}

export function typeCost(c: City, id: TypeId, extra = 0): number {
  return TYPE[id].cost * Math.pow(GROWTH, c.bought[id] + extra) * c.factor * discount(c);
}

/** Cost of n pieces from now. */
export function typeCostN(c: City, id: TypeId, n: number): number {
  let s = 0;
  for (let i = 0; i < n; i++) s += typeCost(c, id, i);
  return s;
}

export function upgradeCost(c: City, u: Upgrade | UpgradeId): number {
  const up = typeof u === 'string' ? UPGRADE[u] : u;
  return up.cost * c.factor * discount(c);
}

export function typeThreshold(c: City, t: BuildingType): number {
  let s = t.visibleAt * c.factor;
  if (talents(c).has('halfSight')) s *= 0.5;
  return s;
}

export function typeVisible(c: City, t: BuildingType): boolean {
  return c.life >= typeThreshold(c, t);
}

export function upgradeVisible(c: City, u: Upgrade): boolean {
  if (has(c, u.id)) return false;
  return c.life >= UPGRADE_VISIBLE * upgradeCost(c, u);
}

/** Treatment works is the final build: only after everything else. */
export function upgradeAllowed(c: City, u: Upgrade): boolean {
  if (u.kind !== 'final') return true;
  return UPGRADES.every((x) => x.kind === 'final' || has(c, x.id)) && TYPES.every((t) => c.count[t.id] > 0);
}

export interface LandRule { lane: Lane; mult: number; active: boolean; key: string }

export function landRule(c: City): LandRule | null {
  switch (c.land) {
    case 'hill': return { lane: 'C', mult: 0.7, active: c.count.pump === 0, key: 'hill' };
    case 'steppe': return { lane: 'C', mult: 0.9, active: !has(c, 'limeMortar'), key: 'steppe' };
    case 'lagoon': return { lane: 'S', mult: 0.5, active: !has(c, 'gravelFilter'), key: 'lagoon' };
    case 'cliff': return { lane: 'T', mult: 0.7, active: c.count.bath === 0, key: 'cliff' };
    case 'oasis': return { lane: 'C', mult: 0.8, active: true, key: 'oasis' };
    default: return null;
  }
}

export function laneMult(c: City, lane: Lane): number {
  let m = 1;
  for (const u of UPGRADES) if (u.kind === 'lane' && u.lane === lane && has(c, u.id)) m *= u.mult!;
  const r = landRule(c);
  if (r && r.active && r.lane === lane) m *= r.mult;
  if (lane === 'C' && c.leaks.length) m *= Math.max(0, 1 - EV.leakLoss * c.leaks.length);
  return m;
}

export function laneRaw(lane: Lane, count: Counts): number {
  let s = 0;
  for (const t of TYPES) if (t.lane === lane) s += t.rate * count[t.id] * milestoneMult(count[t.id]);
  return s;
}

export function handNow(c: City): number {
  return c.handQueue.length ? c.handQueue[0] : 0;
}

export interface Flow { S: number; C: number; T: number; D: number; bottleneck: Lane }

export function lanes(c: City, count: Counts = c.count, hand = true): Flow {
  const S = laneRaw('S', count) * laneMult(c, 'S');
  let C = laneRaw('C', count) * laneMult(c, 'C');
  if (hand) C += handNow(c);
  const T = laneRaw('T', count) * laneMult(c, 'T');
  const D = Math.min(S, C, T);
  // tie order as in the reference (tuple min over German lane letters B < F < L): T, S, C
  let bottleneck: Lane = 'T';
  let m = T;
  if (S < m) { bottleneck = 'S'; m = S; }
  if (C < m) bottleneck = 'C';
  return { S, C, T, D, bottleneck };
}

export function price(c: City): number {
  let p = PRICE0;
  for (const u of UPGRADES) if (u.kind === 'price' && has(c, u.id)) p *= u.mult!;
  return p * (1 + KNOWLEDGE_PRICE * c.knowledge);
}

export function raining(c: City): boolean {
  return c.t < c.rainUntil;
}

export function income(c: City, count: Counts = c.count, hand = true): number {
  const f = lanes(c, count, hand);
  const surplus = f.S - f.D + (f.C - f.D) + (f.T - f.D);
  let inc = price(c) * (f.D + RESERVE * surplus);
  if (raining(c)) inc *= EV.rainMult;
  return inc;
}

/** Income without hand work: what the town earns by itself. */
export function baseIncome(c: City): number {
  return income(c, c.count, false);
}

export function handBucket(c: City): number {
  let l = BUCKET_L;
  for (const u of UPGRADES) if (u.kind === 'hand' && has(c, u.id)) l *= u.mult!;
  return l;
}

export function gainOf(c: City, id: TypeId, n = 1): number {
  const base = income(c);
  const cnt = { ...c.count };
  cnt[id] += n;
  return income(c, cnt) - base;
}

export interface Offer { id: TypeId; cost: number; gain: number; score: number }

/** The great channel: before the first arched channel exists, it is built in sections. */
export function channelProject(c: City): boolean {
  return c.count.channel === 0;
}

/** Remaining cost to finish the great channel. */
export function sectionCost(c: City): number {
  return typeCost(c, 'channel') / EV.greatChannelSections;
}

export function remainingChannelCost(c: City): number {
  return sectionCost(c) * (EV.greatChannelSections - c.sections);
}

/** Price to buy one more piece (the great channel: the rest of the project). */
export function nextCost(c: City, id: TypeId): number {
  if (id === 'channel' && channelProject(c)) return remainingChannelCost(c);
  return typeCost(c, id);
}

export function bestInLane(c: City, lane: Lane): Offer | null {
  const base = income(c);
  let best: Offer | null = null;
  for (const t of TYPES) {
    if (t.lane !== lane || !typeVisible(c, t)) continue;
    const cnt = { ...c.count };
    cnt[t.id] += 1;
    const gain = income(c, cnt) - base;
    // scoring uses the full piece price, as the reference does
    const cost = typeCost(c, t.id);
    const score = cost / Math.max(gain, 1e-12);
    if (!best || score < best.score) best = { id: t.id, cost: nextCost(c, t.id), gain, score };
  }
  return best;
}

export function upgradesInReach(c: City, minutes: number): Upgrade[] {
  const inc = Math.max(income(c), 1e-9);
  return UPGRADES.filter(
    (u) => upgradeVisible(c, u) && upgradeAllowed(c, u) && upgradeCost(c, u) <= minutes * 60 * inc,
  );
}

export function complete(c: City): boolean {
  return UPGRADES.every((u) => has(c, u.id)) && TYPES.every((t) => c.count[t.id] > 0);
}

export function cisternHours(c: City): number {
  let h = 1;
  for (const u of UPGRADES) if (u.kind === 'cistern' && has(c, u.id)) h = Math.max(h, u.hours!);
  return h;
}
