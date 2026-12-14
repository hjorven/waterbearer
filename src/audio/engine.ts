// Sound engine (design 6): one AudioContext, created on the first gesture; everything synthesised.
import type { AmbienceState, AudioApi } from './api';
import type { Lane } from '../core/config';
import type { GameEvent } from '../core/events';
import { Quantizer } from './quantize';
import { canPlay, chainClick, creak, hammering, uiSound, bell } from './voices';
import { BELL_GAIN, playEvent } from './mapping';
import { drip, gurgle, splash, type Variant } from './water';
import { rush, bird, cricket } from './moments';
import { Ambience } from './ambience';

export interface WaterChoice {
  splash: Variant;
  gurgle: Variant;
  stream: Variant;
}
/** Chosen water variants. Change here after the listening test (dev/sounds.html). */
export const WATER_DEFAULT: WaterChoice = { splash: 'C', gurgle: 'C', stream: 'C' };

export interface Master {
  sfx: GainNode;
  amb: GainNode;
  master: GainNode;
  comp: DynamicsCompressorNode;
}

/** Bus layout: sfx + ambience -> master -> gentle low-pass -> compressor -> destination. */
export function buildMaster(ctx: BaseAudioContext, sfx = 0.5, amb = 0.3): Master {
  const comp = ctx.createDynamicsCompressor();
  comp.threshold.value = -16;
  comp.knee.value = 12;
  comp.ratio.value = 4;
  comp.attack.value = 0.004;
  comp.release.value = 0.25;
  comp.connect(ctx.destination);
  const lp = ctx.createBiquadFilter();
  lp.type = 'lowpass';
  lp.frequency.value = 11000;
  lp.Q.value = 0.5;
  lp.connect(comp);
  const master = ctx.createGain();
  master.gain.value = 0.85;
  master.connect(lp);
  const s = ctx.createGain();
  s.gain.value = sfx;
  s.connect(master);
  const a = ctx.createGain();
  a.gain.value = amb;
  a.connect(master);
  return { sfx: s, amb: a, master, comp };
}

const rand = (a: number, b: number) => a + Math.random() * (b - a);

export type DebugSound = 'creak' | 'chain' | 'bird' | 'cricket' | 'drip' | 'rush' | 'hammer';

export class AudioEngine implements AudioApi {
  private ctx: AudioContext | null = null;
  private bus: Master | null = null;
  private sfxVol = 0.5;
  private ambVol = 0.3;
  private muted = false;
  private hidden = false;
  private q = new Quantizer();
  private amb: Ambience | null = null;
  private ambState: AmbienceState | null = null;
  private rainUntil = 0;
  private rainOn = false;
  private crankTimer: ReturnType<typeof setInterval> | null = null;
  private tickTimer: ReturnType<typeof setInterval> | null = null;
  private lastPour = -1;
  water: WaterChoice = { ...WATER_DEFAULT };

