// Build sites (plan v2 e.7, e.8): for every visible building type the place the next piece takes.
// Pure (no canvas): the slot formulas are the ones layout() uses, so a site is where the building
// will grow. Stable: depends only on the city (counts, seed, upgrades), never on the camera.
import { TYPES, type Lane, type TypeId } from '../core/config';
import { channelProject, typeVisible } from '../core/economy';
import { hash01 } from '../core/rng';
import type { City } from '../core/state';
import { DAM_X, LAND_SHAPE, elev } from './terrain';
import {
  CAPS, PLAZA_X, ROW_RISE, WELL_X, alleySlot, bathSlot, castXOf, houseSlots, marketSlot, newSlot, pumpSlot,
  springSlot, townBlocked, visN, wellSlot, wheelSlot, type Kind,
} from './world';

export interface SiteSpec {
  type: TypeId;
  lane: Lane;
  /** Object kind drawn at the site; 'section' = a section of the great channel, 'line' = a line structure. */
  k: Kind | 'section' | 'line' | 'figure';
  x: number; // centre, metres
  e: number; // base elevation, metres
  w: number; // footprint width, metres
  h: number; // height, metres
  row: number;
  floor?: boolean; // base on the valley floor (wheel)
}

const LANES: Lane[] = ['S', 'C', 'T'];

/** Index of the next visible slot (capped at the last slot once the visible count stops growing). */
function nextIdx(count: number, cap: readonly [number, number]): number {
  const n = visN(count, cap[0], cap[1]);
  return Math.min(n, cap[1] - 1);
}

export function siteSpec(c: City, id: TypeId): SiteSpec | null {
  const land = c.land;
  const L = LAND_SHAPE[land];
  const g = (x: number) => elev(land, x);
  const H = (n: number) => hash01(n, c.seed);
  const regular = c.upgrades.includes('townPlan');
  const cnt = c.count;
  const t = TYPES.find((x) => x.id === id)!;
  const base = { type: id, lane: t.lane };
  switch (id) {
    case 'well': {
      const s = wellSlot(nextIdx(cnt.well, CAPS.well));
      return { ...base, k: 'well', x: s.x, e: g(s.x) + s.de, w: 3.2, h: 4.2, row: s.row };
    }
    case 'wheel': {
      const x = wheelSlot(nextIdx(cnt.wheel, CAPS.wheel));
      return { ...base, k: 'wheel', x, e: 0, w: 7, h: 7, row: -1, floor: true };
    }
    case 'spring': {
      const x = springSlot(L.chStart, nextIdx(cnt.spring, CAPS.spring));
      return { ...base, k: 'spring', x, e: g(x), w: 9, h: 7, row: 1 };
    }
    case 'pump': {
      const x = pumpSlot(nextIdx(cnt.pump, CAPS.pump));
      return { ...base, k: 'pump', x, e: g(x), w: 20, h: 16, row: 0 };
    }
    case 'dam': {
      const n = Math.min(3, cnt.dam > 0 ? 1 + (cnt.dam >= 10 ? 1 : 0) + (cnt.dam >= 50 ? 1 : 0) : 0);
      const x = DAM_X[Math.min(2, n)];
      return { ...base, k: 'dam', x, e: g(x), w: 40, h: 12, row: 2 };
    }
    case 'carrier': {
      const x = WELL_X + 5.2;
      return { ...base, k: 'figure', x, e: g(x), w: 1.2, h: 1.8, row: 0 };
    }
    case 'cart': {
      const x = -40;
      return { ...base, k: 'figure', x, e: g(x), w: 4.5, h: 1.8, row: 0 };
    }
    case 'channel': {
      const x0 = L.chStart;
      const x1 = castXOf(land);
      if (channelProject(c)) {
        const n = Math.min(9, c.sections);
        const a = x0 + ((x1 - x0) * n) / 10;
        const b = x0 + ((x1 - x0) * (n + 1)) / 10;
        const xm = (a + b) / 2;
        return { ...base, k: 'section', x: xm, e: g(xm), w: b - a, h: 6, row: 3 };
      }
      const xm = x0 + (x1 - x0) * 0.7;
      return { ...base, k: 'line', x: xm, e: g(xm), w: 14, h: 6, row: 3 };
    }
    case 'pipe': {
      const x = land === 'cliff' ? 270 : 310;
      return { ...base, k: 'line', x, e: g(x), w: 7, h: 20, row: 1 };
    }
    case 'aqueduct': {
      const x = (DAM_X[0] + 170 + 760) / 2;
      return { ...base, k: 'line', x, e: g(x), w: 22, h: 14, row: 8 };
    }
    case 'house': {
      const slots = houseSlots(regular, H, townBlocked(land, regular, H));
      const i = Math.min(slots.length - 1, nextIdx(cnt.house, CAPS.house));
      const sl = slots[i];
      return { ...base, k: 'house', x: sl.x, e: g(sl.x) + sl.row * ROW_RISE, w: 5.2 + H(i * 3) * 1.6, h: 4 + H(i * 3 + 1) * 2.2, row: sl.row };
    }
    case 'alley': {
      const s = alleySlot(nextIdx(cnt.alley, CAPS.alley), townBlocked(land, regular, H));
      return { ...base, k: 'alley', x: s.x, e: g(s.x) + s.row * ROW_RISE, w: 24, h: 5.5, row: s.row };
    }
    case 'market': {
      const x = marketSlot(nextIdx(cnt.market, CAPS.market), regular, H);
      return { ...base, k: 'market', x, e: g(x) + 2 * ROW_RISE, w: 30, h: 7, row: 2 };
    }
    case 'bath': {
      const x = bathSlot(nextIdx(cnt.bath, CAPS.bath));
      return { ...base, k: 'bath', x, e: g(x) + 5 * ROW_RISE, w: 22, h: 13, row: 5 };
    }
    case 'newtown': {
      const x = newSlot(nextIdx(cnt.newtown, CAPS.newtown));
      return { ...base, k: 'newtown', x, e: g(x) + 2 * ROW_RISE, w: 60, h: 12, row: 2 };
    }
    default:
      return null;
  }
}

/** Sites of all visible types, lane order S, C, T and type order inside a lane (never by bottleneck). */
export function siteSpecs(c: City): SiteSpec[] {
  const out: SiteSpec[] = [];
  for (const lane of LANES) {
    for (const t of TYPES) {
      if (t.lane !== lane || !typeVisible(c, t)) continue;
      const s = siteSpec(c, t.id);
      if (s) out.push(s);
    }
  }
  return out;
}

void PLAZA_X;
