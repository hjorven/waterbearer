// Panorama layout from the town state (design 3.5). Deterministic from city.seed: a reload looks identical.
// Positions in metres. Everything here is plain data so it can be posted to the tile worker.
import type { LandId, TypeId, UpgradeId } from '../core/config';
import { hash01 } from '../core/rng';
import { LANDS } from '../core/config';
import type { City } from '../core/state';
import { LAND_SHAPE, DAM_X, elev } from './terrain';

export type Kind =
  | 'well' | 'wheel' | 'spring' | 'pump' | 'dam'
  | 'house' | 'alley' | 'market' | 'bath' | 'newtown'
  | 'plaza' | 'castellum' | 'tower' | 'tree' | 'palm' | 'bridge' | 'stairs'
  | 'filter' | 'cistern' | 'foreman' | 'builder' | 'crew' | 'pipestack' | 'banner' | 'stone'
  | 'book' | 'planboard' | 'treatment' | 'scaffold' | 'square' | 'source' | 'ruin';

export interface Obj {
  id: number;
  k: Kind;
  x: number; // centre, metres
  e: number; // base elevation, metres
  w: number; // width, metres
  h: number; // height, metres
  row: number; // depth row: higher = further back (drawn first)
  v: number; // variant 0..1
  p: number; // kind parameter
}

export interface Line {
  k: 'channel' | 'aqueduct' | 'pipe';
  x0: number;
  x1: number;
  e0: number;
  e1: number;
  storeys: number;
  built: number; // 0..1 (great channel under construction)
  size: number; // trough size factor
  n: number; // parallel pipes (pipe)
  qanat: boolean;
}

export const UP_BITS: UpgradeId[] = [
  'bucket', 'yoke', 'foremanC', 'sandFilter', 'cistern1', 'windlass', 'pavedPaths', 'foremanS', 'foremanT',
  'repairCrew', 'cistern2', 'gravelFilter', 'guildSeal', 'limeMortar', 'townPlan', 'bookOfSprings', 'clayPipes',
  'masterBuilder', 'cistern3', 'waterRights', 'sewers', 'treatment',
];

export interface World {
  land: LandId;
  /** League of Towns (city.nr > 6): the earlier landscapes, nearest first, drawn joined to the left. */
  league: LandId[];
  seed: number;
  phase: number;
  up: number; // upgrade bitmask (UP_BITS)
  objs: Obj[];
  lines: Line[];
  ext: [number, number]; // panorama extent in metres
  plazaX: number;
  wellX: number;
  castX: number;
  fountains: { x: number; e: number; size: number }[];
  houses: number[]; // indices into objs of kind 'house' (visible slots)
  houseCount: number; // real number of houses (city.count.house)
  firstWater: boolean; // channel exists
  sig: string; // global signature (things that touch every tile)
  /** Height factor of the town hill behind the front row (low while the village is small). */
  back?: number;
  /** plan v2 a.1: water level of the river and the brook, quantised (RIVER_STEPS), 1 = full. */
  river: number;
}

/** River level steps: tiles are re-rastered only when the quantised level changes. */
export const RIVER_STEPS = 8;
export function riverStep(level: number | undefined): number {
  const l = level === undefined ? 1 : Math.max(0, Math.min(1, level));
  return Math.round(l * RIVER_STEPS) / RIVER_STEPS;
}

export function hasUp(w: { up: number }, u: UpgradeId): boolean {
  return (w.up & (1 << UP_BITS.indexOf(u))) !== 0;
}

/** Logarithmic densify: n pieces -> visible pieces. Linear up to lin, then log up to cap. */
export function visN(n: number, lin: number, cap: number, nMax = 400): number {
  if (n <= lin) return n;
  return Math.min(cap, Math.round(lin + ((cap - lin) * Math.log(n / lin)) / Math.log(nMax / lin)));
}

