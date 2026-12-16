// Town lane building forms (design 3.6): house with jug, alley with running fountain, market quarter,
// bathhouse with dome, new town quarter. Plus plaza, castellum, water tower, plan board, pipe stack.
import type { Obj, World } from '../world';
import { hasUp } from '../world';
import {
  BS, H, INK, LW, PAPER, SL, V, WATER, WIN, box, circle, line, mat, poly, rect, roof, archPath,
  type Ctx, type Scale,
} from '../paint';

export interface DC {
  sc: Scale;
  w: World;
}

function windowAt(g: Ctx, x: number, y: number, w: number, h: number, d: number) {
  if (d >= 2) {
    rect(g, x, y, Math.max(1, w), Math.max(1, h), WIN);
    return;
  }
  box(g, x - 1, y - 1, w + 2, h + 2, WIN, 1);
  if (d === 0 && w >= 6) line(g, x + w / 2, y, x + w / 2, y + h, 1);
}

/** A single house body (used by house, alley and new town). */
export function houseBody(g: Ctx, X: number, Y: number, wpx: number, hpx: number, v: number, d: number, opts: { jug?: boolean; plan?: boolean; pipes?: boolean } = {}) {
  const lw = LW[d];
  const x0 = Math.round(X - wpx / 2);
  const yt = Math.round(Y - hpx);
  const rh = Math.max(2, wpx * (0.32 + 0.22 * v));
  if (d === 3) {
    rect(g, x0, yt, wpx, hpx, PAPER);
    poly(g, [x0 - 0.5, yt + 0.5, x0 + wpx / 2, yt - rh, x0 + wpx + 0.5, yt + 0.5], INK);
    g.strokeStyle = INK;
    g.lineWidth = 1;
    g.strokeRect(x0 + 0.5, yt + 0.5, Math.max(1, Math.round(wpx) - 1), Math.max(1, Math.round(hpx) - 1));
    return;
  }
  box(g, x0, yt, wpx, hpx, mat(V, d === 2 ? 0 : 0.14), lw);
  // shadow side
  const sw = Math.round(wpx * 0.26);
  if (d <= 1) rect(g, x0 + wpx - sw - lw, yt + lw, sw, hpx - 2 * lw, mat(SL, 0.62));
  else rect(g, x0 + wpx - sw, yt, sw, hpx, INK);
  roof(g, x0, x0 + wpx, yt + lw / 2, rh, lw, 0.85);
  if (d === 0) {
    // roof tiles: a few ink strokes along the slope
    for (let i = 1; i < 4; i++) line(g, x0 + (wpx / 2) * (i / 4), yt - rh * (i / 4), x0 + wpx / 2 + (wpx / 2) * (i / 4) * 0.2, yt - rh * (i / 4), 1);
    // stone courses
    for (let i = 0; i < 4; i++) {
      const yy = yt + hpx * (0.3 + 0.17 * i);
      const xx = x0 + lw + ((i * 37 + v * 100) % (wpx * 0.5));
      line(g, xx, yy, xx + wpx * 0.12, yy, 1);
    }
  }
  // door
  const dw = Math.max(1, Math.round(wpx * 0.16));
  const dh = Math.max(2, Math.round(hpx * 0.42));
  const dx = Math.round(x0 + wpx * (0.22 + 0.1 * v));
  rect(g, dx, Y - dh, dw, dh, INK);
  // windows
  if (d <= 1) {
    const ww = Math.max(2, Math.round(wpx * 0.12));
    const wh = Math.max(2, Math.round(hpx * 0.2));
    windowAt(g, Math.round(x0 + wpx * 0.52), Math.round(yt + hpx * 0.24), ww, wh, d);
    if (d === 0 || wpx > 30) windowAt(g, Math.round(x0 + wpx * 0.2), Math.round(yt + hpx * 0.22), ww, wh, d);
  } else if (wpx >= 14) {
    rect(g, Math.round(x0 + wpx * 0.55), Math.round(yt + hpx * 0.3), 2, 2, WIN);
  }
  if (opts.jug && d <= 1) {
    const jw = Math.max(3, Math.round(wpx * 0.08));
    const jh = Math.max(3, Math.round(jw * 1.3));
    const jx = dx + dw + Math.max(1, Math.round(wpx * 0.04));
    poly(g, [jx, Y, jx - 0.5, Y - jh * 0.7, jx + jw * 0.2, Y - jh, jx + jw * 0.8, Y - jh, jx + jw + 0.5, Y - jh * 0.7, jx + jw, Y], INK);
    if (jw >= 4) rect(g, jx + 1, Y - jh + 2, jw - 2, jh - 3, WATER);
    else rect(g, jx, Y - jh + 1, jw, jh - 2, WATER);
  }
  if (opts.pipes && d <= 1) {
    rect(g, x0 + wpx - lw - 2, yt + 2, 2, hpx - 2, INK);
  }
}

