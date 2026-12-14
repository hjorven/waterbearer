// One-shot voices: knocks, bells, clicks, hiss. Every voice frees its nodes when its sources end.
import { noiseBuffer, type NoiseColor } from './noise';

let active = 0;
/** Hard cap on simultaneous voices; new non-essential voices are dropped above it. */
export const MAX_VOICES = 40;
export function activeVoices(): number {
  return active;
}
export function canPlay(): boolean {
  return active < MAX_VOICES;
}

const rand = (a: number, b: number) => a + Math.random() * (b - a);

export class Voice {
  readonly out: GainNode;
  private nodes: AudioNode[] = [];
  private pending = 0;
  private freed = false;

  constructor(readonly ctx: BaseAudioContext, dest: AudioNode, gain = 1) {
    this.out = ctx.createGain();
    this.out.gain.value = gain;
    this.out.connect(dest);
    this.nodes.push(this.out);
    active++;
  }

  add<T extends AudioNode>(n: T): T {
    this.nodes.push(n);
    return n;
  }

  gain(value: number, to: AudioNode | AudioParam): GainNode {
    const g = this.add(this.ctx.createGain());
    g.gain.value = value;
    if (to instanceof AudioNode) g.connect(to);
    else g.connect(to);
    return g;
  }

  filter(type: BiquadFilterType, freq: number, q: number, to: AudioNode): BiquadFilterNode {
    const f = this.add(this.ctx.createBiquadFilter());
    f.type = type;
    f.frequency.value = freq;
    f.Q.value = q;
    f.connect(to);
    return f;
  }

  /** Register a source; the voice frees everything once all sources have ended. */
  run(src: AudioScheduledSourceNode, t0: number, t1: number, offset?: number): void {
    this.add(src);
    this.pending++;
    src.onended = () => {
      if (--this.pending <= 0) this.free();
    };
    if (offset !== undefined && src instanceof AudioBufferSourceNode) src.start(t0, offset);
    else src.start(t0);
    src.stop(t1);
  }

  /** Percussive envelope on a gain param: linear attack, exponential-like decay of length dur. */
  static perc(p: AudioParam, t: number, peak: number, attack: number, dur: number): void {
    p.setValueAtTime(0, t);
    p.linearRampToValueAtTime(peak, t + attack);
    p.setTargetAtTime(0, t + attack, dur / 5);
  }

  /** Oscillator through its own envelope into `to`. Returns the oscillator for pitch moves. */
  tone(type: OscillatorType, f: number, t: number, dur: number, peak: number, to: AudioNode, attack = 0.002): OscillatorNode {
    const env = this.gain(0, to);
    Voice.perc(env.gain, t, peak, attack, dur);
    const o = this.ctx.createOscillator();
    o.type = type;
    o.frequency.setValueAtTime(f, t);
    o.connect(env);
    this.run(o, t, t + attack + dur * 1.3);
    return o;
  }

  /** Noise burst through its own envelope into `to`. */
  burst(color: NoiseColor, t: number, dur: number, peak: number, to: AudioNode, attack = 0.002): AudioBufferSourceNode {
    const env = this.gain(0, to);
    Voice.perc(env.gain, t, peak, attack, dur);
    const s = this.ctx.createBufferSource();
    s.buffer = noiseBuffer(this.ctx, color);
    s.loop = true;
    s.connect(env);
    this.run(s, t, t + attack + dur * 1.3, Math.random() * (s.buffer.duration - 0.1));
    return s;
  }

  free(): void {
    if (this.freed) return;
    this.freed = true;
    active--;
    for (const n of this.nodes) n.disconnect();
    this.nodes.length = 0;
  }
}

export type Play = (ctx: BaseAudioContext, dest: AudioNode, t: number) => void;

/** Dull wooden knock: sine falling 180 -> 60 Hz plus a short noise tick. */
export function woodKnock(ctx: BaseAudioContext, dest: AudioNode, t: number, gain = 0.55, pitch = 1): void {
  const v = new Voice(ctx, dest, gain);
  const lp = v.filter('lowpass', 2600, 0.7, v.out);
  const o = v.tone('sine', 180 * pitch, t, 0.2, 0.9, lp);
  o.frequency.exponentialRampToValueAtTime(60 * pitch, t + 0.12);
  const bp = v.filter('bandpass', 1100 * pitch, 1.2, lp);
  v.burst('white', t, 0.03, 0.35, bp, 0.001);
  // Hollow body resonance of the plank.
  v.tone('triangle', 420 * pitch, t, 0.06, 0.12, lp);
}

/** Stone knock: like wood, lower and longer, with low-passed noise. */
export function stoneKnock(ctx: BaseAudioContext, dest: AudioNode, t: number, gain = 0.6, pitch = 1): void {
  const v = new Voice(ctx, dest, gain);
  const lp = v.filter('lowpass', 1500, 0.7, v.out);
  const o = v.tone('sine', 130 * pitch, t, 0.3, 1, lp);
  o.frequency.exponentialRampToValueAtTime(42 * pitch, t + 0.16);
  const nlp = v.filter('lowpass', 650, 0.9, lp);
  v.burst('pink', t, 0.09, 0.7, nlp, 0.002);
  v.tone('sine', 310 * pitch, t, 0.05, 0.18, lp);
}

/** Three soft knocks: a house being built. */
export function hammering(ctx: BaseAudioContext, dest: AudioNode, t: number, gain = 0.3): void {
  for (let i = 0; i < 3; i++) woodKnock(ctx, dest, t + i * 0.15 + rand(0, 0.02), gain * (1 - i * 0.12), 1.35 + rand(-0.05, 0.05));
}