const KIND_BASE: Record<string, number> = {
  well: 1, wheel: 2, spring: 3, pump: 4, dam: 5, house: 6, alley: 7, market: 8, bath: 9, newtown: 10,
  plaza: 11, castellum: 12, tower: 13, tree: 14, palm: 15, bridge: 16, stairs: 17, filter: 18, cistern: 19,
  foreman: 20, builder: 21, crew: 22, pipestack: 23, banner: 24, stone: 25, book: 26, planboard: 27,
  treatment: 28, scaffold: 29, square: 30, source: 31, ruin: 32,
};

// --- slot positions (shared by layout() and nextSites(): a build site is the slot the next piece takes) ---
export const WELL_X = -4;
export const PLAZA_X = 38;
export function wellSlot(i: number): { x: number; de: number; row: number } {
  return { x: WELL_X - 5.5 * i - (i % 2) * 1.5, de: (i % 2) * 1.2, row: i % 2 ? 2 : 0 };
}
export const wheelSlot = (i: number) => -48 - 27 * i;
export const springSlot = (chStart: number, i: number) => chStart - 3 - 42 * i;
export const pumpSlot = (i: number) => -600 - 75 * i;
export const castXOf = (land: LandId) => (land === 'cliff' ? 66 : 48);
export const marketSlot = (j: number, regular: boolean, H: (n: number) => number) => 128 + 64 * j + (regular ? 0 : (H(500 + j) - 0.5) * 16);
export const bathSlot = (j: number) => 250 + 110 * j;
export const newSlot = (j: number) => 1000 + 220 * j;
export function alleySlot(j: number, blocked: (x: number, row: number, w: number) => boolean): { x: number; row: number } {
  const row = 5 + (j % 3);
  let x = 46 + 27 * j + (j % 3) * 9;
  for (let t = 0; t < 6 && blocked(x, row, 26); t++) x += 8;
  return { x, row };
}
export const CAPS = { well: [6, 14], wheel: [4, 9], spring: [3, 7], pump: [2, 5], market: [6, 20], bath: [4, 10], newtown: [3, 8], alley: [10, 50], house: [30, 220] } as const;

export const ROW_RISE = 3.2; // metres of rise per depth row (review 3: the town climbs its hill, roofs over roofs)