export function drawHouse(g: Ctx, o: Obj, X: number, Y: number, s: number, d: number, c: DC) {
  let wpx = o.w * s;
  let hpx = o.h * s;
  if (d === 3) { wpx = Math.max(3, Math.round(wpx)); hpx = Math.max(2, Math.round(hpx)); }
  if (o.p & 1) {
    // stilts over the lagoon
    const st = Math.round(2.2 * s * c.sc.E);
    for (let i = 0; i < 3; i++) rect(g, X - wpx / 2 + 1 + (i * (wpx - 3)) / 2, Y - st, Math.max(1, LW[d]), st, INK);
    Y -= st;
  }
  const empty = (o.p & 2) !== 0;
  houseBody(g, X, Y, wpx, hpx, o.v, d, { jug: !empty, pipes: !empty && hasUp(c.w, 'clayPipes') && o.v < 0.4 });
  if (empty && d <= 2) {
    // review 3: a house the family left (the village of the opening): shutters closed, the door boarded
    // up, tiles missing from the roof; it fills again when a house is bought
    const lw = LW[d];
    const x0 = Math.round(X - wpx / 2);
    const yt = Math.round(Y - hpx);
    const dw = Math.max(1, Math.round(wpx * 0.16));
    const dh = Math.max(2, Math.round(hpx * 0.42));
    const dx = Math.round(x0 + wpx * (0.22 + 0.1 * o.v));
    rect(g, dx, Y - dh, dw, dh, mat(V, 0.5));
    line(g, dx, Y - dh + 1, dx + dw, Y - 1, Math.max(1, lw));
    line(g, dx, Y - 1, dx + dw, Y - dh + 1, Math.max(1, lw));
    if (d <= 1) {
      const ww = Math.max(2, Math.round(wpx * 0.12));
      const wh = Math.max(2, Math.round(hpx * 0.2));
      for (const [fx, fy] of [[0.52, 0.24], [0.2, 0.22]]) box(g, Math.round(x0 + wpx * fx) - 1, Math.round(yt + hpx * fy) - 1, ww + 2, wh + 2, mat(BS, 0.55), 1);
    }
    const rh = Math.max(2, wpx * (0.32 + 0.22 * o.v));
    const gx = x0 + wpx * (0.58 + 0.12 * o.v);
    const gw = Math.max(2, wpx * 0.12);
    poly(g, [gx, yt - rh * 0.1, gx + gw, yt - rh * 0.25, gx + gw * 0.6, yt - rh * 0.55], PAPER, 1);
  }
}

export function drawAlley(g: Ctx, o: Obj, X: number, Y: number, s: number, d: number) {
  const n = 4;
  const total = o.w * s;
  const each = total / n;
  for (let i = 0; i < n; i++) {
    const v = (o.v * 7 + i * 0.37) % 1;
    const hh = o.h * s * (0.8 + 0.45 * v);
    houseBody(g, X - total / 2 + each * (i + 0.5), Y, Math.max(3, each * 0.96), Math.max(2, hh), v, Math.max(d, 1));
  }
  // running fountain at the end of the alley
  const fx = X + total / 2 + Math.max(2, 1.2 * s);
  const bw = Math.max(3, 2.2 * s);
  const bh = Math.max(2, 0.9 * s);
  if (d <= 2) {
    box(g, fx - bw / 2, Y - bh, bw, bh, mat(V, 0.5), LW[d]);
    rect(g, fx - Math.max(1, s * 0.15), Y - bh - Math.max(3, 1.6 * s), Math.max(1, 0.3 * s), Math.max(3, 1.6 * s), INK);
  }
}

