// Delivered water, drawn every frame (design 5.3, 3.7): channel fill, glints in flow direction,
// pipes, fountains, spills when the channel is the bottleneck, drips when the source is, overflow and
// puddles when the town is, leaks, rain.
import { ey, trickleY } from './paint';
import { wheelGeom } from './sprites/source';
import { hash01 } from '../core/rng';
import { elev } from './terrain';
import { makeCanvas } from './cache';
import { isBatched, px, rectBatch, visibleX, waterArc, dottedRing, type FX } from './fx';
import { aqLowerOff, groundY, lineCols, pipeCount, pipeTube, pipeY, rimY, spanPx, troughH, waterDepth } from './sprites/lines';
import { objBase, objScale } from './sprites/index';
import { objBox } from './targets';
import { LINE_ROW } from './tiles';
import type { Line, World } from './world';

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

// The still water of a line (the full channel runs, the full pipe columns) does not change while the
// line, the scale, the fill level and the colour stay: kept as small images in world art px, one per
// chunk of CHUNK columns, and drawn per frame for the chunks in view (one image instead of hundreds of
// small rects). Only the moving glints are computed per frame. The images hold the same integer rects
// in one opaque colour on transparent ground, so the pixels are the same as drawing the rects.
const CHUNK = 512;
interface Still { img: CanvasImageSource; x: number; y: number }
const stills = new WeakMap<Line, Map<string, Still | null>>();

function drawChunks(f: FX, l: Line, key: string, color: string, x0: number, x1: number, xs: number, xe: number, build: (rect: (x: number, y: number, w: number, h: number) => void, a: number, b: number) => void) {
  let m = stills.get(l);
  if (!m) { m = new Map(); stills.set(l, m); }
  for (let c = Math.floor(xs / CHUNK); c * CHUNK < xe; c++) {
    const a = Math.max(x0, c * CHUNK);
    const b = Math.min(x1, (c + 1) * CHUNK);
    if (b <= a) continue;
    const k = `${key}|${color}|${c}`;
    let e = m.get(k);
    if (e === undefined) {
      const rs: number[] = [];
      build((x, y, w, h) => { if (w > 0 && h > 0) rs.push(x, y, w, h); }, a, b);
      e = null;
      if (rs.length) {
        let L = Infinity, T = Infinity, R = -Infinity, B = -Infinity;
        for (let i = 0; i < rs.length; i += 4) { L = Math.min(L, rs[i]); T = Math.min(T, rs[i + 1]); R = Math.max(R, rs[i] + rs[i + 2]); B = Math.max(B, rs[i + 1] + rs[i + 3]); }
        const cv = makeCanvas(R - L, B - T);
        const cg = cv.getContext('2d') as CanvasRenderingContext2D;
        cg.fillStyle = color;
        for (let i = 0; i < rs.length; i += 4) cg.fillRect(rs[i] - L, rs[i + 1] - T, rs[i + 2], rs[i + 3]);
        e = { img: cv, x: L, y: T };
      }
      m.set(k, e);
    }
    if (e) f.g.drawImage(e.img, e.x, e.y);
  }
}

const scaleKey = (sc: { S: number; E: number; B: number }) => `${sc.S}|${sc.E}|${sc.B}`;

// review 3: the water lies in its trough or tube, so whatever stands in front of the line in the
// engraving (a house of the lower town before the aqueduct) hides it too. Per line and scale: the art
// px rows [top, bottom) covered by objects in front, per column; and a short signature for the caches.
interface Cover { a: number; top: Float32Array; bot: Float32Array; sig: string }
const covers = new WeakMap<World, Map<string, Cover>>();
function coverOf(w: World, l: Line, sc: FX['sc']): Cover {
  let m = covers.get(w);
  if (!m) { m = new Map(); covers.set(w, m); }
  const [ca, cb] = lineCols(l, sc);
  const key = `${w.lines.indexOf(l)}|${scaleKey(sc)}|${ca}|${cb}`;
  let c = m.get(key);
  if (c) return c;
  const n = Math.max(0, cb - ca);
  const top = new Float32Array(n).fill(Infinity);
  const bot = new Float32Array(n).fill(-Infinity);
  let hits = 0;
  let sum = 0;
  const row = LINE_ROW[l.k];
  for (const o of w.objs) {
    if (o.row >= row) continue;
    const [bx, by, bw, bh] = objBox(o, sc);
    const x0 = Math.max(ca, Math.ceil(bx));
    const x1 = Math.min(cb, Math.floor(bx + bw));
    for (let X = x0; X < x1; X++) {
      const i = X - ca;
      top[i] = Math.min(top[i], by);
      bot[i] = Math.max(bot[i], by + bh);
    }
    if (x1 > x0) { hits++; sum += x0 * 7 + x1 * 13 + Math.round(by); }
  }
  c = { a: ca, top, bot, sig: `${hits}:${sum}` };
  m.set(key, c);
  return c;
}
/** Is the art px span [y, y+h) at column X wholly in front of the water (hidden)? Partly hidden spans
 *  are cut by the caller through `clip`. */
