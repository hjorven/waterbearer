import { BUILDER_UPGRADE_MINUTES, GREEDY_UPGRADE_MINUTES, SAVE_MINUTES, UPGRADE, type Lane } from './config';
import { buyOne, buyUpgrade, savingTarget } from './buy';
import { bestInLane, has, lanes, upgradeCost, upgradesInReach } from './economy';
import type { Sink } from './events';
import type { City } from './state';

/**
 * Buying rule of the reference player (01-gameplay.md 16.2), also used by the master builder.
 * `reserve` is money this buyer must not touch (cistern).
 */
export function referenceBuys(
  c: City, ev: Sink, saves: boolean, upgradeMin?: number, reserve = 0, by: 'player' | 'builder' = 'player',
): number {
  const um = upgradeMin ?? (saves ? SAVE_MINUTES : GREEDY_UPGRADE_MINUTES);
  let n = 0;
  for (let i = 0; i < 500; i++) {
    const open = upgradesInReach(c, um);
    if (open.length) {
      open.sort((a, b) => upgradeCost(c, a) - upgradeCost(c, b));
      const u = open[0];
      if (c.coins - reserve >= upgradeCost(c, u)) {
        buyUpgrade(c, u.id, ev, by);
        n++;
        continue;
      }
      if (saves) return n;
    }
    const lane = lanes(c).bottleneck;
    const best = bestInLane(c, lane);
    if (!best) return n;
    if (c.coins - reserve >= best.cost && buyOne(c, best.id, ev)) {
      n++;
      continue;
    }
    return n;
  }
  return n;
}

export interface ForemanOptions {
  enabled: Record<Lane, boolean>;
  builder: boolean;
  builderSaves: boolean;
  /** Saving rule and cistern rule (10.1). Off only for the old reference. */
  reserveRule?: boolean;
}

export const DEFAULT_FOREMEN: ForemanOptions = {
  enabled: { S: true, C: true, T: true },
  builder: true,
  builderSaves: true,
};

function foremanLanes(c: City, o: ForemanOptions): Set<Lane> {
  const s = new Set<Lane>();
  if (has(c, 'foremanS') && o.enabled.S) s.add('S');
  if (has(c, 'foremanC') && o.enabled.C) s.add('C');
  if (has(c, 'foremanT') && o.enabled.T) s.add('T');
  return s;
}

/**
 * Foremen and master builder, run every second while the game is visible.
 * They never spend the "Saving for" target or the open cistern amount (10.1).
 */
export function runForemen(c: City, ev: Sink, o: ForemanOptions = DEFAULT_FOREMEN): number {
  if (c.complete) return 0;
  if (has(c, 'masterBuilder') && o.builder) {
    return referenceBuys(c, ev, o.builderSaves, BUILDER_UPGRADE_MINUTES, o.reserveRule === false ? 0 : c.cistern, 'builder');
  }
  const auto = foremanLanes(c, o);
  if (!auto.size) return 0;
  let n = 0;
  for (let i = 0; i < 500; i++) {
    const lane = lanes(c).bottleneck;
    if (!auto.has(lane)) return n;
    const best = bestInLane(c, lane);
    if (!best) return n;
    let reserve = 0;
    if (o.reserveRule !== false) {
      const s = savingTarget(c);
      reserve = Math.max(s ? upgradeCost(c, UPGRADE[s]) : 0, c.cistern);
    }
    if (c.coins - best.cost < reserve) return n;
    if (!buyOne(c, best.id, ev)) return n;
    ev.push({ type: 'foremanBought', id: best.id, n: 1 });
    n++;
  }
  return n;
}
