// Big moments (first water, festival, return) and rare nature calls (birds, crickets).
import { LANE_BASE, STEP, scaleFreq } from './quantize';
import { noiseBuffer } from './noise';
import { Voice, bellOn, chord } from './voices';

const rand = (a: number, b: number) => a + Math.random() * (b - a);
const D4 = LANE_BASE.C;

/** Looping noise source with a hand-drawn gain curve; returns the gain param. */
function noiseBed(v: Voice, color: 'white' | 'pink' | 'brown', t0: number, t1: number, to: AudioNode): AudioParam {
  const env = v.gain(0, to);
  env.gain.setValueAtTime(0, t0);
  const s = v.ctx.createBufferSource();
  s.buffer = noiseBuffer(v.ctx, color);
  s.loop = true;
  s.connect(env);
  v.run(s, t0, t1, Math.random() * 0.5);
  return env.gain;
}

/** Crowd cheer: band-passed noise with a chatter flutter plus scattered claps. */
export function cheer(ctx: BaseAudioContext, dest: AudioNode, t: number, gain = 0.3, len = 2.4): void {
  const v = new Voice(ctx, dest, gain);
  const lp = v.filter('lowpass', 2600, 0.6, v.out);
  const bp = v.filter('bandpass', 900, 0.8, lp);
  const flutter = v.gain(0.5, bp);
  const g = noiseBed(v, 'pink', t, t + len + 0.2, flutter);
  g.linearRampToValueAtTime(0.9, t + 0.35);
  g.setValueAtTime(0.9, t + len * 0.4);
  g.linearRampToValueAtTime(0, t + len);
  const lfo = v.add(ctx.createOscillator());
  lfo.frequency.value = 6.5;
  lfo.connect(v.gain(0.35, flutter.gain));
  v.run(lfo, t, t + len + 0.2);
  const clapBp = v.filter('bandpass', 1500, 1.1, lp);
  for (let i = 0; i < 22; i++) {
    const ti = t + 0.1 + Math.pow(Math.random(), 0.9) * len * 0.8;
    v.burst('white', ti, rand(0.015, 0.03), rand(0.25, 0.6), clapBp, 0.001);
  }
}

/** First water arrives: 4 s swelling rush, then a chord and a cheer. */
export function firstWater(ctx: BaseAudioContext, dest: AudioNode, t: number, gain = 0.5): void {
  const v = new Voice(ctx, dest, gain);
  const lp = v.filter('lowpass', 200, 0.6, v.out);
  lp.frequency.setValueAtTime(200, t);
  lp.frequency.exponentialRampToValueAtTime(2400, t + 4);
  lp.frequency.setTargetAtTime(900, t + 4.1, 0.6);
  const g = noiseBed(v, 'brown', t, t + 7.5, lp);
  g.linearRampToValueAtTime(0.25, t + 1.5);
  g.linearRampToValueAtTime(0.9, t + 4);
  g.setTargetAtTime(0.15, t + 4.1, 0.8);
  g.linearRampToValueAtTime(0, t + 7.4);
  const shimmer = v.filter('bandpass', 1600, 1.2, v.out);
  const s = noiseBed(v, 'pink', t + 2, t + 5, shimmer);
  s.linearRampToValueAtTime(0.15, t + 4);
  s.linearRampToValueAtTime(0, t + 4.9);
  chord(ctx, dest, t + 4, [D4, scaleFreq(D4, 2), scaleFreq(D4, 3), scaleFreq(D4, 5)], gain * 0.9, 1.4);
  cheer(ctx, dest, t + 4.15, gain * 0.55, 2.6);
}

/** Coming back: a soft rush as the cisterns open. */
export function rush(ctx: BaseAudioContext, dest: AudioNode, t: number, gain = 0.35): void {
  const v = new Voice(ctx, dest, gain);
  const lp = v.filter('lowpass', 300, 0.6, v.out);
  lp.frequency.setValueAtTime(300, t);
  lp.frequency.exponentialRampToValueAtTime(1800, t + 1);
  lp.frequency.exponentialRampToValueAtTime(500, t + 2.4);
  const g = noiseBed(v, 'brown', t, t + 2.6, lp);
  g.linearRampToValueAtTime(0.8, t + 0.8);
  g.linearRampToValueAtTime(0, t + 2.5);
}

// Festival tune in scale degrees above D4 (-1 = rest), eighth notes at 84 BPM. About 8 s.
const TUNE = [
  0, 2, 3, 4, 3, 2, 4, -1,
  5, 4, 3, 2, 3, 4, 5, -1,
  7, 5, 4, 3, 4, 2, 3, -1,
  5, 4, 2, 0, 2, 3,
];

/** Town complete: a short bell sequence on the pentatonic ending on a chord. */
export function festival(ctx: BaseAudioContext, dest: AudioNode, t: number, gain = 0.4): void {
  const eighth = STEP * 2;
  const v = new Voice(ctx, dest, gain);
  TUNE.forEach((d, i) => {
    if (d < 0) return;
    const ti = t + i * eighth;
    bellOn(v, ti, scaleFreq(D4, d), 0.5, 0.32, v.out);
    if (i % 8 === 0) bellOn(v, ti, scaleFreq(LANE_BASE.S, d === 0 ? 0 : 3), 0.35, 0.7, v.out);
  });
  const end = t + TUNE.length * eighth;
  chord(ctx, dest, end, [LANE_BASE.S, D4, scaleFreq(D4, 2), scaleFreq(D4, 3), scaleFreq(D4, 5)], gain, 1.8);
  cheer(ctx, dest, end + 0.05, gain * 0.4, 2);
}

/** Bird call: 2-5 quick rising/falling chirps between 2.4 and 4.4 kHz. */
export function bird(ctx: BaseAudioContext, dest: AudioNode, t: number, gain = 0.12): void {
  const v = new Voice(ctx, dest, gain);
  const lp = v.filter('lowpass', 6000, 0.5, v.out);
  const n = 2 + Math.floor(Math.random() * 4);
  const f = rand(2400, 3600);
  const down = Math.random() < 0.5;
  for (let i = 0; i < n; i++) {
    const ti = t + i * rand(0.08, 0.12);
    const dur = rand(0.045, 0.07);
    const o = v.tone('sine', f * (down ? 1.2 : 0.9), ti, dur, 0.7, lp, 0.006);
    o.frequency.exponentialRampToValueAtTime(f * (down ? 0.85 : 1.25) * rand(0.97, 1.03), ti + dur);
  }
}

/** Cricket: a few bursts of a 4.6 kHz tone pulsed at about 30 Hz. */
export function cricket(ctx: BaseAudioContext, dest: AudioNode, t: number, gain = 0.06): void {
  const v = new Voice(ctx, dest, gain);
  const f = rand(4300, 4900);
  const bursts = 2 + Math.floor(Math.random() * 3);
  for (let b = 0; b < bursts; b++) {
    const tb = t + b * 0.34;
    for (let p = 0; p < 4; p++) v.tone('sine', f, tb + p * 0.033, 0.022, 0.8, v.out, 0.003);
  }
}
