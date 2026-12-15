// Engraved vignettes for the plates and the ledger (plan v2 d.5): every building type and upgrade drawn
// with the world's sprite functions, rastered by engrave() in real device pixels (round(cssW * dpr),
// dpr never rounded, so 2.625 / 1.25 / 1.5 give even hatching without moiré). Cached (LRU, 120).
// Ground: a line with back-slash hatching below it (Ramelli).
import type { TypeId, UpgradeId } from '../core/config';
import type { Palette, VignetteSubject } from './api';
import { ctx2d, makeCanvas } from './cache';
import { colorize, engrave } from './engrave';
import { BS, H, INK, PAPER, SL, V, WATER, archPath, box, circle, line, mat, poly, rect, type Ctx, type Scale } from './paint';
import { paletteKey, stageColors } from './palette';
import { drawObj } from './sprites/index';
import { person } from './sprites/nature';
import { drawCistern, drawFilter, drawStone, drawWell } from './sprites/source';
import { drawPipestack, drawPlanboard, drawTower } from './sprites/town';
import type { Kind, Obj, World } from './world';

const WORLD: World = {
  land: 'river', league: [], seed: 1, phase: 3, up: 0, objs: [], lines: [], ext: [0, 1], plazaX: 38, wellX: -4, castX: 48,
  fountains: [], houses: [], houseCount: 0, firstWater: false, sig: '', river: 1,
};

const OBJ: Partial<Record<TypeId, [number, number, Kind, number?]>> = {
  well: [3.2, 4.2, 'well'], wheel: [7, 7, 'wheel'], spring: [9, 7, 'spring'], pump: [20, 16, 'pump'],
  house: [5.6, 4.8, 'house'], alley: [24, 5.5, 'alley'], market: [30, 7, 'market'], bath: [22, 13, 'bath'], newtown: [60, 12, 'newtown'],
};
const BOOST: Partial<Record<TypeId, number>> = { market: 1.55, alley: 1.25, bath: 1.15 };

function o(k: Kind, w: number, h: number, p = 0, v = 0.31): Obj {
  return { id: 1, k, x: 0, e: 0, w, h, row: 0, v, p };
}

