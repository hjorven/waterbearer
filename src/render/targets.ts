// World positions of things the UI can point at: houses, jugs, buildings of a type, upgrade signs, lanes.
import type { Lane, TypeId, UpgradeId } from '../core/config';
import { objBase, objDetail, objScale } from './sprites/index';
import type { Scale } from './paint';
import { TYPE_KIND, type Kind, type Obj, type World } from './world';

/** Visible house object for a house index of the economy (0..count.house-1). */
export function houseObj(w: World, index: number): Obj | null {
  const nv = w.houses.length;
  if (!nv) return null;
  const slot = Math.min(nv - 1, Math.floor((index * nv) / Math.max(1, w.houseCount)));
  return w.objs[w.houses[slot]] ?? null;
}

/** Economy house index for a visible house object. */
export function houseIndex(w: World, o: Obj): number {
  const slot = o.id % 10000;
  const nv = w.houses.length;
  return Math.min(Math.max(0, w.houseCount - 1), Math.floor((slot * Math.max(1, w.houseCount)) / Math.max(1, nv)));
}

/** Jug rectangle at a house door (world art px): x, y, w, h. Mirrors houseBody(). */
export function jugRect(o: Obj, sc: Scale): [number, number, number, number] {
  const s = objScale(o, sc);
  let [X, Y] = objBase(o, sc);
  if (o.p & 1) Y -= Math.round(2.2 * s * sc.E);
  const wpx = o.w * s;
  const x0 = Math.round(X - wpx / 2);
  const dw = Math.max(1, Math.round(wpx * 0.16));
  const dx = Math.round(x0 + wpx * (0.22 + 0.1 * o.v));
  const jw = Math.max(3, Math.round(wpx * 0.08));
  const jh = Math.max(3, Math.round(jw * 1.3));
  const jx = dx + dw + Math.max(1, Math.round(wpx * 0.04));
  void objDetail;
  return [jx, Y - jh, jw, jh];
}

/** Bounding box of an object (world art px), roughly. */
export function objBox(o: Obj, sc: Scale): [number, number, number, number] {
  const s = objScale(o, sc);
  const [X, Y] = objBase(o, sc);
  const w = Math.max(2, o.w * s);
  const h = Math.max(2, o.h * s * (o.k === 'house' ? 1.45 : 1.2));
  return [X - w / 2, Y - h, w, h];
}

export function firstOf(w: World, k: Kind): Obj | null {
  let best: Obj | null = null;
  for (const o of w.objs) if (o.k === k && (!best || o.id < best.id)) best = o;
  return best;
}

export function lastOf(w: World, k: Kind): Obj | null {
  let best: Obj | null = null;
  for (const o of w.objs) if (o.k === k && (!best || o.id > best.id)) best = o;
  return best;
}

function lineMid(w: World, k: 'channel' | 'pipe' | 'aqueduct'): number | null {
  const l = w.lines.find((x) => x.k === k);
  return l ? (l.x0 + l.x1) / 2 : null;
}

export function typeX(w: World, id: TypeId): number | null {
  const k = TYPE_KIND[id];
  if (k) {
    const o = lastOf(w, k);
    return o ? o.x : null;
  }
  if (id === 'carrier') return (w.wellX + w.plazaX) / 2;
  if (id === 'cart') return -40;
  return lineMid(w, id as 'channel' | 'pipe' | 'aqueduct');
}

const SIGN: Partial<Record<UpgradeId, Kind>> = {
  sandFilter: 'filter', gravelFilter: 'filter', cistern1: 'cistern', cistern2: 'cistern', cistern3: 'cistern',
  foremanS: 'foreman', foremanC: 'foreman', foremanT: 'foreman', masterBuilder: 'builder', repairCrew: 'crew',
  clayPipes: 'pipestack', waterRights: 'stone', townPlan: 'planboard', sewers: 'treatment', treatment: 'treatment',
  guildSeal: 'spring', bookOfSprings: 'spring',
};

