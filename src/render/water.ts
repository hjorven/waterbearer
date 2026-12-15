// Delivered water, drawn every frame (design 5.3, 3.7): channel fill, glints in flow direction,
// pipes, fountains, spills when the channel is the bottleneck, drips when the source is, overflow and
// puddles when the town is, leaks, rain.
import { ey, trickleY } from './paint';
import { wheelGeom } from './sprites/source';
import { hash01 } from '../core/rng';
import { elev } from './terrain';
import { px, visibleX, waterArc, dottedRing, type FX } from './fx';
import { aqLowerOff, groundY, lineCols, pipeCount, pipeTube, pipeY, rimY, spanPx, troughH } from './sprites/lines';
import { objBase, objScale } from './sprites/index';
import type { Line } from './world';

/** Water level in the channels (3.7): the source too small leaves them half full (a thin film,
 *  2 instead of 4 art px); otherwise they run full (and spill at the source or overflow in town). */
export function fillLevel(f: FX): number {
  const fl = f.view.flow;
  if (fl.D <= 0) return 0;
  return fl.bottleneck === 'S' ? 0.5 : 1;
}

function glintSpeed(f: FX): number {
  return 6 + 4 * Math.log10(1 + Math.max(0, f.view.flow.D));
}

function glintT(f: FX): number {
  if (f.view.reducedMotion) return 0;
  if (f.view.fewerEffects) return Math.floor(f.t * 15) / 15;
  return f.t;
}

function channelWater(f: FX, l: Line, fill: number) {
  const sc = f.sc;
  const [ca, cb] = lineCols(l, sc);
  if (l.built < 1 || fill <= 0) return;
  const xs = Math.max(ca, f.camL - 2);
  let xe = Math.min(cb, f.camL + f.W + 2);
  if (f.front !== null) xe = Math.min(xe, Math.round(f.front));
  if (xe <= xs) return;
  const th = troughH(l, sc);
  const h = Math.max(1, fill >= 1 ? th : Math.min(th - 1, Math.round(fill * th)));
  const sp = glintSpeed(f);
  const off = Math.round(glintT(f) * sp);
  const period = 26;
  const levels = l.k === 'aqueduct' ? [0, aqLowerOff(l, sc)] : [0];
  for (const dyl of levels) {
    // runs of equal rim height
    let runX = xs;
    let runY = rimY(l, xs, sc);
    for (let X = xs + 1; X <= xe; X++) {
      const y = X < xe ? rimY(l, X, sc) : NaN;
      if (y !== runY) {
        px(f, runX, runY + dyl + th - h, X - runX, h, f.water);
        runX = X;
        runY = y;
      }
    }
    // glints moving with the flow (left to right)
    const g0 = xs - ((((xs - off) % period) + period) % period);
    for (let X = g0; X < xe - 3; X += period) {
      if (X < xs) continue;
      const y = rimY(l, X, sc) + dyl + th - h;
      px(f, X, y + (h > 2 ? 1 : 0), 3, 1, f.glint);
    }
  }
  if (f.front !== null && xe < cb) px(f, xe - 2, rimY(l, xe, sc) + th - h, 2, h, f.glint);
}

function pipeWater(f: FX, l: Line, fill: number) {
  if (fill <= 0) return;
  const sc = f.sc;
  const [ca, cb] = lineCols(l, sc);
  const xs = Math.max(ca, f.camL - 2);
  const xe = Math.min(cb, f.camL + f.W + 2);
  const tp = pipeTube(sc);
  const off = Math.round(glintT(f) * glintSpeed(f) * 1.5);
  for (let k = 0; k < pipeCount(l, sc); k++) {
    for (let X = xs; X < xe; X++) {
      const a = pipeY(f.w, l, X, sc, k);
      const b = pipeY(f.w, l, X + 1, sc, k);
      const lo = Math.min(a, b) - (tp >> 1);
      const hi = Math.max(a, b) + tp - (tp >> 1);
      const top = fill <= 0.5 ? lo + Math.floor((hi - lo) / 2) : lo;
      f.g.fillStyle = (X - off) % 31 === 0 ? f.glint : f.water;
      f.g.fillRect(X, top, 1, hi - top);
    }
  }
}

function qanatWater(f: FX, l: Line, fill: number) {
  if (fill <= 0 || l.built < 1) return;
  const sc = f.sc;
  const sp = spanPx(l, sc) * 2;
  const [ca, cb] = lineCols(l, sc);
  for (let X = ca + Math.floor(sp / 2); X < cb; X += sp) {
    if (!visibleX(f, X - 10, X + 10)) continue;
    const gy = groundY(f.w, X, sc);
    const r = Math.max(3, Math.round(sp * 0.22));
    const ww = Math.max(3, Math.round(r * 0.7)) - 2;
    px(f, X - Math.max(1, Math.round(r * 0.35)) + 1, gy - 1 + Math.round((1 - fill) * 2), ww, 2, f.water);
  }
}

type FState = 'dry' | 'drip' | 'run' | 'over';