/** Paint a subject in CSS px units into a W x H (CSS) area. Ground line at gy. */
export function paintVignette(g: Ctx, s: VignetteSubject, W: number, Hh: number) {
  const gy = Math.round(Hh * 0.8);
  rect(g, 0, gy, W, Hh - gy, mat(BS, 0.32));
  rect(g, 0, gy, W, Math.max(1, Math.round(W / 60)), INK);
  const cx = Math.round(W / 2);
  const u = W / 72;
  const sc = (S: number, fg = Math.round(Hh * 0.18)): Scale => ({ z: 0, S, E: 1, B: 1, fg, pitch: 4, far: 0, band: 0 });
  const fit = (w: number, h: number, k = 1) => k * Math.min((0.74 * W) / (w * 1.25), (0.66 * Hh) / h);
  const ppl = (x: number, h: number, pose: number, opt: Parameters<typeof person>[5] = {}) => person(g, x, gy, Math.round(h), pose, opt);
  if (s.kind === 'type') {
    const spec = OBJ[s.id];
    if (spec) {
      const [w, h, k] = spec;
      const S = fit(w, h, BOOST[s.id] ?? 1);
      let dy = gy;
      let dx = cx;
      if (s.id === 'wheel') dy = gy - Math.round(Hh * 0.12);
      if (s.id === 'alley') dx = cx - Math.round(W * 0.06);
      if (s.id === 'market') dx = cx + Math.round(W * 0.16);
      drawObj(g, o(k, w, h, 0), sc(S), WORLD, dx, dy);
      return;
    }
    switch (s.id) {
      case 'carrier':
        // hired hands: two carriers on the road, one behind the other (review M3: people, not a tool)
        ppl(cx + 11 * u, Hh * 0.6, 1, { yoke: 1 });
        ppl(cx - 13 * u, Hh * 0.52, 2, { yoke: 1 });
        return;
      case 'cart': {
        const bx = cx - 10 * u;
        const by = gy - 22 * u;
        poly(g, [bx - 16 * u, by + 6 * u, bx - 2 * u, by + 5 * u, bx - 1 * u, by + 12 * u, bx - 16 * u, by + 13 * u], mat(SL, 0.55), 1);
        poly(g, [bx - 16 * u, by + 7 * u, bx - 22 * u, by - 1 * u, bx - 19 * u, by - 2 * u, bx - 13 * u, by + 6 * u], mat(SL, 0.55), 1);
        line(g, bx - 21 * u, by - 1 * u, bx - 22 * u, by - 6 * u, Math.max(1, u));
        for (const lx of [-15, -12, -5, -2]) line(g, bx + lx * u, by + 12 * u, bx + lx * u, gy, Math.max(1, u));
        line(g, bx - 1 * u, by + 9 * u, bx + 6 * u, by + 9 * u, Math.max(1, u));
        box(g, bx + 4 * u, by + 4 * u, 30 * u, 9 * u, mat(V, 0.35), Math.max(1, u));
        box(g, bx + 9 * u, by - 7 * u, 20 * u, 11 * u, WATER, Math.max(1, u));
        for (const hx of [14, 19, 24]) line(g, bx + hx * u, by - 7 * u, bx + hx * u, by + 4 * u, 1);
        circle(g, bx + 19 * u, by + 15 * u, 7 * u, mat(BS, 0.2), Math.max(1, u * 1.2));
        circle(g, bx + 19 * u, by + 15 * u, 1.6 * u, INK);
        return;
      }
      case 'channel':
      case 'aqueduct': {
        const x0 = Math.round(W * 0.06);
        const x1 = Math.round(W * 0.94);
        const top = Math.round(gy - Hh * (s.id === 'aqueduct' ? 0.66 : 0.52));
        const tiers = s.id === 'aqueduct' ? 2 : 1;
        const lw = Math.max(1, Math.round(u * 1.4));
        for (let t = 0; t < tiers; t++) {
          const n = t === 0 ? 3 : 5;
          const ty = tiers === 1 ? top : t === 0 ? top + Math.round((gy - top) * 0.45) : top;
          const by = tiers === 1 ? gy : t === 0 ? gy : top + Math.round((gy - top) * 0.45);
          const span = (x1 - x0) / n;
          rect(g, x0, ty, x1 - x0, by - ty, mat(V, 0.3));
          for (const fill of [true, false]) {
            g.beginPath();
            for (let i = 0; i < n; i++) archPath(g, x0 + i * span + span * 0.2, x0 + (i + 1) * span - span * 0.2, ty + (by - ty) * 0.42, by);
            if (fill) { g.fillStyle = PAPER; g.fill(); } else { g.strokeStyle = INK; g.lineWidth = lw; g.stroke(); }
          }
          for (let i = 0; i < n; i++) rect(g, x0 + (i + 1) * span - span * 0.2, ty + 4 * u, span * 0.12, by - ty - 4 * u, mat(SL, 0.7));
          g.strokeStyle = INK;
          g.lineWidth = lw;
          g.strokeRect(x0 + lw / 2, ty + lw / 2, x1 - x0 - lw, by - ty - lw);
        }
        rect(g, x0 - 2 * u, top - 5 * u, x1 - x0 + 4 * u, 5 * u, WATER);
        rect(g, x0 - 2 * u, top - 6 * u, x1 - x0 + 4 * u, lw, INK);
        rect(g, x0 - 2 * u, top, x1 - x0 + 4 * u, lw, INK);
        return;
      }
      case 'pipe': {
        drawTower(g, o('tower', 7, 20, 1), cx + Math.round(W * 0.2), gy, Hh * 0.032, 0, { sc: sc(Hh * 0.032), w: WORLD });
        const lw = Math.max(2, Math.round(u * 2.6));
        g.strokeStyle = INK;
        g.lineWidth = lw + 2;
        g.beginPath();
        g.moveTo(Math.round(W * 0.04), gy - 2);
        g.lineTo(cx + W * 0.12, gy - Hh * 0.5);
        g.stroke();
        g.strokeStyle = WATER;
        g.lineWidth = lw - 1;
        g.stroke();
        return;
      }
      case 'dam': {
        const x0 = Math.round(W * 0.12);
        const x1 = Math.round(W * 0.88);
        const top = Math.round(gy - Hh * 0.55);
        rect(g, 0, top + 4 * u, x0 + 4 * u, gy - top - 4 * u, WATER);
        poly(g, [x0, gy, x0 + 4 * u, top, x1 - 4 * u, top, x1, gy], mat(V, 0.32), Math.max(1, Math.round(u * 1.4)));
        for (let i = 1; i < 5; i++) line(g, x0 + ((x1 - x0) * i) / 5, top + 2, x0 + ((x1 - x0) * i) / 5, gy, 1);
        rect(g, x0 + 4 * u, top - 3 * u, x1 - x0 - 8 * u, 3 * u, INK);
        return;
      }
      default:
        return;
    }
  }
  // upgrades: drawn as the thing itself
  const id: UpgradeId = s.id;
  const hP = Hh * 0.58; // person height
  const sObj = (w: number, h: number) => fit(w, h);
  const lw = Math.max(1, Math.round(u * 1.3));
  switch (id) {
    case 'bucket': {
      // leather bucket with a rope handle, full
      const bw = 22 * u;
      const bh = 20 * u;
      const x0 = cx - bw / 2;
      poly(g, [x0, gy - bh, x0 + bw, gy - bh, x0 + bw * 0.86, gy, x0 + bw * 0.14, gy], mat(SL, 0.5), lw);
      rect(g, x0 + lw, gy - bh + lw, bw - 2 * lw, 3 * u, WATER);
      for (const yy of [0.35, 0.7]) line(g, x0 + bw * 0.04, gy - bh * (1 - yy), x0 + bw * 0.96, gy - bh * (1 - yy), lw);
      g.beginPath();
      g.arc(cx, gy - bh, bw * 0.5, Math.PI * 1.08, Math.PI * 1.92);
      g.strokeStyle = INK;
      g.lineWidth = lw;
      g.stroke();
      return;
    }
    case 'yoke': {
      // the yoke itself (review M3: a tool, no figure): a carved beam with the neck cut-out, two full
      // buckets on ropes standing on the ground beneath it
      const half = 27 * u;
      const by = gy - 27 * u;
      const th = Math.max(2, 3.4 * u);
      g.beginPath();
      g.moveTo(cx - half, by + 3 * u);
      g.quadraticCurveTo(cx - half * 0.5, by - 2 * u, cx - 6 * u, by);
      g.arc(cx, by, 6 * u, Math.PI, 0, true);
      g.quadraticCurveTo(cx + half * 0.5, by - 2 * u, cx + half, by + 3 * u);
      g.lineTo(cx + half, by + 3 * u + th);
      g.quadraticCurveTo(cx + half * 0.5, by - 2 * u + th, cx + 6 * u, by + th);
      g.arc(cx, by + th, 6 * u, 0, Math.PI, false);
      g.quadraticCurveTo(cx - half * 0.5, by - 2 * u + th, cx - half, by + 3 * u + th);
      g.closePath();
      g.fillStyle = mat(SL, 0.55);
      g.fill();
      g.strokeStyle = INK;
      g.lineWidth = lw;
      g.stroke();
      for (const sgn of [-1, 1]) {
        const x = cx + sgn * (half - 3 * u);
        const bw = 12 * u;
        const bh = 11 * u;
        line(g, x, by + 3 * u + th, x - bw * 0.4, gy - bh, Math.max(1, lw * 0.7));
        line(g, x, by + 3 * u + th, x + bw * 0.4, gy - bh, Math.max(1, lw * 0.7));
        poly(g, [x - bw / 2, gy - bh, x + bw / 2, gy - bh, x + bw * 0.4, gy, x - bw * 0.4, gy], mat(V, 0.4), lw);
        rect(g, x - bw / 2 + lw, gy - bh + lw, bw - 2 * lw, Math.max(2, 2.4 * u), WATER);
      }
      return;
    }
    case 'foremanS':
      drawWell(g, o('well', 3.2, 4.2), cx + 10 * u, gy, sObj(3.2, 4.2) * 0.8, 0);
      ppl(cx - 14 * u, hP, 4, { hat: true });
      return;
    case 'foremanC':
      ppl(cx - 12 * u, hP, 4, { hat: true });
      ppl(cx + 12 * u, hP * 0.95, 1, { yoke: 1 });
      return;
    case 'foremanT':
      drawObj(g, o('house', 5.6, 4.8), sc(sObj(5.6, 4.8) * 0.8), WORLD, cx + 12 * u, gy);
      ppl(cx - 16 * u, hP, 4, { hat: true });
      return;
    case 'sandFilter':
    case 'gravelFilter':
      drawFilter(g, o('filter', 6, 2.4, id === 'sandFilter' ? 1 : 2), cx, gy, sObj(6, 2.4) * 0.9, 0);
      return;
    case 'cistern1':
    case 'cistern2':
    case 'cistern3': {
      const n = Number(id.slice(-1));
      const S = sObj(9 * n * 0.8, 5);
      for (let i = 0; i < n; i++) drawCistern(g, o('cistern', 9, 5), cx + (i - (n - 1) / 2) * 9.6 * S, gy, S, 0);
      return;
    }
    case 'windlass':
      drawWell(g, o('well', 3.2, 4.2, 1), cx, gy, sObj(3.2, 4.2), 0);
      return;
    case 'pavedPaths': {
      // cobbled road in perspective, running into the picture
      const top = gy - Hh * 0.42;
      poly(g, [W * 0.08, gy, W * 0.42, top, W * 0.58, top, W * 0.92, gy], PAPER, lw);
      for (let r = 0; r < 7; r++) {
        const t = r / 7;
        const y = top + (gy - top) * t * t + 1;
        const half = (0.08 + 0.34 * t * t) * W;
        line(g, cx - half, y, cx + half, y, 1);
        const n = 3 + r;
        for (let i = 0; i < n; i++) {
          const xx = cx - half + ((2 * half) * (i + (r % 2) * 0.5)) / n;
          line(g, xx, y, xx, y + Math.max(1, (gy - top) * (2 * t + 0.1) / 7), 1);
        }
      }
      return;
    }
    case 'repairCrew':
    {
      // a pier with a crack, the ladder leaning on it, the crew with hat and bucket
      const px0 = cx + 8 * u;
      const ph = Hh * 0.62;
      box(g, px0, gy - ph, 16 * u, ph, mat(V, 0.32), lw);
      line(g, px0 + 6 * u, gy - ph * 0.8, px0 + 9 * u, gy - ph * 0.55, 1);
      line(g, px0 + 9 * u, gy - ph * 0.55, px0 + 7 * u, gy - ph * 0.4, 1);
      const lx = px0 - 10 * u;
      for (const dx of [0, 3.4 * u]) line(g, lx + dx, gy, px0 + dx - 1.5 * u, gy - ph * 0.92, Math.max(1, lw - 1));
      for (let i = 1; i < 6; i++) { const t = i / 6; line(g, lx + (px0 - 1.5 * u - lx) * t, gy - ph * 0.92 * t, lx + 3.4 * u + (px0 - 1.5 * u - lx) * t, gy - ph * 0.92 * t, 1); }
      ppl(cx - 22 * u, hP, 4, { hat: true });
      ppl(cx - 12 * u, hP * 0.94, 1, { bucket: 0 });
      return;
    }
    case 'guildSeal': {
      // wax seal with a ribbon
      const r = Hh * 0.3;
      const cy = gy - r - 3 * u;
      poly(g, [cx - r * 0.5, cy + r * 0.6, cx - r * 0.9, gy, cx - r * 0.45, gy - 3 * u, cx - r * 0.1, gy], mat(V, 0.55), 1);
      poly(g, [cx + r * 0.5, cy + r * 0.6, cx + r * 0.9, gy, cx + r * 0.45, gy - 3 * u, cx + r * 0.1, gy], mat(V, 0.55), 1);
      circle(g, cx, cy, r, mat(SL, 0.62), lw);
      circle(g, cx, cy, r * 0.68, PAPER, 1);
      poly(g, [cx - r * 0.42, cy - r * 0.25, cx - r * 0.2, cy + r * 0.3, cx, cy - r * 0.05, cx + r * 0.2, cy + r * 0.3, cx + r * 0.42, cy - r * 0.25], null, Math.max(1, lw));
      return;
    }
    case 'limeMortar': {
      // mortar trough with a trowel and squared stones
      const tw = 26 * u;
      box(g, cx - tw - 2 * u, gy - 8 * u, tw, 8 * u, mat(H, 0.2), lw);
      rect(g, cx - tw, gy - 7 * u, tw - 4 * u, 2 * u, PAPER);
      poly(g, [cx - tw * 0.6, gy - 10 * u, cx - tw * 0.2, gy - 14 * u, cx - tw * 0.1, gy - 12 * u, cx - tw * 0.5, gy - 8 * u], INK);
      for (let r = 0; r < 3; r++) for (let i = 0; i < 3 - r; i++) box(g, cx + 6 * u + i * 9 * u + r * 4.5 * u, gy - (r + 1) * 7 * u, 8.4 * u, 6.6 * u, mat(V, 0.3), 1);
      return;
    }
    case 'townPlan':
      drawPlanboard(g, o('planboard', 2, 2), cx, gy, Hh * 0.22, 0);
      return;
    case 'bookOfSprings': {
      // open book on a lectern
      const bw = 30 * u;
      line(g, cx, gy, cx, gy - 16 * u, lw);
      line(g, cx - 8 * u, gy, cx + 8 * u, gy, lw);
      poly(g, [cx - bw / 2, gy - 18 * u, cx, gy - 15 * u, cx + bw / 2, gy - 18 * u, cx + bw / 2, gy - 28 * u, cx, gy - 25 * u, cx - bw / 2, gy - 28 * u], PAPER, lw);
      line(g, cx, gy - 15 * u, cx, gy - 25 * u, 1);
      for (let i = 1; i < 4; i++) {
        line(g, cx - bw * 0.42, gy - 26 * u + i * 2.2 * u, cx - bw * 0.08, gy - 24 * u + i * 2.2 * u, 1);
        rect(g, cx + bw * 0.1, gy - 25 * u + i * 2.2 * u, bw * 0.3, 1, i === 2 ? WATER : INK);
      }
      return;
    }
    case 'clayPipes':
      drawPipestack(g, o('pipestack', 4, 1.6), cx, gy, Hh * 0.16, 0);
      return;
    case 'masterBuilder':
      ppl(cx - 4 * u, Hh * 0.64, 4, { hat: true, plan: true });
      return;
    case 'waterRights': {
      const S = Hh * 0.28;
      for (let i = 0; i < 3; i++) drawStone(g, o('stone', 0.8 + i * 0.2, 1.2 + i * 0.4), cx + (i - 1) * 16 * u, gy, S, 0, { sc: sc(S, 0), w: WORLD });
      line(g, W * 0.1, gy - 1, W * 0.9, gy - 1, 1);
      return;
    }
    case 'sewers': {
      // section through the street: vaulted sewer under the ground, water running out of its mouth
      const vt = gy + 1;
      rect(g, 0, gy - 14 * u, W, 14 * u, PAPER);
      rect(g, 0, gy - 14 * u, W, lw, INK);
      g.beginPath();
      archPath(g, cx - 12 * u, cx + 12 * u, vt - 4 * u, vt);
      g.fillStyle = mat(V, 0.45);
      g.fill();
      for (let i = 0; i < 5; i++) {
        const a = Math.PI + (i / 4) * Math.PI;
        line(g, cx + Math.cos(a) * 12 * u, vt - 4 * u + Math.sin(a) * 12 * u, cx + Math.cos(a) * 16 * u, vt - 4 * u + Math.sin(a) * 16 * u, 1);
      }
      g.beginPath();
      archPath(g, cx - 8 * u, cx + 8 * u, vt - 4 * u, vt);
      g.fillStyle = PAPER;
      g.fill();
      g.strokeStyle = INK;
      g.lineWidth = lw;
      g.stroke();
      rect(g, cx - 8 * u, vt - 3 * u, 16 * u, 3 * u, WATER);
      return;
    }
    case 'treatment': {
      // three settling basins stepping down, clean water running out
      for (let i = 0; i < 3; i++) {
        const bw = 18 * u;
        const bx = W * 0.1 + i * 20 * u;
        const by = gy - 12 * u + i * 3 * u;
        box(g, bx, by, bw, 9 * u, PAPER, lw);
        rect(g, bx + lw, by + 3 * u, bw - 2 * lw, 5 * u, i === 2 ? WATER : mat(H, 0.45 - i * 0.12));
      }
      line(g, W * 0.1 + 58 * u, gy - 4 * u, W * 0.96, gy - 1 * u, lw + 1, WATER);
      return;
    }
    default:
      return;
  }
}

