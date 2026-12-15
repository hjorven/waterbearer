// Trees, palms, the stone bridge (river), terrace stairs (hill), people figures (also used per frame),
// foremen with hats, master builder with plan, repair crew with ladder, scaffold of the great channel.
import type { Obj } from '../world';
import { BS, H, INK, LW, PAPER, SL, V, WATER, archPath, box, circle, line, mat, poly, rect, type Ctx, ey } from '../paint';
import type { DC } from './town';
import { elev } from '../terrain';

export function drawTree(g: Ctx, o: Obj, X: number, Y: number, s: number, d: number) {
  const h = o.h * s;
  const r = (o.w / 2) * s;
  const tw = Math.max(1, Math.round(r * 0.18));
  rect(g, X - tw / 2, Y - h * 0.45, tw, h * 0.45, INK);
  g.beginPath();
  g.ellipse(X, Y - h * 0.62, Math.max(1.5, r), Math.max(2, h * 0.38), 0, 0, Math.PI * 2);
  g.fillStyle = d >= 3 ? INK : mat(SL, 0.58);
  g.fill();
  if (d <= 2) {
    g.strokeStyle = INK;
    g.lineWidth = LW[d];
    g.stroke();
  }
}

export function drawPalm(g: Ctx, o: Obj, X: number, Y: number, s: number, d: number) {
  const h = o.h * s * 1.2;
  const lean = o.v * 0.3 - 0.15;
  const tx = X + h * lean;
  g.strokeStyle = INK;
  g.lineWidth = Math.max(1, LW[d]);
  g.beginPath();
  g.moveTo(X, Y);
  g.quadraticCurveTo(X + h * lean * 0.2, Y - h * 0.6, tx, Y - h);
  g.stroke();
  const fl = Math.max(3, o.w * s * 0.7);
  for (let i = 0; i < 6; i++) {
    const a = Math.PI * (1.05 + i * 0.18);
    g.beginPath();
    g.moveTo(tx, Y - h);
    g.quadraticCurveTo(tx + Math.cos(a) * fl * 0.6, Y - h + Math.sin(a) * fl * 0.6 - fl * 0.25, tx + Math.cos(a) * fl, Y - h + Math.sin(a) * fl * 0.3 + fl * 0.3);
    g.stroke();
  }
}

export function drawBridge(g: Ctx, o: Obj, X: number, Y: number, s: number, d: number, c: DC) {
  const S = c.sc.S;
  const W = o.w * S;
  const lw = LW[d];
  const deck = Y - Math.max(3, Math.round(1.2 * S * c.sc.E));
  const by = Y + Math.round(6 * S * c.sc.E);
  void s;
  // three stone arches over the river bed
  g.beginPath();
  g.rect(Math.round(X - W / 2), deck, Math.round(W), by - deck);
  const n = 3;
  for (let i = 0; i < n; i++) {
    const a = X - W / 2 + (W / n) * i + W * 0.05;
    const b = X - W / 2 + (W / n) * (i + 1) - W * 0.05;
    archPath(g, a, b, deck + (b - a) / 2 + Math.max(2, 0.4 * S * c.sc.E), by);
  }
  g.fillStyle = mat(V, 0.32);
  g.fill('evenodd');
  g.strokeStyle = INK;
  g.lineWidth = lw;
  g.stroke();
  rect(g, X - W / 2 - lw, deck - lw, W + 2 * lw, Math.max(2, lw), INK);
}

export function drawStairs(g: Ctx, o: Obj, X: number, Y: number, s: number, d: number, c: DC) {
  // flight of steps up a terrace or cliff edge
  const top = Y - Math.round(o.h * s * c.sc.E / Math.max(1, c.sc.B));
  const W = Math.max(3, o.w * s);
  const n = Math.max(3, Math.min(14, Math.round((Y - top) / 4)));
  for (let i = 0; i < n; i++) {
    const y = Y - ((Y - top) * (i + 1)) / n;
    rect(g, X - W / 2 + (W * i) / n, y, Math.max(2, W / n + 1), Math.max(1, LW[d] - 1 || 1), INK);
  }
  line(g, X - W / 2, Y, X + W / 2, top, 1);
}

/** A person. pose: 0..3 walk frames, 4 stand. Used for static signs and per-frame figures. */
export interface PersonOpt { yoke?: number; bucket?: number; hat?: boolean; plan?: boolean; ladder?: boolean; skirt?: boolean; jug?: number; hammer?: boolean; scarf?: boolean }

