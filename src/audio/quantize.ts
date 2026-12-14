// Musical grid for coin and ambience sounds (design 6.1). Pure: no Web Audio, testable in Node.
import type { Lane } from '../core/config';

export const BPM = 84;
/** One sixteenth at 84 BPM: 60 / 84 / 4 = 0.17857 s. */
export const STEP = 60 / BPM / 4;
/** Half a 4/4 bar = 8 sixteenths. */
export const HALF_BAR = STEP * 8;
export const MAX_PER_HALF_BAR = 6;
/** Pause after which a coin run falls back to the root. */
export const RUN_RESET = 2;

/** D-major pentatonic as semitones above D: D E F# A B. */
export const PENTA = [0, 2, 4, 7, 9] as const;
/** Two octaves = 10 scale degrees per lane. */
export const DEGREES = PENTA.length * 2;

/** Lane registers: source low (D3), channel mid (D4), town high (D5). */
export const LANE_BASE: Record<Lane, number> = { S: 146.832, C: 293.665, T: 587.33 };

/** Frequency of a scale degree (0 = root) above a base frequency. Degrees beyond 9 keep climbing. */
export function scaleFreq(base: number, degree: number): number {
  const d = Math.max(0, Math.floor(degree));
  const oct = Math.floor(d / PENTA.length);
  return base * Math.pow(2, (oct * 12 + PENTA[d % PENTA.length]) / 12);
}

/** First grid time at or after t (tolerant against float noise). */
export function nextGrid(t: number, step = STEP): number {
  return (Math.ceil(t / step - 1e-6) || 0) * step;
}

/** Index of the half bar that contains time t. */
export function halfBarIndex(t: number): number {
  return Math.floor(t / HALF_BAR + 1e-9);
}

/** Ping-pong over the lane's two octaves: 0 1 ... 9 8 ... 1 0 1 ... */
export function runDegree(n: number): number {
  const period = (DEGREES - 1) * 2;
  const k = ((n % period) + period) % period;
  return k < DEGREES ? k : period - k;
}

interface Run {
  last: number;
  n: number;
}

export class Quantizer {
  private counts = new Map<number, number>();
  private runs: Record<Lane, Run> = {
    S: { last: -Infinity, n: -1 },
    C: { last: -Infinity, n: -1 },
    T: { last: -Infinity, n: -1 },
  };

  /**
   * Reserve a grid slot for a quantised sound wanted at time t.
   * Returns the grid time, or null when that half bar already holds MAX_PER_HALF_BAR sounds.
   */
  slot(t: number): number | null {
    const g = nextGrid(t);
    const i = halfBarIndex(g);
    const c = this.counts.get(i) ?? 0;
    if (c >= MAX_PER_HALF_BAR) return null;
    this.counts.set(i, c + 1);
    this.prune(i);
    return g;
  }

  /** Count an immediate (unquantised) sound so it shares the density budget; never dropped. */
  count(t: number): void {
    const i = halfBarIndex(t);
    this.counts.set(i, (this.counts.get(i) ?? 0) + 1);
    this.prune(i);
  }

  /** Sounds already placed in the half bar that holds t. */
  used(t: number): number {
    return this.counts.get(halfBarIndex(t)) ?? 0;
  }

  /** Scale degree of the next coin on a lane at time t: rises within a run, root after a RUN_RESET pause. */
  degree(lane: Lane, t: number): number {
    const r = this.runs[lane];
    r.n = t - r.last >= RUN_RESET ? 0 : r.n + 1;
    r.last = t;
    return runDegree(r.n);
  }

  /** Frequency of the next coin on a lane (advances the run). */
  note(lane: Lane, t: number): number {
    return scaleFreq(LANE_BASE[lane], this.degree(lane, t));
  }

  reset(): void {
    this.counts.clear();
    for (const r of Object.values(this.runs)) {
      r.last = -Infinity;
      r.n = -1;
    }
  }

  private prune(current: number): void {
    if (this.counts.size < 16) return;
    for (const k of this.counts.keys()) if (k < current - 2) this.counts.delete(k);
  }
}
