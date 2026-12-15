// Ambience layer (design 6.3): three sub-buses water / nature / town. Built on start, torn down on stop.
import type { AmbienceState } from './api';
import { noiseBuffer, type NoiseColor } from './noise';
import { Voice, canPlay } from './voices';
import { bubble, type Variant } from './water';
import { bird, cricket } from './moments';

const rand = (a: number, b: number) => a + Math.random() * (b - a);
const clamp01 = (x: number) => Math.min(1, Math.max(0, x));

/** Stream level from delivered water: grows with log10(D), 0 at D = 0, 1 at a million L/s. */
export function streamLevel(delivered: number): number {
  return clamp01(Math.log10(1 + Math.max(0, delivered)) / 6);
}

export type Grid = (t: number) => number | null;

export class Ambience {
  private nodes: AudioNode[] = [];
  private srcs: AudioScheduledSourceNode[] = [];
  private on = false;
  private water!: GainNode;
  private nature!: GainNode;
  private town!: GainNode;
  private streamLp!: BiquadFilterNode;
  private streamGain!: GainNode;
  private babbleBp: BiquadFilterNode | null = null;
  private babbleGain: GainNode | null = null;
  private rainGain!: GainNode;
  private murmurAm!: GainNode;
  private chatterBp!: BiquadFilterNode;
  private level = 0;
  private night = false;
  private townOn = false;
  private nextCritter = 0;
  private nextBubble = 0;

  constructor(private ctx: BaseAudioContext, private dest: AudioNode, public variant: Variant = 'C', private grid: Grid = (t) => t) {}

  get running(): boolean {
    return this.on;
  }

  private node<T extends AudioNode>(n: T): T {
    this.nodes.push(n);
    return n;
  }

  private gain(v: number, to: AudioNode): GainNode {
    const g = this.node(this.ctx.createGain());
    g.gain.value = v;
    g.connect(to);
    return g;
  }

  private filter(type: BiquadFilterType, f: number, q: number, to: AudioNode): BiquadFilterNode {
    const b = this.node(this.ctx.createBiquadFilter());
    b.type = type;
    b.frequency.value = f;
    b.Q.value = q;
    b.connect(to);
    return b;
  }

  private loop(color: NoiseColor, to: AudioNode, t: number, rate = 1): void {
    const s = this.ctx.createBufferSource();
    s.buffer = noiseBuffer(this.ctx, color);
    s.loop = true;
    s.playbackRate.value = rate;
    s.connect(to);
    s.start(t, Math.random() * s.buffer.duration);
    this.srcs.push(s);
  }

  start(t: number): void {
    if (this.on) return;
    this.on = true;
    this.water = this.gain(1, this.dest);
    this.nature = this.gain(1, this.dest);
    this.town = this.gain(0, this.dest);

    // Stream: brown noise, low-passed; level and brightness follow log(D).
    this.streamGain = this.gain(0, this.water);
    this.streamLp = this.filter('lowpass', 400, 0.5, this.streamGain);
    this.streamGain.gain.setValueAtTime(0, t);
    this.loop('brown', this.streamLp, t);
    if (this.variant !== 'A') {
      // Babble: band-passed pink noise whose centre and level wander, like water over stones.
      this.babbleGain = this.gain(0, this.water);
      const lp = this.filter('lowpass', 3200, 0.5, this.babbleGain);
      this.babbleBp = this.filter('bandpass', 1100, 1.6, lp);
      this.loop('pink', this.babbleBp, t, 0.93);
    }

    // Rain: pink noise, low-pass 2.5 kHz, slow swell.
    this.rainGain = this.gain(0, this.water);
    const rainHp = this.filter('highpass', 220, 0.5, this.rainGain);
    const rainLp = this.filter('lowpass', 2500, 0.6, rainHp);
    this.loop('pink', rainLp, t, 1.07);

    // Town murmur: band 300 - 1200 Hz with a wandering formant ("voices").
    this.murmurAm = this.gain(0.7, this.town);
    const mHp = this.filter('highpass', 300, 0.6, this.murmurAm);
    const mLp = this.filter('lowpass', 1200, 0.6, mHp);
    this.loop('pink', mLp, t, 0.8);
    const chatGain = this.gain(0.35, this.murmurAm);
    this.chatterBp = this.filter('bandpass', 650, 5, chatGain);
    this.loop('pink', this.chatterBp, t, 1.13);

    this.nextCritter = t + rand(4, 9);
    this.nextBubble = t + 0.5;
  }

