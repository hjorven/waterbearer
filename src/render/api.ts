// Contract between the game (main.ts, ui/) and the scene renderer (render/).
// The renderer only reads game state; it never changes it.
import type { Lane, TypeId, UpgradeId } from '../core/config';
import type { Flow } from '../core/economy';
import type { GameEvent } from '../core/events';
import type { City } from '../core/state';

export interface Palette {
  water: string; // e.g. '#0092c4'
  hue: number; // paper/ink hue in degrees (follows the water colour)
  /** Fixed paper colour (plan v2 d.2: '#F6F1E6'). When set, paper no longer follows `hue`. */
  paper?: string;
  /** Fixed ink colour (plan v2 d.2: '#1E1A15'). When set, ink no longer follows `hue`. */
  ink?: string;
}

// ---------------------------------------------------------------------------------------------
// Additions for the "Blatt" UI (plan 03, Fassung 2). Everything below is optional so that the
// old UI keeps compiling and the renderer can implement it step by step. Units: CSS px relative
// to the stage canvas (same as hitTest), world positions in metres (world.ts coordinates).
// ---------------------------------------------------------------------------------------------

/** Distances in CSS px from the canvas edges. */
export interface Insets { top: number; right: number; bottom: number; left: number }

/** Rectangle in CSS px relative to the canvas. */
export interface Rect { x: number; y: number; w: number; h: number }

/** Device class chosen by the UI (plan v2 e). Drives default zoom and ground line. */
export type DeviceClass = 'phone' | 'phoneLandscape' | 'tablet' | 'tabletLandscape' | 'desktop';

/** The nameless characters of the story (plan v2 a.3). 'master' is the player's figure. */
export type FigureId = 'master' | 'oldWoman' | 'child' | 'miller' | 'mason' | 'hillFamily' | 'townBuilder' | 'thirstyFamily';

/**
 * How a figure is shown. 'arrive' plays a short walk-in (reduced motion: appears), then behaves
 * like 'idle'. 'waiting' = stands at its door with an empty jug put out (old woman at the start,
 * thirsty family). 'leave' walks off and then the figure is gone.
 */
export type FigureState = 'idle' | 'arrive' | 'waiting' | 'leave';

/** Look switches. Defaults (field missing) = behaviour of version 1. */
export interface SceneLook {
  /** Dotted rings around events, cloud and leaks (v1). New UI: false, it draws legend letters itself. */
  eventRings: boolean;
  /** Dashed footprint, stake and string at the build sites listed in SceneView.sites. Default false. */
  siteMarks: boolean;
  /** Any text the renderer paints into the stage or the snapshot caption. New UI: false on stage. */
  labels: boolean;
  /** Ring around the well while cranking (v1, stays in the new UI). Default true. */
  crankRing: boolean;
}

/** Camera modes. 'play' = v1 behaviour (follow the water front, user pan/zoom). */
export type CameraMode =
  | { kind: 'play' }
  /**
   * Fixed story shots, user pan/zoom ignored while active.
   * 'opening': well, all three starting houses, the low river far below and the spring glinting
   *            small in the hills, all inside SceneView.frame on every device class (also 375 px wide).
   * 'spring':  slow pan to the spring and the old arches, hold, back to the previous frame
   *            (total `seconds`, default 3). Reduced motion: hard cut there and back. Then 'play'.
   */
  | { kind: 'story'; shot: 'opening' | 'spring'; seconds?: number };

/** One-shot picture cues the story uses (plan v2 b.1). */
export type SceneCue =
  | { kind: 'crankGlint' } // the well's crank flashes once (one frame inverted ink)
  | { kind: 'jugWobble'; house: number } // the jug at house n wobbles 2 times
  | { kind: 'doorOpen'; house: number }; // door of house n opens, the figure there steps out

/** Next free place for a building type in the world (plan v2 e.7). */
export interface BuildSite {
  type: TypeId;
  lane: Lane;
  /** Foot of the stake, CSS px. The UI hangs its price sign here. */
  x: number;
  y: number;
  /** Dashed footprint of the coming building, CSS px. */
  box: Rect;
  /** Same point in world metres (stable while the camera moves; use it to keep a sign in place). */
  world: { x: number; y: number };
  /** Anchor inside the canvas and inside SceneView.frame. */
  onScreen: boolean;
  /** Anchor lies under one of SceneView.keepClear (cartouche, chapter line, meter). */
  covered: boolean;
}

