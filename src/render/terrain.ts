// Terrain profile per landscape (design 3.5, 3.10). Elevations in metres, x in metres.
// Source side is left (x < 0), the town is right (x > 0). Pure functions, used by main thread and worker.
import type { LandId } from '../core/config';

export function ss(a: number, b: number, x: number): number {
  if (x <= a) return 0;
  if (x >= b) return 1;
  const t = (x - a) / (b - a);
  return t * t * (3 - 2 * t);
}

export function bump(c: number, half: number, x: number): number {
  const d = Math.abs(x - c) / half;
  if (d >= 1) return 0;
  const t = 1 - d;
  return t * t * (3 - 2 * t);
}

export interface LandShape {
  hill1: number; // distance where the source hill starts
  srcH: number; // height factor of the source side
  townH: number; // height factor of the town hill
  chStart: number; // start of the arched channel (x)
}

export const LAND_SHAPE: Record<LandId, LandShape> = {
  river: { hill1: 220, srcH: 1, townH: 1, chStart: -300 },
  hill: { hill1: 220, srcH: 1.1, townH: 1.3, chStart: -300 },
  steppe: { hill1: 640, srcH: 0.45, townH: 0.5, chStart: -760 },
  lagoon: { hill1: 220, srcH: 0.9, townH: 1, chStart: -300 },
  cliff: { hill1: 220, srcH: 1.3, townH: 1, chStart: -300 },
  oasis: { hill1: 300, srcH: 0.5, townH: 0.4, chStart: -380 },
};

export const DAM_X = [-1560, -1880, -2200];

function noise(x: number): number {
  return Math.sin(x * 0.0123) * 0.5 + Math.sin(x * 0.0371 + 1.3) * 0.3 + Math.sin(x * 0.0917 + 2.1) * 0.2;
}

function sourceSide(L: LandShape, x: number): number {
  const u = -x;
  const h1 = L.hill1;
  let e = 34 * ss(h1, h1 + 110, u) - 26 * ss(h1 + 170, h1 + 300, u);
  e += 50 * ss(1050, 1350, u) + 190 * ss(1350, 1900, u) + 170 * ss(1900, 2900, u);
  e *= L.srcH;
  e *= 1 + 0.06 * noise(x);
  for (const d of DAM_X) e -= 0.45 * e * bump(d, 200, x);
  return e;
}

function townSide(land: LandId, L: LandShape, x: number): number {
  switch (land) {
    case 'hill': {
      // three terraces with retaining walls
      // review 3: low steps, so the town climbs its hill instead of standing on a cliff of terraces
      let e = 0;
      e += 4 * ss(56, 64, x);
      e += 4 * ss(296, 304, x);
      e += 4 * ss(796, 804, x);
      return e * L.townH;
    }
    case 'cliff': {
      let e = 12 * ss(48, 58, x);
      e += 4 * ss(290, 300, x);
      e += 4 * ss(790, 800, x);
      return e;
    }
    case 'lagoon':
      return 2 * ss(560, 640, x) + 4 * ss(640, 900, x) + 4 * ss(900, 1200, x) - 10 * ss(2700, 3400, x);
    default: {
      // review 3: a gentle rise; the height of the town comes from its rows climbing the hill behind
      let e = 2.5 * ss(8, 70, x) + 3 * ss(60, 320, x) + 3 * ss(300, 700, x) + 2.5 * ss(700, 1100, x);
      e -= 10 * ss(2700, 3400, x);
      return e * L.townH * (1 + 0.04 * noise(x));
    }
  }
}

/** Ground elevation in metres at x. */
export function elev(land: LandId, x: number): number {
  const L = LAND_SHAPE[land];
  if (x < 0) return sourceSide(L, x);
  return townSide(land, L, x);
}

/** Rise of the town hill behind the front row (houses in back rows stand on it). Drawing only. */
export function townBack(land: LandId, x: number, k = 1): number {
  if (x <= 0) return 0;
  // review 3: the hill rises behind the top row of the town (rows climb ROW_RISE each, see world.ts)
  const r = (land === 'cliff' || land === 'hill' ? 26 : 32) * k;
  return r * ss(4, 60, x) * (1 - ss(2700, 3300, x));
}

/** River notch (river land): depth of the river bed below the valley floor. */
export function riverNotch(land: LandId, x: number): number {
  if (land !== 'river') return 0;
  return 9 * bump(-130, 48, x);
}

/** Far silhouette height 0..1 at art pixel x (screen-relative, shared by all zoom levels). */
export function farProfile(land: LandId, X: number, scale: number): number {
  const x = X / scale;
  switch (land) {
    case 'steppe':
      return 0.12 + 0.04 * Math.sin(x * 0.011) + 0.02 * Math.sin(x * 0.047);
    case 'lagoon':
      return 0.05; // sea at the horizon, a far island now and then
    case 'oasis': {
      const d = Math.abs(Math.sin(x * 0.006)) * 0.32 + Math.abs(Math.sin(x * 0.0137 + 1)) * 0.18;
      return 0.22 + d * 0.6;
    }
    case 'cliff': {
      const saw = (x * 0.009) % 1;
      return 0.5 + 0.22 * Math.abs(Math.sin(x * 0.0051)) + 0.12 * (saw < 0.85 ? saw : (1 - saw) * 5.6) + 0.04 * Math.sin(x * 0.05);
    }
    case 'hill': {
      const base = 0.5 + 0.22 * Math.sin(x * 0.004) + 0.1 * Math.sin(x * 0.011 + 1);
      return Math.round(base * 9) / 9; // terraces
    }
    default:
      return 0.55 + 0.2 * Math.sin(x * 0.0042) + 0.07 * Math.sin(x * 0.0121 + 0.7) + 0.015 * Math.sin(x * 0.037);
  }
}