interface Entry { img: HTMLCanvasElement | null; waits: (() => void)[]; used: number }

const MAX = 120;

/** Cache and render queue for vignettes. */
export class Vignettes {
  private map = new Map<string, Entry>();
  private queue: { key: string; s: VignetteSubject; w: number; h: number; dpr: number; flat: boolean; pal: Palette }[] = [];
  private n = 0;
  private timer: ReturnType<typeof setTimeout> | null = null;
  // fixed paper and ink from the start (review 2 N8: a plate drawn before the first frame got a bluish paper)
  palette: Palette = { water: '#0092c4', hue: 38, paper: '#F6F1E6', ink: '#1E1A15' };
  flat = false;

  get(s: VignetteSubject, cssW: number, cssH: number, dpr: number, onReady?: () => void): HTMLCanvasElement | null {
    const key = `${s.kind}:${s.id}:${cssW}x${cssH}@${dpr}:${this.flat ? 1 : 0}:${paletteKey(this.palette)}`;
    let e = this.map.get(key);
    if (e?.img) { e.used = ++this.n; return e.img; }
    if (!e) {
      e = { img: null, waits: [], used: ++this.n };
      this.map.set(key, e);
      this.queue.push({ key, s, w: cssW, h: cssH, dpr, flat: this.flat, pal: this.palette });
      this.kick();
    }
    if (onReady) e.waits.push(onReady);
    return null;
  }

