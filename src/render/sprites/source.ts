// Source lane building forms (design 3.6): well, water wheel, spring house, pumping station, dam.
// Plus upgrade signs near the source: filter basins, cistern domes, banner, boundary stones.
import { elev } from '../terrain';
import type { Obj } from '../world';
import {
  BS, FG, H, INK, LW, PAPER, SL, V, WATER, box, circle, line, mat, poly, rect, roof, archPath, trickleY, type Ctx, ey } from '../paint';
import type { DC } from './town';

export function drawWell(g: Ctx, o: Obj, X: number, Y: number, s: number, d: number) {
  const lw = LW[d];
  const W = o.w * s;
  const rh = Math.max(2, 1.0 * s);
  // stone ring
  box(g, X - W / 2, Y - rh, W, rh, mat(V, d >= 2 ? 0.4 : 0.3), lw);
  if (d <= 1) for (let i = 1; i < 4; i++) rect(g, X - W / 2 + (W * i) / 4, Y - rh + lw, 1, rh - 2 * lw, INK);
  rect(g, X - W / 2 - lw, Y - rh - lw, W + 2 * lw, Math.max(1, lw), INK);
  // frame with crank
  const fh = o.h * s;
  const px = W * 0.42;
  rect(g, X - px - lw / 2, Y - fh, Math.max(1, lw), fh - rh, INK);
  rect(g, X + px - lw / 2, Y - fh, Math.max(1, lw), fh - rh, INK);
  rect(g, X - px, Y - fh, 2 * px, Math.max(1, lw), INK);
  if (d <= 2) roof(g, X - W * 0.55, X + W * 0.55, Y - fh, Math.max(2, W * 0.3), lw, 0.85);
  if (d <= 1) {
    // rope and bucket
    line(g, X, Y - fh + lw, X, Y - fh * 0.55, 1);
    const bw = Math.max(3, 0.55 * s);
    box(g, X - bw / 2, Y - fh * 0.55, bw, bw * 0.9, WATER, 1);
    // crank handle, larger with the windlass
    const cr = Math.max(2, (o.p ? 0.55 : 0.35) * s);
    if (o.p) circle(g, X + px, Y - fh + lw, cr, mat(SL, 0.6), 1);
    line(g, X + px, Y - fh + lw, X + px + cr * 1.3, Y - fh + lw + cr, Math.max(1, lw));
  }
}

/** Geometry of a water wheel at the trickle (review H2): axle, radius and the top of its lifting frame,
 *  in art px relative to the valley floor. Shared by the sprite, the water animation and the footprint. */
export function wheelGeom(o: Obj, sc: { S: number; B: number; fg: number; cp?: number }, X: number): { r: number; cy: number; bed: number; top: number; tw: number } {
  const s = sc.S * sc.B;
  const c = sc.cp ?? 1;
  if (sc.cp === undefined) {
    // vignette (no landscape): the wheel on its own, the frame as tall as the wheel
    const r0 = (o.w / 2) * s;
    const bed0 = Math.round(sc.fg * 0.42 + r0 * 0.28);
    const cy0 = bed0 - Math.round(r0 * 0.72);
    return { r: r0, cy: cy0, bed: bed0, top: Math.round(cy0 - r0 - Math.max(2, 0.3 * s)), tw: Math.max(3, Math.round(0.9 * s)) };
  }
  const bed = trickleY(X, sc);
  const r = Math.max(4 * c, Math.min((o.w / 2) * s, bed * 0.42));
  const cy = bed - Math.round(r * 0.72);
  const top = -Math.max(Math.round(3 * c), Math.round(0.6 * s));
  return { r, cy, bed, top, tw: Math.max(Math.round(4 * c), Math.round(0.9 * s)) };
}

/** Water wheel standing at the trickle deep in the bed, with a timber frame and a chain of buckets that
 *  lifts the water up the bank to a trough at the level of the town (Ramelli). */
