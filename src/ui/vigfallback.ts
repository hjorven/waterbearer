// Fallback vignettes for plates and ledger entries while the renderer has no SceneApi.vignette()
// (plan v2 d.5). Same approach as dev/style/vignette.ts: sprite functions of src/render paint into a
// material buffer, engrave() turns it into the line raster of the world. Read-only use of the renderer.
import { artPixel, colorize, engrave } from '../render/engrave';
import { BS, INK, PAPER, SL, V, WATER, archPath, box, circle, line, mat, poly, rect, type Scale } from '../render/paint';
import { stageColors } from '../render/palette';
import { drawObj } from '../render/sprites/index';
import { person, drawCrew } from '../render/sprites/nature';
import type { Kind, Obj, World } from '../render/world';

const SIZE: Partial<Record<string, [number, number, Kind]>> = {
  well: [3.2, 4.2, 'well'], wheel: [7, 7, 'wheel'], spring: [9, 7, 'spring'], pump: [20, 16, 'pump'],
  house: [5.6, 4.8, 'house'], alley: [24, 5.5, 'alley'], market: [30, 7, 'market'], bath: [22, 13, 'bath'],
  tower: [7, 20, 'tower'], newtown: [60, 12, 'newtown'],
};

let worldRef: World | null = null;
export function setWorld(w: World) { worldRef = w; }

