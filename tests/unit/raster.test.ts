import { describe, expect, it } from 'vitest';
import {
  CLS_INK, CLS_PAPER, CLS_WATER, CLS_WINDOW, DIR_CODE, artPixel, engrave, rasterPitch, runLengths,
} from '../../src/render/engrave';

/** Uniform material buffer: every pixel has the same direction and tone. */
function uniform(w: number, h: number, dir: number, tone: number, water = false): Uint8ClampedArray {
  const a = new Uint8ClampedArray(w * h * 4);
  for (let i = 0; i < w * h; i++) {
    a[i * 4] = DIR_CODE[dir];
    a[i * 4 + 1] = Math.round(tone * 255);
    a[i * 4 + 2] = water ? 255 : 0;
    a[i * 4 + 3] = 255;
  }
  return a;
}

function inner(runs: number[]): number[] {
  return runs.slice(1, -1); // first and last run are cut by the buffer edge
}

const DPRS = [1, 1.25, 1.5, 2, 2.625];

describe('line raster (design 3.3)', () => {
  it('art pixel is k = max(1, round(dpr))', () => {
    expect(DPRS.map(artPixel)).toEqual([1, 1, 2, 2, 3]);
    expect(artPixel(0.5)).toBe(1);
  });

  it('pitch is an integer: 5 on PC and tablet, 4 on phones', () => {
    expect(rasterPitch(false)).toBe(5);
    expect(rasterPitch(true)).toBe(4);
  });

  for (const dpr of DPRS) {
    for (const mobile of [false, true]) {
      const k = artPixel(dpr);
      const p = rasterPitch(mobile);
      it(`equal run lengths at dpr ${dpr}, pitch ${p} (vertical lines, row scan)`, () => {
        const w = 97;
        const h = 4;
        for (const tone of [0.2, 0.4, 0.6]) {
          const r = engrave(uniform(w, h, 3, tone), w, h, { pitch: p, ox: 13, oy: 7 });
          for (let y = 0; y < h; y++) {
            const runs = inner(runLengths(r.cls.subarray(y * w, (y + 1) * w), k));
            const ink = runs.filter((_, i) => i % 2 === (r.cls[y * w] === CLS_INK ? 1 : 0));
            const paper = runs.filter((_, i) => i % 2 !== (r.cls[y * w] === CLS_INK ? 1 : 0));
            expect(new Set(ink).size).toBe(1);
            expect(new Set(paper).size).toBe(1);
            expect(ink[0] + paper[0]).toBe(p * k);
          }
        }
      });
      it(`equal run lengths at dpr ${dpr}, pitch ${p} (horizontal and diagonal lines)`, () => {
        const w = 60;
        const h = 60;
        for (const dir of [0, 1, 2]) {
          const r = engrave(uniform(w, h, dir, 0.4), w, h, { pitch: p, ox: -31, oy: 5 });
          // scan a column for horizontal lines, a row for diagonals
          const line: number[] = [];
          for (let i = 0; i < w; i++) line.push(dir === 0 ? r.cls[i * w + 7] : r.cls[11 * w + i]);
          const runs = inner(runLengths(line, k));
          const set = new Set(runs);
          expect(set.size).toBeLessThanOrEqual(2);
          for (let i = 2; i < runs.length; i++) expect(runs[i]).toBe(runs[i - 2]);
          expect(runs[0] + runs[1]).toBe(p * k);
        }
      });
    }
  }

  it('raster is in world coordinates: neighbouring tiles join', () => {
    const p = 5;
    const a = engrave(uniform(10, 10, 1, 0.4), 10, 10, { pitch: p, ox: 0, oy: 0 });
    const b = engrave(uniform(10, 10, 1, 0.4), 10, 10, { pitch: p, ox: 10, oy: 0 });
    const whole = engrave(uniform(20, 10, 1, 0.4), 20, 10, { pitch: p, ox: 0, oy: 0 });
    for (let y = 0; y < 10; y++) {
      for (let x = 0; x < 10; x++) {
        expect(a.cls[y * 10 + x]).toBe(whole.cls[y * 20 + x]);
        expect(b.cls[y * 10 + x]).toBe(whole.cls[y * 20 + x + 10]);
      }
    }
  });

  it('paper, full ink, water and lit windows', () => {
    expect(engrave(uniform(4, 4, 0, 0), 4, 4, { pitch: 5, ox: 0, oy: 0 }).cls.every((c) => c === CLS_PAPER)).toBe(true);
    expect(engrave(uniform(4, 4, 0, 1), 4, 4, { pitch: 5, ox: 0, oy: 0 }).cls.every((c) => c === CLS_INK)).toBe(true);
    expect(engrave(uniform(4, 4, 0, 0.5, true), 4, 4, { pitch: 5, ox: 0, oy: 0 }).cls.every((c) => c === CLS_WATER)).toBe(true);
    expect(engrave(uniform(4, 4, 3, 0), 4, 4, { pitch: 5, ox: 0, oy: 0 }).cls.every((c) => c === CLS_WINDOW)).toBe(true);
  });

  it('counts hatched area and lighter tones draw fewer lines', () => {
    const w = 50;
    const light = engrave(uniform(w, w, 0, 0.06), w, w, { pitch: 5, ox: 0, oy: 0 });
    const mid = engrave(uniform(w, w, 0, 0.3), w, w, { pitch: 5, ox: 0, oy: 0 });
    const ink = (c: Uint8Array) => c.filter((x) => x === CLS_INK).length;
    expect(light.hatched).toBe(w * w);
    expect(ink(light.cls)).toBeLessThan(ink(mid.cls));
    expect(ink(light.cls)).toBeGreaterThan(0);
  });
});
