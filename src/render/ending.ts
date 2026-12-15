// Final picture after the first league town (plan v2 a.6, a.7): rain over the landscapes side by side,
// the river running full through all of them, a slow ride from left to right.
import type { LandId } from '../core/config';
import { ctx2d, makeCanvas } from './cache';
import { colorize, engrave } from './engrave';
import { rect, type Scale } from './paint';
import type { StageColors } from './palette';
import { paintFar, paintForeground } from './tiles';
import { drawObj } from './sprites/index';
import type { Obj, World } from './world';

/** Left to right: the river valley, the five other lands, and the river valley again (the cycle). */
export const ENDING_LANDS: LandId[] = ['river', 'hill', 'steppe', 'lagoon', 'cliff', 'oasis', 'river'];

export interface Ending { canvas: HTMLCanvasElement; W: number; H: number; panW: number }

export function buildEnding(W: number, H: number, pitch: number, colors: StageColors, flat: boolean): Ending {
  const scale = Math.max(1, pitch / 5);
  const seg = Math.round(900 * scale);
  const n = ENDING_LANDS.length;
  const panW = Math.max(W + seg, seg * n);
  const ground = Math.round(H * 0.7);
  const sc: Scale = { z: 3, S: 1, E: 1, B: 1, fg: Math.round(H * 0.26), pitch, far: Math.round(ground * 0.72), band: Math.round(H * 0.08) };
  // league order: segment j (counted from the right edge leftwards) shows league[j - 1]
  const league = ENDING_LANDS.slice(0, n - 1).reverse();
  const X0 = -seg * (n - 1);
  const c = makeCanvas(panW, H) as HTMLCanvasElement;
  const g = ctx2d(c, true) as CanvasRenderingContext2D;
  const world: World = {
    land: 'river', league: [], seed: 1, phase: 5, up: 0, objs: [], lines: [], ext: [0, 1], plazaX: 38, wellX: -4, castX: 48,
    fountains: [], houses: [], houseCount: 0, firstWater: true, sig: '', river: 1,
  };
  paintFar(g, 'river', sc, X0, -ground, panW, H, league);
  g.setTransform(1, 0, 0, 1, -X0, ground);
  rect(g, X0, 0, panW, H - ground, 'rgb(0,0,0)');
  rect(g, X0, 0, panW, 2, 'rgb(0,255,0)');
  paintForeground(g, world, sc, X0, X0 + panW);
  // a small town in every land, houses with their jugs, a fountain on the square
  const hs: Scale = { ...sc, S: 1, B: Math.max(2.2, H / 240) };
  for (let j = 0; j < n; j++) {
    const cx = X0 + seg * (j + 0.5);
    for (let i = 0; i < 9; i++) {
      const v = ((j * 7 + i * 13) % 10) / 10;
      const x = cx + (i - 4) * 8.5 * hs.B + (v - 0.5) * 4;
      const o: Obj = { id: 60000 + j * 10 + i, k: 'house', x, e: 0, w: 5.2 + v * 1.6, h: 4 + ((i * 3) % 5) * 0.5, row: 0, v, p: 0 };
      drawObj(g, o, hs, world);
    }
    const f: Obj = { id: 61000 + j, k: 'plaza', x: cx + 4.2 * 8.5 * hs.B + 10, e: 0, w: 10, h: 1, row: 0, v: 0.5, p: 0 };
    drawObj(g, f, hs, world);
  }
  g.setTransform(1, 0, 0, 1, 0, 0);
  const r = engrave(g.getImageData(0, 0, panW, H).data, panW, H, { pitch, ox: X0, oy: -ground, flat });
  const out = g.createImageData(panW, H);
  colorize(r.cls, colors.day, new Uint32Array(out.data.buffer));
  g.putImageData(out, 0, 0);
  return { canvas: c, W, H, panW };
}
