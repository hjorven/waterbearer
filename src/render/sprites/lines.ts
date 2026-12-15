// Channel lane structures that run across the panorama: arched channel (2 storeys from 10 pieces),
// great channel under construction, pressure pipe, double aqueduct (3 storeys), qanat shafts (oasis).
// Geometry helpers are shared with water.ts so the water drawn per frame fits the troughs exactly.
import { elev, riverNotch } from '../terrain';
import { hasUp, lineElev, type Line, type World } from '../world';
import { BS, H, INK, LW, PAPER, SL, V, archPath, detail, mat, rect, type Ctx, type Scale, ey } from '../paint';

export function spanPx(l: Line, sc: Scale): number {
  const m = l.k === 'aqueduct' ? 22 : 15;
  return Math.max(l.k === 'aqueduct' ? 12 : 9, Math.round(m * sc.S * Math.sqrt(sc.E)));
}

export function troughH(l: Line, sc: Scale): number {
  return Math.max(4, Math.min(14, Math.round(1.2 * sc.S * sc.B * l.size)));
}

export function rimY(l: Line, X: number, sc: Scale): number {
  return -ey(lineElev(l, X / sc.S), sc);
}

export function groundY(w: World, X: number, sc: Scale): number {
  const x = X / sc.S;
  return -ey(elev(w.land, x), sc) + Math.round(riverNotch(w.land, x) * sc.S * sc.E);
}

/** Pixel columns covered by a line (x range in art px). */
export function lineCols(l: Line, sc: Scale): [number, number] {
  const a = Math.round(l.x0 * sc.S);
  const b = Math.round(l.x1 * sc.S);
  return [a, a + Math.round((b - a) * l.built)];
}

/** Depth of the running water in a full trough (art px): the lower part, under the inner wall. */
export function waterDepth(th: number): number {
  return Math.max(1, Math.min(th - 1, Math.round(th * 0.4)));
}

/** Second (lower) trough of the double aqueduct: offset below the upper one. */
export function aqLowerOff(l: Line, sc: Scale): number {
  const th = troughH(l, sc);
  return th + Math.max(3, Math.round(th * 0.6)) + Math.max(4, Math.round(spanPx(l, sc) * 0.45));
}

export const PIPE_DY = 0.9; // metres above ground

/** Parallel pipes drawn (only when there is room for them). */
export function pipeCount(l: Line, sc: Scale): number {
  return pipeTube(sc) >= 3 ? l.n : 1;
}

export function pipeTube(sc: Scale): number {
  return Math.max(2, Math.min(6, Math.round(0.7 * sc.S * sc.B)));
}

/** Pipe centre line at an art column (follows the ground). */
export function pipeY(w: World, _l: Line, X: number, sc: Scale, k: number): number {
  const x = X / sc.S;
  const e = elev(w.land, x) + PIPE_DY;
  return -ey(e, sc) + k * (pipeTube(sc) + 3);
}

