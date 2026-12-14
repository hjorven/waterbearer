// Water one-shots: splash (perfect hit), gurgle (pouring), drip. Three variants each for the listening page.
import { noiseBuffer } from './noise';
import { Voice } from './voices';

export type Variant = 'A' | 'B' | 'C';

const rand = (a: number, b: number) => a + Math.random() * (b - a);

/**
 * A single bubble (Minnaert resonance): a sine whose pitch rises as the bubble reaches the surface,
 * with a fast exponential decay. Layers of these read as "water" far better than raw noise.
 */
export function bubble(v: Voice, t: number, f: number, dur: number, peak: number, to: AudioNode, rise = rand(1.4, 1.9)): void {
  const o = v.tone('sine', f, t, dur, peak, to, 0.003);
  o.frequency.exponentialRampToValueAtTime(f * rise, t + dur);
}

/** Resonant band-pass noise with an upward sweep: one "glug" or "splosh" grain. */
function sweptNoise(v: Voice, t: number, f0: number, f1: number, dur: number, q: number, peak: number, to: AudioNode, color: 'white' | 'pink' = 'white'): void {
  const bp = v.filter('bandpass', f0, q, to);
  bp.frequency.setValueAtTime(f0, t);
  bp.frequency.exponentialRampToValueAtTime(f1, t + dur);
  v.burst(color, t, dur, peak, bp, 0.004);
}

// ---------------------------------------------------------------- splash

/** A: three noise bursts, band-pass sweeping 800 -> 2400 Hz (design 6.2 as written). */
function splashA(v: Voice, t: number, lp: AudioNode): void {
  const amps = [1, 0.7, 0.45];
  amps.forEach((a, i) => {
    const ti = t + i * 0.075 + rand(0, 0.02);
    sweptNoise(v, ti, 800, 2400, 0.08, 1.8, a * 1.3, lp);
  });
}

/** B: a cloud of bubbles plus a soft low-passed wash. */
function splashB(v: Voice, t: number, lp: AudioNode): void {
  const wash = v.filter('lowpass', 1800, 0.7, lp);
  v.burst('pink', t, 0.28, 0.5, wash, 0.01);
  for (let i = 0; i < 13; i++) {
    const ti = t + Math.pow(Math.random(), 1.6) * 0.42;
    bubble(v, ti, rand(700, 2400), rand(0.035, 0.08), rand(0.12, 0.3), lp);
  }
}

/** C: sweep bursts for the impact, then bubbles settling (default). */
function splashC(v: Voice, t: number, lp: AudioNode): void {
  [1, 0.6, 0.35].forEach((a, i) => {
    const ti = t + i * 0.07 + rand(0, 0.015);
    sweptNoise(v, ti, 750, 2600, 0.085, 1.6, a * 0.9, lp);
  });
  const wash = v.filter('lowpass', 1400, 0.7, lp);
  v.burst('pink', t + 0.02, 0.32, 0.35, wash, 0.02);
  for (let i = 0; i < 9; i++) {
    const ti = t + 0.08 + Math.pow(Math.random(), 1.4) * 0.4;
    bubble(v, ti, rand(900, 2600), rand(0.03, 0.07), rand(0.08, 0.2), lp);
  }
}

export function splash(ctx: BaseAudioContext, dest: AudioNode, t: number, variant: Variant = 'C', gain = 0.5, bright = 1): void {
  const v = new Voice(ctx, dest, gain);
  const lp = v.filter('lowpass', 5500 * bright, 0.5, v.out);
  if (variant === 'A') splashA(v, t, lp);
  else if (variant === 'B') splashB(v, t, lp);
  else splashC(v, t, lp);
}

// ---------------------------------------------------------------- gurgle

/** Base pitch of a gurgle at a fill level: 300 Hz empty, 700 Hz full (design 6.2). */
export function gurgleBase(fill01: number): number {
  const f = Math.min(1, Math.max(0, fill01));
  return 300 + 400 * f;
}

/** A: two sine bubbles with upward pitch jumps. */
function gurgleA(v: Voice, t: number, base: number, to: AudioNode): void {
  bubble(v, t, base * rand(0.95, 1.05), 0.08, 0.55, to, 1.6);
  bubble(v, t + rand(0.05, 0.08), base * rand(1.2, 1.3), 0.06, 0.35, to, 1.5);
}

/** B: a resonant "glug" (narrow band-pass noise swept upwards) with a bubble on top. */
function gurgleB(v: Voice, t: number, base: number, to: AudioNode): void {
  sweptNoise(v, t, base * 0.9, base * 1.7, 0.11, 9, 3.6, to, 'pink');
  bubble(v, t + 0.04, base * rand(1.4, 1.6), 0.05, 0.25, to);
}

/** C: glug plus a low pouring body and sometimes a second, smaller glug (default). */
function gurgleC(v: Voice, t: number, base: number, to: AudioNode): void {
  const body = v.filter('lowpass', 700 + base * 0.6, 0.7, to);
  v.burst('brown', t, 0.16, 0.6, body, 0.02);
  sweptNoise(v, t, base * 0.85, base * 1.6, 0.1, 8, 2, to, 'pink');
  bubble(v, t + 0.01, base * rand(0.95, 1.05), 0.07, 0.35, to, 1.55);
  if (Math.random() < 0.5) bubble(v, t + rand(0.06, 0.1), base * rand(1.3, 1.6), 0.05, 0.2, to);
}

export function gurgle(ctx: BaseAudioContext, dest: AudioNode, t: number, fill01: number, variant: Variant = 'C', gain = 0.45): void {
  const v = new Voice(ctx, dest, gain);
  const lp = v.filter('lowpass', 3500, 0.5, v.out);
  const base = gurgleBase(fill01);
  if (variant === 'A') gurgleA(v, t, base, lp);
  else if (variant === 'B') gurgleB(v, t, base, lp);
  else gurgleC(v, t, base, lp);
}

/** A faint single drip (a fresh leak). */
export function drip(ctx: BaseAudioContext, dest: AudioNode, t: number, gain = 0.18): void {
  const v = new Voice(ctx, dest, gain);
  const lp = v.filter('lowpass', 4000, 0.5, v.out);
  bubble(v, t, rand(1100, 1400), 0.05, 0.8, lp, 1.8);
}

/** Bucket emptied into the town: a short pour with a few bubbles. */
export function pourOut(ctx: BaseAudioContext, dest: AudioNode, t: number, gain = 0.35): void {
  const v = new Voice(ctx, dest, gain);
  const lp = v.filter('lowpass', 1600, 0.6, v.out);
  const env = v.gain(0, lp);
  env.gain.setValueAtTime(0, t);
  env.gain.linearRampToValueAtTime(0.8, t + 0.05);
  env.gain.setTargetAtTime(0, t + 0.25, 0.08);
  const s = ctx.createBufferSource();
  s.buffer = noiseBuffer(ctx, 'pink');
  s.loop = true;
  s.connect(env);
  v.run(s, t, t + 0.7, Math.random());
  for (let i = 0; i < 5; i++) bubble(v, t + rand(0.05, 0.4), rand(500, 1100), rand(0.04, 0.08), 0.18, lp);
}
