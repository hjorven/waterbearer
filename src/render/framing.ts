// Camera framing (plan v2 e.0): skyline of the drawn world in the visible columns, used to keep the
// empty sky above the highest drawn thing at most 20 % of the framed area and the tallest buildings out
// of the UI's keep-clear rectangles. All values in world art px (ground line = 0, up is negative).
import { ey, farLift, farScale, type Scale } from './paint';
import { groundY, lineCols, rimY } from './sprites/lines';
import { objBox } from './targets';
import { elev, farProfile, townBack } from './terrain';
import { farLand } from './tiles';
import type { World } from './world';

export interface Skyline {
  x0: number; // world art px of column 0
  step: number;
  near: Float32Array; // top of terrain, buildings and lines per column (world art y)
  far: Float32Array; // top of the far silhouette per column (world art y, same ground)
}

const STEP = 4;

/** Skyline over world art columns [X0, X1). fL = far layer left (art px), parallax handled by caller. */
export function skyline(w: World, sc: Scale, X0: number, X1: number, fL: number, camL: number): Skyline {
  const n = Math.max(1, Math.ceil((X1 - X0) / STEP));
  const near = new Float32Array(n).fill(0);
  const far = new Float32Array(n).fill(0);
  for (let i = 0; i < n; i++) {
    const X = X0 + i * STEP;
    const x = X / sc.S;
    const b = townBack(w.land, x, w.back ?? 1);
    near[i] = b > 0 ? -ey(elev(w.land, x) + b, sc) : groundY(w, X, sc);
  }
  for (const o of w.objs) {
    if (o.k === 'tree' || o.k === 'palm' || o.k === 'stone' || o.k === 'treatment' || o.k === 'scaffold') continue;
    const [bx, by, bw] = objBox(o, sc);
    if (bx + bw < X0 || bx > X1) continue;
    const a = Math.max(0, Math.floor((bx - X0) / STEP));
    const b = Math.min(n - 1, Math.floor((bx + bw - X0) / STEP));
    for (let i = a; i <= b; i++) if (by < near[i]) near[i] = by;
  }
  for (const l of w.lines) {
    const [ca, cb] = lineCols(l, sc);
    const a = Math.max(0, Math.floor((ca - X0) / STEP));
    const b = Math.min(n - 1, Math.floor((cb - X0) / STEP));
    for (let i = a; i <= b; i++) {
      const y = rimY(l, X0 + i * STEP, sc) - 4;
      if (y < near[i]) near[i] = y;
    }
  }
  const scale = farScale(sc);
  const seg = Math.round(900 * scale);
  for (let i = 0; i < n; i++) {
    const Xs = X0 + i * STEP - camL; // screen column
    const Xf = fL + Xs;
    const land = farLand(w.land, w.league, Xf, seg).land;
    far[i] = -farLift(sc, farProfile(land, Xf, scale), land);
  }
  return { x0: X0, step: STEP, near, far };
}

export function minIn(a: Float32Array, i0: number, i1: number): number {
  let m = Infinity;
  for (let i = Math.max(0, i0); i <= Math.min(a.length - 1, i1); i++) if (a[i] < m) m = a[i];
  return m;
}