  /** Render synchronously (tests, contact sheet). */
  render(s: VignetteSubject, cssW: number, cssH: number, dpr: number, flat = this.flat, pal = this.palette): HTMLCanvasElement {
    const W = Math.max(1, Math.round(cssW * dpr));
    const Hd = Math.max(1, Math.round(cssH * dpr));
    const c = makeCanvas(W, Hd) as HTMLCanvasElement;
    const g = ctx2d(c, true) as CanvasRenderingContext2D;
    g.setTransform(W / cssW, 0, 0, Hd / cssH, 0, 0);
    paintVignette(g, s, cssW, cssH);
    g.setTransform(1, 0, 0, 1, 0, 0);
    const pitch = Math.max(3, Math.round(dpr * 1.75));
    const r = engrave(g.getImageData(0, 0, W, Hd).data, W, Hd, { pitch, ox: 0, oy: 0, transparent: true, flat });
    const cl = stageColors(pal);
    const pk = cl.day.slice();
    pk[4] = pk[0]; // transparent pixels become paper (plates are opaque)
    const out = g.createImageData(W, Hd);
    colorize(r.cls, pk, new Uint32Array(out.data.buffer));
    g.putImageData(out, 0, 0);
    return c;
  }

  private kick() {
    if (this.timer) return;
    this.timer = setTimeout(() => this.pump(), 0);
  }

  private pump() {
    this.timer = null;
    const t0 = performance.now();
    while (this.queue.length && performance.now() - t0 < 8) {
      const q = this.queue.shift()!;
      const e = this.map.get(q.key);
      if (!e) continue;
      e.img = this.render(q.s, q.w, q.h, q.dpr, q.flat, q.pal);
      const waits = e.waits.splice(0);
      for (const fn of waits) { try { fn(); } catch { /* UI callback */ } }
    }
    this.evict();
    if (this.queue.length) this.kick();
  }

  private evict() {
    if (this.map.size <= MAX) return;
    const all = [...this.map.entries()].filter(([, e]) => e.img).sort((a, b) => a[1].used - b[1].used);
    for (const [k] of all.slice(0, this.map.size - MAX)) this.map.delete(k);
  }
}
