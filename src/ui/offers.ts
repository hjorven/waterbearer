// What can be bought, in the fixed lane order Source, Channel, Town, Workshop (plan v2 e.1, e.6, e.8).
// Read-only over the core; the strip, the ledger, the sites and the jug all show this one list.
import { TYPES, UPGRADES, type Lane, type TypeId, type UpgradeId } from '../core/config';
import {
  bestInLane, channelProject, gainOf, income, lanes, nextCost, remainingChannelCost, sectionCost,
  typeThreshold, typeVisible, upgradeAllowed, upgradeCost, upgradeVisible,
} from '../core/economy';
import { bestBuy, savingTarget } from '../core/buy';
import type { Game } from '../core/state';

export type OfferLane = Lane | 'W';
export const LANE_ORDER: OfferLane[] = ['S', 'C', 'T', 'W'];

export interface Offer {
  key: string; // 'type:well' | 'up:bucket'
  kind: 'type' | 'upgrade';
  id: TypeId | UpgradeId;
  lane: OfferLane;
  cost: number;
  gain: number; // +coins/s of the next piece (types)
  owned: number;
  preview: boolean;
  /** Great channel before the first arch: one section per tap. */
  section: number | null;
  ok: boolean; // affordable now
  wait: number; // seconds until affordable (Infinity if no income)
  saving: boolean;
  /** The next plate that is not there yet (town 1 before the first carrier, review 06 H6): lifetime
   *  coins at which it appears. Shown dashed, never bought. */
  unlockAt?: number;
}

const EARLY_UPS: UpgradeId[] = ['bucket', 'yoke'];

/** Town 1 before the first carrier: plates appear once the lifetime coins reach the price (plan v2 b.1, b.2). */
function early(g: Game): boolean {
  return g.meta.towns === 0 && g.city.nr === 1 && g.city.count.carrier === 0;
}

export function offers(g: Game): Offer[] {
  const c = g.city;
  const inc = income(c);
  const seen = g.meta.hints;
  const wait = (cost: number) => (c.coins >= cost ? 0 : inc > 0 ? Math.ceil((cost - c.coins) / inc) : Infinity);
  const out: Offer[] = [];
  const isEarly = early(g);
  const previews = !isEarly;
  const saving = savingTarget(c);
  for (const lane of ['S', 'C', 'T'] as Lane[]) {
    for (const ty of TYPES.filter((x) => x.lane === lane)) {
      const vis = typeVisible(c, ty);
      if (!vis) {
        if (previews && c.life >= 0.25 * typeThreshold(c, ty)) {
          out.push(mk('type', ty.id, lane, nextCost(c, ty.id), 0, c.count[ty.id], true, null));
        }
        break;
      }
      if (isEarly) {
        const k = `seen.${ty.id}`;
        if (!seen[k]) {
          if (c.life < Math.max(typeThreshold(c, ty), ty.cost * c.factor) - 1e-9) continue;
          seen[k] = 1;
        }
      }
      const proj = ty.id === 'channel' && channelProject(c);
      const cost = proj ? sectionCost(c) : nextCost(c, ty.id);
      out.push(mk('type', ty.id, lane, cost, gainOf(c, ty.id), c.count[ty.id], false, proj ? c.sections : null));
    }
  }
  const ups = UPGRADES.filter((u) => upgradeVisible(c, u) && upgradeAllowed(c, u)).sort((a, b) => upgradeCost(c, a) - upgradeCost(c, b));
  for (const u of ups) {
    const cost = upgradeCost(c, u);
    if (isEarly && EARLY_UPS.includes(u.id)) {
      const k = `seen.${u.id}`;
      if (!seen[k]) {
        if (c.life < cost - 1e-9) continue;
        seen[k] = 1;
      }
    }
    out.push(mk('upgrade', u.id, 'W', cost, 0, 0, false, null));
  }
  return out;

  function mk(kind: 'type' | 'upgrade', id: TypeId | UpgradeId, lane: OfferLane, cost: number, gain: number, owned: number, preview: boolean, section: number | null): Offer {
    return {
      key: `${kind === 'type' ? 'type' : 'up'}:${id}`, kind, id, lane, cost, gain, owned, preview, section,
      ok: !preview && c.coins >= cost - 1e-9, wait: preview ? Infinity : wait(cost), saving: kind === 'upgrade' && saving === id,
    };
  }
}

