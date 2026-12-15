// Economy time (design 8.3): fixed 1 s steps from accumulated real time. Gaps are measured with
// Date.now(), because performance.now() stops in Safari while the device sleeps.
export const GAP_AS_ABSENCE = 60_000; // a frame gap over 60 s while visible counts as absence
const MAX_TICKS = 400;

export class Clock {
  private last: number;
  private acc = 0;
  speed = 1;

  constructor(now = Date.now()) {
    this.last = now;
  }

  /** Account real time. Returns economy steps to run and seconds of absence, if any. */
  advance(now = Date.now()): { ticks: number; away: number } {
    let d = now - this.last;
    this.last = now;
    if (d < 0) d = 0; // clock set back
    if (d > GAP_AS_ABSENCE) return { ticks: 0, away: d / 1000 };
    this.acc += d * this.speed;
    let ticks = Math.floor(this.acc / 1000);
    this.acc -= ticks * 1000;
    if (ticks > MAX_TICKS) ticks = MAX_TICKS;
    return { ticks, away: 0 };
  }

  /** Fraction of the current second, for smooth display. */
  frac(): number {
    return Math.min(1, this.acc / 1000);
  }

  reset(now = Date.now()) {
    this.last = now;
    this.acc = 0;
  }
}
