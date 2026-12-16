// Final picture after the first league town (plan v2 a.6, a.7): rain over the landscapes side by side,
// the river running full through all of them, a slow ride from left to right. The panorama is built in
// segments, one landscape each, one segment per frame (a whole panorama at device pixels would pass the
// canvas size limit of iOS), and it fills the framed part of the plate (review: too small on PC).
import type { LandId } from '../core/config';
import { ctx2d, makeCanvas } from './cache';
import { colorize, engrave } from './engrave';
import { INK, PAPER, rect, type Scale } from './paint';
import type { StageColors } from './palette';
import { paintFar, paintForeground } from './tiles';
import { drawObj } from './sprites/index';
import type { Obj, World } from './world';

/** Left to right: the river valley, the five other lands, and the river valley again (the cycle). */
export const ENDING_LANDS: LandId[] = ['river', 'hill', 'steppe', 'lagoon', 'cliff', 'oasis', 'river'];

export interface EndingFrame { W: number; H: number; fx: number; fy: number; fw: number; fh: number; pitch: number; cp: number; u: number }

export interface Ending {
  W: number;
  H: number;
  seg: number;
  panW: number;
  segs: (HTMLCanvasElement | null)[];
  /** Build segment j (returns false if it was there already). */
  build: (j: number) => boolean;
}

export function buildEnding(fr: EndingFrame, colors: StageColors, flat: boolean): Ending {
  const { W, H, fy, fw, fh, pitch, cp, u } = fr;
  const n = ENDING_LANDS.length;
  const seg = Math.max(Math.round(fw * 0.8), Math.round(380 * cp));
  const panW = Math.max(W + seg, seg * n);
  const ground = Math.round(fy + fh * 0.6);
  const far = Math.max(20, Math.round((ground - fy - 0.12 * fh) / 0.62));
  const sc: Scale = { z: 3, S: 1, E: 1, B: 1, fg: Math.max(20, Math.round(fy + fh - ground)), pitch, far, band: Math.round(H * 0.08), farK: 0.4, cp, u, farSeg: seg };
  // league order: segment j (counted from the right edge leftwards) shows league[j - 1]
  const league = ENDING_LANDS.slice(0, n - 1).reverse();
  const XL = -seg * (n - 1);
  const world: World = {
    land: 'river', league: [], seed: 1, phase: 5, up: 0, objs: [], lines: [], ext: [0, 1], plazaX: 38, wellX: -4, castX: 48,
    fountains: [], houses: [], houseCount: 0, firstWater: true, sig: '', river: 1,
  };
  // houses about a sixth of the framed height, a town of nine with its fountain in every land
  const B = Math.max(2.2, fh / 80);
  const hs: Scale = { ...sc, S: 1, B };
  const segs: (HTMLCanvasElement | null)[] = new Array(n).fill(null);
  let scratch: CanvasRenderingContext2D | null = null;
  const build = (j: number) => {
    if (j < 0 || j >= n || segs[j]) return false;
    const X0 = XL + j * seg;
    if (!scratch) scratch = ctx2d(makeCanvas(seg, H), true) as CanvasRenderingContext2D;
    const g = scratch;
    g.setTransform(1, 0, 0, 1, 0, 0);
    g.clearRect(0, 0, seg, H);
    paintFar(g, 'river', sc, X0, -ground, seg, H, league);
    g.setTransform(1, 0, 0, 1, -X0, ground);
    rect(g, X0, 0, seg, H - ground, PAPER);
    rect(g, X0, 0, seg, Math.max(2, Math.round(u * 1.5)), INK);
    paintForeground(g, world, sc, X0, X0 + seg);
    const cx = X0 + seg * 0.5;
    for (let i = 0; i < 9; i++) {
      const v = ((j * 7 + i * 13) % 10) / 10;
      const x = cx + (i - 4) * 7.6 * B + (v - 0.5) * 2 * B;
      const o: Obj = { id: 60000 + j * 10 + i, k: 'house', x, e: 0, w: 5.2 + v * 1.6, h: 4 + ((i * 3) % 5) * 0.5, row: 0, v, p: 0 };
      drawObj(g, o, hs, world);
    }
    const f: Obj = { id: 61000 + j, k: 'plaza', x: cx + 4.6 * 7.6 * B, e: 0, w: 10, h: 1, row: 0, v: 0.5, p: 0 };
    drawObj(g, f, hs, world);
    g.setTransform(1, 0, 0, 1, 0, 0);
    const r = engrave(g.getImageData(0, 0, seg, H).data, seg, H, { pitch, ox: X0, oy: -ground, flat });
    const c = makeCanvas(seg, H) as HTMLCanvasElement;
    const cg = ctx2d(c) as CanvasRenderingContext2D;
    const out = cg.createImageData(seg, H);
    colorize(r.cls, colors.day, new Uint32Array(out.data.buffer));
    cg.putImageData(out, 0, 0);
    segs[j] = c;
    return true;
  };
  return { W, H, seg, panW, segs, build };
}
