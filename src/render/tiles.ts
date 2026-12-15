// World tiles (design 3.3, 5.5): static layers painted into the material buffer and engraved once
// per zoom level. Near layer: terrain, buildings, foreground (transparent sky). Far layer: sky band
// and the far silhouette, shared by all zoom levels (parallax 0.3).
import type { LandId } from '../core/config';
import { engrave, type EngraveResult } from './engrave';
import { BS, FG, H, INK, PAPER, SL, V, WATER, box, ey, farLift, farScale, line, mat, poly, rect, setUnit, trickleY, type Ctx, type Scale } from './paint';
import { drawLine, groundY } from './sprites/lines';
import { drawObj, objSpan } from './sprites/index';
import { elev, farProfile, riverNotch, townBack } from './terrain';
import { hasUp, type Line, type World } from './world';

export const TILE = 512;

export interface TileReq {
  layer: 'n' | 'f';
  tx: number;
  ty: number;
  sc: Scale;
  flat: boolean;
  skip?: number[]; // object ids not drawn (still growing)
}

export const LINE_ROW: Record<Line['k'], number> = { aqueduct: 8.5, channel: 3.5, pipe: 0.5 };

function paintTerrain(g: Ctx, w: World, sc: Scale, X0: number, X1: number) {
  const step = 2;
  const prof: number[] = [];
  for (let X = X0 - step; X <= X1 + step; X += step) {
    const x = X / sc.S;
    const b = townBack(w.land, x, w.back ?? 1);
    prof.push(X, b > 0 ? -ey(elev(w.land, x) + b, sc) : groundY(w, X, sc));
  }
  // hill body (paper) and the valley floor below
  g.beginPath();
  g.moveTo(X0 - step, 4000);
  for (let i = 0; i < prof.length; i += 2) g.lineTo(prof[i], Math.min(prof[i + 1], 0));
  g.lineTo(X1 + step, 4000);
  g.closePath();
  g.fillStyle = PAPER;
  g.fill();
  // shaded crest band under the ridge line ('\' hatching, ground and slope)
  const band = Math.max(6, Math.round(sc.pitch * 3));
  g.beginPath();
  for (let i = 0; i < prof.length; i += 2) g.lineTo(prof[i], Math.min(prof[i + 1], 0));
  for (let i = prof.length - 2; i >= 0; i -= 2) g.lineTo(prof[i], Math.min(0, Math.min(prof[i + 1], 0) + band));
  g.closePath();
  g.fillStyle = mat(BS, 0.34);
  g.fill();
  // body of the hills above the valley floor (review H1: no blank paper shapes; review 3: no wallpaper):
  // on the town side a few scattered terraces, each a short patch of its own kind (a row of olive trees,
  // vine stakes, or a bare dry-stone wall), between them open slope with a tuft now and then; on the
  // source side broken contour lines and shrubs
  {
    const c = sc.cp ?? 1;
    const u = sc.u ?? 1;
    const tsp = Math.max(12, Math.round(21 * c));
    const thin = Math.max(1, Math.round(u * 0.6));
    const hs = (a: number, b: number) => (Math.imul(a * 73856093 ^ b * 19349663, 2654435761) >>> 0) / 4294967296;
    const pw = 120 * c; // patch scale
    const terr = (X: number, k: number) => k <= 7 && vnoise(X / pw, k * 3 + 1) > 0.72;
    const kind = (X: number, k: number) => hs(Math.floor(X / (pw * 1.7)), k * 5 + 3); // < .45 olives, < .75 vines, else wall
    const wob = (X: number, k: number) => Math.round(2 * c * Math.sin(X / (31 * c) + k * 1.7) + 1.5 * c * Math.sin(X / (11 * c) + k));
    for (let i = 0; i < prof.length; i += 2) {
      const X = prof[i];
      const top = Math.min(0, prof[i + 1]) + band;
      if (top >= -tsp) continue;
      const town = X > 0;
      for (let k = 1; -k * tsp > top + 2 * c; k++) {
        const y = -k * tsp + wob(X, k);
        if (town ? !terr(X, k) : hs(Math.floor((X + k * 11 * c) / (26 * c)), k) > 0.4) continue;
        rect(g, X, y, step, thin, INK);
        if (town) rect(g, X, y + thin, step, Math.max(2, Math.round((kind(X, k) > 0.75 ? 4.4 : 3) * c)), mat(BS, 0.42));
      }
    }
    const ts = Math.max(5, Math.round(8 * c));
    for (let X = X0 - (X0 % ts) - ts; X < X1 + ts; X += ts) {
      const x = X / sc.S;
      const top = Math.min(0, -ey(elev(w.land, x) + townBack(w.land, x, w.back ?? 1), sc)) + band;
      for (let k = 1; -k * tsp > top + tsp; k++) {
        const h = hs(Math.floor(X / ts), k + 77);
        const y = -k * tsp + wob(X, k);
        if (X > 0 && terr(X, k)) {
          const kd = kind(X, k);
          if (kd < 0.45) {
            // a loose row of olive trees on the terrace
            if (h > 0.45) continue;
            const r = Math.max(2, Math.round((2.2 + hs(X, k) * 1.4) * c));
            g.beginPath();
            g.ellipse(X, y - r, r * 1.2, r, 0, 0, Math.PI * 2);
            g.fillStyle = mat(V, 0.55);
            g.fill();
            g.strokeStyle = INK;
            g.lineWidth = thin;
            g.stroke();
          } else if (kd < 0.75) {
            // vine stakes
            if (h > 0.8) continue;
            rect(g, X, y - Math.round(4 * c), thin, Math.round(4 * c), INK);
            if (h < 0.4) rect(g, X - Math.round(c), y - Math.round(3 * c), Math.round(2.4 * c), thin, INK);
          }
        } else if (h < (X > 0 ? 0.1 : 0.12)) {
          // grass tufts and a stone now and then on the open slope
          const yy = y + Math.round(h * tsp * 2);
          if (yy <= top + c * 3) continue;
          if (h < 0.03) {
            g.beginPath();
            g.ellipse(X, yy - c, 2 * c, 1.2 * c, 0, 0, Math.PI * 2);
            g.fillStyle = mat(BS, 0.4);
            g.fill();
          } else {
            rect(g, X, yy - Math.round(2 * c), thin, Math.round(2 * c), INK);
            rect(g, X + Math.round(1.6 * c), yy - Math.round(3 * c), thin, Math.round(3 * c), INK);
            rect(g, X + Math.round(3.2 * c), yy - Math.round(1.6 * c), thin, Math.round(1.6 * c), INK);
          }
        }
      }
    }
  }
  // rock faces where the ground is steep (cliff town, terrace walls): vertical hatching
  for (let i = 2; i < prof.length - 2; i += 2) {
    const dy = prof[i + 3] - prof[i + 1];
    if (Math.abs(dy) < 3 * step) continue;
    const y0 = Math.min(prof[i + 1], prof[i + 3]);
    // a band of rock below the edge, not a column down to the valley floor
    rect(g, prof[i], y0, step, Math.max(0, Math.min(-y0, Math.abs(dy) + Math.round(18 * (sc.cp ?? 1)))), mat(V, 0.5));
  }
  // the ground the front row stands on, where the town hill rises behind it
  {
    g.beginPath();
    let on = false;
    for (let X = X0 - step; X <= X1 + step; X += step) {
      const x = X / sc.S;
      if (townBack(w.land, x, w.back ?? 1) <= 0.5) { on = false; continue; }
      const y = groundY(w, X, sc);
      if (!on) g.moveTo(X, y); else g.lineTo(X, y);
      on = true;
    }
    g.strokeStyle = INK;
    g.lineWidth = Math.max(1, Math.round(sc.u ?? 1));
    g.stroke();
  }
  // ridge outline
  g.beginPath();
  for (let i = 0; i < prof.length; i += 2) g.lineTo(prof[i], prof[i + 1]);
  g.strokeStyle = INK;
  g.lineWidth = 2;
  g.stroke();
  // river bed (river land): natural water, hatched with a surface line in water colour
  // plan v2 a.1: at a low level a wide dry gravel bed with steep hatched banks and a thin trickle
  // far below; the flat water surface rises with w.river (quantised, so tiles re-raster in steps)
  if (w.land === 'river') {
    const ndMax = Math.round(riverNotch(w.land, -130) * sc.S * sc.E);
    const lr = Math.max(0, Math.min(1, (w.river - 0.12) / 0.88));
    const surf = Math.min(ndMax - 2, Math.round(ndMax - ndMax * 0.65 * lr));
    for (let X = X0; X < X1; X++) {
      const nd = Math.round(riverNotch(w.land, X / sc.S) * sc.S * sc.E);
      if (nd < 3) continue;
      if (lr >= 1) {
        const wy = Math.round(nd * 0.35);
        rect(g, X, wy, 1, nd - wy, mat(H, 0.4));
        rect(g, X, wy, 1, 3, WATER);
        continue;
      }
      const slope = Math.abs(riverNotch(w.land, (X + 2) / sc.S) - riverNotch(w.land, (X - 2) / sc.S)) * sc.S * sc.E / 4;
      // steep banks: back-slash hatching under the bank line
      if (slope > 0.35) rect(g, X, Math.max(0, nd - Math.max(4, Math.round(nd * 0.3))), 1, Math.max(4, Math.round(nd * 0.3)), mat(BS, 0.38));
      if (nd > surf) {
        rect(g, X, surf, 1, nd - surf, lr > 0.25 ? mat(H, 0.4) : WATER);
        rect(g, X, surf, 1, Math.min(nd - surf, lr > 0.25 ? 3 : 2), WATER);
      } else {
        // gravel: dots and short strokes on the dry bed
        const hh = ((X * 2654435761) >>> 0) / 4294967296;
        const gb = Math.max(3, Math.round(nd * 0.22));
        if (hh < 0.34) rect(g, X, nd - 1 - Math.floor(hh * 3 * gb), hh < 0.1 ? 2 : 1, 1, INK);
      }
    }
  }
  // scattered rock strokes on the slopes
  for (let X = X0 - (X0 % 23) - 23; X < X1; X += 23) {
    const h = ((X * 2654435761) >>> 0) / 4294967296;
    const gy = groundY(w, X, sc);
    if (gy > -12 || h > 0.45) continue;
    const yy = gy + band + 4 + Math.round(h * 30);
    if (yy > -2) continue;
    g.strokeStyle = INK;
    g.lineWidth = 1;
    g.beginPath();
    g.moveTo(X, yy);
    g.lineTo(X + 6 + h * 8, yy + 2 + h * 3);
    g.stroke();
  }
}

