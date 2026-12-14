// Contract between the game and the sound engine (design 6).
import type { Lane } from '../core/config';
import type { GameEvent } from '../core/events';

export interface AmbienceState {
  delivered: number; // D in L/s
  phase: number;
  night: boolean;
  raining: boolean;
  townSize: number; // number of town pieces
}

export interface AudioApi {
  /** Call on every pointerup, touchend, click and keydown. Creates/resumes the one AudioContext. */
  unlock(): void;
  /** True once the context runs (sound icon not struck through). */
  running(): boolean;
  setVolumes(sfx: number, ambience: number, muted: boolean): void;
  /** Game events: purchase knocks per lane, milestone chord, leak hiss, first water, festival ... */
  event(e: GameEvent, lane?: Lane): void;
  /** Coins earned this second by the town (quantised, density-limited bells). */
  income(coinsPerSecond: number, lane: Lane): void;
  /** Immediate coin for own hand work (not quantised). */
  coinNow(): void;
  crank(on: boolean): void; // creak + chain while holding
  perfect(): void; // bright splash
  pour(fill01: number): void; // gurgle, pitch follows fill level
  ui(kind: 'click' | 'wobble' | 'open' | 'close'): void;
  ambience(s: AmbienceState): void;
  suspend(): void; // page hidden
  resume(): void;
}