export function fallbackVignette(kind: string, cssW: number, cssH: number, dpr: number, water = '#0092c4'): HTMLCanvasElement {
  const k = artPixel(dpr);
  const W = Math.round((cssW * dpr) / k);
  const H = Math.round((cssH * dpr) / k);
  const pitch = 4;
  const c = document.createElement('canvas');
  c.width = W;
  c.height = H;
  const g = c.getContext('2d', { willReadFrequently: true })!;
  const gy = Math.round(H * 0.8);
  // ground: a line and a band of back-slash hatching, as on Ramelli's plates
  rect(g, 0, gy, W, H - gy, mat(BS, 0.32));
  rect(g, 0, gy, W, Math.max(1, Math.round(W / 60)), INK);
  const cx = Math.round(W / 2);
  const sc = (S: number): Scale => ({ z: 0, S, E: 1, B: 1, fg: Math.round(H * 0.18), pitch, far: 0, band: 0 });
  const spec = SIZE[kind];
  if (spec && worldRef) {
    const [w, h, k2] = spec;
    const boost = kind === 'market' ? 1.9 : kind === 'alley' ? 1.25 : kind === 'bath' ? 1.15 : 1;
    const S = boost * Math.min((0.74 * W) / (w * 1.25), (0.66 * H) / h);
    const o: Obj = { id: 1, k: k2, x: 0, e: 0, w, h, row: 0, v: 0.31, p: kind === 'well' ? 1 : 0 };
    let dy = gy;
    let dx = cx;
    if (kind === 'wheel') dy = gy - Math.round(H * 0.12);
    if (kind === 'alley') dx = cx - Math.round(W * 0.06);
    drawObj(g, o, sc(S), worldRef, dx, dy);
  } else {
    const u = W / 72; // drawing unit
    switch (kind) {
      case 'carrier':
        person(g, cx, gy, Math.round(H * 0.6), 1, { yoke: 1 });
        break;
      case 'bucket':
        person(g, cx, gy, Math.round(H * 0.6), 2, { bucket: 1 });
        break;
      case 'yoke':
        person(g, cx, gy, Math.round(H * 0.6), 1, { yoke: 1 });
        break;
      case 'foremanS':
      case 'foremanT':
      case 'foremanC':
      case 'masterBuilder':
        person(g, cx - 10 * u, gy, Math.round(H * 0.58), 4, { hat: true });
        person(g, cx + 12 * u, gy, Math.round(H * 0.5), 2, { bucket: 1 });
        break;
      case 'repairCrew':
        if (worldRef) drawCrew(g, { id: 1, k: 'crew', x: 0, e: 0, w: 6, h: 6, row: 0, v: 0, p: 0 }, cx - 8 * u, gy, H * 0.3, 0);
        break;
      case 'cart': {
        const bx = cx - 18 * u;
        const by = gy - 22 * u;
        // donkey
        poly(g, [bx - 16 * u, by + 6 * u, bx - 2 * u, by + 5 * u, bx - 1 * u, by + 12 * u, bx - 16 * u, by + 13 * u], mat(SL, 0.55), 1);
        poly(g, [bx - 16 * u, by + 7 * u, bx - 22 * u, by - 1 * u, bx - 19 * u, by - 2 * u, bx - 13 * u, by + 6 * u], mat(SL, 0.55), 1);
        line(g, bx - 21 * u, by - 1 * u, bx - 22 * u, by - 6 * u, Math.max(1, u));
        for (const lx of [-15, -12, -5, -2]) line(g, bx + lx * u, by + 12 * u, bx + lx * u, gy, Math.max(1, u));
        line(g, bx - 1 * u, by + 9 * u, bx + 6 * u, by + 9 * u, Math.max(1, u));
        // cart with barrel
        box(g, bx + 4 * u, by + 4 * u, 30 * u, 9 * u, mat(V, 0.35), Math.max(1, u));
        box(g, bx + 9 * u, by - 7 * u, 20 * u, 11 * u, WATER, Math.max(1, u));
        for (const hx of [14, 19, 24]) line(g, bx + hx * u, by - 7 * u, bx + hx * u, by + 4 * u, 1);
        circle(g, bx + 19 * u, by + 15 * u, 7 * u, mat(BS, 0.2), Math.max(1, u * 1.2));
        circle(g, bx + 19 * u, by + 15 * u, 1.6 * u, INK);
        break;
      }
      case 'channel':
      case 'aqueduct': {
        const x0 = Math.round(W * 0.06);
        const x1 = Math.round(W * 0.94);
        const top = Math.round(gy - H * 0.56);
        const n = 3;
        const span = (x1 - x0) / n;
        const lw = Math.max(1, Math.round(u * 1.4));
        rect(g, x0, top, x1 - x0, gy - top, mat(V, 0.3));
        g.fillStyle = PAPER;
        g.beginPath();
        for (let i = 0; i < n; i++) archPath(g, x0 + i * span + span * 0.2, x0 + (i + 1) * span - span * 0.2, top + (gy - top) * 0.42, gy);
        g.fill();
        g.strokeStyle = INK;
        g.lineWidth = lw;
        g.beginPath();
        for (let i = 0; i < n; i++) archPath(g, x0 + i * span + span * 0.2, x0 + (i + 1) * span - span * 0.2, top + (gy - top) * 0.42, gy);
        g.stroke();
        for (let i = 0; i < n; i++) rect(g, x0 + (i + 1) * span - span * 0.2, top + 6 * u, span * 0.12, gy - top - 6 * u, mat(SL, 0.7));
        g.strokeStyle = INK;
        g.lineWidth = lw;
        g.strokeRect(x0 + lw / 2, top + lw / 2, x1 - x0 - lw, gy - top - lw);
        rect(g, x0 - 2 * u, top - 5 * u, x1 - x0 + 4 * u, 5 * u, WATER);
        rect(g, x0 - 2 * u, top - 6 * u, x1 - x0 + 4 * u, lw, INK);
        rect(g, x0 - 2 * u, top, x1 - x0 + 4 * u, lw, INK);
        break;
      }
      case 'pipe': {
        if (worldRef) drawObj(g, { id: 1, k: 'tower', x: 0, e: 0, w: 7, h: 20, row: 0, v: 0, p: 1 }, sc(H * 0.032), worldRef, cx + Math.round(W * 0.2), gy);
        const lw = Math.max(2, Math.round(u * 2.6));
        g.strokeStyle = INK;
        g.lineWidth = lw + 2;
        g.beginPath();
        g.moveTo(Math.round(W * 0.04), gy - 2);
        g.lineTo(cx + W * 0.12, gy - H * 0.5);
        g.stroke();
        g.strokeStyle = WATER;
        g.lineWidth = lw - 1;
        g.stroke();
        break;
      }
      case 'dam': {
        const x0 = Math.round(W * 0.12);
        const x1 = Math.round(W * 0.88);
        const top = Math.round(gy - H * 0.55);
        rect(g, 0, top + 4 * u, x0 + 4 * u, gy - top - 4 * u, WATER);
        poly(g, [x0, gy, x0 + 4 * u, top, x1 - 4 * u, top, x1, gy], mat(V, 0.32), Math.max(1, Math.round(u * 1.4)));
        for (let i = 1; i < 5; i++) line(g, x0 + ((x1 - x0) * i) / 5, top + 2, x0 + ((x1 - x0) * i) / 5, gy, 1);
        rect(g, x0 + 4 * u, top - 3 * u, x1 - x0 - 8 * u, 3 * u, INK);
        break;
      }
      default:
        person(g, cx, gy, Math.round(H * 0.55), 3, { plan: true });
        break;
    }
  }
  const img = g.getImageData(0, 0, W, H);
  const r = engrave(img.data, W, H, { pitch, ox: 0, oy: 0, transparent: true });
  const pal = stageColors({ water, hue: 38, paper: '#F6F1E6', ink: '#1E1A15' });
  const out = g.createImageData(W, H);
  colorize(r.cls, pal.day, new Uint32Array(out.data.buffer));
  g.putImageData(out, 0, 0);
  c.className = 'vig';
  return c;
}