export function drawWheel(g: Ctx, o: Obj, X: number, Y: number, s: number, d: number, c: DC) {
  const lw = LW[d];
  const { r, cy: cy0, bed: bed0, top: top0, tw } = wheelGeom(o, c.sc, X);
  const cy = Y + cy0;
  const bed = Y + bed0;
  const top = Y + top0;
  const thin = Math.max(1, Math.round(lw / 2));
  // A-frame legs from the axle down to the bed (they end on the gravel, nothing below)
  for (const sgn of [-1, 1]) line(g, X, cy, X + sgn * r * 0.55, bed + 1, Math.max(1, lw));
  rect(g, X - r * 0.7, bed, r * 1.4, Math.max(1, thin), INK);
  // lifting frame: two posts from the bed up to the trough, braced
  const fx = Math.round(X + r * 0.9);
  rect(g, fx, top, Math.max(1, lw), bed - top, INK);
  rect(g, fx + tw, top, Math.max(1, lw), bed - top, INK);
  const br = Math.max(tw * 2, Math.round(12 * (c.sc.cp ?? 1)));
  for (let y = top + br; y < bed - 2; y += br) {
    rect(g, fx, y, tw + lw, thin, INK);
    if (d <= 2) line(g, fx, y, fx + tw, y - br, thin);
  }
  // chain of buckets on the rising side
  if (d <= 2) {
    const bs = Math.max(2, Math.round(tw * 0.5));
    for (let y = top + bs; y < cy; y += bs * 2) rect(g, fx + tw - bs, y, bs, bs, y < cy - r ? WATER : INK);
  }
  // the wheel
  circle(g, X, cy, r, PAPER, lw);
  if (d <= 2) {
    circle(g, X, cy, r * 0.82, null, 1);
    const n = d === 0 ? 12 : 8;
    for (let i = 0; i < n; i++) {
      const a = (i / n) * Math.PI * 2 + o.v;
      line(g, X, cy, X + Math.cos(a) * r * 0.82, cy + Math.sin(a) * r * 0.82, 1);
      const px = X + Math.cos(a) * r;
      const py = cy + Math.sin(a) * r;
      const pw = Math.max(2, r * 0.16);
      rect(g, px - pw / 2, py - pw / 2, pw, pw, INK);
    }
    circle(g, X, cy, Math.max(1.5, r * 0.1), INK);
  } else {
    line(g, X - r, cy, X + r, cy, 1);
    line(g, X, cy - r, X, cy + r, 1);
  }
  // drive from the wheel to the chain
  line(g, X, cy, fx + tw, cy - r * 0.2, thin);
  // trough at the top, towards the village
  const th = Math.max(3, Math.round(0.7 * s));
  box(g, fx - Math.round(tw * 0.5), top - th, Math.max(tw * 3, r * 1.6), th, WATER, 1);
}

export function drawSpring(g: Ctx, o: Obj, X: number, Y: number, s: number, d: number) {
  const lw = LW[d];
  const W = o.w * s;
  const h = o.h * s;
  const x0 = X - W / 2;
  // stone house dug into the slope
  box(g, x0, Y - h, W, h + Math.max(2, s), mat(V, d >= 2 ? 0.25 : 0.22), lw);
  rect(g, x0 + W * 0.7, Y - h + lw, W * 0.3 - lw, h, mat(SL, 0.65));
  roof(g, x0, x0 + W, Y - h, Math.max(2, W * 0.28), lw, 0.85);
  // arched gate (the water comes out here, drawn per frame)
  g.beginPath();
  archPath(g, X - W * 0.18, X + W * 0.14, Y - h * 0.42, Y);
  g.fillStyle = d >= 3 ? INK : PAPER;
  g.fill();
  g.strokeStyle = INK;
  g.lineWidth = lw;
  g.stroke();
  if (d <= 1 && o.p & 1) {
    // guild banners
    for (const bx of [x0 - Math.max(2, s), x0 + W + Math.max(2, s)]) {
      rect(g, bx, Y - h * 1.5, Math.max(1, lw), h * 1.5, INK);
      poly(g, [bx, Y - h * 1.5, bx + W * 0.22, Y - h * 1.42, bx + W * 0.22, Y - h * 1.05, bx + W * 0.11, Y - h * 1.15, bx, Y - h * 1.05], mat(V, 0.6), 1);
    }
  }
  if (d <= 1 && o.p & 2) {
    // lectern with the book of springs
    const bx = x0 + W + Math.max(3, 1.2 * s);
    rect(g, bx, Y - Math.max(4, 1.1 * s), Math.max(1, lw), Math.max(4, 1.1 * s), INK);
    poly(g, [bx - 0.6 * s, Y - 1.1 * s, bx + 0.6 * s, Y - 1.35 * s, bx + 0.6 * s, Y - 1.2 * s, bx - 0.6 * s, Y - 0.95 * s], PAPER, 1);
  }
}