function drawArches(g: Ctx, w: World, l: Line, sc: Scale, X0: number, X1: number) {
  const sp = spanPx(l, sc);
  const d = detail(sp);
  const lw = LW[d];
  const th = troughH(l, sc);
  const [ca, cb] = lineCols(l, sc);
  const mortar = hasUp(w, 'limeMortar');
  const iFrom = Math.max(0, Math.floor((X0 - ca) / sp) - 1);
  const iTo = Math.ceil((Math.min(X1, cb) - ca) / sp) + 1;
  for (let i = iFrom; i <= iTo; i++) {
    const xa = ca + i * sp;
    const xb = Math.min(cb, xa + sp);
    if (xa >= cb) break;
    const mid = (xa + xb) / 2;
    const top = rimY(l, mid, sc);
    const par = Math.max(2, Math.round(th * 0.6));
    const deck = top + th + par;
    const gy = Math.max(groundY(w, xa, sc), groundY(w, xb, sc));
    const hgt = gy - deck;
    if (hgt < 4) {
      // conduit on the ground or through the hill
      rect(g, xa, deck - par, xb - xa, Math.max(par, gy - deck + par), mat(V, 0.45));
      continue;
    }
    // masonry body (hatched only where it is big enough to read)
    g.fillStyle = d <= 1 ? mat(V, 0.3) : PAPER;
    g.fillRect(xa, deck, xb - xa, hgt + 2);
    if (mortar && d <= 2) {
      g.fillStyle = PAPER;
      for (let y = deck + 3; y < gy; y += Math.max(4, Math.round(sp / 6))) g.fillRect(xa, y, xb - xa, 1);
    }
    // storeys
    const n = l.storeys;
    const fr = n === 3 ? [0.16, 0.34, 0.5] : n === 2 ? [0.42, 0.58] : [1];
    let yTop = deck;
    const pw = Math.max(1, Math.round(sp * 0.13));
    for (let s = 0; s < n; s++) {
      const sh = Math.round(hgt * fr[s]);
      const yBot = s === n - 1 ? gy + 2 : yTop + sh;
      const sub = n === 3 && s === 0 ? 3 : 1;
      const ssp = (xb - xa) / sub;
      g.beginPath();
      for (let k = 0; k < sub; k++) {
        const a = xa + k * ssp + pw;
        const b = xa + (k + 1) * ssp - pw;
        if (b - a < 2) continue;
        const r = (b - a) / 2;
        const spring = Math.min(yBot - 1, yTop + Math.max(1, Math.round(sh * 0.08)) + r);
        archPath(g, a, b, spring, yBot - (s === n - 1 ? 0 : Math.max(1, lw)));
      }
      // review 3b: the openings show the far land as a light hatch (a void in the engraving, not a cut-out
      // of blank paper)
      g.fillStyle = mat(H, 0.05);
      g.fill();
      g.strokeStyle = INK;
      g.lineWidth = 1;
      g.stroke();
      // shade the right inner face of each opening
      if (d <= 1 && sub === 1) {
        g.fillStyle = mat(SL, 0.6);
        g.fillRect(xb - pw - Math.max(1, Math.round(sp * 0.06)), yTop + Math.round(sh * 0.5), Math.max(1, Math.round(sp * 0.06)), yBot - yTop - Math.round(sh * 0.5));
      }
      // string course
      if (s < n - 1) rect(g, xa, yBot - Math.max(1, lw), xb - xa, Math.max(1, lw), INK);
      yTop = yBot;
    }
    // outline sides of the run ends
    if (i === 0) rect(g, xa, deck, lw, hgt, INK);
    if (xb === cb && l.built >= 1) rect(g, xb - lw, deck, lw, hgt, INK);
  }
  // trough and parapet, per column so the water fits exactly
  const xs = Math.max(X0, ca);
  const xe = Math.min(X1, cb);
  for (let X = xs; X < xe; X++) {
    const y = rimY(l, X, sc);
    const par = Math.max(2, Math.round(th * 0.6));
    g.fillStyle = INK;
    g.fillRect(X, y - lw, 1, lw);
    // the far inner wall of the trough, hatched; the water runs in its lower part (water.ts)
    g.fillStyle = mat(BS, 0.45);
    g.fillRect(X, y, 1, th);
    g.fillStyle = INK;
    g.fillRect(X, y + th, 1, lw);
    g.fillStyle = mat(V, 0.5);
    g.fillRect(X, y + th + lw, 1, par - lw);
    g.fillStyle = INK;
    g.fillRect(X, y + th + par - 1, 1, 1);
    if (l.k === 'aqueduct') {
      const y2 = y + aqLowerOff(l, sc);
      g.fillStyle = INK;
      g.fillRect(X, y2 - lw, 1, lw);
      g.fillStyle = mat(BS, 0.45);
      g.fillRect(X, y2, 1, th);
      g.fillStyle = INK;
      g.fillRect(X, y2 + th, 1, lw);
    }
  }
  if (xe > xs) {
    // trough ends
    if (xs === ca) rect(g, ca - lw, rimY(l, ca, sc) - lw, lw, th + 2 * lw, INK);
    if (xe === cb && l.built >= 1) rect(g, cb, rimY(l, cb, sc) - lw, lw, th + 2 * lw, INK);
  }
}

function drawQanat(g: Ctx, w: World, l: Line, sc: Scale, X0: number, X1: number) {
  const sp = spanPx(l, sc) * 2;
  const [ca, cb] = lineCols(l, sc);
  for (let X = ca + Math.floor(sp / 2); X < cb; X += sp) {
    if (X < X0 - sp || X > X1 + sp) continue;
    const gy = groundY(w, X, sc);
    const r = Math.max(3, Math.round(sp * 0.22));
    g.beginPath();
    g.ellipse(X, gy, r, r * 0.55, 0, Math.PI, 0);
    g.closePath();
    g.fillStyle = mat(BS, 0.45);
    g.fill();
    g.strokeStyle = INK;
    g.lineWidth = 1;
    g.stroke();
    // shaft opening (water shows here, per frame)
    rect(g, X - Math.max(1, Math.round(r * 0.35)), gy - Math.round(r * 0.4), Math.max(3, Math.round(r * 0.7)), Math.round(r * 0.4) + 2, INK);
  }
}

function drawPipe(g: Ctx, w: World, l: Line, sc: Scale, X0: number, X1: number) {
  const tp = pipeTube(sc);
  const [ca, cb] = lineCols(l, sc);
  const xs = Math.max(X0, ca);
  const xe = Math.min(X1, cb);
  for (let k = 0; k < pipeCount(l, sc); k++) {
    for (let X = xs; X < xe; X++) {
      const a = pipeY(w, l, X, sc, k);
      const b = pipeY(w, l, X + 1, sc, k);
      const lo = Math.min(a, b) - (tp >> 1);
      const hi = Math.max(a, b) + tp - (tp >> 1);
      g.fillStyle = INK;
      g.fillRect(X, lo - 1, 1, hi - lo + 2);
      g.fillStyle = PAPER;
      g.fillRect(X, lo, 1, hi - lo);
    }
    // supports every few metres
    const step = Math.max(8, Math.round(12 * sc.S));
    for (let X = ca - (ca % step) + step; X < cb; X += step) {
      if (X < X0 || X >= X1) continue;
      const y = pipeY(w, l, X, sc, k) + tp - (tp >> 1) + 1;
      rect(g, X, y, 1, Math.max(1, groundY(w, X, sc) - y + k * (tp + 3)), INK);
    }
  }
}

export function drawLine(g: Ctx, w: World, l: Line, sc: Scale, X0: number, X1: number) {
  if (l.k === 'pipe') drawPipe(g, w, l, sc, X0, X1);
  else if (l.qanat) drawQanat(g, w, l, sc, X0, X1);
  else drawArches(g, w, l, sc, X0, X1);
}
