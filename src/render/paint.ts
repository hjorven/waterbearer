// Painting into the material buffer (design 3.3 step 1). Colours encode hatch direction, tone and water.
import { DIR_CODE } from './engrave';

export type Ctx = CanvasRenderingContext2D | OffscreenCanvasRenderingContext2D;

export const H = 0; // horizontal
export const SL = 1; // '/'
export const BS = 2; // '\'
export const V = 3; // vertical

const matCache = new Map<number, string>();
export function mat(dir: number, tone: number): string {
  const g = Math.max(0, Math.min(255, Math.round(tone * 255)));
  const key = dir * 256 + g;
  let s = matCache.get(key);
  if (!s) {
    s = `rgb(${DIR_CODE[dir]},${g},0)`;
    matCache.set(key, s);
  }
  return s;
}

export const INK = 'rgb(0,255,0)';
export const PAPER = 'rgb(0,0,0)';
export const WIN = 'rgb(255,0,0)'; // opening lit at night
export const WATER = 'rgb(0,0,255)';

/** Scale of one zoom level. All lengths in art pixels. */
export interface Scale {
  z: number;
  S: number; // art px per metre, horizontal
  E: number; // vertical exaggeration of terrain and placement
  B: number; // symbol scale for buildings and figures
  fg: number; // foreground depth below the valley floor (art px)
  pitch: number;
  far: number; // far silhouette height (art px)
  band: number; // horizon band height (art px)
  /** plan v2 framing: the far range is drawn with its height variation scaled by farK (1 = v1). */
  farK?: number;
}

/** Height of the far ridge above the ground line (art px) for a profile value 0..1. */
export function farLift(sc: Scale, prof: number, land?: string): number {
  const k = sc.farK ?? 1;
  if (k === 1 || land === 'lagoon') return Math.round(sc.far * prof);
  return Math.round(sc.far * (0.62 + (prof - 0.62) * k));
}

export const VIEW_W = (z: number) => 40 * Math.pow(2, z);
export const EXAG = [1, 1.3, 1.9, 2.8, 4, 6, 9, 14, 20];
export const SYM = [1, 1.15, 1.4, 1.8, 2.3, 3, 3.8, 5, 6.5];

/** Screen height (art px) of an elevation: exaggerated, with large heights compressed (mountains). */
export const EC = 250;
export function ey(e: number, sc: { S: number; E: number }): number {
  return Math.round(sc.S * sc.E * (e > 0 ? e / (1 + e / EC) : e));
}

/** Detail level from on-screen width in art px (design 3.4). */
export function detail(wpx: number): number {
  return wpx >= 48 ? 0 : wpx >= 24 ? 1 : wpx >= 12 ? 2 : 3;
}

export const LW = [2, 2, 1, 1];

export function rect(g: Ctx, x: number, y: number, w: number, h: number, style: string) {
  g.fillStyle = style;
  g.fillRect(Math.round(x), Math.round(y), Math.round(w), Math.round(h));
}

/** Filled rectangle with an ink frame of lw px (crisp, frame inside the box). */
export function box(g: Ctx, x: number, y: number, w: number, h: number, style: string, lw: number) {
  x = Math.round(x); y = Math.round(y); w = Math.max(1, Math.round(w)); h = Math.max(1, Math.round(h));
  g.fillStyle = INK;
  g.fillRect(x, y, w, h);
  if (w > 2 * lw && h > 2 * lw) {
    g.fillStyle = style;
    g.fillRect(x + lw, y + lw, w - 2 * lw, h - 2 * lw);
  }
}

export function poly(g: Ctx, pts: number[], style: string | null, stroke = 0) {
  g.beginPath();
  g.moveTo(pts[0], pts[1]);
  for (let i = 2; i < pts.length; i += 2) g.lineTo(pts[i], pts[i + 1]);
  g.closePath();
  if (style) {
    g.fillStyle = style;
    g.fill();
  }
  if (stroke) {
    g.strokeStyle = INK;
    g.lineWidth = stroke;
    g.lineJoin = 'round';
    g.stroke();
  }
}

export function line(g: Ctx, x0: number, y0: number, x1: number, y1: number, lw: number, style = INK) {
  g.strokeStyle = style;
  g.lineWidth = lw;
  g.lineCap = 'butt';
  g.beginPath();
  g.moveTo(x0, y0);
  g.lineTo(x1, y1);
  g.stroke();
}

export function circle(g: Ctx, x: number, y: number, r: number, style: string | null, stroke = 0) {
  g.beginPath();
  g.arc(x, y, Math.max(0.5, r), 0, Math.PI * 2);
  if (style) {
    g.fillStyle = style;
    g.fill();
  }
  if (stroke) {
    g.strokeStyle = INK;
    g.lineWidth = stroke;
    g.stroke();
  }
}

/** Gable roof over [x0, x1] with eave at y and ridge height rh. */
export function roof(g: Ctx, x0: number, x1: number, y: number, rh: number, lw: number, tone = 0.85) {
  const o = Math.max(1, (x1 - x0) * 0.08);
  poly(g, [x0 - o, y, (x0 + x1) / 2, y - rh, x1 + o, y], mat(H, tone), lw);
}

/** Round arch opening (paper) between x0 and x1, springing at ys, down to yb. */
export function archPath(g: Ctx, x0: number, x1: number, ys: number, yb: number) {
  const r = Math.max(0.5, Math.abs(x1 - x0) / 2);
  g.moveTo(x0, yb);
  g.lineTo(x0, ys);
  g.arc(x0 + r, ys, r, Math.PI, 0);
  g.lineTo(x1, yb);
  g.closePath();
}