  unlock(): void {
    if (this.muted || this.hidden) return;
    if (!this.ctx) {
      const nav = navigator as Navigator & { audioSession?: { type: string } };
      try {
        if (nav.audioSession) nav.audioSession.type = 'ambient';
      } catch {
        // not supported
      }
      const Ctor = window.AudioContext ?? (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
      if (!Ctor) return;
      this.ctx = new Ctor({ latencyHint: 'interactive' });
      this.bus = buildMaster(this.ctx, this.sfxVol, this.ambVol);
      this.amb = new Ambience(this.ctx, this.bus.amb, this.water.stream, (t) => this.q.slot(t));
      this.ctx.onstatechange = () => this.onState();
    }
    if (this.ctx.state !== 'running') this.ctx.resume().catch(() => undefined);
  }

  running(): boolean {
    return !!this.ctx && this.ctx.state === 'running' && !this.muted;
  }

  /** Context and buses for the listening page; null before the first unlock. */
  context(): { ctx: AudioContext; bus: Master } | null {
    return this.ctx && this.bus ? { ctx: this.ctx, bus: this.bus } : null;
  }

  setVolumes(sfx: number, ambience: number, muted: boolean): void {
    this.sfxVol = Math.min(1, Math.max(0, sfx));
    this.ambVol = Math.min(1, Math.max(0, ambience));
    const wasMuted = this.muted;
    this.muted = muted;
    if (this.ctx && this.bus) {
      const t = this.ctx.currentTime;
      this.bus.sfx.gain.setTargetAtTime(this.sfxVol, t, 0.05);
      this.bus.amb.gain.setTargetAtTime(this.ambVol, t, 0.05);
    }
    if (muted && !wasMuted) {
      this.crank(false);
      this.syncAmbience();
      this.ctx?.suspend().catch(() => undefined);
    } else if (!muted && wasMuted) {
      this.unlock();
    }
    this.syncAmbience();
  }

  private live(): AudioContext | null {
    const c = this.ctx;
    return c && c.state === 'running' && !this.muted && !this.hidden && this.sfxVol > 0 ? c : null;
  }

  event(e: GameEvent, lane?: Lane): void {
    if (e.type === 'rain' && this.ctx) {
      // Rain is ambience: it must start even when effects are at zero.
      this.rainUntil = this.ctx.currentTime + 60;
      this.syncAmbience();
      return;
    }
    const c = this.live();
    if (!c || !this.bus || !canPlay()) return;
    playEvent(c, this.bus.sfx, c.currentTime + 0.005, e, lane);
  }

  income(coinsPerSecond: number, lane: Lane): void {
    const c = this.live();
    if (!c || !this.bus || !(coinsPerSecond > 0)) return;
    const n = coinsPerSecond < 5 ? 1 : coinsPerSecond < 500 ? 2 : 3;
    const now = c.currentTime + 0.03;
    for (let i = 0; i < n; i++) {
      const g = this.q.slot(now + i / n + rand(0, 0.06));
      if (g === null || !canPlay()) continue;
      bell(c, this.bus.sfx, g, this.q.note(lane, g), BELL_GAIN[lane], 0.25);
    }
  }

  coinNow(): void {
    const c = this.live();
    if (!c || !this.bus || !canPlay()) return;
    const t = c.currentTime + 0.003;
    this.q.count(t);
    bell(c, this.bus.sfx, t, this.q.note('T', t), BELL_GAIN.T, 0.25);
  }

  crank(on: boolean): void {
    if (this.crankTimer !== null) {
      clearInterval(this.crankTimer);
      this.crankTimer = null;
    }
    if (!on || !this.live()) return;
    const pulse = () => {
      const c = this.live();
      if (!c || !this.bus) return this.crank(false);
      if (!canPlay()) return;
      const t = c.currentTime + 0.005;
      creak(c, this.bus.sfx, t + rand(0, 0.02), 1);
      chainClick(c, this.bus.sfx, t + rand(0.05, 0.07), 0.22);
      chainClick(c, this.bus.sfx, t + rand(0.12, 0.14), 0.18);
    };
    pulse();
    this.crankTimer = setInterval(pulse, 1000 / 6);
  }

  perfect(): void {
    const c = this.live();
    if (!c || !this.bus || !canPlay()) return;
    splash(c, this.bus.sfx, c.currentTime + 0.003, this.water.splash, 0.8, 1.2);
  }

  pour(fill01: number): void {
    const c = this.live();
    if (!c || !this.bus || !canPlay()) return;
    const t = c.currentTime;
    if (t - this.lastPour < 0.09) return;
    this.lastPour = t + rand(0, 0.05);
    gurgle(c, this.bus.sfx, t + 0.003, fill01, this.water.gurgle, 0.45);
  }

  ui(kind: 'click' | 'wobble' | 'open' | 'close'): void {
    const c = this.live();
    if (!c || !this.bus || !canPlay()) return;
    uiSound(c, this.bus.sfx, c.currentTime + 0.002, kind);
  }

  ambience(s: AmbienceState): void {
    this.ambState = s;
    this.syncAmbience();
  }

  suspend(): void {
    this.hidden = true;
    this.crank(false);
    this.syncAmbience();
    this.ctx?.suspend().catch(() => undefined);
  }

  resume(): void {
    this.hidden = false;
    if (this.ctx && !this.muted) this.ctx.resume().catch(() => undefined);
    this.syncAmbience();
  }

  /** Listening page: pick water variants. */
  setWater(w: Partial<WaterChoice>): void {
    this.water = { ...this.water, ...w };
    if (this.amb && this.ctx && w.stream) this.amb.setVariant(w.stream, this.ctx.currentTime, this.effective() ?? undefined);
  }

  /** Listening page: sounds that have no game event of their own. */
  debugPlay(name: DebugSound): void {
    const c = this.live();
    if (!c || !this.bus) return;
    const t = c.currentTime + 0.005;
    const out = this.bus.sfx;
    ({
      creak: () => creak(c, out, t),
      chain: () => chainClick(c, out, t),
      bird: () => bird(c, out, t, 0.3),
      cricket: () => cricket(c, out, t, 0.2),
      drip: () => drip(c, out, t),
      rush: () => rush(c, out, t),
      hammer: () => hammering(c, out, t),
    })[name]();
  }

  private effective(): AmbienceState | null {
    if (!this.ambState || !this.ctx) return null;
    const rain = this.ambState.raining || this.ctx.currentTime < this.rainUntil;
    return { ...this.ambState, raining: rain };
  }

  /** Start or stop the ambience so that nothing runs while muted, hidden or at zero volume. */
  private syncAmbience(): void {
    const c = this.ctx;
    const want = !!c && !!this.amb && c.state === 'running' && !this.muted && !this.hidden && this.ambVol > 0 && !!this.ambState;
    if (!want) {
      this.amb?.stop();
      if (this.tickTimer !== null) {
        clearInterval(this.tickTimer);
        this.tickTimer = null;
      }
      return;
    }
    const amb = this.amb!;
    const t = c!.currentTime;
    if (!amb.running) amb.start(t);
    const s = this.effective()!;
    this.rainOn = s.raining;
    amb.apply(s, t);
    if (this.tickTimer === null) {
      this.tickTimer = setInterval(() => {
        const cx = this.ctx;
        if (!cx || cx.state !== 'running') return;
        const e = this.effective();
        if (e && e.raining !== this.rainOn) this.syncAmbience();
        amb.tick(cx.currentTime);
      }, 250);
    }
  }

  private onState(): void {
    const c = this.ctx;
    if (!c) return;
    if (c.state === 'running') this.syncAmbience();
    else if (!this.muted && !this.hidden && c.state !== 'closed') {
      // e.g. 'interrupted' after a phone call: try again; the next gesture also calls unlock().
      this.crank(false);
      c.resume().catch(() => undefined);
    }
  }
}

export function createAudio(): AudioApi {
  return new AudioEngine();
}
