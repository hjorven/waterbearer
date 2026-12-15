import { describe, expect, it } from 'vitest';
import {
  DEGREES, HALF_BAR, LANE_BASE, MAX_PER_HALF_BAR, Quantizer, RUN_RESET, STEP,
  halfBarIndex, nextGrid, runDegree, scaleFreq,
} from '../../src/audio/quantize';

describe('grid', () => {
  it('sixteenth at 84 BPM is 178 ms', () => {
    expect(STEP).toBeCloseTo(0.17857, 4);
    expect(HALF_BAR).toBeCloseTo(8 * 0.17857, 3);
  });

  it('snaps forward to the next sixteenth', () => {
    expect(nextGrid(0)).toBe(0);
    expect(nextGrid(0.01)).toBeCloseTo(STEP, 9);
    expect(nextGrid(STEP)).toBeCloseTo(STEP, 9);
    expect(nextGrid(STEP * 5 + 1e-12)).toBeCloseTo(STEP * 5, 9);
    expect(nextGrid(STEP * 5 + 0.001)).toBeCloseTo(STEP * 6, 9);
  });

  it('slot returns grid times', () => {
    const q = new Quantizer();
    for (const t of [0.03, 1.234, 7.77, 100.5]) {
      const g = q.slot(t)!;
      expect(g).toBeGreaterThanOrEqual(t - 1e-9);
      expect(g - t).toBeLessThan(STEP + 1e-9);
      expect(Math.abs(g / STEP - Math.round(g / STEP))).toBeLessThan(1e-6);
    }
  });
});

describe('density', () => {
  it('allows at most 6 sounds per half bar, extra ones drop', () => {
    const q = new Quantizer();
    const got: (number | null)[] = [];
    for (let i = 0; i < 10; i++) got.push(q.slot(0.05 + i * 0.01));
    expect(got.filter((g) => g !== null)).toHaveLength(MAX_PER_HALF_BAR);
    expect(got.slice(MAX_PER_HALF_BAR).every((g) => g === null)).toBe(true);
  });

  it('the next half bar has a fresh budget', () => {
    const q = new Quantizer();
    for (let i = 0; i < 8; i++) q.slot(0.05);
    expect(q.slot(HALF_BAR + 0.05)).not.toBeNull();
    expect(halfBarIndex(q.slot(HALF_BAR + 0.05)!)).toBe(1);
  });

  it('immediate sounds count but are not refused', () => {
    const q = new Quantizer();
    for (let i = 0; i < 6; i++) q.count(0.1);
    expect(q.used(0.1)).toBe(6);
    expect(q.slot(0.1)).toBeNull();
  });

  it('keeps memory bounded', () => {
    const q = new Quantizer();
    for (let i = 0; i < 2000; i++) q.slot(i * 0.4);
    expect((q as unknown as { counts: Map<number, number> }).counts.size).toBeLessThan(20);
  });
});

describe('pitch runs', () => {
  it('rises through the pentatonic during a fast run', () => {
    const q = new Quantizer();
    const d = [0, 0.3, 0.6, 0.9, 1.2].map((t) => q.degree('T', t));
    expect(d).toEqual([0, 1, 2, 3, 4]);
  });

  it('returns to the root after a 2 s pause', () => {
    const q = new Quantizer();
    q.degree('C', 0);
    q.degree('C', 0.5);
    expect(q.degree('C', 1)).toBe(2);
    expect(q.degree('C', 1 + RUN_RESET - 0.01)).toBe(3);
    expect(q.degree('C', 1 + RUN_RESET - 0.01 + RUN_RESET)).toBe(0);
  });

  it('lanes keep separate runs', () => {
    const q = new Quantizer();
    q.degree('S', 0);
    q.degree('S', 0.1);
    expect(q.degree('T', 0.2)).toBe(0);
    expect(q.degree('S', 0.3)).toBe(2);
  });

  it('ping-pongs inside two octaves', () => {
    const seq = Array.from({ length: 20 }, (_, i) => runDegree(i));
    expect(seq.slice(0, 10)).toEqual([0, 1, 2, 3, 4, 5, 6, 7, 8, 9]);
    expect(seq.slice(10, 19)).toEqual([8, 7, 6, 5, 4, 3, 2, 1, 0]);
    expect(Math.max(...seq)).toBe(DEGREES - 1);
  });

  it('maps degrees to D-major pentatonic in lane registers', () => {
    const ratio = (d: number) => scaleFreq(LANE_BASE.S, d) / LANE_BASE.S;
    const semis = [0, 1, 2, 3, 4, 5].map((d) => Math.round(12 * Math.log2(ratio(d))));
    expect(semis).toEqual([0, 2, 4, 7, 9, 12]);
    expect(LANE_BASE.S).toBeLessThan(LANE_BASE.C);
    expect(LANE_BASE.C).toBeLessThan(LANE_BASE.T);
    expect(scaleFreq(LANE_BASE.C, 0)).toBeCloseTo(293.665, 2);
    const q = new Quantizer();
    expect(q.note('T', 0)).toBeCloseTo(LANE_BASE.T, 3);
  });
});
