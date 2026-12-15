// Composition measure (review 3): how much of the framed picture is subject (buildings, wells, the
// arches and troughs of channel and aqueduct, the pipe, fountains) and how much is repeated filler (the
// open, terraced body of the hills between the valley floor and the ridge that no subject covers).
// Coarse grid over the framed rectangle, world art px; pure, so tests and the shoot script can use it.
import { ey, type Scale } from './paint';
import { groundY, lineCols, pipeY, pipeTube, rimY } from './sprites/lines';
import { objBox } from './targets';
import { elev, townBack } from './terrain';
import type { World } from './world';

export interface Composition {
  /** Share of the framed area covered by subject, 0..1. */
  subject: number;
  /** Share of the framed area that is open hill body (terraces, tufts), 0..1. */
  filler: number;
  /** Share below the valley floor (path, bank, river bed), 0..1. */
  fore: number;
  /** Share of the frame height above the highest subject or near terrain (empty sky), 0..1. */
  sky: number;
  /** Share covered by the town itself (houses, alleys, markets, baths, new town), 0..1. */
  town: number;
  /** Top of the highest subject in view as a fraction of the frame height (below 0: cut by the frame top). */
  top: number;
}

const TOWN = new Set(['house', 'alley', 'market', 'bath', 'newtown', 'plaza', 'castellum']);

const NOT_SUBJECT = new Set(['tree', 'palm', 'stone', 'square', 'stairs', 'bridge', 'banner', 'scaffold', 'ruin', 'source']);

/** fx, fy, fw, fh: framed rectangle in screen art px; camL/camT: world art px at the screen's left/top. */
export function composition(w: World, sc: Scale, camL: number, camT: number, fx: number, fy: number, fw: number, fh: number, cell = 6): Composition {
  const nx = Math.max(1, Math.floor(fw / cell));
  const ny = Math.max(1, Math.floor(fh / cell));
  const sub = new Uint8Array(nx * ny);
  let val = 1;
  let yTop = Infinity;
  const mark = (x0: number, y0: number, x1: number, y1: number) => {
    if (x1 > camL + fx && x0 < camL + fx + fw && y1 > camT + fy) yTop = Math.min(yTop, y0);
    // world art px -> cells (a cell counts when its centre is inside)
    const a = Math.max(0, Math.ceil((x0 - camL - fx) / cell - 0.5));
    const b = Math.min(nx - 1, Math.floor((x1 - camL - fx) / cell - 0.5));
    const c = Math.max(0, Math.ceil((y0 - camT - fy) / cell - 0.5));
    const d = Math.min(ny - 1, Math.floor((y1 - camT - fy) / cell - 0.5));
    for (let j = c; j <= d; j++) for (let i = a; i <= b; i++) if (sub[j * nx + i] !== 2) sub[j * nx + i] = val;
  };
  const L = camL + fx;
  const R = L + fw;
  for (const o of w.objs) {
    if (NOT_SUBJECT.has(o.k)) continue;
    const [bx, by, bw, bh] = objBox(o, sc);
    if (bx + bw < L || bx > R) continue;
    val = TOWN.has(o.k) ? 2 : 1;
    mark(bx, by, bx + bw, by + bh);
  }
  val = 1;
  const piece = cell;
  for (const l of w.lines) {
    const [ca, cb] = lineCols(l, sc);
    for (let X = Math.max(ca, L - piece); X < Math.min(cb, R + piece); X += piece) {
      if (l.k === 'pipe') {
        const tp = pipeTube(sc);
        const y = pipeY(w, l, X, sc, 0);
        mark(X, y - tp, X + piece, y + tp * 2);
        continue;
      }
      const top = rimY(l, X, sc) - 2;
      const bot = Math.max(top + 4, groundY(w, X, sc));
      mark(X, top, X + piece, bot);
    }
  }
  for (const f of w.fountains) {
    const X = Math.round(f.x * sc.S);
    const Y = -ey(f.e, sc);
    const r = Math.max(4, Math.round(2.5 * f.size * sc.S * sc.B));
    mark(X - r, Y - r * 2, X + r, Y);
  }
  let s = 0;
  let fill = 0;
  let fore = 0;
  let top = ny;
  let town = 0;
  for (let i = 0; i < nx; i++) {
    const X = L + (i + 0.5) * cell;
    const x = X / sc.S;
    const b = townBack(w.land, x, w.back ?? 1);
    const surf = Math.min(0, b > 0 ? -ey(elev(w.land, x) + b, sc) : groundY(w, X, sc));
    const js = Math.max(0, Math.ceil((surf - camT - fy) / cell - 0.5));
    if (js < top) top = js;
    for (let j = 0; j < ny; j++) {
      const Y = camT + fy + (j + 0.5) * cell;
      if (sub[j * nx + i]) { if (j < top) top = j; s++; if (sub[j * nx + i] === 2) town++; continue; }
      if (Y > 0) fore++;
      else if (Y > surf) fill++;
    }
  }
  const n = nx * ny;
  return { subject: s / n, filler: fill / n, fore: fore / n, sky: top / ny, town: town / n, top: isFinite(yTop) ? (yTop - camT - fy) / fh : 1 };
}
