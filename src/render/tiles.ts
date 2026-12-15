// World tiles (design 3.3, 5.5): static layers painted into the material buffer and engraved once
// per zoom level. Near layer: terrain, buildings, foreground (transparent sky). Far layer: sky band
// and the far silhouette, shared by all zoom levels (parallax 0.3).
import type { LandId } from '../core/config';
import { engrave, type EngraveResult } from './engrave';
import { BS, H, INK, PAPER, SL, V, WATER, box, ey, farLift, line, mat, poly, rect, type Ctx, type Scale } from './paint';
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

const LINE_ROW: Record<Line['k'], number> = { aqueduct: 8.5, channel: 3.5, pipe: 0.5 };

function paintTerrain(g: Ctx, w: World, sc: Scale, X0: number, X1: number) {
  const step = 2;
  const prof: number[] = [];
  for (let X = X0 - step; X <= X1 + step; X += step) {
    const x = X / sc.S;
    const b = townBack(w.land, x);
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
  // rock faces where the ground is steep (cliff town, terrace walls): vertical hatching
  for (let i = 2; i < prof.length - 2; i += 2) {
    const dy = prof[i + 3] - prof[i + 1];
    if (Math.abs(dy) < 3 * step) continue;
    const y0 = Math.min(prof[i + 1], prof[i + 3]);
    rect(g, prof[i], y0, step, Math.max(0, -y0), mat(V, 0.5));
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

export function paintForeground(g: Ctx, w: World, sc: Scale, X0: number, X1: number) {
  const fg = sc.fg;
  const W = X1 - X0;
  // meadow tufts
  for (let X = X0 - (X0 % 17); X < X1; X += 17) {
    const h = ((X * 2246822519) >>> 0) / 4294967296;
    const y = Math.round(fg * (0.08 + h * 0.14));
    rect(g, X, y, 1, 2, INK);
    rect(g, X + 2, y - 1, 1, 3, INK);
  }
  // brook: natural water, ink hatching with a 3 px surface line in water colour; at a low level
  // (plan v2 a.1) a gravel bed between steep hatched banks with a thin trickle at the bottom
  const b0 = Math.round(fg * 0.28);
  const b1 = Math.round(fg * 0.44);
  const lr = Math.max(0, Math.min(1, (w.river - 0.12) / 0.88));
  if (lr >= 1) {
    rect(g, X0, b0, W, b1 - b0, mat(H, 0.42));
    rect(g, X0, b0, W, 3, WATER);
  } else {
    const surf = Math.min(b1 - 2, Math.round(b1 - (b1 - b0) * lr));
    rect(g, X0, b0, W, 1, INK);
    const bank = Math.max(3, Math.round((b1 - b0) * 0.3));
    rect(g, X0, b0 + 1, W, Math.min(bank, surf - b0 - 1), mat(BS, 0.36));
    for (let X = X0 - (X0 % 3); X < X1; X += 3) {
      const hh = ((X * 2246822519 + 77) >>> 0) / 4294967296;
      const y = b0 + bank + 2 + Math.floor(hh * Math.max(1, surf - b0 - bank - 3));
      if (y < surf - 1 && hh < 0.7) rect(g, X, y, hh < 0.2 ? 2 : 1, 1, INK);
    }
    rect(g, X0, surf, W, b1 - surf, lr > 0.25 ? mat(H, 0.42) : WATER);
    rect(g, X0, surf, W, Math.min(b1 - surf, 2), WATER);
  }
  rect(g, X0, b1, W, 1, INK);
  // lagoon under the town: brackish water hatched until the gravel filter is bought
  if (w.land === 'lagoon') {
    const xa = Math.max(X0, Math.round(6 * sc.S));
    const xb = Math.min(X1, Math.round(620 * sc.S));
    if (xb > xa) {
      const top = -Math.round(1.2 * sc.S * sc.E);
      if (hasUp(w, 'gravelFilter')) rect(g, xa, top, xb - xa, b0 - top, WATER);
      else {
        rect(g, xa, top, xb - xa, b0 - top, mat(H, 0.32));
        rect(g, xa, top, xb - xa, 3, WATER);
      }
    }
  }
  // path: dirt or paved
  const p0 = Math.round(fg * 0.56);
  const p1 = Math.round(fg * 0.68);
  rect(g, X0, p0, W, 1, INK);
  rect(g, X0, p1, W, 1, INK);
  if (hasUp(w, 'pavedPaths')) {
    const cs = Math.max(4, sc.pitch + 1);
    for (let y = p0 + 2, r = 0; y < p1 - 1; y += Math.max(3, Math.round(cs * 0.6)), r++) {
      for (let X = X0 - (X0 % cs) + (r % 2) * (cs >> 1); X < X1; X += cs) rect(g, X, y, 1, Math.max(2, Math.round(cs * 0.5)), INK);
    }
  } else {
    for (let X = X0 - (X0 % 29); X < X1; X += 29) rect(g, X + 7, Math.round((p0 + p1) / 2), 5, 1, INK);
  }
  // fields with furrows
  const f0 = Math.round(fg * 0.8);
  rect(g, X0, f0, W, 1, INK);
  const len = Math.round(fg * 1.2);
  g.strokeStyle = INK;
  g.lineWidth = 1;
  for (let X = X0 - (X0 % 41) - 82; X < X1 + 82; X += 41) {
    const h = ((X * 3266489917) >>> 0) / 4294967296;
    g.beginPath();
    g.moveTo(X + 0.5, f0 + 2);
    g.lineTo(X - len * (0.35 + h * 0.3) + 0.5, f0 + len);
    g.stroke();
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
  const scale = Math.max(1, sc.pitch / 5);
  const seg = Math.round(900 * scale);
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
  // horizon band: thin horizontal lines, denser towards the horizon
  // the band sits right above the lowest parts of the far ridge (at most ~12 % of the stage)
  const top = -Math.round(far * 0.45) - band;
  const steps = 3;
  for (let i = 0; i < steps; i++) {
    const y = top + Math.round((band * i) / steps);
    rect(g, X0, y, Wd, Math.round(band / steps) + 1, mat(H, 0.05 + 0.03 * i));
  }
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
  // far silhouette: paper with a hatched ridge band and an ink outline
  g.beginPath();
  g.moveTo(X0 - 2, 10);
  for (let X = X0 - 2; X <= X0 + Wd + 2; X += 2) g.lineTo(X, ridge(X));
  g.lineTo(X0 + Wd + 2, 10);
  g.closePath();
  g.fillStyle = PAPER;
  g.fill();
  const rb = Math.max(6, Math.round(Math.min(far * 0.07, 14 * scale + 26)));
  g.beginPath();
  for (let X = X0 - 2; X <= X0 + Wd + 2; X += 2) g.lineTo(X, ridge(X));
  for (let X = X0 + Wd + 2; X >= X0 - 2; X -= 2) g.lineTo(X, Math.min(0, ridge(X) + rb));
  g.closePath();
  g.fillStyle = mat(SL, 0.16);
  g.fill();
  g.beginPath();
  for (let X = X0 - 2; X <= X0 + Wd + 2; X += 2) g.lineTo(X, ridge(X));
  g.strokeStyle = INK;
  g.lineWidth = 1;
  g.stroke();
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
