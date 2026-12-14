import { EV } from './config';
import { handBucket, talents } from './economy';
import type { Sink } from './events';
import { bonus } from './tick';
import type { City } from './state';

/** Litres factor of a cranked bucket from where the ring was released (5.1, design 4.8). */
export function crankFactor(fill: number, largeSweetSpot = false): { factor: number; perfect: boolean } {
  const lo = largeSweetSpot ? 0.75 : 0.88;
  if (fill >= 1) return { factor: 1, perfect: false };
  if (fill >= lo) return { factor: 1.25, perfect: true };
  return { factor: 0.5, perfect: false };
}

export type CarryTarget =
  | { kind: 'house' }
  | { kind: 'thirst'; id: number }
  | { kind: 'inaug'; id: number };

const SPREAD = 4; // seconds over which a delivered bucket flows into the channel lane

/** A bucket arrives at a house: its litres flow through the channel lane for 4 s. */
export function deliver(c: City, factor: number, perfect: boolean, target: CarryTarget, ev: Sink): number {
  const litres = handBucket(c) * factor;
  for (let i = 0; i < SPREAD; i++) {
    c.handQueue[i] = (c.handQueue[i] ?? 0) + litres / SPREAD;
  }
  c.stats.buckets++;
  if (perfect) c.stats.perfect++;
  ev.push({ type: 'bucket', litres, perfect });
  let reward = 0;
  if (target.kind === 'thirst' && c.thirst && c.thirst.id === target.id) {
    c.thirst = null;
    reward = bonus(c, EV.thirstReward);
    c.stats.thirsty++;
    ev.push({ type: 'bonus', coins: reward, reason: 'thirst' });
  }
  if (target.kind === 'inaug') {
    const i = c.inaug.find((x) => x.id === target.id);
    if (i) {
      c.inaug = c.inaug.filter((x) => x !== i);
      reward = bonus(c, EV.inaugurationReward);
      ev.push({ type: 'inaugurated', id: i.type, byHand: true });
      ev.push({ type: 'bonus', coins: reward, reason: 'inaug' });
    }
  }
  if (!c.opened) {
    c.opened = true;
    if (talents(c).has('carriers5')) c.count.carrier += 5;
    ev.push({ type: 'opened' });
  }
  return reward;
}

/** Event chips: one tap handles the event directly (design 4.5.7). */
export function fixLeak(c: City, id: number, ev: Sink): boolean {
  const n = c.leaks.length;
  c.leaks = c.leaks.filter((l) => l.id !== id);
  if (c.leaks.length < n) {
    c.stats.leaksFixed++;
    ev.push({ type: 'leakFixed', auto: false });
    return true;
  }
  return false;
}

export function catchCloud(c: City, ev: Sink): boolean {
  if (!c.cloud) return false;
  c.cloud = null;
  c.rainUntil = c.t + EV.rainSeconds;
  c.stats.clouds++;
  ev.push({ type: 'rain' });
  return true;
}