export function drawMarket(g: Ctx, o: Obj, X: number, Y: number, s: number, d: number) {
  const lw = LW[d];
  const W = o.w * s;
  const x0 = X - W / 2;
  // paved square
  rect(g, x0, Y - Math.max(1, 0.4 * s), W, Math.max(1, 0.4 * s), INK);
  // market hall with arcade on the left
  const hw = W * 0.34;
  const hh = o.h * s;
  box(g, x0, Y - hh, hw, hh, mat(V, d >= 2 ? 0 : 0.16), lw);
  roof(g, x0, x0 + hw, Y - hh, hh * 0.35, lw, 0.85);
  if (d <= 2) {
    const n = d === 0 ? 4 : 3;
    g.beginPath();
    for (let i = 0; i < n; i++) {
      const a = x0 + lw + ((hw - 2 * lw) * i) / n + Math.max(1, hw * 0.03);
      const b = x0 + lw + ((hw - 2 * lw) * (i + 1)) / n - Math.max(1, hw * 0.03);
      archPath(g, a, b, Y - hh * 0.45, Y);
    }
    g.fillStyle = PAPER;
    g.fill();
    g.strokeStyle = INK;
    g.lineWidth = 1;
    g.stroke();
  }
  // stalls with striped awnings on the right
  const ns = d === 0 ? 3 : 2;
  for (let i = 0; i < ns; i++) {
    const sx = X + W * 0.12 + i * W * 0.14;
    const sw = W * 0.11;
    const sh = Math.max(2, 2.4 * s);
    if (d <= 2) {
      rect(g, sx, Y - sh, Math.max(1, lw), sh, INK);
      rect(g, sx + sw - lw, Y - sh, Math.max(1, lw), sh, INK);
    }
    poly(g, [sx - 1, Y - sh, sx + sw / 2, Y - sh - Math.max(2, 0.9 * s), sx + sw + 1, Y - sh], mat(V, 0.6), lw);
  }
  // fountain basin in the middle (water drawn per frame)
  const bw = Math.max(4, 4 * s);
  const bh = Math.max(2, 1 * s);
  if (d <= 2) box(g, X - bw / 2, Y - bh, bw, bh, mat(V, 0.5), lw);
}

export function drawBath(g: Ctx, o: Obj, X: number, Y: number, s: number, d: number) {
  const lw = LW[d];
  const W = o.w * s;
  const bh = o.h * s * 0.45;
  const x0 = X - W / 2;
  box(g, x0, Y - bh, W, bh, mat(V, d >= 2 ? 0 : 0.18), lw);
  if (d <= 2) {
    g.beginPath();
    const n = d === 0 ? 5 : 3;
    for (let i = 0; i < n; i++) {
      const a = x0 + (W * (i + 0.2)) / n;
      const b = x0 + (W * (i + 0.8)) / n;
      archPath(g, a, b, Y - bh * 0.5, Y);
    }
    g.fillStyle = WIN;
    g.fill();
    g.strokeStyle = INK;
    g.lineWidth = 1;
    g.stroke();
  }
  // drum and dome
  const dw = W * 0.56;
  const dr = dw / 2;
  const dy = Y - bh;
  box(g, X - dw / 2, dy - bh * 0.35, dw, bh * 0.35 + lw, mat(V, 0.2), lw);
  g.beginPath();
  g.arc(X, dy - bh * 0.35, dr, Math.PI, 0);
  g.closePath();
  g.fillStyle = d >= 3 ? INK : mat(H, 0.35);
  g.fill();
  g.strokeStyle = INK;
  g.lineWidth = lw;
  g.stroke();
  if (d <= 1) {
    // shading on the right half of the dome
    g.save();
    g.beginPath();
    g.arc(X, dy - bh * 0.35, dr - lw, -Math.PI / 2, 0);
    g.lineTo(X, dy - bh * 0.35);
    g.closePath();
    g.fillStyle = mat(SL, 0.7);
    g.fill();
    g.restore();
    rect(g, X - 1, dy - bh * 0.35 - dr - Math.max(2, s), 2, Math.max(2, s), INK);
  }
}