/** Hash 0..1 of an integer. */
function hsh(n: number): number {
  return (Math.imul(n | 0, 2654435761) >>> 0) / 4294967296;
}

/** Smooth value noise 0..1. */
export function vnoise(x: number, seed = 0): number {
  const i = Math.floor(x);
  const f = x - i;
  const a = hsh(i * 7919 + seed * 104729 + 13);
  const b = hsh((i + 1) * 7919 + seed * 104729 + 13);
  return a + (b - a) * f * f * (3 - 2 * f);
}

/** Lower edge of the river bank (art y) at world art x. */
export function bankFoot(X: number, sc: Scale): number {
  const c = sc.cp ?? 1;
  return Math.round(sc.fg * (FG.bank + 0.07 * (vnoise(X / (34 * c), 1) - 0.5)));
}

/** Top edge of the near bank in front (art y) at world art x. */
export function nearEdge(X: number, sc: Scale): number {
  const c = sc.cp ?? 1;
  return Math.round(sc.fg * (FG.near + 0.09 * (vnoise(X / (52 * c), 2) - 0.5) + 0.025 * (vnoise(X / (9 * c), 3) - 0.5)));
}

/** Water surface of the river at level lr (0 = trickle, 1 = full), art y; null at the trickle. */
function riverSurface(sc: Scale, lr: number): number | null {
  if (lr < 0.2) return null;
  const lo = Math.round(sc.fg * FG.trickle);
  const hi = Math.round(sc.fg * (FG.bank + 0.06));
  return Math.round(lo + (hi - lo) * Math.min(1, (lr - 0.2) / 0.8));
}