  stop(): void {
    if (!this.on) return;
    this.on = false;
    for (const s of this.srcs) {
      try {
        s.stop();
      } catch {
        // already stopped
      }
      s.disconnect();
    }
    for (const n of this.nodes) n.disconnect();
    this.srcs = [];
    this.nodes = [];
    this.babbleBp = null;
    this.babbleGain = null;
  }

  /** Switch stream variant (listening page); rebuilds the layer if running. */
  setVariant(v: Variant, t: number, s?: AmbienceState): void {
    if (v === this.variant) return;
    this.variant = v;
    if (this.on) {
      this.stop();
      this.start(t);
      if (s) this.apply(s, t);
    }
  }

  /** Set targets from the game state; changes glide over a few seconds. */
  apply(s: AmbienceState, t: number): void {
    if (!this.on) return;
    const lvl = streamLevel(s.delivered);
    this.level = lvl;
    this.night = s.night;
    const glide = 1.2;
    this.streamGain.gain.setTargetAtTime(0.18 + 0.5 * lvl, t, glide);
    this.streamLp.frequency.setTargetAtTime(320 + 1900 * lvl, t, glide);
    this.babbleGain?.gain.setTargetAtTime(0.05 + 0.3 * lvl, t, glide);
    this.rainGain.gain.setTargetAtTime(s.raining ? 0.55 : 0, t, 2.5);
    this.townOn = s.phase >= 3 && s.townSize > 0;
    const townLvl = this.townOn ? Math.min(1, 0.15 + s.townSize / 120) * 0.5 : 0;
    this.town.gain.setTargetAtTime(townLvl, t, 3);
    this.nature.gain.setTargetAtTime(s.night ? 0.8 : 1, t, 3);
  }

  /** Call about every 250 ms: wander the babble and murmur, drop bubbles, rare birds or crickets. */
  tick(t: number): void {
    if (!this.on) return;
    if (this.babbleBp) {
      this.babbleBp.frequency.setTargetAtTime(rand(700, 1700) * (0.8 + 0.4 * this.level), t, 0.12);
      this.babbleGain?.gain.setTargetAtTime((0.05 + 0.3 * this.level) * rand(0.6, 1.2), t, 0.15);
    }
    if (this.townOn) {
      this.murmurAm.gain.setTargetAtTime(rand(0.45, 1), t, 0.2);
      this.chatterBp.frequency.setTargetAtTime(rand(380, 1000), t, 0.08);
    }
    if (this.variant === 'C' && t >= this.nextBubble && canPlay()) {
      const v = new Voice(this.ctx, this.water, 0.08 + 0.1 * this.level);
      const n = 1 + Math.floor(Math.random() * (1 + 3 * this.level));
      for (let i = 0; i < n; i++) bubble(v, t + rand(0.02, 0.24), rand(500, 1600), rand(0.03, 0.07), rand(0.3, 0.8), v.out);
      this.nextBubble = t + rand(0.25, 1.2) / (0.4 + this.level);
    }
    if (t >= this.nextCritter) {
      const g = this.grid(t + 0.05);
      if (g !== null && canPlay()) {
        if (this.night) cricket(this.ctx, this.nature, g);
        else bird(this.ctx, this.nature, g);
      }
      this.nextCritter = t + rand(7, 18);
    }
  }
}