export function drawNewtown(g: Ctx, o: Obj, X: number, Y: number, s: number, d: number) {
  const lw = LW[d];
  const W = o.w * s;
  const x0 = X - W / 2;
  const wh = Math.max(3, 6 * s);
  // blocks behind the wall
  const nb = Math.max(4, Math.min(14, Math.round(W / Math.max(6, 14 * s))));
  for (let i = 0; i < nb; i++) {
    const v = (o.v * 13 + i * 0.29) % 1;
    const bx = x0 + W * 0.08 + ((W * 0.84) * (i + 0.5)) / nb;
    const bw = Math.max(3, (W * 0.84) / nb - Math.max(1, 3 * s));
    const bhh = wh + Math.max(2, (5 + 6 * v) * s);
    houseBody(g, bx, Y - wh * 0.4, bw, bhh, v, Math.max(d, 2));
  }
  // canals between blocks: water strips at the foot (delivered water)
  for (let i = 1; i < nb; i += 2) {
    const cx = x0 + W * 0.08 + ((W * 0.84) * i) / nb;
    rect(g, cx - 1, Y - Math.max(3, 1.2 * s), Math.max(3, 1.4 * s), Math.max(3, 1.2 * s), WATER);
  }
  // town wall with crenellations
  box(g, x0, Y - wh, W, wh, mat(V, d >= 2 ? 0.35 : 0.3), lw);
  const cw = Math.max(2, 2 * s);
  for (let cx = x0; cx < x0 + W - cw; cx += cw * 2) rect(g, cx, Y - wh - cw * 0.8, cw, cw * 0.8 + 1, INK);
  // gate towers
  for (const tx of [x0, x0 + W]) {
    const tw = Math.max(4, 8 * s);
    const th = wh * 2.1;
    box(g, tx - tw / 2, Y - th, tw, th, mat(SL, 0.55), lw);
    roof(g, tx - tw / 2, tx + tw / 2, Y - th, tw * 0.7, lw, 0.85);
    if (d <= 2) {
      g.beginPath();
      archPath(g, tx - tw * 0.22, tx + tw * 0.22, Y - th * 0.25, Y);
      g.fillStyle = PAPER;
      g.fill();
    }
  }
}

export function drawPlaza(g: Ctx, o: Obj, X: number, Y: number, s: number, d: number) {
  const W = o.w * s;
  rect(g, X - W / 2, Y - 1, W, Math.max(2, LW[d]), INK);
  if (d <= 1) for (let i = 0; i < 6; i++) rect(g, X - W / 2 + (W * i) / 6, Y + 1, 1, Math.max(1, s * 0.3), INK);
  const bw = Math.max(5, 5 * s);
  const bh = Math.max(2, 1.1 * s);
  box(g, X - bw / 2, Y - bh, bw, bh, mat(V, 0.45), LW[d]);
  // column with spout
  const ch = Math.max(3, 2.4 * s);
  rect(g, X - Math.max(1, 0.25 * s), Y - bh - ch, Math.max(2, 0.5 * s), ch, INK);
  circle(g, X, Y - bh - ch, Math.max(1, 0.5 * s), INK);
}

export function drawSquare(g: Ctx, o: Obj, X: number, Y: number, s: number, d: number) {
  const W = o.w * s;
  if (d <= 2) for (let i = 0; i < 5; i++) rect(g, X - W / 2 + (W * i) / 5, Y - 1, Math.max(1, W / 12), 1, INK);
  const tr = Math.max(2, 1.6 * s);
  circle(g, X - W * 0.3, Y - tr * 1.8, tr, mat(SL, 0.6), 1);
  rect(g, X - W * 0.3, Y - tr, 1, tr, INK);
  circle(g, X + W * 0.25, Y - tr * 1.6, tr * 0.8, mat(SL, 0.6), 1);
  rect(g, X + W * 0.25, Y - tr * 0.8, 1, tr * 0.8, INK);
}