function clip(c: Cover, X: number, y: number, h: number): [number, number] {
  const i = X - c.a;
  if (i < 0 || i >= c.top.length) return [y, h];
  const t = c.top[i];
  const b = c.bot[i];
  if (b <= y || t >= y + h) return [y, h];
  if (t <= y && b >= y + h) return [y, 0];
  if (t <= y) return [b, y + h - b];
  return [y, t - y];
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
  // review 3: engraved channel: the water lies low in the trough (under the hatched inner wall), never a
  // full-height coloured bar
  const hMax = waterDepth(th);
  const h = Math.max(1, fill >= 1 ? hMax : Math.min(hMax, Math.round(fill * hMax)));
  const sp = glintSpeed(f);
  const off = Math.round(glintT(f) * sp);
  const period = 26;
  const levels = l.k === 'aqueduct' ? [0, aqLowerOff(l, sc)] : [0];
  const cov = coverOf(f.w, l, sc);
  for (const dyl of levels) {
    if (isBatched() && f.front === null) {
      // runs of equal rim height (cached, see drawChunks)
      drawChunks(f, l, `c|${scaleKey(sc)}|${h}|${dyl}|${cov.sig}`, f.water, ca, cb, xs, xe, (rect, a, b) => {
        // runs of equal (visible) rows
        let runX = a;
        let run = clip(cov, a, rimY(l, a, sc) + dyl + th - h, h);
        for (let X = a + 1; X <= b; X++) {
          const r = X < b ? clip(cov, X, rimY(l, X, sc) + dyl + th - h, h) : ([NaN, 0] as [number, number]);
          if (r[0] !== run[0] || r[1] !== run[1]) {
            if (run[1] > 0) rect(Math.round(runX), Math.round(run[0]), Math.max(1, Math.round(X - runX)), Math.max(1, Math.round(run[1])));
            runX = X;
            run = r;
          }
        }
      });
    } else {
      // runs of equal (visible) rows
      const wat = rectBatch(f.g, f.water);
      let runX = xs;
      let run = clip(cov, xs, rimY(l, xs, sc) + dyl + th - h, h);
      for (let X = xs + 1; X <= xe; X++) {
        const r = X < xe ? clip(cov, X, rimY(l, X, sc) + dyl + th - h, h) : ([NaN, 0] as [number, number]);
        if (r[0] !== run[0] || r[1] !== run[1]) {
          if (run[1] > 0) wat.px(runX, run[0], X - runX, run[1]);
          runX = X;
          run = r;
        }
      }
      wat.done();
    }
    // glints moving with the flow (left to right)
    const gli = rectBatch(f.g, f.glint);
    const g0 = xs - ((((xs - off) % period) + period) % period);
    for (let X = g0; X < xe - 3; X += period) {
      if (X < xs) continue;
      const y = rimY(l, X, sc) + dyl + th - h;
      if (clip(cov, X, y, h)[1] < h || clip(cov, X + 2, y, h)[1] < h) continue;
      gli.px(X, y + (h > 2 ? 1 : 0), 3, 1);
    }
    gli.done();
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
  const column = (k: number, X: number): [number, number] => {
    const a = pipeY(f.w, l, X, sc, k);
    const b = pipeY(f.w, l, X + 1, sc, k);
    const lo = Math.min(a, b) - (tp >> 1);
    const hi = Math.max(a, b) + tp - (tp >> 1);
    // review 3: the water shows as a narrow core inside the inked tube, not a full coloured band
    const core = Math.max(1, Math.round((hi - lo) * 0.4));
    const mid = lo + Math.floor((hi - lo - core) / 2);
    const t0 = fill <= 0.5 ? mid + Math.floor(core / 2) : mid;
    const [y, hh] = clip(cov, X, t0, mid + core - t0);
    return [y, y + hh];
  };
  const cov = coverOf(f.w, l, sc);
  for (let k = 0; k < pipeCount(l, sc); k++) {
    if (isBatched()) {
      // every column in water colour (cached, see drawChunks), then the moving glint columns over it
      drawChunks(f, l, `p|${scaleKey(sc)}|${fill}|${k}|${cov.sig}`, f.water, ca, cb, xs, xe, (rect, a, b) => {
        for (let X = a; X < b; X++) { const [top, hi] = column(k, X); rect(X, top, 1, hi - top); }
      });
      const gli = rectBatch(f.g, f.glint);
      for (let X = xs + ((((off - xs) % 31) + 31) % 31); X < xe; X += 31) { const [top, hi] = column(k, X); gli.add(X, top, 1, hi - top); }
      gli.done();
      continue;
    }
    // one column each, in water or (every 31st, moving) glint colour: the columns do not overlap, so
    // they go in two batches, one per colour
    const wat = rectBatch(f.g, f.water);
    const gli = rectBatch(f.g, f.glint);
    for (let X = xs; X < xe; X++) {
      const [top, hi] = column(k, X);
      ((X - off) % 31 === 0 ? gli : wat).add(X, top, 1, hi - top);
    }
    wat.done();
    gli.done();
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
        const gr = Math.max(y + Math.round(22 * f.cssPx), groundY(w, x1, sc));
        // review 3: a short spill over the trough's sides, never a long thread across the town below
        // (the source end can stand high above the ground on tall plates)
        const g1 = Math.min(gr, y + Math.max(Math.round(22 * f.cssPx), 2 * d));
        waterArc(f, X + (sgn > 0 ? 2 : -1), y + 1, x1, g1, sgn * Math.round(dx * 0.6), 3, lw);
        if (g1 === gr) px(f, x1 - Math.round(d * 0.4), g1, Math.round(d * 0.8), lw, f.water);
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
  const rb = rectBatch(f.g, f.water);
  for (let i = 0; i < n; i++) {
    const hx = hash01(i, 11);
    const hy = hash01(i, 29);
    const x = f.camL + ((hx * f.W + t * 30) % f.W);
    const y = f.camT + ((hy * f.H + t * 220) % (f.H * 0.8));
    rb.add(Math.round(x), Math.round(y), 1, len);
    rb.add(Math.round(x) - 1, Math.round(y) + len, 1, 1);
  }
  rb.done();
}