/**
 * Foreground below the valley floor (review H1/H2): the path along the town, the steep hatched river
 * bank with old water marks and a quay wall under the town, the wide dry gravel bed with mud cracks,
 * stones, a stranded boat and the thin trickle far below, and a dark near bank with grass and reeds in
 * front that frames the plate. At a high river level the bed fills with hatched water.
 */
export function paintForeground(g: Ctx, w: World, sc: Scale, X0: number, X1: number) {
  const fg = sc.fg;
  const c = sc.cp ?? 1;
  const u = sc.u ?? 1;
  const W = X1 - X0;
  const lr = Math.max(0, Math.min(1, (w.river - 0.12) / 0.88));
  const yPath = Math.max(2, Math.round(fg * FG.path));
  const step = Math.max(1, Math.round(c));
  const townX = Math.round(2 * sc.S);
  // --- path along the town: edge line, tufts or cobbles
  if (hasUp(w, 'pavedPaths')) {
    const cs = Math.max(4, Math.round(4 * c));
    for (let y = 2, r = 0; y < yPath - 1; y += Math.max(2, Math.round(cs * 0.6)), r++) {
      for (let X = X0 - (X0 % cs) + (r % 2) * (cs >> 1); X < X1; X += cs) rect(g, X, y, Math.max(1, Math.round(u * 0.8)), Math.max(1, Math.round(cs * 0.4)), INK);
    }
  } else {
    const ts = Math.max(9, Math.round(13 * c));
    for (let X = X0 - (X0 % ts); X < X1; X += ts) {
      const h = hsh(X * 3 + 1);
      if (h > 0.6) continue;
      const y = Math.round(yPath * (0.35 + h * 0.5));
      rect(g, X, y, Math.max(1, Math.round(u * 0.7)), Math.max(1, Math.round(2 * c)), INK);
      rect(g, X + Math.round(2 * c), y - Math.round(c * 0.6), Math.max(1, Math.round(u * 0.7)), Math.max(1, Math.round(2.6 * c)), INK);
    }
  }
  // --- the bank: hatched slope, darker towards its foot; quay wall under the town
  for (let X = X0 - (X0 % step); X < X1; X += step) {
    const yb = bankFoot(X, sc);
    const mid = Math.round(yPath + (yb - yPath) * 0.45);
    rect(g, X, yPath, step, mid - yPath, mat(BS, X > townX ? 0.18 : 0.26));
    rect(g, X, mid, step, yb - mid, mat(BS, 0.4));
  }
  if (X1 > townX) {
    // quay wall: courses of dressed stone under the town, upper part of the bank
    const xa = Math.max(X0, townX);
    const wallB = Math.round(yPath + (fg * FG.bank - yPath) * 0.5);
    const course = Math.max(3, Math.round(3.4 * c));
    const joint = Math.max(6, Math.round(10 * c));
    rect(g, xa, yPath, X1 - xa, wallB - yPath, mat(H, 0.1));
    for (let y = yPath + course, r = 0; y < wallB; y += course, r++) {
      rect(g, xa, y, X1 - xa, Math.max(1, Math.round(u * 0.6)), INK);
      for (let X = xa - (xa % joint) + (r % 2) * (joint >> 1); X < X1; X += joint) if (X >= xa) rect(g, X, y - course, Math.max(1, Math.round(u * 0.6)), course, INK);
    }
    rect(g, xa, wallB, X1 - xa, Math.max(1, Math.round(u)), INK);
  }
  // old water marks across the bank: the river used to stand here (paper gap with a dotted ink line)
  for (const [fr, dot] of [[0.6, 2], [0.82, 3]] as const) {
    const dl = Math.max(2, Math.round(2 * c));
    for (let X = X0 - (X0 % step); X < X1; X += step) {
      const yb = bankFoot(X, sc);
      const y = Math.round(yPath + (yb - yPath) * fr);
      rect(g, X, y - Math.round(c * 0.5), step, Math.max(1, Math.round(1.3 * c)), PAPER);
      if (Math.floor(X / (dot * dl)) % 2 === 0) rect(g, X, y, step, Math.max(1, Math.round(u * 0.6)), INK);
    }
  }
  // ink lines: top of the bank (path edge) and its foot
  rect(g, X0, yPath, W, Math.max(1, Math.round(u)), INK);
  for (let X = X0 - (X0 % step); X < X1; X += step) rect(g, X, bankFoot(X, sc), step, Math.max(1, Math.round(u * 0.7)), INK);
  // steps cut into the bank, leading down from the town to where the water was
  {
    const sx = Math.round(30 * sc.S);
    const yb = bankFoot(sx, sc);
    const n = Math.max(4, Math.round((yb - yPath) / Math.max(3, 3 * c)));
    const tread = Math.max(2, Math.round(3.2 * c));
    if (sx + n * tread > X0 && sx < X1) {
      for (let i = 0; i < n; i++) {
        const y = Math.round(yPath + ((yb - yPath) * i) / n);
        const h = Math.round((yb - yPath) / n);
        rect(g, sx + i * tread, y, Math.max(tread * 2, Math.round(9 * c)), h, PAPER);
        rect(g, sx + i * tread, y, Math.max(tread * 2, Math.round(9 * c)), Math.max(1, Math.round(u * 0.6)), INK);
        rect(g, sx + i * tread, y, Math.max(1, Math.round(u * 0.6)), h, INK);
      }
    }
  }
  // --- the dry bed: gravel, mud cracks, stones
  const surf = riverSurface(sc, lr);
  const gs = Math.max(2, Math.round(1.6 * c));
  for (let X = X0 - (X0 % gs); X < X1; X += gs) {
    const yb = bankFoot(X, sc) + Math.max(2, Math.round(2 * c));
    const yn = nearEdge(X, sc);
    const span = yn - yb;
    if (span <= 2) continue;
    const n = Math.max(1, Math.round(span / Math.max(3, 4 * c)));
    for (let k = 0; k < n; k++) {
      const h = hsh(X * 131 + k * 7);
      const t = (k + hsh(X * 17 + k)) / n;
      // denser and coarser towards the viewer
      if (h > 0.25 + 0.4 * t) continue;
      const y = Math.round(yb + span * t);
      if (surf !== null && y >= surf) continue;
      const d = h < 0.08 ? Math.max(2, Math.round(1.6 * c)) : Math.max(1, Math.round(0.9 * c));
      rect(g, X, y, d, Math.max(1, Math.round(d * 0.7)), INK);
    }
  }
  // mud cracks where the water receded, along the trickle: short crooked lines that meet at angles
  {
    const lwc = Math.max(1, Math.round(u * 0.55));
    g.strokeStyle = INK;
    g.lineWidth = lwc;
    const cw = Math.max(5, Math.round(7 * c));
    const band = Math.round(sc.fg * 0.13);
    for (let i = Math.floor(X0 / cw) - 2; i * cw < X1 + 2 * cw; i++) {
      if (vnoise(i / 9, 4) < 0.45) continue;
      const Xc = i * cw;
      const yt = trickleY(Xc, sc);
      for (let r = 0; r < 4; r++) {
        const h1 = hsh(i * 977 + r * 131 + 7);
        const h2 = hsh(i * 613 + r * 37 + 5);
        const side = r % 2 ? 1 : -1;
        const y = Math.round(yt + side * (Math.round(3 * c) + h1 * band));
        if (surf !== null && y >= surf) continue;
        const x = Xc + Math.round(h2 * cw);
        const a = (h1 - 0.5) * 0.9;
        const l1 = (4 + 5 * h2) * c;
        g.beginPath();
        g.moveTo(x, y);
        const xm = x + Math.cos(a) * l1;
        const ym = y + Math.sin(a) * l1 * 0.45;
        g.lineTo(xm, ym);
        g.lineTo(xm + Math.cos(a + 0.9 * side) * l1 * 0.7, ym + Math.sin(a + 0.9 * side) * l1 * 0.35);
        if (h2 < 0.5) {
          g.moveTo(xm, ym);
          g.lineTo(xm + Math.cos(a - 1.2) * l1 * 0.5, ym - Math.abs(Math.sin(a - 1.2)) * l1 * 0.3);
        }
        g.stroke();
      }
    }
  }
  // stones on the bed
  {
    const ss2 = Math.max(16, Math.round(31 * c));
    for (let X = X0 - (X0 % ss2) - ss2; X < X1 + ss2; X += ss2) {
      const h = hsh(X * 7 + 3);
      if (h > 0.4) continue;
      const yb = bankFoot(X, sc);
      const yn = nearEdge(X, sc);
      const y = Math.round(yb + (yn - yb) * (0.15 + 0.8 * hsh(X * 11 + 5)));
      if (surf !== null && y >= surf) continue;
      const r = Math.max(2, Math.round((1.6 + 3 * h) * c * (0.6 + 0.6 * (y - yb) / Math.max(1, yn - yb))));
      g.beginPath();
      g.ellipse(X, y - r * 0.4, r * 1.4, r * 0.7, 0, 0, Math.PI * 2);
      g.fillStyle = mat(BS, 0.3);
      g.fill();
      g.strokeStyle = INK;
      g.lineWidth = Math.max(1, Math.round(u * 0.7));
      g.stroke();
    }
  }
  // the trickle (or the rising water)
  const tw = Math.max(2, Math.round(1.5 * c));
  if (surf === null) {
    for (let X = X0; X < X1; X++) {
      const y = trickleY(X, sc);
      const x = X / c;
      const pool = Math.max(0, Math.sin(x * 0.011 + 0.6) - 0.82) * 5.5; // small pools where the bed is lowest
      const ww = tw + Math.round(pool * 6 * c);
      rect(g, X, y - (ww >> 1), 1, ww, WATER);
    }
  } else {
    for (let X = X0 - (X0 % step); X < X1; X += step) {
      const yn = nearEdge(X, sc);
      if (yn > surf) rect(g, X, surf, step, yn - surf, mat(H, 0.4));
    }
    rect(g, X0, surf, W, Math.max(2, Math.round(1.6 * c)), WATER);
    const rs = Math.max(10, Math.round(23 * c));
    for (let X = X0 - (X0 % rs); X < X1; X += rs) {
      const h = hsh(X * 5 + 9);
      const y = Math.round(surf + Math.round(4 * c) + h * fg * 0.18);
      rect(g, X, y, Math.round((6 + 10 * h) * c), Math.max(1, Math.round(c)), WATER);
    }
  }
  // a stranded boat on the dry bed (only while the river is low)
  if (lr < 0.5) {
    for (const xm of [21, -58, 140, -210]) {
      const L = Math.max(Math.round(16 * c), Math.min(Math.round(56 * c), Math.round(7 * sc.S * Math.sqrt(sc.B))));
      const X = Math.round(xm * sc.S);
      if (X + L < X0 || X - L > X1) continue;
      const yb = bankFoot(X, sc);
      const yn = nearEdge(X, sc);
      const y = Math.round(yb + (yn - yb) * 0.5);
      const hh = Math.max(3, Math.round(L * 0.2));
      const tilt = Math.round(L * 0.06);
      // shadow, hull, gunwale, ribs
      rect(g, X - L / 2, y + 1, L, Math.max(1, Math.round(hh * 0.25)), mat(H, 0.7));
      poly(g, [X - L / 2, y - hh - tilt, X + L / 2, y - hh + tilt, X + L * 0.36, y, X - L * 0.4, y], mat(V, 0.42), Math.max(1, Math.round(u)));
      line(g, X - L / 2, y - hh - tilt + Math.max(1, Math.round(u)), X + L / 2, y - hh + tilt + Math.max(1, Math.round(u)), Math.max(1, Math.round(u * 0.6)));
      for (let i = 1; i < 4; i++) {
        const rx = X - L * 0.4 + (L * 0.76 * i) / 4;
        rect(g, rx, y - hh + Math.round(tilt * ((rx - X) / (L / 2))), Math.max(1, Math.round(u * 0.6)), hh, INK);
      }
    }
  }
  // lagoon under the town: brackish water hatched until the gravel filter is bought
  if (w.land === 'lagoon') {
    const xa = Math.max(X0, Math.round(6 * sc.S));
    const xb = Math.min(X1, Math.round(620 * sc.S));
    if (xb > xa) {
      const top = -Math.round(1.2 * sc.S * sc.E);
      const yb = Math.round(fg * FG.bank);
      if (hasUp(w, 'gravelFilter')) rect(g, xa, top, xb - xa, yb - top, WATER);
      else {
        rect(g, xa, top, xb - xa, yb - top, mat(H, 0.32));
        rect(g, xa, top, xb - xa, 3, WATER);
      }
    }
  }
  // --- the near bank in front: dark hatched earth with grass and reeds; it runs on below the frame
  const deep = Math.round(fg * 2.4) + Math.round(80 * c);
  for (let X = X0 - (X0 % step); X < X1; X += step) {
    const yn = nearEdge(X, sc);
    const y2 = yn + Math.round(fg * 0.1);
    rect(g, X, yn, step, y2 - yn, mat(BS, 0.58));
    rect(g, X, y2, step, deep - y2, mat(BS, 0.78));
  }
  for (let X = X0 - (X0 % step); X < X1; X += step) rect(g, X, nearEdge(X, sc) - Math.max(1, Math.round(u)) + 1, step, Math.max(1, Math.round(u)), INK);
  g.strokeStyle = INK;
  const gsp = Math.max(2, Math.round(2.6 * c));
  for (let X = X0 - (X0 % gsp) - gsp * 4; X < X1 + gsp * 4; X += gsp) {
    const h = hsh(X * 13 + 1);
    const clump = vnoise(X / (40 * c), 5);
    if (h > 0.25 + clump * 0.6) continue;
    const yn = nearEdge(X, sc);
    const len = Math.round((3 + 10 * h * clump + 4 * clump) * c);
    const lean = Math.round((hsh(X * 3 + 7) - 0.5) * len * 0.7);
    g.lineWidth = Math.max(1, Math.round(u * 0.7));
    g.beginPath();
    g.moveTo(X, yn + Math.round(c));
    g.quadraticCurveTo(X + lean * 0.2, yn - len * 0.6, X + lean, yn - len);
    g.stroke();
  }
  // reed clumps with heads
  const rsp = Math.max(30, Math.round(71 * c));
  for (let X = X0 - (X0 % rsp) - rsp; X < X1 + rsp; X += rsp) {
    if (hsh(X * 19 + 2) > 0.55) continue;
    const yn = nearEdge(X, sc);
    const n = 4 + Math.floor(hsh(X * 23) * 4);
    for (let i = 0; i < n; i++) {
      const xx = X + Math.round((i - n / 2) * 2.2 * c);
      const len = Math.round((14 + 14 * hsh(X * 29 + i)) * c);
      const lean = Math.round((hsh(X * 31 + i) - 0.4) * len * 0.35);
      g.lineWidth = Math.max(1, Math.round(u * 0.8));
      g.beginPath();
      g.moveTo(xx, yn + Math.round(2 * c));
      g.quadraticCurveTo(xx, yn - len * 0.5, xx + lean, yn - len);
      g.stroke();
      if (i % 2 === 0) {
        g.beginPath();
        g.ellipse(xx + lean, yn - len + Math.round(2.5 * c), Math.max(1, 1.1 * c), Math.max(2, 3 * c), lean * 0.02, 0, Math.PI * 2);
        g.fillStyle = INK;
        g.fill();
      }
    }
  }
}

