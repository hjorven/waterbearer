// Contract between the game (main.ts, ui/) and the scene renderer (render/).
// The renderer only reads game state; it never changes it.
import type { Lane, TypeId, UpgradeId } from '../core/config';
import type { Flow } from '../core/economy';
import type { GameEvent } from '../core/events';
import type { City } from '../core/state';

export interface Palette {
  water: string; // e.g. '#0092c4'
  hue: number; // paper/ink hue in degrees (follows the water colour)
}

/** Everything the scene needs for one frame. */
export interface SceneView {
  city: City;
  flow: Flow; // current S, C, T, delivered D, bottleneck
  phase: number; // 1..5
  incomePerSec: number;
  now: number; // performance.now() / 1000, for animation
  gameTime: number; // city.t plus fraction of the current second (smooth)
  night: number; // 0 = day, 1 = night (stage only). Renderer sweeps the dusk line itself
  palette: Palette;
  reducedMotion: boolean;
  fewerEffects: boolean;
  clearSurfaces: boolean; // no hatching, flat tones
  /** Crank ring 0..1 while the player holds the well, null otherwise. */
  crank: { fill: number; sweetFrom: number } | null;
  /** Bucket the master holds (after cranking), litres factor. */
  holding: { factor: number; perfect: boolean } | null;
  mobile: boolean; // phone portrait: one zoom step closer, ground at 47 % height
  uiOccludeBottom: number; // CSS px covered by the drawer at the bottom of the stage
}

export type HitTarget =
  | { kind: 'well' }
  | { kind: 'house'; index: number }
  | { kind: 'thirst'; id: number }
  | { kind: 'leak'; id: number }
  | { kind: 'cloud' }
  | { kind: 'inaug'; id: number };

export interface OverviewMark { x: number; kind: 'thirst' | 'leak' | 'cloud' | 'inaug' }

export interface SceneApi {
  /** Size of the stage in CSS px and device pixel ratio. */
  resize(cssWidth: number, cssHeight: number, dpr: number): void;
  /** Draw one frame. dt in seconds. */
  frame(view: SceneView, dt: number): void;
  /** Game events for animations (purchase, milestone, leak, first water ...). */
  onEvent(e: GameEvent, view: SceneView): void;
  /** CSS px relative to the canvas. Hit areas are at least 44 px. */
  hitTest(x: number, y: number): HitTarget | null;
  /** Master walks to the target and back (1.5 s each way, shortened to ~2 s total when zoomed out).
   *  onArrive is called when the bucket is poured. */
  carry(target: HitTarget, onArrive: () => void): void;
  /** True while the master is walking (no new crank). */
  busy(): boolean;
  zoomIn(): void;
  zoomOut(): void;
  zoomLevel(): number; // 0..8
  maxZoom(): number; // highest reachable zoom for the current phase
  pan(dxCss: number, dyCss: number): void; // drag
  /** Camera goes to a target (event, building type, upgrade sign) within 0.3 s. */
  focus(target: HitTarget | { kind: 'type'; id: TypeId } | { kind: 'upgrade'; id: UpgradeId } | { kind: 'lane'; lane: Lane }): void;
  /** Overview strip (phone): world x range 0..1 of the whole panorama and the visible frame. */
  overview(): { frame: [number, number]; marks: OverviewMark[] };
  /** Draw the overview strip into a small canvas (simple line drawing, not engraved). */
  drawOverview(ctx: CanvasRenderingContext2D, w: number, h: number, view: SceneView): void;
  jumpTo(x01: number): void; // jump camera to panorama position 0..1
  /** Is a big moment (camera ride) playing? UI fades to 30 % meanwhile. */
  momentPlaying(): boolean;
  skipMoment(): void;
  /** Image of the town without UI for sharing (1600x900 or 1080x1350). */
  snapshot(width: number, height: number, view: SceneView, caption: { title: string; town: string; day: string; url: string }): HTMLCanvasElement;
  /** Approximate screen positions (CSS px) for UI effects, e.g. coin flying to the counter. */
  screenPos(target: HitTarget): { x: number; y: number } | null;
  /** Short text for role="img" (changes with phase). Language-neutral facts, UI translates. */
  describe(): { phase: number; houses: number; arches: number };
}