export function layout(c: City, phase: number): World {
  const land = c.land;
  const seed = c.seed;
  const L = LAND_SHAPE[land];
  let up = 0;
  UP_BITS.forEach((u, i) => { if (c.upgrades.includes(u)) up |= 1 << i; });
  const has = (u: UpgradeId) => c.upgrades.includes(u);
  const objs: Obj[] = [];
  const H = (n: number) => hash01(n, seed);
  const add = (k: Kind, i: number, x: number, e: number, w: number, h: number, row: number, p = 0) => {
    const o: Obj = { id: KIND_BASE[k] * 10000 + i, k, x, e, w, h, row, v: H(KIND_BASE[k] * 1000 + i), p };
    objs.push(o);
    return o;
  };
  const ground = (x: number) => elev(land, x);
  const cnt = c.count;

  // --- source lane ---
  const wellX = WELL_X;
  const nWell = visN(cnt.well, 6, 14);
  for (let i = 0; i < nWell; i++) {
    const s = wellSlot(i);
    add('well', i, s.x, ground(s.x) + s.de, 3.2, 4.2, s.row, has('windlass') && i === 0 ? 1 : 0);
  }
  const nWheel = visN(cnt.wheel, 4, 9);
  for (let i = 0; i < nWheel; i++) add('wheel', i, wheelSlot(i), 0, 7, 7, -1);
  const nSpring = visN(cnt.spring, 3, 7);
  for (let i = 0; i < nSpring; i++) {
    const x = springSlot(L.chStart, i);
    add('spring', i, x, ground(x), 9, 7, 1, (has('guildSeal') && i === 0 ? 1 : 0) | (has('bookOfSprings') && i === 0 ? 2 : 0));
  }
  // plan v2 a.1: the spring still runs in the hills before any spring house is built (the glint of the
  // opening shot), and the old broken arches stand below it until the great channel is finished
  if (!nSpring) { const x = springSlot(L.chStart, 0); add('source', 0, x, ground(x), 6, 3, 1); }
  if (cnt.channel === 0 && land !== 'oasis') {
    const x = L.chStart + 34;
    add('ruin', 0, x, ground(x), 40, 9, 2);
  }
  const nPump = visN(cnt.pump, 2, 5);
  for (let i = 0; i < nPump; i++) {
    const x = pumpSlot(i);
    add('pump', i, x, ground(x), 20, 16, 0);
  }
  const nDam = Math.min(3, cnt.dam > 0 ? 1 + (cnt.dam >= 10 ? 1 : 0) + (cnt.dam >= 50 ? 1 : 0) : 0);
  for (let i = 0; i < nDam; i++) {
    const x = DAM_X[i];
    add('dam', i, x, ground(x), 150, ground(x - 160) - ground(x) + 10, 2);
  }

  // --- the arched channel and the great channel project ---
  const castX = castXOf(land);
  const lines: Line[] = [];
  const chBuilt = cnt.channel > 0 ? 1 : c.sections / 10;
  const plazaX = PLAZA_X;
  if (chBuilt > 0) {
    const x0 = L.chStart;
    const e1 = ground(castX) + 5;
    const e0 = Math.max(ground(x0) + 3, e1 + 4);
    lines.push({
      k: 'channel', x0, x1: castX, e0, e1, storeys: cnt.channel >= 10 ? 2 : 1, built: chBuilt,
      size: 1 + Math.min(1, Math.log10(1 + cnt.channel) / 2), n: 1, qanat: land === 'oasis',
    });
    add('castellum', 0, castX, ground(castX), 7, 9, 3);
    if (chBuilt < 1) add('scaffold', 0, x0 + (castX - x0) * chBuilt, 0, 6, 0, 1);
  }
  if (cnt.pipe > 0) {
    const x0 = -600;
    const x1 = land === 'cliff' ? 270 : 310;
    lines.push({
      k: 'pipe', x0, x1, e0: ground(x0), e1: ground(x1), storeys: 0, built: 1, size: 1,
      n: 1 + (cnt.pipe >= 10 ? 1 : 0) + (cnt.pipe >= 50 ? 1 : 0), qanat: false,
    });
    add('tower', 0, x1, ground(x1), 7, 20, 1, 1);
    if (cnt.pipe >= 25) add('tower', 1, x1 + 220, ground(x1 + 220), 7, 20, 1, 1);
  }
  if (cnt.aqueduct > 0) {
    const x0 = DAM_X[0] + 170;
    const x1 = 760;
    const e1 = ground(x1) + 10;
    let e0 = ground(x0) * 0.75;
    for (let x = x0; x < x1; x += 40) {
      const t = (x - x0) / (x1 - x0);
      if (t > 0.98) break;
      const need = (ground(x) + 8 - e1 * t) / (1 - t);
      if (need > e0) e0 = need;
    }
    lines.push({ k: 'aqueduct', x0, x1, e0, e1, storeys: 3, built: 1, size: 1 + Math.min(1, Math.log10(1 + cnt.aqueduct) / 2), n: 2, qanat: false });
    add('castellum', 1, x1, ground(x1), 12, 14, 3);
  }

  // --- town ---
  add('plaza', 0, plazaX, ground(plazaX), 14, 1, 0);
  const fountains: World['fountains'] = [{ x: plazaX, e: ground(plazaX), size: 1 }];
  const regular = has('townPlan');
  // reserved plots: markets (row 2), baths (row 5), newtown on the plateau
  const marketX = (j: number) => marketSlot(j, regular, H);
  const bathX = bathSlot;
  const newX = newSlot;
  const nMarket = visN(cnt.market, 6, 20);
  const nBath = visN(cnt.bath, 4, 10);
  const nNew = visN(cnt.newtown, 3, 8);
  const nAlley = visN(cnt.alley, 10, 50);
  const nHouse = visN(cnt.house, 30, 220);
  const blocked = townBlocked(land, regular, H);
  const slots = houseSlots(regular, H, blocked);
  const houses: number[] = [];
  for (let i = 0; i < nHouse && i < slots.length; i++) {
    const sl = slots[i];
    const o = add('house', i, sl.x, ground(sl.x) + sl.row * ROW_RISE, 5.2 + H(i * 3) * 1.6, 4 + H(i * 3 + 1) * 2.2, sl.row);
    if (land === 'lagoon' && sl.x < 600) o.p = 1; // on stilts
    houses.push(objs.length - 1);
  }
  // review 3: the village of the opening is not just three houses: the houses the families left stand
  // empty between them (closed shutters, boarded doors) until the town fills them again
  // (in the five rows of the hill, so the old village climbs its slope)
  // (review 3b: a village of about twenty houses, so the opening and phase 2 show a place, not a hamlet)
  let nEmpty = phase <= 2 ? Math.max(0, 20 - nHouse) : 0;
  for (let i = nHouse; i < Math.min(slots.length, 40) && nEmpty > 0; i++) {
    const sl = slots[i];
    if (sl.row > 4) continue;
    nEmpty--;
    const o = add('house', 5000 + i, sl.x, ground(sl.x) + sl.row * ROW_RISE, 5.2 + H(i * 3) * 1.6, 4 + H(i * 3 + 1) * 2.2, sl.row);
    o.p = 2 | (land === 'lagoon' && sl.x < 600 ? 1 : 0);
  }
  for (let j = 0; j < nAlley; j++) {
    const { x, row } = alleySlot(j, blocked);
    add('alley', j, x, ground(x) + row * ROW_RISE, 24, 5.5, row);
    fountains.push({ x: x + 13, e: ground(x) + row * ROW_RISE, size: 0.5 });
  }
  for (let j = 0; j < 20; j++) {
    const x = marketX(j);
    if (j < nMarket) {
      add('market', j, x, ground(x) + 2 * ROW_RISE, 30, 7, 2);
      fountains.push({ x, e: ground(x) + 2 * ROW_RISE, size: 0.8 });
    } else if (j < nMarket + 2 && phase >= 2) add('square', j, x, ground(x) + 2 * ROW_RISE, 22, 1, 2);
  }
  for (let j = 0; j < nBath; j++) add('bath', j, bathX(j), ground(bathX(j)) + 5 * ROW_RISE, 22, 13, 5);
  for (let j = 0; j < nNew; j++) add('newtown', j, newX(j), ground(newX(j)) + 2 * ROW_RISE, 200, 12, 2, j);

  // --- upgrade signs (3.6) ---
  if (has('sandFilter') || has('gravelFilter')) add('filter', 0, -24, ground(-24), 6, 2, 2, (has('sandFilter') ? 1 : 0) | (has('gravelFilter') ? 2 : 0));
  const nCis = has('cistern3') ? 3 : has('cistern2') ? 2 : has('cistern1') ? 1 : 0;
  for (let i = 0; i < nCis; i++) add('cistern', i, -78 - 13 * i, ground(-78 - 13 * i), 9, 5, 3);
  if (has('foremanS')) add('foreman', 0, -9, ground(-9), 1, 1.8, 0, 0);
  if (has('foremanC')) add('foreman', 1, -32, ground(-32), 1, 1.8, 0, 1);
  if (has('foremanT')) add('foreman', 2, plazaX + 9, ground(plazaX + 9), 1, 1.8, 0, 2);
  if (has('masterBuilder')) add('builder', 0, plazaX - 4, ground(plazaX - 4), 2, 1.8, 0);
  if (has('repairCrew')) {
    const ch = lines.find((l) => l.k === 'channel');
    const x = ch ? ch.x0 + (ch.x1 - ch.x0) * 0.42 : -16;
    add('crew', 0, x, ground(x), 6, 6, 1);
  }
  if (has('clayPipes')) add('pipestack', 0, plazaX + 15, ground(plazaX + 15), 4, 1.6, 0);
  if (has('waterRights')) for (let i = 0; i < 4; i++) add('stone', i, -60 + 34 * i, 0, 0.8, 1.2, -1);
  if (!nSpring && has('guildSeal')) add('banner', 0, wellX - 2, ground(wellX), 1, 5, 1);
  if (has('townPlan')) add('planboard', 0, plazaX + 4, ground(plazaX + 4), 2, 2, 1);
  if (has('sewers') || has('treatment')) add('treatment', 0, 170, 0, 34, 2, -2, has('treatment') ? 1 : 0);

  // --- League of Towns (3.10, 11.5): the earlier towns stand joined to the left on the horizon,
  // a league banner at the edge of the town marks the join ---
  const league: LandId[] = [];
  if (c.nr > 6) {
    for (let j = 1; j <= 5; j++) league.push(LANDS[(((c.nr - 1 - j) % 6) + 6) % 6]);
    add('banner', 1, 1.5, ground(1.5), 1.2, 7, 1, 1);
  }

  // --- landscape features (3.10) ---
  if (land === 'river') add('bridge', 0, -130, 0, 64, 9, 1);
  if (land === 'hill') { add('stairs', 0, 60, 0, 8, 16, 0); add('stairs', 1, 300, 16, 8, 18, 0); add('stairs', 2, 1200, 34, 8, 20, 0); }
  if (land === 'cliff') { add('tower', 2, 74, ground(74), 6, 16, 4, 2); add('tower', 3, 300, ground(300), 6, 16, 4, 2); add('stairs', 0, 53, 0, 8, 42, 0); }
  const tree: Kind = land === 'oasis' ? 'palm' : 'tree';
  const nTree = land === 'steppe' ? 14 : 34;
  for (let i = 0; i < nTree; i++) {
    const r = H(7000 + i);
    // trees in the valley between source and village, on the hills and around the town
    const x = i < 10 ? -30 - r * 260 : i < 20 ? -330 - r * 700 : -1000 - r * 1500 + (i % 3 === 0 ? 2600 + r * 700 : 0);
    if (Math.abs(x - L.chStart) < 30 || (x > -70 && x < 60)) continue;
    add(tree, i, x, ground(x), 4 + r * 3, 6 + r * 5, i % 2 ? 3 : -1);
  }

  // --- extent of the panorama ---
  let lo = -24;
  let hi = 30;
  for (const o of objs) {
    if (o.k === 'tree' || o.k === 'palm') continue;
    lo = Math.min(lo, o.x - o.w / 2 - 8);
    hi = Math.max(hi, o.x + o.w / 2 + 8);
  }
  for (const l of lines) { lo = Math.min(lo, l.x0 - 30); hi = Math.max(hi, l.x1 + 20); }
  const minExt: [number, number][] = [[-22, 32], [-130, 170], [L.chStart - 120, 420], [-800, 700], [-2500, 2300]];
  const me = minExt[Math.max(0, Math.min(4, phase - 1))];
  lo = Math.min(lo, me[0]);
  hi = Math.max(hi, me[1]);

  objs.sort((a, b) => b.row - a.row || a.x - b.x);
  const houseIdx: number[] = [];
  objs.forEach((o, i) => { if (o.k === 'house' && !(o.p & 2)) houseIdx[o.id % 10000] = i; });
  void houses;
  const sig = [land, league.join('+'), seed, up, cnt.channel === 0 ? 'r' : '', lines.map((l) => `${l.k}${l.storeys}${l.built}${l.n}${l.size.toFixed(2)}`).join(',')].join('|');
  return {
    land, league, seed, phase, up, objs, lines, ext: [lo, hi], plazaX, wellX, castX, fountains,
    houses: houseIdx, houseCount: cnt.house, firstWater: cnt.channel > 0, sig: sig + `|b${phase}`, river: 1,
    // the hill behind grows with the town (review 3: no empty terraced slope behind a small village)
    back: phase <= 1 ? 0.35 : Math.min(1, 0.35 + (nHouse + 3 * nAlley + 4 * nMarket) / 90),
  };
}

