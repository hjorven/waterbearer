import {
  EV, GIFTS, MILESTONES, SAVE_MINUTES, TYPE, UPGRADE,
  type TypeId, type UpgradeId,
} from './config';
import {
  bestInLane, channelProject, has, income, lanes, nextCost, sectionCost, typeCost, typeVisible,
  upgradeAllowed, upgradeCost, upgradeVisible, upgradesInReach,
} from './economy';
import type { Sink } from './events';
import type { City } from './state';

function addPiece(c: City, id: TypeId, ev: Sink, gift = false) {
  const before = c.count[id];
  c.count[id] += 1;
  if (!gift) c.bought[id] += 1;
  const after = c.count[id];
  for (const m of MILESTONES) if (before < m && after >= m) ev.push({ type: 'milestone', id, n: m });
  if (c.firstBuilt[id] === undefined) {
    c.firstBuilt[id] = c.t;
    ev.push({ type: 'first', id });
    if (TYPE[id].tier >= 2) {
      c.inaug.push({ id: c.nextId++, type: id, since: c.t });
      ev.push({ type: 'inaugPending', id });
    }
    if (id === 'channel') ev.push({ type: 'firstWater' });
  }
  if (!gift) {
    const g = GIFTS[id];
    if (g && after === 10) {
      addPiece(c, g, ev, true);
      ev.push({ type: 'bought', id: g, n: 1, gift: true });
    }
  }
}

/** Buy one piece; returns false if not affordable. `spendable` limits foremen. */
export function buyOne(c: City, id: TypeId, ev: Sink, spendable = c.coins): boolean {
  if (!typeVisible(c, TYPE[id])) return false;
  const cost = nextCost(c, id);
  if (spendable < cost - 1e-9) return false;
  c.coins -= cost;
  if (id === 'channel' && channelProject(c)) {
    const n = EV.greatChannelSections - c.sections;
    c.sections = EV.greatChannelSections;
    ev.push({ type: 'section', n: c.sections });
    void n;
  }
  addPiece(c, id, ev);
  ev.push({ type: 'bought', id, n: 1 });
  return true;
}

/** One section of the great channel. */
export function buySection(c: City, ev: Sink): boolean {
  if (!channelProject(c) || !typeVisible(c, TYPE.channel)) return false;
  const cost = sectionCost(c);
  if (c.coins < cost - 1e-9) return false;
  c.coins -= cost;
  c.sections += 1;
  ev.push({ type: 'section', n: c.sections });
  if (c.sections >= EV.greatChannelSections) {
    addPiece(c, 'channel', ev);
    ev.push({ type: 'bought', id: 'channel', n: 1 });
  }
  return true;
}

export function buyN(c: City, id: TypeId, n: number, ev: Sink): number {
  let k = 0;
  while (k < n && buyOne(c, id, ev)) k++;
  return k;
}

export function maxAffordable(c: City, id: TypeId): number {
  if (id === 'channel' && channelProject(c)) return c.coins >= nextCost(c, id) ? 1 : 0;
  let n = 0;
  let s = 0;
  while (n < 1000) {
    s += typeCost(c, id, n);
    if (s > c.coins + 1e-9) break;
    n++;
  }
  return n;
}

export function buyUpgrade(c: City, id: UpgradeId, ev: Sink, by: 'player' | 'builder' = 'player'): boolean {
  const u = UPGRADE[id];
  if (has(c, id) || !upgradeAllowed(c, u)) return false;
  const cost = upgradeCost(c, u);
  if (c.coins < cost - 1e-9) return false;
  c.coins -= cost;
  c.upgrades.push(id);
  ev.push({ type: 'upgrade', id, by });
  return true;
}

/** "Saving for": cheapest visible upgrade costing at most 1 min of income. */
export function savingTarget(c: City): UpgradeId | null {
  const list = upgradesInReach(c, SAVE_MINUTES).filter((u) => !c.saveDismissed.includes(u.id));
  if (!list.length) return null;
  list.sort((a, b) => upgradeCost(c, a) - upgradeCost(c, b));
  return list[0].id;
}

export type BestBuy =
  | { kind: 'upgrade'; id: UpgradeId; cost: number; ready: boolean }
  | { kind: 'type'; id: TypeId; cost: number; gain: number; ready: boolean }
  | null;

export function bestBuy(c: City): BestBuy {
  const s = savingTarget(c);
  if (s) {
    const cost = upgradeCost(c, s);
    return { kind: 'upgrade', id: s, cost, ready: c.coins >= cost };
  }
  const lane = lanes(c).bottleneck;
  const b = bestInLane(c, lane);
  if (!b) return null;
  return { kind: 'type', id: b.id, cost: b.cost, gain: b.gain, ready: c.coins >= b.cost };
}

/** Press of the jug button. While saving and not yet affordable it buys nothing. */
export function pressBestBuy(c: City, ev: Sink): 'bought' | 'saving' | 'none' {
  const b = bestBuy(c);
  if (!b) return 'none';
  if (b.kind === 'upgrade') {
    if (!b.ready) return 'saving';
    return buyUpgrade(c, b.id, ev) ? 'bought' : 'none';
  }
  if (!b.ready) return 'none';
  return buyOne(c, b.id, ev) ? 'bought' : 'none';
}

/** Spending by the player lowers the open cistern amount. */
export function spentByPlayer(c: City, amount: number) {
  if (amount > 0) c.cistern = Math.max(0, c.cistern - amount);
}

export function visibleUpgrades(c: City) {
  return Object.values(UPGRADE).filter((u) => upgradeVisible(c, u) && upgradeAllowed(c, u));
}

export { income };