export function person(g: Ctx, X: number, Y: number, hpx: number, pose: number, opt: PersonOpt = {}) {
  if (hpx < 3) {
    rect(g, X, Y - 2, 1, 2, INK);
    return;
  }
  if (hpx < 7) {
    rect(g, X, Y - hpx + 1, 1, hpx - 1, INK);
    rect(g, X - 1, Y - hpx, 3, 1, INK);
    if (opt.yoke !== undefined) { rect(g, X - 2, Y - hpx + 2, 1, 1, opt.yoke ? WATER : INK); rect(g, X + 2, Y - hpx + 2, 1, 1, opt.yoke ? WATER : INK); }
    return;
  }
  const u = hpx / 18;
  const lw = Math.max(1, Math.round(1.6 * u));
  const hx = X;
  const hy = Y - hpx + 2.2 * u;
  circle(g, hx, hy, Math.max(1.2, 2 * u), INK);
  if (opt.hat) poly(g, [hx - 3.6 * u, hy - 1.2 * u, hx + 3.6 * u, hy - 1.2 * u, hx + 1.6 * u, hy - 4.2 * u, hx - 1.6 * u, hy - 4.2 * u], INK);
  const neck = hy + 2.2 * u;
  const hip = Y - 7 * u;
  g.strokeStyle = INK;
  g.lineWidth = lw;
  g.lineCap = 'round';
  g.beginPath();
  g.moveTo(X, neck);
  g.lineTo(X, hip);
  const st = pose < 4 ? [0.9, 0.35, -0.35, -0.9][pose] : 0.2;
  g.moveTo(X, hip);
  g.lineTo(X + st * (opt.skirt ? 1.6 : 3.5) * u, Y);
  g.moveTo(X, hip);
  g.lineTo(X - st * (opt.skirt ? 1.6 : 3.5) * u, Y);
  g.stroke();
  if (opt.skirt) {
    // long dress down to the ankles, a scarf over the head
    poly(g, [X - 2.2 * u, neck + 2 * u, X + 2.2 * u, neck + 2 * u, X + 4.2 * u, Y - 1.2 * u, X - 4.2 * u, Y - 1.2 * u], mat(SL, 0.5), Math.max(1, lw - 1));
    if (opt.scarf) poly(g, [hx - 2.6 * u, hy + 1.6 * u, hx - 2.4 * u, hy - 1.4 * u, hx, hy - 2.8 * u, hx + 2.4 * u, hy - 1.4 * u, hx + 2.6 * u, hy + 1.6 * u], mat(SL, 0.7), 1);
  } else {
    // tunic
    poly(g, [X - 2.2 * u, neck + 2 * u, X + 2.2 * u, neck + 2 * u, X + 3 * u, hip + 1.5 * u, X - 3 * u, hip + 1.5 * u], mat(SL, 0.55), Math.max(1, lw - 1));
  }
  if (opt.jug !== undefined) {
    // a jug held out in front (empty: paper inside)
    const jx = X + 3.2 * u;
    const jy = neck + 4.5 * u;
    line(g, X, neck + 3 * u, jx, jy, lw);
    poly(g, [jx - 1.6 * u, jy + 4.6 * u, jx - 2 * u, jy + 1.4 * u, jx - 0.8 * u, jy, jx + 1.4 * u, jy, jx + 2.6 * u, jy + 1.4 * u, jx + 2.2 * u, jy + 4.6 * u], INK);
    rect(g, jx - 1 * u, jy + 1.6 * u, 2.6 * u, 2.4 * u, opt.jug ? WATER : PAPER);
  }
  if (opt.hammer) {
    line(g, X, neck + 3 * u, X + 4 * u, neck + 1 * u, lw);
    line(g, X + 4 * u, neck + 1 * u, X + 5 * u, neck - 3 * u, Math.max(1, lw - 1));
    rect(g, X + 3.4 * u, neck - 4.4 * u, 3.4 * u, 1.8 * u, INK);
  }
  if (opt.yoke !== undefined) {
    const yy = neck + 1.2 * u;
    line(g, X - 6.5 * u, yy, X + 6.5 * u, yy, lw);
    for (const sx of [-1, 1]) {
      const bx = X + sx * 6.5 * u;
      line(g, bx, yy, bx, yy + 3.5 * u, 1);
      box(g, bx - 1.8 * u, yy + 3.5 * u, 3.6 * u, 3.4 * u, opt.yoke ? WATER : PAPER, 1);
    }
  } else if (opt.bucket !== undefined) {
    const bx = X + 3.6 * u;
    line(g, X, neck + 3 * u, bx, neck + 6 * u, lw);
    box(g, bx - 1.8 * u, neck + 6 * u, 4 * u, 3.8 * u, opt.bucket ? WATER : PAPER, 1);
  }
  if (opt.plan) poly(g, [X + 1 * u, neck + 3 * u, X + 7 * u, neck + 2 * u, X + 7 * u, neck + 6 * u, X + 1 * u, neck + 7 * u], PAPER, 1);
}