/** House slots: columns of 8 m, rows 0..4, ordered by distance from the old village. */
export function houseSlots(regular: boolean, H: (n: number) => number, blocked: (x: number, row: number, w: number) => boolean): { x: number; row: number; s: number }[] {
  const slots: { x: number; row: number; s: number }[] = [];
  for (let col = 0; col < 70; col++) {
    for (let row = 0; row < 5; row++) {
      const x = 6 + 8 * col + (row % 2) * 4 + (regular ? 0 : (H(col * 7 + row) - 0.5) * (row === 0 ? 0.6 : 2.4));
      if (blocked(x, row, 6)) continue;
      // review 3: the village grows as a small hill town, a few houses wide and climbing row by row (a
      // row rises about a storey, so a new house in a back row shows over the roofs in front, review H3);
      // the first two houses stand side by side in the front row
      const first = col < 2 && row === 0;
      slots.push({ x, row, s: first ? col - 100 : col * 1.15 + row * 1.0 + H(900 + col * 5 + row) * 1.2 });
    }
  }
  slots.sort((a, b) => a.s - b.s);
  return slots;
}

/** Blocked plots of the town (markets, baths, castellum, plaza). Same rule as in layout(). */
export function townBlocked(land: LandId, regular: boolean, H: (n: number) => number) {
  const castX = castXOf(land);
  return (x: number, row: number, w: number) => {
    if (row === 0 && Math.abs(x - PLAZA_X) < 4 + w / 2) return true;
    if (row === 1 && Math.abs(x - PLAZA_X) < 7 + w / 2) return true;
    if (Math.abs(x - castX) < 4 + w / 2 && row >= 2 && row <= 4) return true;
    if (row >= 1 && row <= 3) for (let j = 0; j < 20; j++) if (Math.abs(x - marketSlot(j, regular, H)) < 17 + w / 2) return true;
    if (row >= 4 && row <= 6) for (let j = 0; j < 10; j++) if (Math.abs(x - bathSlot(j)) < 12 + w / 2) return true;
    return false;
  };
}

