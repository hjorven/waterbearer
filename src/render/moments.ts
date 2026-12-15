// Big moments (design 5.2) in a queue: never two at once, skippable.
export type MomentKind = 'firstWater' | 'phase' | 'complete';

export interface Moment {
  kind: MomentKind;
  t0: number;
  dur: number;
  data: number;
}

const DUR: Record<MomentKind, number> = { firstWater: 6, phase: 2.5, complete: 8 };

export class Moments {
  private queue: { kind: MomentKind; data: number }[] = [];
  cur: Moment | null = null;
  ended: MomentKind[] = [];
  /** One frame without a moment between two, so the UI sees each end (skips included). */
  private gap = false;

  push(kind: MomentKind, data = 0) {
    if (this.queue.some((q) => q.kind === kind) || this.cur?.kind === kind) return;
    this.queue.push({ kind, data });
  }

  update(now: number, reduced: boolean) {
    if (this.cur && now - this.cur.t0 >= this.cur.dur) this.end();
    if (this.gap) { this.gap = false; return; }
    if (!this.cur && this.queue.length) {
      const q = this.queue.shift()!;
      // reduced motion: a still with a short hold instead of a camera ride
      const dur = reduced ? Math.min(DUR[q.kind], q.kind === 'phase' ? 1.2 : 2.5) : DUR[q.kind];
      this.cur = { kind: q.kind, t0: now, dur, data: q.data };
    }
  }

  private end() {
    if (this.cur) { this.ended.push(this.cur.kind); this.gap = true; }
    this.cur = null;
  }

  skip() {
    this.end();
  }

  playing(): boolean {
    return !!this.cur;
  }

  progress(now: number): number {
    return this.cur ? Math.min(1, (now - this.cur.t0) / this.cur.dur) : 1;
  }
}
