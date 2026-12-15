// Per-frame drawing context and crisp pixel helpers. The context transform maps world art px to
// device px (integer scale k, integer camera offset), so all dynamic things stay on the art grid.
import type { SceneView } from './api';
import { makeCanvas, type SpriteCache } from './cache';
import type { Scale } from './paint';
import type { World } from './world';

export interface FX {
  g: CanvasRenderingContext2D;
  sc: Scale;
  w: World;
  camL: number; // world art px at the left screen edge
  camT: number; // world art px at the top screen edge
  W: number;
  H: number;
  t: number; // animation time (s)
  view: SceneView;
  ink: string;
  paper: string;
  water: string;
  glint: string;
  night: boolean;
  sprites: SpriteCache;
  day: Uint32Array;
  nightPal: Uint32Array;
  cssPx: number; // art px per CSS px
  plazaOn: boolean; // plaza fountain running
  front: number | null; // water front (world art X) during the first-water moment
  /** Screen art y where the sky free of UI begins (below the frame top and the cartouche). */
  skyTop?: number;
}

let batched = true;
/** Tests and measurements: draw the small rects one canvas call each (the reference picture). */
export function setBatched(on: boolean) { batched = on; }
export function isBatched() { return batched; }

/**
 * Many small rects in one opaque colour (water pixels, arcs, rain) as one path and one fill instead of
 * one fillRect each: a canvas operation costs far more than its few pixels. The rects are integer and
 * axis-aligned, so the pixels are the same. add() takes integers, px() rounds like px(); done() fills.
 */
export function rectBatch(g: CanvasRenderingContext2D, color: string) {
  const one = !batched;
  const p = one ? null : new Path2D();
  let n = 0;
  const add = (x: number, y: number, w: number, h: number) => {
    if (p) { p.rect(x, y, w, h); n++; return; }
    g.fillStyle = color;
    g.fillRect(x, y, w, h);
  };
  return {
    add,
    px(x: number, y: number, w: number, h: number) { add(Math.round(x), Math.round(y), Math.max(1, Math.round(w)), Math.max(1, Math.round(h))); },
    done() { if (p && n) { g.fillStyle = color; g.fill(p); } },
  };
}

export function px(f: FX, x: number, y: number, w: number, h: number, c: string) {
  f.g.fillStyle = c;
  f.g.fillRect(Math.round(x), Math.round(y), Math.max(1, Math.round(w)), Math.max(1, Math.round(h)));
}

export function visibleX(f: FX, x0: number, x1: number): boolean {
  return x1 >= f.camL - 20 && x0 <= f.camL + f.W + 20;
}

// An arc looks the same for the same arguments and dash phase (6 phases): kept as a small image in
// world art px (the same rects in one opaque colour on transparent ground, so the same pixels), drawn
// with one drawImage instead of a path of dozens of tiny rects every frame.
const arcs = new Map<string, { img: CanvasImageSource; x: number; y: number } | null>();

/** Falling water arc as 1-3 dashed pixel lines (12 frames per second). */
export function waterArc(f: FX, x0: number, y0: number, x1: number, y1: number, bulge: number, lines: number, lw = 1) {
  const ph = f.view.reducedMotion ? 0 : Math.floor(f.t * 12);
  const rects = (add: (x: number, y: number, w: number, h: number) => void) => {
    for (let k = 0; k < lines; k++) {
      const ox = k * (lw + 1) * Math.sign(x1 - x0 || 1);
      const cx = (x0 + x1) / 2 + bulge + ox;
      const cy = y0;
      const n = Math.max(6, Math.ceil(Math.hypot(x1 - x0, y1 - y0)));
      for (let i = 0; i <= n; i++) {
        if ((i + ph + k * 2) % 6 === 5) continue;
        const t = i / n;
        const a = (1 - t) * (1 - t);
        const b = 2 * (1 - t) * t;
        const c = t * t;
        const x = a * (x0 + ox) + b * cx + c * (x1 + ox);
        const y = a * y0 + b * cy + c * y1;
        add(Math.round(x), Math.round(y), lw, lw);
      }
    }
  };
  if (!batched) {
    f.g.fillStyle = f.water;
    rects((x, y, w, h) => f.g.fillRect(x, y, w, h));
    return;
  }
  const key = `${x0}|${y0}|${x1}|${y1}|${bulge}|${lines}|${lw}|${ph % 6}|${f.water}`;
  let e = arcs.get(key);
  if (e === undefined) {
    const rs: number[] = [];
    rects((x, y, w, h) => rs.push(x, y, w, h));
    e = null;
    if (rs.length) {
      let L = Infinity, T = Infinity, R = -Infinity, B = -Infinity;
      for (let i = 0; i < rs.length; i += 4) { L = Math.min(L, rs[i]); T = Math.min(T, rs[i + 1]); R = Math.max(R, rs[i] + rs[i + 2]); B = Math.max(B, rs[i + 1] + rs[i + 3]); }
      const cv = makeCanvas(R - L, B - T);
      const cg = cv.getContext('2d') as CanvasRenderingContext2D;
      cg.fillStyle = f.water;
      for (let i = 0; i < rs.length; i += 4) cg.fillRect(rs[i] - L, rs[i + 1] - T, rs[i + 2], rs[i + 3]);
      e = { img: cv, x: L, y: T };
    }
    if (arcs.size > 4000) arcs.clear();
    arcs.set(key, e);
  }
  if (e) f.g.drawImage(e.img, e.x, e.y);
}

/** Dotted ring marking an event (hit area at least 44 CSS px). */
export function dottedRing(f: FX, x: number, y: number, rArt: number) {
  const r = Math.max(rArt, Math.round(22 * f.cssPx));
  if (f.view.look?.eventRings === false) return r; // plan v2: the UI draws legend letters instead
  const n = Math.max(12, Math.round((2 * Math.PI * r) / 6));
  const rot = f.view.reducedMotion ? 0 : f.t * 0.4;
  const d = Math.max(2, Math.round(f.cssPx * 2));
  for (let i = 0; i < n; i++) {
    const a = (i / n) * Math.PI * 2 + rot;
    px(f, x + Math.cos(a) * r - d / 2, y + Math.sin(a) * r - d / 2, d, d, f.ink);
  }
  return r;
}