function fountain(f: FX, X: number, Y: number, s: number, size: number, st: FState, idx: number) {
  if (st === 'dry') return;
  const bw = Math.max(4, 5 * s * size);
  const bh = Math.max(2, 1.1 * s * size);
  const ch = Math.max(3, 2.4 * s * size);
  const lw = s * size > 24 ? 2 : 1;
  // basin water surface
  px(f, X - bw / 2 + lw, Y - bh + lw, bw - 2 * lw, Math.max(1, Math.min(3, bh - 2 * lw)), f.water);
  const sy = Y - bh - ch;
  if (st === 'drip') {
    const p = (f.t * 1.3 + idx * 0.37) % 1;
    px(f, X + 1, sy + p * ch, 1, Math.max(1, lw + 1), f.water);
    return;
  }
  const jh = Math.max(3, ch * (st === 'over' ? 0.9 : 0.6));
  const big = st === 'over' ? 1.25 : 1;
  for (const sgn of [-1, 1]) waterArc(f, X, sy, X + sgn * bw * 0.42 * big, Y - bh, 0, 1, lw);
  waterArc(f, X, sy, X, sy - jh, 0, 1, lw);
  if (st === 'over') {
    // overflow over the rim and a puddle on the path
    for (const sgn of [-1, 1]) waterArc(f, X + sgn * bw / 2, Y - bh, X + sgn * (bw / 2 + Math.max(2, s * 0.6)), Y, sgn * 2, 1, lw);
    px(f, X - bw * 0.9, Y, bw * 1.8, Math.max(1, lw), f.water);
    px(f, X + bw * 1.4, f.sc.fg * 0.6, Math.max(4, bw * 0.6), 1, f.water);
  }
}

export function drawWater(f: FX) {
  const w = f.w;
  const sc = f.sc;
  const v = f.view;
  const fill = fillLevel(f);
  const bn = v.flow.bottleneck;
  for (const l of w.lines) {
    if (l.k === 'pipe') pipeWater(f, l, fill);
    else if (l.qanat) qanatWater(f, l, f.front !== null ? 0 : fill);
    else channelWater(f, l, fill);
  }
  const D = v.flow.D;
  const running = D > 0;
  const stateOf = (plaza: boolean): FState => {
    if (!running) return 'dry';
    if (plaza && !f.plazaOn) return 'dry';
    if (v.phase >= 2 && bn === 'S') return 'drip';
    if (v.phase >= 2 && bn === 'T') return 'over';
    return 'run';
  };
  const s = sc.S * sc.B;
  w.fountains.forEach((fo, i) => {
    const X = Math.round(fo.x * sc.S);
    if (!visibleX(f, X - 40, X + 40)) return;
    const Y = -ey(fo.e, sc);
    fountain(f, X, Y, s, fo.size, stateOf(i === 0), i);
  });
  // the town is the bottleneck: puddles on the path in front of the houses
  if (running && v.phase >= 2 && bn === 'T') {
    let n = 0;
    for (const i of w.houses) {
      if (i === undefined || n >= 16) continue;
      const o = w.objs[i];
      if (o.row !== 0) continue;
      n++;
      const [X, Y] = objBase(o, sc);
      const os = objScale(o, sc);
      const pw = Math.max(4, Math.round(o.w * os * 0.45));
      if (!visibleX(f, X - pw, X + pw)) continue;
      const ph = Math.max(1, Math.min(3, Math.round(os * 0.18)));
      const off = Math.max(2, Math.round(sc.fg * 0.05));
      const dx = Math.round((o.v - 0.5) * pw);
      px(f, X + dx - pw / 2, Y + off, pw, ph, f.water);
      px(f, X + dx + pw / 2 + 2, Y + off + 1, Math.max(2, Math.round(pw / 3)), ph, f.water);
    }
  }
  // source-side animations
  for (const o of w.objs) {
    const [X, Y] = objBase(o, sc);
    if (!visibleX(f, X - 60, X + 60)) continue;
    const os = objScale(o, sc);
    if (o.k === 'wheel' && running) {
      const wg = wheelGeom(o, sc, X);
      const fx = Math.round(X + wg.r * 0.9 + wg.tw * 2.4);
      // water pours from the trough at the top of the lifting frame
      waterArc(f, fx, Y + wg.top - 1, fx + Math.max(3, Math.round(wg.tw * 0.8)), Y + wg.top + Math.max(4, Math.round(6 * f.cssPx)), 2, 1, 1);
      void os;
    } else if (o.k === 'spring' && running && v.phase >= 3) {
      const W = o.w * os;
      const h = o.h * os;
      waterArc(f, X - W * 0.02, Y - h * 0.12, X + W * 0.4, Y + Math.max(2, os * 0.4), W * 0.2, 2, os > 20 ? 2 : 1);
    } else if (o.k === 'dam' && running) {
      const crest = -ey(o.e + o.h, sc);
      const xs = Math.round((o.x + 6) * sc.S);
      waterArc(f, xs, crest, xs + Math.max(6, 20 * sc.S), -ey(elev(w.land, o.x + 40), sc), 4, 2, 1);
    } else if (o.k === 'treatment' && o.p && running) {
      const W = o.w * os;
      const yb = Y + Math.round(sc.fg * 0.2);
      const x = X + W / 2;
      waterArc(f, x, yb - 2, x + Math.max(4, os), trickleY(x, sc), 2, 1, 1);
    }
  }
  // the channel is the bottleneck: water backs up and spills at the source (two arcs)
  if (running && v.phase >= 2 && bn === 'C') {
    const ch = w.lines.find((l) => l.k === 'channel' && l.built >= 1);
    if (ch && !ch.qanat) {
      // water backs up in the first trough and runs over both sides of the source house, down to
      // the ground, with a small pool where it lands
      const X = Math.round(ch.x0 * sc.S);
      const y = rimY(ch, X, sc);
      const lw = f.cssPx >= 2 ? 2 : 1;
      const d = Math.max(16, Math.round(26 * f.cssPx), Math.round(4 * s));
      for (const [sgn, dx] of [[1, d], [-1, Math.round(d * 0.7)]] as const) {
        const x1 = X + sgn * dx;
        const g1 = Math.max(y + Math.round(22 * f.cssPx), groundY(w, x1, sc));
        waterArc(f, X + (sgn > 0 ? 2 : -1), y + 1, x1, g1, sgn * Math.round(dx * 0.6), 3, lw);
        px(f, x1 - Math.round(d * 0.4), g1, Math.round(d * 0.8), lw, f.water);
      }
    } else {
      const well = w.objs.find((o) => o.k === 'well');
      if (well) {
        const [X, Y] = objBase(well, sc);
        const os = objScale(well, sc);
        const W = well.w * os;
        const rh = Math.max(2, os);
        waterArc(f, X - W / 2, Y - rh, X - W / 2 - Math.max(4, os * 0.8), Y + Math.round(sc.fg * 0.1), -3, 2, 1);
        waterArc(f, X + W / 2, Y - rh, X + W / 2 + Math.max(4, os * 0.8), Y + Math.round(sc.fg * 0.1), 3, 2, 1);
      }
    }
  }
}