export function drawPump(g: Ctx, o: Obj, X: number, Y: number, s: number, d: number) {
  const lw = LW[d];
  const W = o.w * s;
  const h = o.h * s * 0.55;
  const x0 = X - W / 2;
  box(g, x0, Y - h, W, h, mat(V, d >= 2 ? 0.2 : 0.18), lw);
  rect(g, x0 + W * 0.72, Y - h + lw, W * 0.28 - lw, h - 2 * lw, mat(SL, 0.62));
  roof(g, x0, x0 + W, Y - h, h * 0.4, lw, 0.85);
  // chimney
  const cw = Math.max(2, W * 0.1);
  rect(g, x0 + W * 0.78, Y - h - o.h * s * 0.75, cw, o.h * s * 0.75, INK);
  // rocking beam on a trestle
  const by = Y - h - h * 0.55;
  line(g, X - W * 0.1, Y - h - h * 0.4, X - W * 0.1 - W * 0.08, Y - h, Math.max(1, lw));
  line(g, X - W * 0.1, Y - h - h * 0.4, X - W * 0.1 + W * 0.08, Y - h, Math.max(1, lw));
  line(g, X - W * 0.45, by + h * 0.1, X + W * 0.28, by - h * 0.08, Math.max(2, lw * 1.5));
  // riser tube, filled
  const rw = Math.max(3, 0.7 * s);
  box(g, x0 - rw - 1, Y - h * 1.2, rw, h * 1.2, WATER, 1);
  if (d <= 1) {
    for (let i = 0; i < 3; i++) rect(g, x0 + W * (0.12 + 0.18 * i), Y - h * 0.65, Math.max(2, W * 0.07), h * 0.3, 'rgb(255,0,0)');
  }
}

export function drawDam(g: Ctx, o: Obj, X: number, Y: number, _s: number, d: number, c: DC) {
  const lw = LW[d];
  const { S, E } = c.sc;
  const land = c.w.land;
  const crest = o.e + o.h;
  const cy = -ey(crest, c.sc);
  // lake behind the dam (left): water between terrain and the lake level
  const lakeY = cy + Math.max(3, Math.round(2.5 * S * E));
  const pts: number[] = [];
  let xl = o.x - 4;
  for (; xl > o.x - 600; xl -= 4) if (elev(land, xl) >= crest - 2.5) break;
  pts.push(X - 2, lakeY);
  for (let x = o.x - 4; x >= xl; x -= 4) pts.push(Math.round(x * S), -ey(elev(land, x), c.sc));
  pts.push(Math.round(xl * S), lakeY);
  if (pts.length > 6) poly(g, pts, WATER);
  // dam in section: narrow crest, wide base, upstream face straight, downstream face sloped
  const sw = c.sc.S * Math.sqrt(c.sc.B);
  const xa = Math.round(X - Math.max(2, 5 * sw));
  const xc = Math.round(X + Math.max(2, 5 * sw));
  const xb = Math.round(X + Math.max(6, 60 * sw));
  const wall: number[] = [xa, cy, xc, cy];
  for (let px = xc; px <= xb; px += 2) {
    const t = (px - xc) / Math.max(1, xb - xc);
    const face = cy + (Y + 4 - cy) * Math.pow(t, 0.8);
    const gy = -ey(elev(land, px / S), c.sc);
    wall.push(px, Math.min(face, gy));
  }
  wall.push(xb, Y + 4, xa, Y + 4);
  poly(g, wall, mat(V, 0.32), lw);
  if (d <= 2) {
    // courses on the dam face
    const n = 6;
    for (let i = 1; i < n; i++) {
      const yy = cy + ((Y - cy) * i) / n;
      const t = Math.pow((yy - cy) / Math.max(1, Y + 4 - cy), 1 / 0.8);
      line(g, xa + lw, yy, xc + (xb - xc) * t - 1, yy, 1);
    }
    // spillway notch
    rect(g, xa + lw, cy - Math.max(2, lw), Math.max(2, xc - xa - 2 * lw), Math.max(2, lw), PAPER);
  }
  rect(g, xa - lw, cy - lw, xc - xa + 2 * lw, Math.max(2, lw), INK);
  void BS;
}