/** FM bell inside an existing voice: carrier on a scale tone, modulator at ratio 3.5. */
export function bellOn(v: Voice, t: number, f: number, peak: number, dur: number, to: AudioNode): void {
  const lp = v.filter('lowpass', Math.min(8000, f * 7), 0.5, to);
  const car = v.tone('sine', f, t, dur, peak, lp, 0.002);
  const mod = v.add(v.ctx.createOscillator());
  mod.frequency.value = f * 3.5;
  const idx = v.gain(0, car.frequency);
  idx.gain.setValueAtTime(f * 1.4, t);
  idx.gain.setTargetAtTime(0, t, dur / 3);
  mod.connect(idx);
  v.run(mod, t, t + dur * 1.3);
  // Soft octave partial for body.
  v.tone('sine', f * 2, t, dur * 0.5, peak * 0.15, lp);
}

export function bell(ctx: BaseAudioContext, dest: AudioNode, t: number, f: number, gain = 0.3, dur = 0.25): void {
  const v = new Voice(ctx, dest, gain);
  bellOn(v, t, f, 0.8, dur, v.out);
}

/** Several bells at once with a slight strum. */
export function chord(ctx: BaseAudioContext, dest: AudioNode, t: number, freqs: number[], gain = 0.3, dur = 0.6): void {
  const v = new Voice(ctx, dest, gain / Math.sqrt(freqs.length));
  freqs.forEach((f, i) => bellOn(v, t + i * 0.018, f, 0.8, dur, v.out));
}

/** Leak sealed: high-passed hiss 0.3 s, then a small click. */
export function hissClick(ctx: BaseAudioContext, dest: AudioNode, t: number, gain = 0.35): void {
  const v = new Voice(ctx, dest, gain);
  const lp = v.filter('lowpass', 8000, 0.5, v.out);
  const hp = v.filter('highpass', 3000, 0.7, lp);
  const env = v.gain(0, hp);
  env.gain.setValueAtTime(0, t);
  env.gain.linearRampToValueAtTime(0.5, t + 0.03);
  env.gain.setValueAtTime(0.5, t + 0.2);
  env.gain.linearRampToValueAtTime(0, t + 0.3);
  const s = ctx.createBufferSource();
  s.buffer = noiseBuffer(ctx, 'white');
  s.loop = true;
  s.connect(env);
  v.run(s, t, t + 0.32, Math.random() * 0.8);
  const bp = v.filter('bandpass', 2400, 2, lp);
  v.burst('white', t + 0.34, 0.006, 0.9, bp, 0.0005);
  v.tone('sine', 1700, t + 0.34, 0.025, 0.25, lp, 0.001);
}

/** Chain links: a 2 ms high-passed tick. */
export function chainClick(ctx: BaseAudioContext, dest: AudioNode, t: number, gain = 0.25): void {
  const v = new Voice(ctx, dest, gain);
  const lp = v.filter('lowpass', 7000, 0.5, v.out);
  const hp = v.filter('highpass', 2000, 0.8, lp);
  v.burst('white', t, 0.004, 1, hp, 0.0005);
  v.tone('sine', rand(2600, 3400), t, 0.012, 0.15, lp, 0.0005);
}

/** One pulse of the windlass creak: band-passed noise around 400 Hz. */
export function creak(ctx: BaseAudioContext, dest: AudioNode, t: number, gain = 1): void {
  const v = new Voice(ctx, dest, gain);
  const f = rand(360, 440);
  const bp = v.filter('bandpass', f, 7, v.out);
  bp.frequency.setValueAtTime(f, t);
  bp.frequency.linearRampToValueAtTime(f * 1.12, t + 0.08);
  v.burst('white', t, 0.08, 1.6, bp, 0.015);
  // Faint wooden rasp underneath.
  const lp = v.filter('lowpass', 900, 0.7, v.out);
  v.tone('sawtooth', rand(55, 70), t, 0.07, 0.06, lp, 0.01);
}

/** Hollow jug knock: a thirsty house. */
export function jugKnock(ctx: BaseAudioContext, dest: AudioNode, t: number, gain = 0.3): void {
  const v = new Voice(ctx, dest, gain);
  const bp = v.filter('bandpass', 330, 9, v.out);
  v.burst('white', t, 0.12, 2.2, bp, 0.001);
  v.tone('sine', 330, t, 0.1, 0.35, v.out);
  v.tone('sine', 495, t, 0.05, 0.1, v.out);
}

/** Small UI sounds. */
export function uiSound(ctx: BaseAudioContext, dest: AudioNode, t: number, kind: 'click' | 'wobble' | 'open' | 'close', gain = 0.22): void {
  const v = new Voice(ctx, dest, gain);
  const lp = v.filter('lowpass', 4000, 0.5, v.out);
  if (kind === 'click') {
    v.tone('sine', 1320, t, 0.025, 0.6, lp, 0.001);
    v.tone('triangle', 660, t, 0.02, 0.2, lp, 0.001);
  } else if (kind === 'wobble') {
    const o = v.tone('triangle', 247, t, 0.28, 0.6, lp, 0.01);
    const lfo = v.add(ctx.createOscillator());
    lfo.frequency.value = 14;
    lfo.connect(v.gain(14, o.frequency));
    v.run(lfo, t, t + 0.36);
  } else {
    const a = kind === 'open' ? 587.33 : 880;
    const b = kind === 'open' ? 880 : 587.33;
    v.tone('triangle', a, t, 0.08, 0.45, lp, 0.004);
    v.tone('triangle', b, t + 0.06, 0.1, 0.45, lp, 0.004);
  }
}