/**
 * The next plate that will appear in the early game (town 1 before the first carrier), so the strip is
 * never empty between purchases (review 06 H6). Read-only: it does not mark anything as seen.
 */
export function upcoming(g: Game): Offer | null {
  if (!early(g)) return null;
  const c = g.city;
  const seen = g.meta.hints;
  let best: { kind: 'type' | 'upgrade'; id: TypeId | UpgradeId; lane: OfferLane; cost: number; at: number } | null = null;
  for (const lane of ['S', 'C', 'T'] as Lane[]) {
    for (const ty of TYPES.filter((x) => x.lane === lane)) {
      if (seen[`seen.${ty.id}`]) continue;
      const at = Math.max(typeThreshold(c, ty), ty.cost * c.factor);
      if (c.life >= at - 1e-9) continue;
      if (!best || at < best.at) best = { kind: 'type', id: ty.id, lane, cost: nextCost(c, ty.id), at };
      break; // only the first hidden type of a lane can come next
    }
  }
  for (const u of UPGRADES.filter((x) => EARLY_UPS.includes(x.id))) {
    if (c.upgrades.includes(u.id) || seen[`seen.${u.id}`] || !upgradeAllowed(c, u)) continue;
    const cost = upgradeCost(c, u);
    if (c.life >= cost - 1e-9) continue;
    if (!best || cost < best.at) best = { kind: 'upgrade', id: u.id, lane: 'W', cost, at: cost };
  }
  if (!best) return null;
  return {
    key: `${best.kind === 'type' ? 'type' : 'up'}:${best.id}`, kind: best.kind, id: best.id, lane: best.lane, cost: best.cost,
    gain: 0, owned: best.kind === 'type' ? c.count[best.id as TypeId] : 0, preview: true, section: null, ok: false, wait: Infinity,
    saving: false, unlockAt: Math.ceil(best.at),
  };
}

/** The plate with the manicule: best piece in the bottleneck lane (never re-sorted). */
export function bestKey(g: Game): string | null {
  const b = bestInLane(g.city, lanes(g.city).bottleneck);
  return b ? `type:${b.id}` : null;
}

export interface JugState {
  kind: 'none' | 'buy' | 'saving' | 'ready';
  id: TypeId | UpgradeId | null;
  upgrade: boolean;
  cost: number;
  fill: number; // 0..1 water in the jug
  wait: number;
  /** The jug finishes the great channel at once ("Great channel · rest"). */
  rest: boolean;
}

export function jugState(g: Game): JugState {
  const c = g.city;
  const b = bestBuy(c);
  if (!b) return { kind: 'none', id: null, upgrade: false, cost: 0, fill: 0, wait: 0, rest: false };
  const inc = income(c);
  const rest = b.kind === 'type' && b.id === 'channel' && channelProject(c);
  const cost = rest ? remainingChannelCost(c) : b.cost;
  const wait = c.coins >= cost ? 0 : inc > 0 ? Math.ceil((cost - c.coins) / inc) : Infinity;
  const fill = Math.max(0, Math.min(1, c.coins / Math.max(cost, 1e-9)));
  if (b.kind === 'upgrade') return { kind: b.ready ? 'ready' : 'saving', id: b.id, upgrade: true, cost, fill, wait, rest: false };
  return { kind: b.ready ? 'ready' : 'buy', id: b.id, upgrade: false, cost, fill, wait, rest };
}

export function laneOfOffer(o: Offer): OfferLane {
  return o.lane;
}