export function upgradeX(w: World, id: UpgradeId): number {
  const k = SIGN[id];
  if (k) {
    const list = w.objs.filter((o) => o.k === k);
    if (id === 'foremanC') return list.find((o) => o.p === 1)?.x ?? w.wellX;
    if (id === 'foremanT') return list.find((o) => o.p === 2)?.x ?? w.plazaX;
    if (list.length) return list[0].x;
  }
  if (id === 'limeMortar') return lineMid(w, 'channel') ?? w.wellX;
  if (id === 'pavedPaths') return (w.wellX + w.plazaX) / 2;
  return w.wellX;
}

export function laneX(w: World, lane: Lane): number {
  if (lane === 'S') {
    const src = w.objs.filter((o) => ['well', 'wheel', 'spring', 'pump', 'dam'].includes(o.k));
    const o = src.sort((a, b) => b.id - a.id)[0];
    return o ? o.x : w.wellX;
  }
  if (lane === 'C') return lineMid(w, 'aqueduct') ?? lineMid(w, 'pipe') ?? lineMid(w, 'channel') ?? (w.wellX + w.plazaX) / 2;
  const t = w.objs.filter((o) => ['house', 'alley', 'market', 'bath', 'newtown'].includes(o.k));
  return t.length ? t.reduce((s, o) => s + o.x, 0) / t.length : w.plazaX;
}

/** Right end of the town (world m): the furthest house, alley, market or bath. */
export function townRight(w: World): number {
  let r = w.plazaX + 10;
  for (const o of w.objs) if (o.k === 'house' || o.k === 'alley' || o.k === 'market' || o.k === 'bath') r = Math.max(r, o.x + o.w / 2 + 4);
  return r;
}

/** Span of the old village in phase 1 (world m): the master left of the well up to the next house plot. */
export function villageSpan(w: World, all = false): [number, number] {
  let r = 20;
  let l = w.wellX;
  for (const o of w.objs) {
    // all: the empty houses of the old village count too (wide plates show the whole village, review 3b)
    if (o.k === 'house' && (all ? o.row <= 4 : o.row === 0 && !(o.p & 2))) r = Math.max(r, o.x + o.w / 2);
    if (o.k === 'well') l = Math.min(l, o.x);
  }
  return [l - 6, r + 9];
}

/** Default camera centre (world m) for a phase. With the half width of the framed view (m), the frame
 *  shows where the water comes from and, always, the town it reaches (review H8): if both do not fit,
 *  the town wins and the view ends a little right of its last house. */
export function phaseFront(w: World, phase: number, half = 0, wide = false): number {
  const ch = w.lines.find((l) => l.k === 'channel');
  const fit = (left: number, right: number, def: number) => {
    if (half <= 0) return def;
    const pad = half * 0.06;
    if (right - left + 2 * pad <= 2 * half) return (left + right) / 2;
    return right + pad - half;
  };
  switch (phase) {
    case 1: {
      const [a, b] = villageSpan(w, wide);
      // review 2 H3: if the village is wider than the view, the crank well (the first goal of every
      // town) stays in the frame and the houses run off to the right
      return half > 0 ? (half * 2 >= b - a ? (a + b) / 2 : Math.max(a, w.wellX - 7) + half) : 5;
    }
    case 2: return fit(w.wellX - 30, Math.min(townRight(w), 90), -6);
    case 3: return fit(ch ? ch.x0 - 10 : -110, Math.min(townRight(w), 260), ch ? (ch.x0 + 140) / 2 : -110);
    case 4: return fit(-620, Math.min(townRight(w), 420), -150);
    default: {
      const aq = w.lines.find((l) => l.k === 'aqueduct');
      return fit(aq ? aq.x0 - 20 : -1500, Math.min(Math.max(townRight(w), 800), 1400), aq ? (aq.x0 - 400 + 1700) / 2 : -100);
    }
  }
}