export function drawFilter(g: Ctx, o: Obj, X: number, Y: number, s: number, d: number) {
  const lw = LW[d];
  const W = o.w * s;
  const h = o.h * s;
  const n = o.p === 3 ? 2 : 1;
  for (let i = 0; i < n; i++) {
    const bx = X - W / 2 + (W / n) * i;
    const bw = W / n - Math.max(1, 0.4 * s);
    box(g, bx, Y - h, bw, h, PAPER, lw);
    const gravel = n === 2 ? i === 1 : o.p === 2;
    // layers: water on top, then sand (dots) or gravel (rings)
    rect(g, bx + lw, Y - h + lw, bw - 2 * lw, Math.max(1, h * 0.3), WATER);
    if (d <= 1) {
      const step = Math.max(3, Math.round(0.4 * s));
      for (let yy = Y - h * 0.55; yy < Y - lw - 1; yy += step) {
        for (let xx = bx + lw + 1 + ((yy / step) % 2) * (step / 2); xx < bx + bw - lw - 1; xx += step) {
          if (gravel) circle(g, xx, yy, Math.max(1, step * 0.3), null, 1);
          else rect(g, xx, yy, 1, 1, INK);
        }
      }
    } else rect(g, bx + lw, Y - h * 0.5, bw - 2 * lw, h * 0.5 - lw, mat(H, 0.45));
  }
}

export function drawCistern(g: Ctx, o: Obj, X: number, Y: number, s: number, d: number) {
  const lw = LW[d];
  const r = (o.w / 2) * s;
  g.beginPath();
  g.arc(X, Y, r, Math.PI, 0);
  g.closePath();
  g.fillStyle = mat(H, 0.3);
  g.fill();
  g.strokeStyle = INK;
  g.lineWidth = lw;
  g.stroke();
  if (d <= 2) {
    g.beginPath();
    g.arc(X, Y, r - lw, -Math.PI / 2, 0);
    g.lineTo(X, Y);
    g.closePath();
    g.fillStyle = mat(SL, 0.68);
    g.fill();
    rect(g, X - r * 0.18, Y - r * 0.45, r * 0.3, r * 0.45, INK);
    rect(g, X - 1, Y - r - Math.max(2, 0.6 * s), 2, Math.max(2, 0.6 * s), INK);
  }
}

export function drawStone(g: Ctx, o: Obj, X: number, Y: number, s: number, d: number, c: DC) {
  const yy = Y + Math.round(c.sc.fg * FG.path) + 1;
  const w = Math.max(2, o.w * s);
  const h = Math.max(3, o.h * s);
  box(g, X - w / 2, yy - h, w, h, mat(V, 0.3), d >= 2 ? 1 : LW[d]);
}

export function drawBanner(g: Ctx, _o: Obj, X: number, Y: number, s: number, d: number) {
  const h = Math.max(6, 5 * s);
  rect(g, X, Y - h, Math.max(1, LW[d]), h, INK);
  poly(g, [X, Y - h, X + Math.max(4, 1.6 * s), Y - h * 0.92, X + Math.max(4, 1.6 * s), Y - h * 0.62, X, Y - h * 0.7], mat(V, 0.6), 1);
  void H;
}