export function drawCastellum(g: Ctx, o: Obj, X: number, Y: number, s: number, d: number) {
  const lw = LW[d];
  const W = o.w * s;
  const h = o.h * s * 1.0;
  box(g, X - W / 2, Y - h, W, h, mat(V, 0.3), lw);
  rect(g, X + W * 0.2, Y - h + lw, W * 0.3 - lw, h - 2 * lw, mat(SL, 0.7));
  g.beginPath();
  g.arc(X, Y - h, W / 2, Math.PI, 0);
  g.closePath();
  g.fillStyle = mat(H, 0.8);
  g.fill();
  g.strokeStyle = INK;
  g.lineWidth = lw;
  g.stroke();
  if (d <= 2) {
    g.beginPath();
    archPath(g, X - W * 0.18, X + W * 0.1, Y - h * 0.3, Y);
    g.fillStyle = PAPER;
    g.fill();
  }
}

export function drawTower(g: Ctx, o: Obj, X: number, Y: number, s: number, d: number, c: DC) {
  const lw = LW[d];
  const W = o.w * s;
  const h = o.h * s * Math.sqrt(c.sc.E);
  const tw = W * 1.35;
  const th = Math.max(4, W * 0.75);
  // tapering shaft
  poly(g, [X - W * 0.4, Y, X - W * 0.3, Y - h + th, X + W * 0.3, Y - h + th, X + W * 0.4, Y], mat(V, 0.28), lw);
  rect(g, X + W * 0.1, Y - h + th, W * 0.22, h - th, mat(SL, 0.7));
  // tank with level
  box(g, X - tw / 2, Y - h, tw, th, PAPER, lw);
  rect(g, X - tw / 2 + lw, Y - h + th * 0.45, tw - 2 * lw, th * 0.55 - lw, WATER);
  roof(g, X - tw / 2, X + tw / 2, Y - h, th * 0.7, lw, 0.85);
}

export function drawPlanboard(g: Ctx, _o: Obj, X: number, Y: number, s: number, d: number) {
  const W = Math.max(3, 2.2 * s);
  const h = Math.max(4, 2.6 * s);
  rect(g, X - W * 0.4, Y - h * 0.5, 1, h * 0.5, INK);
  rect(g, X + W * 0.4, Y - h * 0.5, 1, h * 0.5, INK);
  box(g, X - W / 2, Y - h, W, h * 0.55, PAPER, LW[d]);
  if (d <= 1) for (let i = 1; i < 4; i++) rect(g, X - W / 2 + 2, Y - h + (h * 0.55 * i) / 4, W - 4, 1, INK);
}

export function drawPipestack(g: Ctx, _o: Obj, X: number, Y: number, s: number, d: number) {
  const r = Math.max(1.5, 0.35 * s);
  const rows = [3, 2, 1];
  rows.forEach((n, ri) => {
    for (let i = 0; i < n; i++) circle(g, X + (i - (n - 1) / 2) * r * 2.1, Y - r - ri * r * 1.8, r, d >= 2 ? INK : PAPER, d >= 2 ? 0 : 1);
  });
}

export function drawTreatment(g: Ctx, o: Obj, X: number, Y: number, s: number, d: number, c: DC) {
  const W = o.w * s;
  const fg = c.sc.fg;
  const yb = Y + Math.round(fg * 0.2);
  const n = o.p ? 3 : 1;
  for (let i = 0; i < n; i++) {
    const bx = X - W / 2 + (W / 3) * i;
    const bw = W / 3 - Math.max(2, s);
    const bh = Math.max(3, 1.6 * s);
    box(g, bx, yb - bh, bw, bh, PAPER, LW[d]);
  }
  // sewer under the town, shown in section: a vaulted tunnel line in the foreground
  if (hasUp(c.w, 'sewers')) {
    const ty = Y + Math.round(fg * 0.12);
    const tl = Math.max(30, 520 * c.sc.S);
    rect(g, X - W / 2 - tl, ty, tl, Math.max(2, LW[d] * 2), INK);
    rect(g, X - W / 2 - tl, ty + 2, tl, Math.max(1, 0.5 * s), mat(BS, 0.6));
  }
}
