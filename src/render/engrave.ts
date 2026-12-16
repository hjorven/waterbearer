// Line raster (design 3.3). Pure functions on typed arrays, no DOM, so it is unit-testable.
//
// Input is an RGBA "material" buffer painted with canvas commands (see paint.ts):
//   R = hatch direction code (0 horizontal, 85 '/', 170 '\', 255 vertical)
//   G = tone 0..255 (0 paper .. 255 full ink)
//   B = 255 for water pixels
//   A = coverage (only used for transparent layers)
// Output is one class per pixel (CLS_*), optionally flagged as "hatched" for the area statistics.

export const CLS_PAPER = 0;
export const CLS_INK = 1;
export const CLS_WATER = 2;
export const CLS_WINDOW = 3; // opening that is lit at night
export const CLS_NONE = 4; // transparent
export const CLS_HATCH_FLAG = 0x10; // set on pixels inside a hatched surface (statistics only)

export const DIR_H = 0;
export const DIR_SLASH = 1; // '/'
export const DIR_BACK = 2; // '\'
export const DIR_V = 3;
export const DIR_CODE = [0, 85, 170, 255];

/** Art pixel size in device pixels: k = max(1, round(dpr)). */
export function artPixel(dpr: number): number {
  return Math.max(1, Math.round(dpr));
}

/** Integer raster pitch in art pixels: 5 on PC and tablet, 4 on phones. */
export function rasterPitch(mobile: boolean): number {
  return mobile ? 4 : 5;
}

/** Device-pixel raster (plan v2 M1): the art pixel is the device pixel, so line art is as crisp as
 *  the type around it. The hatch pitch grows with the pixel ratio (about 2.4 CSS px on phones). */
export function stagePitch(mobile: boolean, dpr: number): number {
  return Math.max(rasterPitch(mobile), Math.round(rasterPitch(mobile) * dpr * 0.62));
}

/** Line unit of the device-pixel raster: outlines about 1.2 CSS px, never below 1 device px. */
export function lineUnit(dpr: number): number {
  return Math.max(1, dpr * 0.62);
}

export interface ToneTable {
  pitch: number;
  n1: Uint8Array; // ink pixels per period, first direction
  skip: Uint8Array; // draw only every skip-th line (light tones)
  n2: Uint8Array; // ink pixels per period, cross direction
}

const tableCache = new Map<number, ToneTable>();

export function toneTable(pitch: number): ToneTable {
  const c = tableCache.get(pitch);
  if (c) return c;
  const n1 = new Uint8Array(256);
  const skip = new Uint8Array(256);
  const n2 = new Uint8Array(256);
  for (let g = 0; g < 256; g++) {
    const t = g / 255;
    if (t <= 0.02) continue;
    const cov = Math.min(t, 0.6) * pitch;
    if (cov < 0.6) {
      n1[g] = 1;
      skip[g] = Math.max(1, Math.min(4, Math.round(1 / Math.max(cov, 0.2))));
    } else {
      n1[g] = Math.max(1, Math.min(pitch - 2, Math.round(cov)));
      skip[g] = 1;
    }
    if (t > 0.62) n2[g] = Math.max(1, Math.min(pitch - 2, Math.round((t - 0.6) * pitch * 1.5)));
  }
  const tt = { pitch, n1, skip, n2 };
  tableCache.set(pitch, tt);
  return tt;
}

const CROSS = [DIR_BACK, DIR_BACK, DIR_SLASH, DIR_SLASH];

function coord(dir: number, X: number, Y: number): number {
  switch (dir) {
    case DIR_H: return Y;
    case DIR_SLASH: return X + Y;
    case DIR_BACK: return X - Y;
    default: return X;
  }
}

function mod(a: number, p: number): number {
  const r = a % p;
  return r < 0 ? r + p : r;
}

/** Is the art pixel at global raster coordinates (X, Y) ink for this direction and tone byte? */
export function hatchInk(tt: ToneTable, dir: number, g: number, X: number, Y: number): boolean {
  const p = tt.pitch;
  const n1 = tt.n1[g];
  if (n1 === 0) return false;
  const c = coord(dir, X, Y);
  if (mod(c, p) < n1) {
    const s = tt.skip[g];
    if (s <= 1 || mod(Math.floor(c / p), s) === 0) return true;
  }
  const n2 = tt.n2[g];
  if (n2 > 0 && mod(coord(CROSS[dir], X, Y), p) < n2) return true;
  return false;
}