export function paintNear(g: Ctx, w: World, sc: Scale, X0: number, Y0: number, Wd: number, Ht: number, skip?: Set<number>) {
  g.setTransform(1, 0, 0, 1, -X0, -Y0);
  const X1 = X0 + Wd;
  paintTerrain(g, w, sc, X0, X1);
  // structures, back to front
  const items: { row: number; draw: () => void }[] = [];
  for (const l of w.lines) items.push({ row: LINE_ROW[l.k], draw: () => drawLine(g, w, l, sc, X0, X1) });
  for (const o of w.objs) {
    if (skip && skip.has(o.id)) continue;
    const [a, b] = objSpan(o, sc);
    if (b < X0 || a > X1) continue;
    items.push({ row: o.row, draw: () => drawObj(g, o, sc, w) });
  }
  // stable sort: rows descending, keep insertion order otherwise
  items.map((it, i) => ({ it, i })).sort((p, q) => q.it.row - p.it.row || p.i - q.i).forEach((p) => {
    if (p.it.row < 0) return;
    p.it.draw();
  });
  if (Y0 + Ht > -sc.fg) paintForeground(g, w, sc, X0, X1);
  // foreground objects (wheels in the brook, stones by the path, treatment basins)
  for (const p of items) if (p.row < 0) p.draw();
}

