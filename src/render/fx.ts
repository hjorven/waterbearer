// Per-frame drawing context and crisp pixel helpers. The context transform maps world art px to
// device px (integer scale k, integer camera offset), so all dynamic things stay on the art grid.
import type { SceneView } from './api';
import type { SpriteCache } from './cache';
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

export function px(f: FX, x: number, y: number, w: number, h: number, c: string) {
  f.g.fillStyle = c;
  f.g.fillRect(Math.round(x), Math.round(y), Math.max(1, Math.round(w)), Math.max(1, Math.round(h)));
}

export function visibleX(f: FX, x0: number, x1: number): boolean {
  return x1 >= f.camL - 20 && x0 <= f.camL + f.W + 20;
}

/** Falling water arc as 1-3 dashed pixel lines (12 frames per second). */
export function waterArc(f: FX, x0: number, y0: number, x1: number, y1: number, bulge: number, lines: number, lw = 1) {
  const ph = f.view.reducedMotion ? 0 : Math.floor(f.t * 12);
  for (let k = 0; k < lines; k++) {
    const ox = k * (lw + 1) * Math.sign(x1 - x0 || 1);
    const cx = (x0 + x1) / 2 + bulge + ox;
    const cy = y0;
    const n = Math.max(6, Math.ceil(Math.hypot(x1 - x0, y1 - y0)));
    f.g.fillStyle = f.water;
    for (let i = 0; i <= n; i++) {
      if ((i + ph + k * 2) % 6 === 5) continue;
      const t = i / n;
      const a = (1 - t) * (1 - t);
      const b = 2 * (1 - t) * t;
      const c = t * t;
      const x = a * (x0 + ox) + b * cx + c * (x1 + ox);
      const y = a * y0 + b * cy + c * y1;
      f.g.fillRect(Math.round(x), Math.round(y), lw, lw);
    }
  }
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