/** Elevation of a line (channel top) at x. */
export function lineElev(l: Line, x: number): number {
  const t = (x - l.x0) / (l.x1 - l.x0);
  return l.e0 + (l.e1 - l.e0) * t;
}

/** Object kinds that belong to a building type (for focus, inaugurations). */
export const TYPE_KIND: Partial<Record<TypeId, Kind>> = {
  well: 'well', wheel: 'wheel', spring: 'spring', pump: 'pump', dam: 'dam',
  house: 'house', alley: 'alley', market: 'market', bath: 'bath', newtown: 'newtown',
};

/** Key that changes whenever the layout may change. */
export function layoutKey(c: City, phase: number): string {
  const cn = c.count;
  return [c.land, c.nr > 6 ? 'L' : '', c.seed, phase, c.sections, c.upgrades.length, c.upgrades.join(','),
    visN(cn.well, 6, 14), visN(cn.wheel, 4, 9), visN(cn.spring, 3, 7), visN(cn.pump, 2, 5), cn.dam > 0 ? 1 + (cn.dam >= 10 ? 1 : 0) + (cn.dam >= 50 ? 1 : 0) : 0,
    cn.channel > 0 ? 1 : 0, cn.channel >= 10 ? 1 : 0, Math.round(Math.log10(1 + cn.channel) * 20), cn.pipe > 0 ? 1 + (cn.pipe >= 10 ? 1 : 0) + (cn.pipe >= 25 ? 1 : 0) + (cn.pipe >= 50 ? 1 : 0) : 0,
    cn.aqueduct > 0 ? Math.round(Math.log10(1 + cn.aqueduct) * 20) + 1 : 0,
    visN(cn.house, 30, 220), visN(cn.alley, 10, 50), visN(cn.market, 6, 20), visN(cn.bath, 4, 10), visN(cn.newtown, 3, 8), cn.house,
  ].join(':');
}