/** League: which landscape the horizon shows at far X (segments to the left of the current town). */
export function farLand(land: LandId, league: readonly LandId[], X: number, seg: number): { land: LandId; j: number } {
  if (!league.length || X >= 0) return { land, j: 0 };
  const j = Math.min(league.length, Math.floor(-X / seg) + 1);
  return { land: league[j - 1], j };
}

export function paintFar(g: Ctx, land: LandId, sc: Scale, X0: number, Y0: number, Wd: number, Ht: number, league: readonly LandId[] = []) {
  g.setTransform(1, 0, 0, 1, -X0, -Y0);
  g.fillStyle = PAPER;
  g.fillRect(X0, Y0, Wd, Ht);
  const far = sc.far;
  const band = sc.band;
  const scale = farScale(sc);
  const seg = sc.farSeg ?? Math.round(900 * scale);
  const blend = Math.round(90 * scale);
  const prof = (X: number) => {
    const a = farLand(land, league, X, seg);
    let v = farProfile(a.land, X, scale);
    // soft joins between two landscapes
    const edge = -a.j * seg; // left edge of this segment
    if (league.length && a.j > 0 && a.j < league.length && X - edge < blend) {
      const b = farProfile(league[a.j], X, scale);
      const t = (X - edge) / blend;
      v = b + (v - b) * (t * t * (3 - 2 * t));
    } else if (league.length && X >= 0 && X < blend) {
      const b = farProfile(league[0], X, scale);
      const t = X / blend;
      v = b + (v - b) * (t * t * (3 - 2 * t));
    }
    return v;
  };
  const ridge = (X: number) => -farLift(sc, prof(X), farLand(land, league, X, seg).land);
  const c = sc.cp ?? 1;
  const u = sc.u ?? 1;
  const st = Math.max(1, Math.round(c));
  const xa = X0 - (X0 % st) - st;
  const xb = X0 + Wd + st;
  // the sea at the horizon (lagoon, also its piece of the league panorama):
  // hatched natural water with a water-coloured surface line
  const sy = -Math.round(far * 0.05);
  for (let X = X0; X < X0 + Wd; ) {
    const a = farLand(land, league, X, seg);
    const end = a.j === 0 ? X0 + Wd : Math.min(X0 + Wd, -(a.j - 1) * seg);
    if (a.land === 'lagoon') {
      rect(g, X, sy, end - X, -sy, mat(H, 0.3));
      rect(g, X, sy, end - X, 3, WATER);
    }
    X = Math.max(end, X + 1);
  }
  void band;
  const hh = (n: number) => (Math.imul(n | 0, 2654435761) >>> 0) / 4294967296;
  /** A Mediterranean tree on the horizon: a cypress (narrow) or a round pine, inked dark. */
  const tree = (X: number, y: number, size: number, n: number) => {
    const hgt = Math.max(3, Math.round(size));
    if (hh(n) < 0.45) poly(g, [X - hgt * 0.16, y, X, y - hgt, X + hgt * 0.16, y], mat(V, 0.75), 0);
    else {
      rect(g, X, y - hgt * 0.4, Math.max(1, Math.round(u * 0.6)), hgt * 0.4, INK);
      g.beginPath();
      g.ellipse(X, y - hgt * 0.62, hgt * 0.42, hgt * 0.3, 0, 0, Math.PI * 2);
      g.fillStyle = mat(V, 0.7);
      g.fill();
    }
  };
  // The land behind the town (review H1/H9): ranges staggered one in front of the other down to the
  // horizon, each a closed silhouette with an inked crest, a hatched band under it and shaded flanks
  // (light from the upper left). The far mountains keep the land's own profile; the nearer ranges carry
  // trees and, right at the horizon, strips of fields. No paper band floats in the sky.
  interface Range { y: (X: number) => number; crest: number; dir: number; tone: number; trees: number; fields: boolean; lw: number }
  const ranges: Range[] = [{ y: ridge, crest: 0.12, dir: SL, tone: 0.11, trees: 0, fields: false, lw: 1 }];
  if (land !== 'lagoon') {
    const R = (b: number, a: number, wl: number, seed: number) => (X: number) =>
      -Math.round(far * (b + a * (vnoise(X / (wl * c), seed) - 0.5) * 2 + a * 0.3 * (vnoise(X / (wl * 0.27 * c), seed + 1) - 0.5)));
    // review 3: three calm ranges (the far mountains, one middle range, the low hills at the horizon)
    // with long, gentle swells, not a stack of contour lines
    ranges.push({ y: R(0.4, 0.07, 340, 41), crest: 0.18, dir: BS, tone: 0.15, trees: 0.2, fields: false, lw: 0.8 });
    ranges.push({ y: R(0.12, 0.035, 230, 61), crest: 0.24, dir: BS, tone: 0.16, trees: 0.5, fields: true, lw: 0.9 });
  }
  for (const rg of ranges) {
    const cb = Math.max(3, Math.round(5.5 * c));
    for (let X = xa; X < xb; X += st) {
      const y = rg.y(X);
      if (y >= 0) continue;
      const slope = (rg.y(X + 7 * c) - rg.y(X - 7 * c)) / (14 * c);
      rect(g, X, y, st, -y + 2, PAPER);
      // review 2 H2: each range is a body, not a line in the sky: light horizontal hatching under the
      // crest that runs out downwards (aerial perspective), so no blank paper lies between the ranges
      const body = -y;
      const b1 = Math.round(body * 0.4);
      const b2 = Math.round(body * 0.75);
      rect(g, X, y + cb, st, Math.max(0, b1 - cb), mat(H, 0.08));
      rect(g, X, y + Math.max(cb, b1), st, Math.max(0, b2 - Math.max(cb, b1)), mat(H, 0.04));
      rect(g, X, y, st, cb, mat(rg.dir, rg.crest));
      if (slope > 0.06) {
        const dd = Math.round(Math.min(-y, 16 * c));
        rect(g, X, y + cb, st, dd - cb, mat(rg.dir, Math.min(rg.tone + slope * 0.12, 0.24)));
      }
    }
    g.beginPath();
    for (let X = xa; X <= xb; X += st) g.lineTo(X, rg.y(X));
    g.strokeStyle = INK;
    // review 3: at least 2 px, so the crest survives the engraving whole (a 1 px anti-aliased line broke
    // into loose dashes in the sky)
    g.lineWidth = Math.max(2, Math.round(u * rg.lw * 1.5));
    g.stroke();
    if (rg.trees > 0) {
      const ts = Math.max(3, Math.round(4.5 * c));
      for (let X = X0 - (X0 % ts) - ts * 3; X < xb + ts * 3; X += ts) {
        if (vnoise(X / (50 * c), 13 + rg.crest * 100) < 1 - rg.trees || hh(X) > 0.75) continue;
        tree(X + Math.round((hh(X + 3) - 0.5) * ts), rg.y(X) + Math.round(1.5 * c), (4 + 6 * hh(X + 1)) * c * (0.6 + rg.trees), X + 7);
      }
    }
  }
  // league: a tall marker on the horizon at every join (a tower with a pennant and a water line)
  for (let j = 0; j < league.length; j++) {
    const X = -j * seg;
    if (X < X0 - 40 || X > X0 + Wd + 40) continue;
    const base = ridge(X) + 2;
    const hT = Math.max(10, Math.round(far * 0.13));
    const wT = Math.max(4, Math.round(hT * 0.22));
    box(g, X - wT / 2, base - hT, wT, hT, mat(V, 0.55), 1);
    line(g, X, base - hT, X, base - hT - Math.round(hT * 0.45), 1);
    poly(g, [X, base - hT - Math.round(hT * 0.45), X + Math.round(hT * 0.5), base - hT - Math.round(hT * 0.36), X, base - hT - Math.round(hT * 0.27)], mat(H, 0.7), 1);
  }
}