export function drawForeman(g: Ctx, _o: Obj, X: number, Y: number, s: number) {
  person(g, X, Y, Math.round(1.8 * s), 4, { hat: true });
}

export function drawBuilder(g: Ctx, _o: Obj, X: number, Y: number, s: number) {
  person(g, X, Y, Math.round(1.8 * s), 4, { hat: true, plan: true });
}

export function drawCrew(g: Ctx, _o: Obj, X: number, Y: number, s: number, d: number) {
  const hp = Math.round(1.8 * s);
  // ladder leaning against a pier
  const lh = Math.max(6, 5.5 * s);
  const lx = X + 1.5 * s;
  line(g, lx, Y, lx + lh * 0.25, Y - lh, 1);
  line(g, lx + Math.max(2, 0.5 * s), Y, lx + Math.max(2, 0.5 * s) + lh * 0.25, Y - lh, 1);
  if (d <= 2) for (let i = 1; i < 6; i++) line(g, lx + (lh * 0.25 * i) / 6, Y - (lh * i) / 6, lx + Math.max(2, 0.5 * s) + (lh * 0.25 * i) / 6, Y - (lh * i) / 6, 1);
  person(g, X - 0.6 * s, Y, hp, 4, { hat: true });
  person(g, X + 3.4 * s, Y, hp, 1, { bucket: 0 });
}

export function drawScaffold(g: Ctx, _o: Obj, X: number, Y: number, s: number, d: number, c: DC) {
  // timber scaffold and a little crane at the head of the great channel
  const ch = c.w.lines.find((l) => l.k === 'channel');
  if (!ch) return;
  const top = -ey((ch.e0 + ch.e1) / 2, c.sc) - 4;
  const W = Math.max(6, 6 * s);
  for (let i = 0; i < 3; i++) line(g, X + (W * i) / 2, Y, X + (W * i) / 2, top, 1);
  for (let y = Y; y > top; y -= Math.max(4, (Y - top) / 6)) line(g, X, y, X + W, y, 1);
  line(g, X, Y, X + W, top, 1);
  line(g, X + W, top, X + W * 2.2, top - Math.max(4, W * 0.4), LW[d]);
  line(g, X + W * 2.2, top - Math.max(4, W * 0.4), X + W * 2.2, top + W * 0.6, 1);
  void BS; void H;
}

/** The wild spring in the hills (plan v2 a.1): rocks with a cleft, water running out into a small pool. */
export function drawSource(g: Ctx, o: Obj, X: number, Y: number, s: number, d: number) {
  const lw = LW[d];
  const W = Math.max(4, o.w * s);
  const h = Math.max(3, o.h * s);
  // rock outcrop: three boulders, hatched on the shadow side
  const rocks: [number, number, number][] = [[-0.3, 0.55, 0.36], [0.08, 1, 0.42], [0.36, 0.6, 0.3]];
  for (const [rx, rh, rw] of rocks) {
    const cx = X + rx * W;
    const top = Y - rh * h;
    const hw = (rw * W) / 2;
    poly(g, [cx - hw, Y, cx - hw * 0.8, top + (Y - top) * 0.3, cx - hw * 0.2, top, cx + hw * 0.6, top + (Y - top) * 0.15, cx + hw, Y], mat(BS, d >= 2 ? 0.5 : 0.38), lw);
  }
  // cleft with the water coming out and running down to a pool
  const cx = X - 0.1 * W;
  const cy = Y - 0.55 * h;
  rect(g, cx - Math.max(1, W * 0.03), cy, Math.max(2, W * 0.06), Math.max(2, h * 0.12), INK);
  rect(g, cx, cy + Math.max(2, h * 0.12), Math.max(1, Math.round(W * 0.04)), Y - cy - Math.max(2, h * 0.12), WATER);
  rect(g, cx - W * 0.35, Y - Math.max(1, Math.round(s * 0.25)), W * 0.5, Math.max(1, Math.round(s * 0.25)), WATER);
}

/** Old broken arches below the spring (plan v2 a.3, "Stone remembers the old arches"): masonry piers
 *  with imposts, two arches still standing with their voussoirs and a piece of the old trough, the
 *  others broken off with jagged tops, rubble mounds and a bush grown out of the stones. */