/** Main channel for leaks: the newest long line. */
export function mainLine(f: { w: { lines: Line[] } }): Line | null {
  const ls = f.w.lines.filter((l) => l.built >= 1);
  return ls.find((l) => l.k === 'aqueduct') ?? ls.find((l) => l.k === 'pipe') ?? ls.find((l) => l.k === 'channel') ?? null;
}

/** World art position of a leak slot (0..7). */
export function leakPos(f: FX, slot: number): [number, number, number] | null {
  const l = mainLine(f);
  if (!l) return null;
  const sc = f.sc;
  const [ca, cb] = lineCols(l, sc);
  const X = Math.round(ca + ((cb - ca) * (slot + 0.5)) / 8);
  let y: number;
  if (l.k === 'pipe') y = pipeY(f.w, l, X, sc, 0) + pipeTube(sc);
  else if (l.qanat) y = groundY(f.w, X, sc) - 2;
  else y = rimY(l, X, sc) + troughH(l, sc) + 2;
  const gy = Math.max(groundY(f.w, X, sc), y + 6);
  return [X, y, gy];
}

export function drawLeaks(f: FX, hits: (x: number, y: number, r: number, id: number) => void, anchor: (id: number, X: number, Y: number) => void = () => {}) {
  for (const lk of f.view.city.leaks) {
    const p = leakPos(f, lk.slot);
    if (!p) continue;
    const [X, y, gy] = p;
    anchor(lk.id, X + 3, Math.round(y - 14 * f.cssPx));
    if (!visibleX(f, X - 60, X + 60)) {
      hits(X, (y + gy) / 2, 22 * f.cssPx, lk.id);
      continue;
    }
    waterArc(f, X, y, X + Math.max(6, (gy - y) * 0.25), gy, 3, 2, f.sc.S > 8 ? 2 : 1);
    px(f, X + Math.max(6, (gy - y) * 0.25) - 5, gy, 12, 1, f.water);
    const cy = Math.min(gy - 4, y + Math.max(14, (gy - y) * 0.4));
    const r = dottedRing(f, X + 3, cy, Math.round(Math.min(60, (gy - y) * 0.5)));
    hits(X + 3, cy, r, lk.id);
  }
}

export function drawRain(f: FX) {
  const v = f.view;
  if (!(v.city.t < v.city.rainUntil) && !(v.gameTime < v.city.rainUntil)) return;
  const n = Math.round((f.W * f.H) / 9000);
  const t = v.reducedMotion ? 0 : f.t;
  const len = Math.max(3, Math.round(4 * f.cssPx));
  f.g.fillStyle = f.water;
  for (let i = 0; i < n; i++) {
    const hx = hash01(i, 11);
    const hy = hash01(i, 29);
    const x = f.camL + ((hx * f.W + t * 30) % f.W);
    const y = f.camT + ((hy * f.H + t * 220) % (f.H * 0.8));
    f.g.fillRect(Math.round(x), Math.round(y), 1, len);
    f.g.fillRect(Math.round(x) - 1, Math.round(y) + len, 1, 1);
  }
}