export function renderTile(g: Ctx, w: World, r: TileReq): EngraveResult {
  const X0 = r.tx * TILE;
  const Y0 = r.ty * TILE;
  g.setTransform(1, 0, 0, 1, 0, 0);
  g.clearRect(0, 0, TILE, TILE);
  setUnit(r.sc.u ?? 1);
  if (r.layer === 'n') paintNear(g, w, r.sc, X0, Y0, TILE, TILE, r.skip ? new Set(r.skip) : undefined);
  else paintFar(g, w.land, r.sc, X0, Y0, TILE, TILE, w.league);
  g.setTransform(1, 0, 0, 1, 0, 0);
  const data = g.getImageData(0, 0, TILE, TILE).data;
  return engrave(data, TILE, TILE, { pitch: r.sc.pitch, ox: X0, oy: Y0, transparent: r.layer === 'n', flat: r.flat });
}

/** Signature of the objects that touch a tile column range (for cache invalidation). */
export function tileSig(w: World, sc: Scale, tx: number, skip: Set<number>): string {
  const X0 = tx * TILE;
  const X1 = X0 + TILE;
  let h = 0;
  for (const o of w.objs) {
    if (skip.has(o.id)) continue;
    const [a, b] = objSpan(o, sc);
    if (b < X0 || a > X1) continue;
    h = (Math.imul(h, 31) + o.id * 7 + Math.round(o.x * 10) + o.p * 131 + Math.round(o.e * 10)) | 0;
  }
  return `${w.sig}#${h}`;
}