export function drawRuin(g: Ctx, o: Obj, X: number, _Y: number, s: number, d: number, c: DC) {
  const lw = LW[d];
  const S = c.sc.S;
  const W = o.w * S;
  const h = Math.max(8, o.h * s * 0.85);
  const n = 5;
  const sp = W / n;
  const pw = Math.max(3, sp * 0.3);
  const thin = Math.max(1, Math.round(lw / 2));
  const tops = [1, 1, 0.97, 0.62, 0.34, 0.2];
  const x0 = X - W / 2;
  const gy = (px: number) => -ey(elev(c.w.land, px / S), c.sc);
  const pierTop: number[] = [];
  for (let i = 0; i <= n; i++) {
    const px = x0 + i * sp - pw / 2;
    const ground = gy(px + pw / 2);
    const top = ground - h * tops[i];
    pierTop.push(top);
    const jag = Math.max(2, pw * 0.35);
    const broken = tops[i] < 0.9;
    poly(g, broken
      ? [px, ground + 2, px, top + jag, px + pw * 0.3, top, px + pw * 0.55, top + jag * 0.8, px + pw * 0.8, top + jag * 0.3, px + pw, top + jag * 1.3, px + pw, ground + 2]
      : [px, ground + 2, px, top, px + pw, top, px + pw, ground + 2], mat(V, 0.3), lw);
    // shaded right side and masonry courses
    rect(g, px + pw * 0.62, top + (broken ? jag * 1.3 : 0), pw * 0.38, ground - top - (broken ? jag * 1.3 : 0), mat(BS, 0.55));
    if (d <= 2) {
      const cs = Math.max(3, Math.round(h / 9));
      for (let y = ground - cs; y > top + (broken ? jag * 1.4 : cs * 0.5); y -= cs) rect(g, px, y, pw, thin, INK);
    }
    if (!broken) rect(g, px - pw * 0.12, top, pw * 1.24, Math.max(2, lw * 1.5), INK); // impost
  }
  // two arches still standing, with voussoirs and a piece of the trough on top
  for (let i = 0; i < 2; i++) {
    const a = x0 + i * sp + pw / 2;
    const b = x0 + (i + 1) * sp - pw / 2;
    const r = (b - a) / 2;
    const top = Math.min(pierTop[i], pierTop[i + 1]);
    const crown = top - r - Math.max(3, h * 0.12);
    g.beginPath();
    g.moveTo(a - pw / 2, top);
    g.lineTo(a - pw / 2, crown);
    g.lineTo(b + pw / 2, crown);
    g.lineTo(b + pw / 2, top);
    g.lineTo(b, top);
    g.arc((a + b) / 2, top, r, 0, Math.PI, true);
    g.closePath();
    g.fillStyle = mat(V, 0.3);
    g.fill();
    g.strokeStyle = INK;
    g.lineWidth = lw;
    g.stroke();
    if (d <= 2) for (let k = 1; k < 7; k++) {
      const an = Math.PI + (k / 7) * Math.PI;
      line(g, (a + b) / 2 + Math.cos(an) * r, top + Math.sin(an) * r, (a + b) / 2 + Math.cos(an) * (r + Math.max(3, h * 0.1)), top + Math.sin(an) * (r + Math.max(3, h * 0.1)), thin);
    }
    rect(g, a - pw / 2 - 1, crown - Math.max(2, lw * 2), b - a + pw + (i === 1 ? -pw * 0.6 : 2), Math.max(2, lw * 2), INK);
  }
  // the third arch broke: a stump of it springs from the pier
  {
    const a = x0 + 2 * sp + pw / 2;
    const r = (sp - pw) / 2;
    const top = pierTop[2];
    poly(g, [a - 1, top, a + r * 0.45, top - r * 0.85, a + r * 0.6, top - r * 0.62, a + r * 0.2, top - r * 0.25, a + 1, top + 2], mat(V, 0.3), lw);
  }
  // rubble mounds at the foot of the broken piers, and a bush growing out of the stones
  if (d <= 2) {
    for (let i = 3; i <= n; i++) {
      const cx = x0 + i * sp + pw * 0.2;
      const ground = gy(cx);
      const rw = sp * 0.45;
      const rh = Math.max(3, h * 0.14);
      poly(g, [cx - rw, ground + 1, cx - rw * 0.4, ground - rh * 0.8, cx, ground - rh, cx + rw * 0.5, ground - rh * 0.6, cx + rw, ground + 1], mat(SL, 0.42), thin);
      for (let k = 0; k < 3; k++) rect(g, cx - rw * 0.5 + k * rw * 0.45, ground - rh * (0.3 + 0.2 * (k % 2)), Math.max(2, rw * 0.22), Math.max(2, rh * 0.25), PAPER);
    }
    const bx = x0 + 3 * sp;
    const by = pierTop[3];
    circle(g, bx, by - Math.max(2, h * 0.08), Math.max(2, h * 0.13), mat(V, 0.62), thin);
  }
}