/** Where a figure stands, for speech scrolls (Spruchband). */
export interface FigureAnchor {
  id: FigureId;
  /** Top of the head, CSS px. */
  x: number;
  y: number;
  /** Figure height in CSS px (2 to 3 px when the camera is far out: then the UI anchors to the house). */
  height: number;
  onScreen: boolean;
  /** House the figure belongs to, if any (old woman: 0, thirsty family: thirst.house). */
  house?: number;
}

/** Position of an open event for legend letters and edge markers (plan v2 e.8). */
export interface EventAnchor {
  target: HitTarget;
  x: number;
  y: number;
  onScreen: boolean;
  /** Off screen: the frame edge the event lies beyond, and the clamped point on that edge. */
  edge: null | { side: 'left' | 'right' | 'top' | 'bottom'; x: number; y: number };
}

/** Subjects of the engraved vignettes for plates and ledger entries (plan v2 d.5). */
export type VignetteSubject = { kind: 'type'; id: TypeId } | { kind: 'upgrade'; id: UpgradeId };

/** Measured framing of the current frame, for layout tests (plan v2 g.4). */
export interface Framing {
  /** Part of the canvas the world is framed into (SceneView.frame applied). */
  world: Rect;
  /** Fraction of `world` above the highest drawn building that is empty sky, 0..1. */
  skyFrac: number;
  /** Ground line, CSS px from the canvas top. */
  groundY: number;
  zoom: number;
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

  // --- optional, plan v2 ---------------------------------------------------------------------
  /** Device class; when set it replaces `mobile` for default zoom and ground line. */
  device?: DeviceClass;
  /**
   * Opaque UI and device safe areas around the world (strip, ledger, notch, home indicator).
   * The camera frames the world into the canvas minus these insets. Replaces uiOccludeBottom
   * when set (bottom = max of both).
   */
  frame?: Insets;
  /** Ground line as a fraction of the framed height (plan v2 e: phone 0.66, else 0.9 from phase 3, 0.62 in phase 1). */
  groundAt?: number;
  /**
   * Areas drawn over the world by the UI but not opaque (cartouche, chapter line, meter).
   * The camera keeps the tallest buildings and the water front out of them; sites under them
   * are reported as covered.
   */
  keepClear?: Rect[];
  /**
   * Water level of the valley river, 0..1. Missing = 1 (v1). Plan v2 a.1: 0.12 = "low and far",
   * a wide dry gravel bed with a thin trickle far below the town (wheel and bridge still stand at
   * it); rising to 1 plays the river coming back (town complete). Only the river land has a river
   * bed; other lands apply it to their brook.
   */
  riverLevel?: number;
  /** Look switches, see SceneLook. */
  look?: Partial<SceneLook>;
  /** Types whose build site is shown this frame (only drawn when look.siteMarks). */
  sites?: TypeId[];
  /** Story figures present in the picture. Missing figure = not drawn. 'master' is always drawn. */
  cast?: Partial<Record<FigureId, FigureState>>;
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

  // --- optional, plan v2 (UI must check for presence) -------------------------------------------
  /** Next free site for every visible type of the city of the last frame, in lane order S, C, T
   *  and type order inside the lane (stable, never sorted by bottleneck). */
  sites?(): BuildSite[];
  /** Anchors of the figures present (SceneView.cast plus master). */
  figures?(): FigureAnchor[];
  /** Figure under a tap (to show its line again), null if none. Hit area at least 44 px. */
  figureAt?(x: number, y: number): FigureId | null;
  /** Every open event: thirst, each leak, cloud, each inauguration. All stay tappable via hitTest. */
  eventAnchors?(): EventAnchor[];
  /** Switch camera mode. Story shots end by themselves and return to 'play'. */
  setCamera?(mode: CameraMode): void;
  /** No automatic camera move (follow, zoom after a phase) for `seconds`; user gestures still pan.
   *  The UI calls this after every purchase so targets do not move under the finger. */
  holdCamera?(seconds: number): void;
  /** One-shot cue in the picture. */
  cue?(c: SceneCue): void;
  /** Engraved vignette, rastered at device pixels (cssW * dpr, no rounding of dpr), cached.
   *  Returns null while not ready; onReady is called once when it is. */
  vignette?(subject: VignetteSubject, cssW: number, cssH: number, dpr: number, onReady?: () => void): HTMLCanvasElement | ImageBitmap | null;
  /** Measured framing of the last frame (tests, layout). */
  framing?(): Framing;
  /** Final picture after the first league town (plan v2 a.6): rain over the seven lands, the river
   *  runs through. onDone after the ride (reduced motion: still image, onDone at once). */
  playEnding?(view: SceneView, onDone: () => void): void;
}