export interface EngraveOptions {
  pitch: number;
  ox: number; // global art pixel x of buffer column 0 (raster in world coordinates)
  oy: number;
  transparent?: boolean; // uncovered pixels become CLS_NONE (else paper)
  flat?: boolean; // clear surfaces: no hatching, flat tones
  markHatch?: boolean; // set CLS_HATCH_FLAG on hatched-surface pixels
}

export interface EngraveResult {
  cls: Uint8Array;
  hatched: number; // pixels inside hatched surfaces
  covered: number; // pixels covered (opaque)
}

export function engrave(rgba: ArrayLike<number>, w: number, h: number, o: EngraveOptions): EngraveResult {
  const tt = toneTable(o.pitch);
  const p = o.pitch;
  const cls = new Uint8Array(w * h);
  let hatched = 0;
  let covered = 0;
  const flat = !!o.flat;
  const mark = !!o.markHatch;
  for (let y = 0; y < h; y++) {
    const Y = o.oy + y;
    for (let x = 0; x < w; x++) {
      const i = y * w + x;
      const j = i * 4;
      if (o.transparent && rgba[j + 3] < 128) {
        cls[i] = CLS_NONE;
        continue;
      }
      covered++;
      if (rgba[j + 2] >= 128) {
        cls[i] = CLS_WATER;
        continue;
      }
      const g = rgba[j + 1];
      const r = rgba[j];
      if (g < 6) {
        cls[i] = r >= 213 ? CLS_WINDOW : CLS_PAPER;
        continue;
      }
      if (g > 247) {
        cls[i] = CLS_INK;
        continue;
      }
      let c: number;
      if (flat) {
        c = g >= 180 ? CLS_INK : CLS_PAPER;
      } else {
        const dir = r < 43 ? 0 : r < 128 ? 1 : r < 213 ? 2 : 3;
        const X = o.ox + x;
        // inlined hatchInk for speed
        let ink = false;
        const n1 = tt.n1[g];
        const cc = dir === 0 ? Y : dir === 1 ? X + Y : dir === 2 ? X - Y : X;
        let m = cc % p;
        if (m < 0) m += p;
        if (m < n1) {
          const s = tt.skip[g];
          if (s <= 1) ink = true;
          else {
            let li = Math.floor(cc / p) % s;
            if (li < 0) li += s;
            ink = li === 0;
          }
        }
        if (!ink) {
          const n2 = tt.n2[g];
          if (n2 > 0) {
            const d2 = CROSS[dir];
            const c2 = d2 === 1 ? X + Y : X - Y;
            let m2 = c2 % p;
            if (m2 < 0) m2 += p;
            ink = m2 < n2;
          }
        }
        c = ink ? CLS_INK : CLS_PAPER;
        hatched++;
        if (mark) c |= CLS_HATCH_FLAG;
      }
      cls[i] = c;
    }
  }
  return { cls, hatched, covered };
}

/** Little-endian RGBA packed into a Uint32 (as ImageData's Uint32Array view sees it). */
export function packRGBA(r: number, g: number, b: number, a = 255): number {
  return ((a << 24) | (b << 16) | (g << 8) | r) >>> 0;
}

/** Map classes to colours. pal has 5 entries (paper, ink, water, window, none). */
export function colorize(cls: Uint8Array, pal: ArrayLike<number>, out?: Uint32Array): Uint32Array {
  const o = out ?? new Uint32Array(cls.length);
  for (let i = 0; i < cls.length; i++) o[i] = pal[cls[i] & 0x0f];
  return o;
}

/** Device-pixel run lengths of one row after integer upscaling by k (used by tests). */
export function runLengths(row: ArrayLike<number>, k: number): number[] {
  const runs: number[] = [];
  let cur = row[0];
  let n = 0;
  for (let i = 0; i < row.length; i++) {
    if ((row[i] & 0x0f) === (cur & 0x0f)) n += k;
    else {
      runs.push(n);
      cur = row[i];
      n = k;
    }
  }
  runs.push(n);
  return runs;
}
