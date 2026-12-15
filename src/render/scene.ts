// The scene renderer: implements SceneApi (render/api.ts). Reads game state only.
import type { GameEvent } from '../core/events';
import type {
  BuildSite, CameraMode, EventAnchor, FigureAnchor, FigureId, Framing, HitTarget, OverviewMark, Rect, SceneApi, SceneCue, SceneView,
} from './api';
import { SpriteCache, TileCache, makeCanvas } from './cache';
import { Camera, defaultZoom, frameCx, framedRect, groundBase, maxZoomFor, scaleFor, type Stage } from './camera';
import { Cast, drawJugWobble, figureAtList } from './cast';
import { lineUnit, stagePitch } from './engrave';
import { buildEnding, ENDING_LANDS, type Ending } from './ending';
import { px, setBatched, type FX } from './fx';
import { Figures } from './figures';
import { minIn, skyline } from './framing';
import { composition } from './composition';
import { Layers } from './layers';
import { Moments } from './moments';
import { drawOverviewStrip } from './overview';
import { ey, farLift, farScale, type Scale } from './paint';
import { paintSpring } from './spring';
import { drawCloudBanks } from './cloudbank';
import { css, paletteKey, stageColors, type StageColors } from './palette';
import { Sky } from './sky';
import { siteSpecs, type SiteSpec } from './sites';
import { objBase, objScale, objSpan, drawObj } from './sprites/index';
import { wheelGeom } from './sprites/source';
import { groundY as groundYAt, lineCols, rimY, troughH } from './sprites/lines';
import { firstOf, phaseFront, villageSpan, houseIndex, houseObj, laneX, objBox, typeX, upgradeX } from './targets';
import { renderStill } from './still';
import { drawCrank } from './ring';
import { drawRain, drawWater, leakPos } from './water';
import { drawEvents } from './marks';
import { elev, farProfile, LAND_SHAPE } from './terrain';
import { farLand } from './tiles';
import { Vignettes } from './vignettes';
import { layout, layoutKey, riverStep, springSlot, TYPE_KIND, castXOf, type Obj, type World } from './world';

interface Grow { t0: number; dur: number; settle: number }
interface Hit { x: number; y: number; r: number; t: HitTarget; prio: number; rect?: [number, number, number, number] }
interface Anchor { t: HitTarget; X: number; Y: number } // world art px

/** Sky rule (plan v2 e.0): empty sky above the highest drawn thing at most this share of the frame. */
export const SKY_MAX = 0.2;
const SKY_AIM = 0.17;

export interface SceneOptions {
  /** false: tiles on the main thread (harness worker=0). */
  worker?: boolean;
}

type Story =
  | { kind: 'opening' }
  | { kind: 'spring'; t0: number; dur: number; back: { cx: number; z: number }; to: { cx: number; z: number }; phase: number }
  | { kind: 'toPlay'; t0: number };

export function createScene(canvas: HTMLCanvasElement, opts: SceneOptions = {}): SceneApi {
  const g = canvas.getContext('2d', { alpha: false }) as CanvasRenderingContext2D;
  const cache = new TileCache(opts.worker !== false);
  const sprites = new SpriteCache();
  const cam = new Camera();
  const layers = new Layers();
  const figures = new Figures();
  const cast = new Cast();
  const sky = new Sky();
  const moments = new Moments();
  const vig = new Vignettes();
  let st: Stage | null = null;
  let colors: StageColors | null = null;
  let flat = false;
  let world: World | null = null;
  let lkey = '';
  let worldRev = 0;
  let skipRev = 0;
  const grow = new Map<number, Grow>();
  let skip = new Set<number>();
  let view: SceneView | null = null;
  let phase = 1;
  let hits: Hit[] = [];
  let anchors: Anchor[] = [];
  let nightMode = -1;
  let dusk: { from: number; to: number; t0: number; dur: number; fade: boolean } | null = null;
  let lastNow = 0;
  const prevL = { leaks: [] as { id: number; slot: number }[] };
  let lastFx: FX | null = null;
  let prevZ = -1;
  // Cached backdrop (PC frame rate): paper + far layer and the near layer of the current level, each
  // composed once into a canvas of the stage size and copied per frame (one image each instead of a
  // paper fill and some 20 tiles) while zoom, light and view stay the same; tiles that change meanwhile
  // are drawn again into it one by one. While the camera glides the tiles are drawn as before. The
  // things between the two layers (cloud banks, drifting clouds, the spring) are drawn per frame in
  // between, so the picture is the same as drawing the tiles.
  interface Backdrop {
    far: HTMLCanvasElement; near: HTMLCanvasElement; gf: CanvasRenderingContext2D; gn: CanvasRenderingContext2D;
    state: string; seen: string; still: number; fx0: number; nx0: number; y0: number; w: number; h: number;
  }
  const BACKDROP_STILL = 3;
  let backdrop: Backdrop | null = null;
  let backdropOn = true;
  let backdropUsed = false;
  let backdropBuilds = 0;
  let milestone: { k: string; t0: number } | null = null;
  // plan v2 state
  let holdUntil = -1e9;
  let pendingZoom: { z: number; front: number } | null = null;
  let autoDy = 0;
  let autoDyInit = false;
  let userZoomed = false;
  let solidsMemo: { key: string; boxes: { x: number; y: number; w: number; h: number }[] } | null = null;
  let gLift = 0; // review 2 H2: ground line raised (fraction) when even the closest zoom leaves too much sky
  let story: Story | null = null;
  let lastFraming: Framing | null = null;
  let lastGround = 0;
  let crankGlint = -1e9;
  let jug: { house: number; t0: number } | null = null;
  let door: { house: number; t0: number } | null = null;
  let springFarX: number | null = null;
  let endingLand: string | null = null; // landscape in the middle of the ending ride (UI label, review 2 M6) // far-layer x of the distant spring glint (opening shot)
  let ending: { e: Ending | null; t0: number; dur: number; onDone: () => void; done: boolean; reduced: boolean } | null = null;

  const cssPx = () => (st ? st.dpr / st.k : 1);
  const held = () => lastNow < holdUntil;
  const look = (v: SceneView | null) => ({
    eventRings: v?.look?.eventRings !== false,
    siteMarks: v?.look?.siteMarks === true,
    labels: v?.look?.labels !== false,
    crankRing: v?.look?.crankRing !== false,
  });

  function updateWorld(v: SceneView, now: number) {
    const river = riverStep(v.riverLevel);
    const key = `${layoutKey(v.city, v.phase)}|${river}`;
    if (key === lkey && world) return;
    lkey = key;
    const nw = layout(v.city, v.phase);
    nw.river = river;
    nw.sig += `|r${river}`;
    if (world && world.seed === nw.seed && world.land === nw.land) {
      const old = new Set(world.objs.map((o) => o.id));
      const fresh = nw.objs.filter((o) => !old.has(o.id) && !(o.k === 'house' && o.p & 2) && !['tree', 'palm', 'dam', 'stairs', 'bridge', 'scaffold', 'square', 'source', 'ruin'].includes(o.k));
      const houses = fresh.filter((o) => o.k === 'house');
      const step = houses.length > 1 ? Math.min(2, 20 / houses.length) : 0;
      let hi = 0;
      for (const o of fresh) {
        const delay = o.k === 'house' ? step * hi++ : 0;
        grow.set(o.id, { t0: now + delay, dur: o.k === 'house' ? 0.4 : 0.3, settle: 0 });
      }
      const last = fresh.filter((o) => o.k !== 'house').pop() ?? houses[0];
      // phase 1: the camera keeps the crank well and the first houses in view, new wells go off to the left (M9)
      // the frame stays put after a purchase (review H8: the town keeps its place in the picture); only a
      // piece that would grow outside the frame pulls the camera along
      world = nw;
      worldRev++;
      if (last && !moments.playing()) {
        const half = halfView(playZoom(v));
        const fr = v.phase >= 2 ? frontOf(v.phase, cam.z) : phaseFront(nw, v.phase, half, widePlate());
        cam.frontX = v.phase === 1 || Math.abs(last.x - fr) < half * 0.92 ? fr : last.x;
      }
    } else {
      grow.clear();
      world = nw;
      worldRev++;
      // a new world (load, new town): the play zoom is set with it (the zoom chosen before the world
      // existed could not see the village, review 3: the letter's town showed no well)
      const z0 = playZoom(v);
      if (!story && !userZoomed && cam.z !== z0) cam.setZoom(z0, now, false);
      cam.frontX = frontOf(v.phase, z0);
      if (!story) cam.cx = cam.frontX;
      autoDyInit = false;
    }
    cache.setWorld(nw);
    cam.ext = nw.ext;
  }

  function updateGrow(now: number) {
    const ns = new Set<number>();
    for (const [id, gr] of grow) {
      if (now < gr.t0 + gr.dur) ns.add(id);
      else if (!gr.settle) gr.settle = now;
    }
    if (ns.size !== skip.size || [...ns].some((i) => !skip.has(i))) {
      skip = ns;
      skipRev++;
    }
  }

  function drawGrowing(f: FX, now: number) {
    if (!world || !st) return;
    const sc = f.sc;
    for (const [id, gr] of grow) {
      const o = world.objs.find((x) => x.id === id);
      if (!o) { grow.delete(id); continue; }
      if (now < gr.t0) continue;
      const [a, b] = objSpan(o, sc);
      const Y = objBase(o, sc)[1];
      const s = objScale(o, sc);
      const top = Y - Math.round(o.h * s * 3) - 30;
      const bot = Y + (o.k === 'wheel' ? Math.round(sc.fg * 0.8) : Math.round(sc.fg * 0.5)) + 6;
      if (gr.settle) {
        const ready = layers.ready(cache, sc.z, a, b, Math.floor(top / 512), Math.floor(bot / 512));
        if (ready || now - gr.settle > 4) { grow.delete(id); continue; }
      }
      const spr = sprites.get(`g${id}:${sc.z}:${st.W}x${st.H}:${colors!.key}:${flat}:${sc.fg}`, a, top, b - a, bot - top, st.pitch, flat, colors!.day, colors!.night, (cg) => drawObj(cg, o, sc, world!));
      const p = Math.min(1, (now - gr.t0) / gr.dur);
      const e = p < 1 ? 1 + 2.7 * Math.pow(p - 1, 3) + 1.7 * Math.pow(p - 1, 2) : 1;
      const hgt = Y - top;
      const dy = Math.round((1 - Math.min(1.06, e)) * hgt);
      f.g.save();
      f.g.beginPath();
      f.g.rect(a, top - 20, b - a, Y - top + 20 + (o.k === 'wheel' ? bot - Y : 0));
      f.g.clip();
      f.g.drawImage(spr.img[f.night ? 1 : 0], spr.ox, spr.oy + dy);
      f.g.restore();
      if (p < 1 && !f.view.fewerEffects) for (let i = 0; i < 4; i++) px(f, a + ((b - a) * (i + 0.5)) / 4, Y - 2 - (i % 2) * 2, 2, 2, f.ink);
    }
  }

  function nightState(v: SceneView, now: number): { base: number; to: number; clip: number | null; alpha: number } {
    const want = v.night >= 0.5 ? 1 : 0;
    if (nightMode < 0) nightMode = want;
    if (!dusk && want !== nightMode) dusk = { from: nightMode, to: want, t0: now, dur: v.reducedMotion ? 0.6 : 4, fade: v.reducedMotion };
    if (dusk) {
      const p = (now - dusk.t0) / dusk.dur;
      if (p >= 1) {
        nightMode = dusk.to;
        dusk = null;
      } else if (dusk.fade) return { base: dusk.from, to: dusk.to, clip: 0, alpha: p };
      else return { base: dusk.from, to: dusk.to, clip: Math.round(st!.W * (1 - p)), alpha: 1 };
    }
    return { base: nightMode, to: nightMode, clip: null, alpha: 1 };
  }

  function addHitCss(Xw: number, Yw: number, rArt: number, t: HitTarget, prio: number, f: FX) {
    const c = cssPx();
    hits.push({ x: (Xw - f.camL) / c, y: (Yw - f.camT) / c, r: Math.max(22, rArt / c), t, prio });
  }

  // --- stage from the view (frame insets, ground line) ----------------------------------------------
  function scaleSig(s: Stage): string {
    const sc = scaleFor(0, s);
    return `${sc.S.toFixed(4)}|${sc.E.toFixed(4)}|${sc.B.toFixed(4)}|${sc.fg}|${sc.far}|${sc.band}`;
  }

  function applyFrame(v: SceneView) {
    if (!st) return;
    const art = (x: number) => Math.max(0, Math.round((x * st!.dpr) / st!.k));
    const fr = v.frame;
    const occl = Math.round((v.uiOccludeBottom * st.dpr) / st.k);
    // review 2 H2: on tall frames the ground line sits higher (a deep river bed below the town fills the
    // lower part), on wide frames it never drops into the bottom tenth (the river stays in the picture)
    let gAt = v.groundAt ?? null;
    if (gAt !== null && fr) {
      const fw = st.cssW - fr.left - fr.right;
      const fh = st.cssH - fr.top - Math.max(fr.bottom, v.uiOccludeBottom);
      gAt = Math.max(0.36, Math.min(gAt, fh > fw * 1.05 ? 0.52 : 0.66) - gLift);
      // review 3: the composed plate of phases 2-5 has its valley floor low in the frame (groundAt)
      if (v.phase >= 2 && !ending) gAt = fh > fw * 1.05 && fh < fw * 1.45 ? 0.76 : 0.8;
    }
    const comp = v.phase >= 2 && !ending;
    const n: Partial<Stage> = fr
      ? { fT: art(fr.top), fR: art(fr.right), fB: art(fr.bottom), fL: art(fr.left), gAt, occl, comp }
      : { fT: undefined, fR: undefined, fB: undefined, fL: undefined, gAt, occl, comp };
    if (n.fT === st.fT && n.fR === st.fR && n.fB === st.fB && n.fL === st.fL && n.gAt === st.gAt && n.occl === st.occl && n.comp === st.comp) return;
    const before = scaleSig(st);
    Object.assign(st, n);
    if (scaleSig(st) !== before) {
      cache.flush();
      sprites.clear();
      prevZ = -1;
    }
  }

  /** Half the framed width in metres at zoom z. */
  function halfView(z: number): number {
    if (!st) return 0;
    return framedRect(st)[2] / scaleFor(z, st).S / 2;
  }

  // --- composed plate (review 3): in phases 2-5 the camera picks the zoom and place where the town, its
  // water works and the goal fill the frame (subject share high, open terraced slope low), the ground
  // line at GROUND_AT of the frame so the river bank stays in front ----------------------------------
  let fitMemo: { key: string; zKey: string; z: number; cx: number } | null = null;
  const SUBJ = new Set(['house', 'alley', 'market', 'bath', 'newtown', 'plaza', 'castellum', 'tower', 'well', 'wheel', 'spring', 'pump', 'cistern', 'filter']);
  function groundAt(): number {
    if (!st) return 0.78;
    const [, , fw, fh] = framedRect(st);
    return fh > fw * 1.05 && fh < fw * 1.45 ? 0.76 : 0.8;
  }
  function goalX(w: World, ph: number): number | null {
    const ln = (k: string) => w.lines.find((l) => l.k === k);
    switch (ph) {
      case 2: return w.wellX;
      case 3: return ln('channel') ? w.castX : null;
      case 4: { const p = ln('pipe'); return p ? p.x1 : null; }
      // phase 5: where the aqueduct comes in over the open valley to the town (its arches stand free there)
      default: {
        const a = ln('aqueduct');
        if (!a) return null;
        let m = Infinity;
        for (const o of w.objs) if (o.k === 'house') m = Math.min(m, o.x - o.w / 2);
        return isFinite(m) ? Math.max(a.x0, m) : a.x1;
      }
    }
  }
  function fitShot(ph: number): { z: number; cx: number } | null {
    if (!world || !st || ph < 2) return null;
    const w = world;
    const sig = `${st.W}x${st.H}|${st.fT},${st.fR},${st.fB},${st.fL},${st.occl}|${ph}`;
    const key = `${sig}|${worldRev}`;
    if (fitMemo && fitMemo.key === key) return fitMemo;
    const [fx, fy, fw, fh] = framedRect(st);
    const gy = Math.round(fy + groundAt() * fh);
    // the camera stays over the town (and, in phase 2, its wells): the aqueduct and the water works
    // count where they stand in that picture
    let a = Infinity;
    let b = -Infinity;
    let n = 0;
    for (const o of w.objs) {
      if (!SUBJ.has(o.k)) continue;
      if ((o.k === 'well' || o.k === 'wheel' || o.k === 'cistern' || o.k === 'filter') && ph > 2) continue;
      if ((o.k === 'spring' || o.k === 'pump' || o.k === 'wheel') && ph >= 2) continue;
      if (o.k === 'house' || o.k === 'alley') n++;
      a = Math.min(a, o.x - o.w / 2);
      b = Math.max(b, o.x + o.w / 2);
    }
    if (!isFinite(a)) return null;
    const gx = goalX(w, ph);
    // the zoom is kept while the town grows a little (no jumps after every purchase)
    const zKey = `${sig}|${Math.round(Math.log2(1 + n) * 2)}`;
    const keepZ = fitMemo && fitMemo.zKey === zKey ? fitMemo.z : -9;
    const cell = Math.max(4, Math.round(8 * cssPx()));
    let best = { z: maxZoomFor(ph), cx: (a + b) / 2, score: -Infinity };
    // phase 2 (a village of a few houses at its wells) may come closer than the play zooms: two close-up
    // levels below z0 (half and a quarter of its width), so the village is the plate, not a strip in it
    // in phase 2 the village stays in the picture: the crank well and every lived-in house
    let va = Infinity;
    let vb = -Infinity;
    if (ph === 2) {
      va = w.wellX - 2.5;
      for (const o of w.objs) if (o.k === 'house' && !(o.p & 2)) { va = Math.min(va, o.x - o.w / 2 - 1); vb = Math.max(vb, o.x + o.w / 2 + 1); }
      // a narrow plate (phone portrait) that cannot hold it even at z0 keeps the well and the first house
      const h0 = houseObj(w, 0);
      // (review 3b: a tall phone plate comes closer and keeps the well and the first house)
      const zN = fh > fw * 1.6 ? -0.25 : 0;
      if (h0 && vb - va > (fw / scaleFor(zN, st).S) * 0.97) vb = h0.x + h0.w / 2 + 1;
    }
    // the widest house a plate may show, as a share of the frame width (narrow frames come closer)
    const fwCss = (fw * st.k) / st.dpr;
    // (phase 2: the village of a dozen houses may come a little closer)
    const hwMax = (fwCss < 520 ? 0.2 : fwCss < 900 ? 0.13 : 0.095) * (ph === 2 ? 1.5 : 1);
    const zs: number[] = [];
    for (let z = ph === 2 ? -1.5 : 0; z <= maxZoomFor(ph); z += z < 1 ? 0.25 : 0.5) zs.push(z);
    for (const z of zs) {
      if (keepZ > -9 && z !== keepZ) continue;
      const sc = scaleFor(z, st);
      const half = fw / sc.S / 2;
      if (ph === 2 && vb - va > 2 * half * 0.97 && z < 0) continue;
      const cands: number[] = [(a + b) / 2];
      if (gx !== null) for (const x of [gx, gx + half * 0.5, gx - half * 0.5]) if (x >= a - half * 0.3 && x <= b + half * 0.3) cands.push(x);
      const stp = Math.max(1, half * 0.4);
      for (let x = a + half * 0.7; x <= b - half * 0.7; x += stp) cands.push(x);
      if (ph === 2 && isFinite(vb)) { cands.length = 0; const m = (va + vb) / 2; const sl = Math.max(0, half - (vb - va) / 2); for (const t of [-1, -0.5, 0, 0.5, 1]) cands.push(m + t * sl); cands.push(va + half * 0.92, va + half * 0.97); }
      for (const cx of cands) {
        const camL = Math.round(cx * sc.S - frameCx(st));
        const c = composition(w, sc, camL, -gy, fx, fy, fw, fh, cell);
        const seen = gx !== null && gx * sc.S > camL + fx + fw * 0.08 && gx * sc.S < camL + fx + fw * 0.92;
        // a plate, not a wall of roofs (review 3b): the subject about half the picture, the whole town
        // height inside the frame with air and the far hills above it, a bank in front, and houses of an
        // engraving's size (not a close-up of three gables)
        const hw = (5.8 * sc.S * sc.B) / fw;
        const score = Math.min(c.subject, 0.55) - Math.max(0, c.subject - 0.62) * 1.5 - 1.1 * c.filler
          - Math.max(0, 0.1 - c.top) * 4 - Math.max(0, c.top - 0.3) * 1.2
          - Math.max(0, 0.1 - c.fore) * 2 - Math.max(0, c.fore - 0.32)
          - Math.max(0, 0.37 - c.subject) * 2 - Math.max(0, 0.42 - c.subject) * 3 + Math.min(c.town, 0.3) * 0.3 - Math.max(0, (ph === 2 ? 0.12 : 0.22) - c.town) * 3
          - Math.max(0, hw - hwMax) * 6
          + (seen ? 0.05 : 0) + 0.2 * Math.min(1, (2 * half) / Math.max(1, b - a)) - z * 0.004;
        if (score > best.score) best = { z, cx, score };
      }
    }
    fitMemo = { key, zKey, z: best.z, cx: best.cx };
    return fitMemo;
  }
  /** Camera centre of a phase at zoom z: the composed plate in phases 2-5, else the v2 phase front. */
  function frontOf(ph: number, z: number): number {
    const f = fitShot(ph);
    if (f && f.z === z) return f.cx;
    return phaseFront(world!, ph, halfView(z), widePlate());
  }

  /** A plate clearly wider than tall (PC, tablet and phone landscape): phase 1 shows the whole village. */
  function widePlate(): boolean {
    if (!st) return false;
    const [, , fw, fh] = framedRect(st);
    return fw > fh * 1.2;
  }

  function playZoom(v: SceneView, ph = v.phase): number {
    const fit = ph >= 2 ? fitShot(ph) : null;
    if (fit) return fit.z;
    let z = Math.min(maxZoomFor(ph), defaultZoom(ph, v.mobile, v.device));
    // phase 1: one step further out once the village no longer fits (review H3: new houses stay in view)
    if (ph <= 1 && world && st) {
      const [a, b] = villageSpan(world, widePlate());
      while (z < maxZoomFor(1) && halfView(z) * 2 < b - a) z += 0.25;
    }
    return z;
  }

  // --- story shots ------------------------------------------------------------------------------------
  /** Opening (plan v2 b.1): well and the three first houses fill about 3/4 of the framed width. */
  function openingShot(): { cx: number; z: number } | null {
    if (!world || !st) return null;
    const objs: Obj[] = [];
    const well = firstOf(world, 'well');
    if (well) objs.push(well);
    for (let i = 0; i < 3; i++) { const o = houseObj(world, i); if (o && !objs.includes(o)) objs.push(o); }
    if (!objs.length) return { cx: 5, z: 0 };
    const [, fy, fw, fh] = framedRect(st);
    // review 3b: a wide plate shows the whole village, the empty houses too (a place, not three gables)
    if (fw > fh * 1.2) for (const o of world.objs) if (o.k === 'house' && o.p & 2) objs.push(o);
    let best = { cx: 5, z: maxZoomFor(1) };
    let wFit: { cx: number; z: number } | null = null;
    let found = false;
    for (let z = 0; z <= 4; z += z < 2 ? 0.25 : 1) {
      const sc = scaleFor(z, st);
      let a = Infinity;
      let b = -Infinity;
      for (const o of objs) { const [x0, x1] = objSpan(o, sc); a = Math.min(a, x0); b = Math.max(b, x1); }
      // the master stands left of the well; keep a little room for her
      a -= Math.round(1.2 * sc.S);
      // review 3b: the roofs of the back rows stay below the cartouche (about a sixth of the frame)
      let top = 0;
      for (const o of objs) top = Math.min(top, objBox(o, sc)[1]);
      const fits = groundBase(st) + top >= fy + fh * 0.16;
      if (wFit && z > wFit.z + 0.5) break; // never much smaller than the width allows
      if (b - a <= fw * 0.94 && !wFit) wFit = { cx: (a + b) / 2 / sc.S, z };
      if (b - a <= fw * 0.94 && fits) { best = { cx: (a + b) / 2 / sc.S, z }; found = true; break; }
    }
    // a low plate (phone landscape) where the roofs cannot keep below the cartouche: the width decides
    if (!found && wFit) return wFit;
    return best;
  }

  function springShot(): { cx: number; z: number } {
    const L = LAND_SHAPE[world?.land ?? 'river'];
    const x = springSlot(L.chStart, 0) + 16;
    if (!st) return { cx: x, z: 2 };
    const [, , fw] = framedRect(st);
    for (let z = 0; z <= 5; z++) if (fw / scaleFor(z, st).S >= 84) return { cx: x, z };
    return { cx: x, z: 3 };
  }

  function storyActive(): boolean {
    return !!story && story.kind !== 'toPlay';
  }

  function updateStory(v: SceneView, now: number) {
    if (!story) return;
    if (story.kind === 'opening') {
      const s = openingShot();
      if (s) {
        if (cam.z !== s.z) cam.setZoom(s.z, now, false);
        cam.tween = null;
        cam.cx = s.cx;
        cam.dy = 0;
      }
      return;
    }
    if (story.kind === 'toPlay') {
      if (now - story.t0 > 0.35) story = null;
      return;
    }
    // spring: there, hold, back (reduced motion: hard cuts)
    const t = (now - story.t0) / story.dur;
    const go = 0.32;
    const back = 0.7;
    if (t >= 1) {
      cam.tween = null;
      cam.cx = story.back.cx;
      if (cam.z !== story.back.z) cam.setZoom(story.back.z, now, !v.reducedMotion);
      cam.lastInput = now;
      story = null;
      return;
    }
    const ease = (p: number) => (p < 0.5 ? 2 * p * p : 1 - Math.pow(-2 * p + 2, 2) / 2);
    let p: number;
    if (v.reducedMotion) p = t < back ? 1 : 0;
    else if (t < go) p = ease(t / go);
    else if (t < back) p = 1;
    else p = 1 - ease((t - back) / (1 - back));
    const z = p > 0.5 ? story.to.z : story.back.z;
    if (cam.z !== z) cam.setZoom(z, now, !v.reducedMotion);
    cam.tween = null;
    cam.cx = story.back.cx + (story.to.cx - story.back.cx) * p;
  }

  // --- vertical framing (sky rule, keep-clear) -----------------------------------------------------------
  function frameVertical(v: SceneView, sc: Scale, dt: number, par: number): { sky: number; top: number; settled: boolean; town: number } {
    if (!world || !st) return { sky: 0, top: 0, settled: false, town: 1 };
    const [fx, fy, fw, fh] = framedRect(st);
    const base = groundBase(st);
    const camL = Math.round(cam.cx * sc.S - frameCx(st));
    const sk = skyline(world, sc, camL + fx, camL + fx + fw, Math.round(camL * par), camL);
    const topNear = minIn(sk.near, 0, sk.near.length - 1);
    const topFar = minIn(sk.far, 0, sk.far.length - 1);
    const top = Math.min(topNear, topFar);
    let want = autoDy;
    if (!held() && story?.kind !== 'opening') {
      const userDy = Math.round(cam.dy);
      const dyMax = fy + SKY_AIM * fh - (base + userDy + top);
      let dyMin = -Infinity;
      const c = cssPx();
      for (const r of v.keepClear ?? []) {
        const rx = (r.x * 1) * c;
        const ry = r.y * c;
        const rw = r.w * c;
        const rh = r.h * c;
        if (ry + rh > fy + fh * 0.5) continue; // only the sky-side areas (cartouche, chapter line)
        const i0 = Math.floor((rx - fx) / sk.step);
        const i1 = Math.ceil((rx + rw - fx) / sk.step);
        if (i1 < 0 || i0 >= sk.near.length) continue;
        const tk = minIn(sk.near, i0, i1);
        if (!isFinite(tk)) continue;
        dyMin = Math.max(dyMin, ry + rh + 3 - (base + userDy + tk));
      }
      if (world.phase >= 2 && !userZoomed) {
        // review 3: the composed plate: the valley floor at groundAt() of the frame (the bank and the
        // river in front, about a fifth), the town above it; if its top leaves too much sky the picture
        // moves up by at most 8 % of the frame
        let d = Math.round(fy + groundAt() * fh - (base + userDy));
        const dyNear = fy + SKY_AIM * fh - (base + userDy + topNear);
        // (phase 2: at most 4 %, the small village keeps its bank in front, not a wide river bed)
        // (never more sky than the sky rule allows, SKY_MAX)
        const dyCap = fy + (SKY_MAX - 0.012) * fh - (base + userDy + topNear);
        if (d > dyNear) d = Math.max(dyNear, Math.min(d - Math.round((world.phase === 2 ? 0.04 : 0.08) * fh), dyCap));
        // tall roofs keep off the cartouche, but the plate moves down by at most 6 % for them
        if (d < dyMin) d = Math.min(dyMin, d + Math.round(0.06 * fh));
        // the sky rule wins over the roofs' keep-off (the cartouche sits on its cloud bank)
        d = Math.min(d, Math.max(dyCap, Math.round(fy + groundAt() * fh - (base + userDy)) - Math.round(0.12 * fh)));
        want = d;
        if (!autoDyInit || v.reducedMotion) { autoDy = want; autoDyInit = true; }
        else autoDy += (want - autoDy) * (1 - Math.exp(-dt * 4));
        if (Math.abs(want - autoDy) < 0.5) autoDy = want;
        const groundY = base + Math.round(cam.dy) + Math.round(autoDy);
        const sky = Math.max(0, Math.min(1, (groundY + topNear - fy) / fh));
        const town = (groundY + groundYAt(world, Math.round(cam.cx * sc.S), sc) - fy) / fh;
        return { sky, top, settled: Math.abs(want - autoDy) < 1, town };
      }
      // the town's own ground at the centre of the view sits where the plan wants the ground line
      // (review H8: on a phone in phase 3 the town, not the slope below it, fills the frame)
      const tg = groundYAt(world, Math.round(cam.cx * sc.S), sc);
      // the town (on its hill) no lower than about 3/4, on tall plates about 2/3, so the slope and the river bed fill
      // the lower part instead of a wall of distant ranges above a thin town (review: empty band, phase 3)
      const gA = Math.min(st.gAt ?? 0.66, fh > fw * 1.15 ? 0.68 : 0.74);
      let dy = Math.max(0, Math.round(fy + gA * fh - (base + userDy + tg)));
      if (dy > dyMax) dy = dyMax;
      if (dy < dyMin) dy = Math.min(dyMin, dyMax);
      // the ground line stays inside the frame: between 30 % and the frame bottom
      const lo = fy + fh * Math.max(0.3, gA - 0.12) - (base + userDy);
      const hi = fy + fh * 0.93 - (base + userDy);
      want = Math.max(lo, Math.min(hi, dy));
      if (!autoDyInit || v.reducedMotion) { autoDy = want; autoDyInit = true; }
      else autoDy += (want - autoDy) * (1 - Math.exp(-dt * 4));
      if (Math.abs(want - autoDy) < 0.5) autoDy = want;
    }
    const groundY = base + Math.round(cam.dy) + Math.round(autoDy);
    // review 2 H2: the empty paper is measured from the highest building or near terrain mass; the far
    // ranges are backdrop and do not count as "no sky"
    const sky = Math.max(0, Math.min(1, (groundY + topNear - fy) / fh));
    // where the town stands (its ground at the centre of the view), as a fraction of the framed height
    const town = (groundY + groundYAt(world, Math.round(cam.cx * sc.S), sc) - fy) / fh;
    return { sky, top, settled: Math.abs(want - autoDy) < 1, town };
  }

  // --- build sites ------------------------------------------------------------------------------------
  function siteBox(sp: SiteSpec, sc: Scale): [number, number, number, number] {
    const w = world!;
    if (sp.k === 'section' || sp.k === 'line') {
      const a = Math.round((sp.x - sp.w / 2) * sc.S);
      const b = Math.round((sp.x + sp.w / 2) * sc.S);
      const gy = Math.max(-ey(elev(w.land, sp.x - sp.w / 2), sc), -ey(elev(w.land, sp.x + sp.w / 2), sc));
      let top: number;
      if (sp.k === 'section') {
        const ch = w.lines.find((l) => l.k === 'channel');
        if (ch) top = Math.min(rimY(ch, a, sc), rimY(ch, b, sc));
        else {
          const L = LAND_SHAPE[w.land];
          const x1 = castXOf(w.land);
          const e1 = elev(w.land, x1) + 5;
          const e0 = Math.max(elev(w.land, L.chStart) + 3, e1 + 4);
          const ea = e0 + ((e1 - e0) * (sp.x - sp.w / 2 - L.chStart)) / (x1 - L.chStart);
          top = -ey(ea, sc);
        }
      } else top = -ey(sp.e + sp.h, sc);
      return [a, top, Math.max(2, b - a), Math.max(2, gy - top)];
    }
    if (sp.k === 'figure') {
      const s = sc.S * sc.B;
      const X = Math.round(sp.x * sc.S);
      const Y = -ey(sp.e, sc);
      const w2 = Math.max(4, sp.w * s);
      const h = Math.max(4, sp.h * s);
      return [X - w2 / 2, Y - h, w2, h];
    }
    const o: Obj = { id: -1, k: sp.k, x: sp.x, e: sp.e, w: sp.w, h: sp.h, row: sp.row, v: 0.5, p: 0 };
    const b = objBox(o, sc);
    if (sp.k === 'wheel') {
      // the wheel stands at the trickle deep in the bed: its footprint is the wheel and its frame
      const X = Math.round(sp.x * sc.S);
      const wg = wheelGeom(o, sc, X);
      return [Math.round(X - wg.r), wg.top - 4, Math.round(wg.r * 2 + wg.tw * 2), wg.bed - wg.top + 4];
    }
    return b;
  }

  let siteCache: { key: string; specs: SiteSpec[] } | null = null;
  function specs(): SiteSpec[] {
    if (!view) return [];
    const c = view.city;
    const key = `${layoutKey(c, view.phase)}|${c.life >= 0 ? Math.floor(Math.log10(1 + c.life) * 50) : 0}|${c.sections}|${c.count.channel}`;
    if (!siteCache || siteCache.key !== key) siteCache = { key, specs: siteSpecs(c) };
    return siteCache.specs;
  }

  /** Where the stake of a site stands and how high its rod reaches (world art px): the rod rises from the
   *  plot to just above the roofs over the span of the price sign, so the UI's sign (hung at the rod's
   *  top, CSS px x - 10 .. x + 90, bottom 30 px above it) never covers a house or a well (review H3). */
  let rodCache: { key: string; rods: Map<string, { X: number; foot: number; top: number }> } | null = null;
  function siteRods(f: FX): Map<string, { X: number; foot: number; top: number }> {
    const key = `${worldRev}:${f.camL}:${f.camT}:${f.sc.z}:${specs().length}`;
    if (rodCache && rodCache.key === key) return rodCache.rods;
    const rods = new Map<string, { X: number; foot: number; top: number }>();
    const c = f.cssPx;
    // tops of the buildings and channel lines (not the hills behind), world art px
    const boxes: [number, number, number][] = [];
    for (const o of world!.objs) {
      if (o.k === 'tree' || o.k === 'palm' || o.k === 'stone' || o.k === 'treatment' || o.k === 'plaza' || o.k === 'square') continue;
      const [ox, oy, ow] = objBox(o, f.sc);
      if (ox + ow < f.camL - 200 * c || ox > f.camL + f.W + 200 * c) continue;
      boxes.push([ox, ox + ow, oy]);
    }
    const lineTop = (xa: number, xb: number) => {
      let t = Infinity;
      for (const l of world!.lines) {
        const [ca, cb] = lineCols(l, f.sc);
        if (cb < xa || ca > xb) continue;
        for (const xx of [Math.max(xa, ca), Math.min(xb, cb)]) t = Math.min(t, rimY(l, xx, f.sc) - 4);
      }
      return t;
    };
    for (const sp of specs()) {
      const [bx, by, bw, bh] = siteBox(sp, f.sc);
      const X = Math.round(bx + Math.min(bw * 0.25, 6 * c));
      const foot = Math.round(by + bh);
      const xa = X - Math.round(12 * c);
      const xb = X + Math.round(96 * c);
      let roof = lineTop(xa, xb);
      for (const [a, b2, t] of boxes) if (b2 >= xa && a <= xb && t < roof) roof = t;
      // sign bottom (30 css px above the rod top) clears the roofs by 6 css px
      let top = Math.min(by - Math.round(4 * c), (isFinite(roof) ? roof : by) + Math.round(24 * c));
      top = Math.min(top, foot - Math.round(18 * c));
      rods.set(sp.type, { X, foot, top: Math.round(top) });
    }
    rodCache = { key, rods };
    return rods;
  }

  function drawSites(f: FX) {
    const v = f.view;
    if (!look(v).siteMarks || !v.sites?.length) return;
    const want = new Set(v.sites);
    const c = f.cssPx;
    const lw = Math.max(1, Math.round(1.5 * c));
    const dash = Math.max(2, Math.round(4 * c));
    const gap = Math.max(2, Math.round(3 * c));
    const rods = siteRods(f);
    for (const sp of specs()) {
      if (!want.has(sp.type)) continue;
      const [bx, by, bw, bh] = siteBox(sp, f.sc).map(Math.round) as [number, number, number, number];
      if (bx + bw < f.camL - 20 || bx > f.camL + f.W + 20) continue;
      const seg = (x0: number, y0: number, len: number, horiz: boolean) => {
        for (let t = 0; t < len; t += dash + gap) {
          const l = Math.min(dash, len - t);
          if (horiz) px(f, x0 + t, y0, l, lw, f.ink);
          else px(f, x0, y0 + t, lw, l, f.ink);
        }
      };
      // dashed footprint of the coming building; a plot behind the front row shows only its ground line
      // (its outline would run across the houses in front)
      if (sp.row <= 0 || sp.k === 'section' || sp.k === 'line') {
        seg(bx, by, bw, true);
        seg(bx, by, bh, false);
        seg(bx + bw - lw, by, bh, false);
      }
      seg(bx, by + bh - lw, bw, true);
      // surveyor's rod: banded ink and paper, from the plot up to where the sign hangs, a crossbar on top
      const r = rods.get(sp.type);
      if (!r) continue;
      const rw = Math.max(2, Math.round(2 * c));
      const band = Math.max(3, Math.round(6 * c));
      for (let y = r.top, i = 0; y < r.foot; y += band, i++) {
        const hgt = Math.min(band, r.foot - y);
        if (i % 2 === 0) px(f, r.X, y, rw, hgt, f.ink);
        else {
          px(f, r.X, y, 1, hgt, f.ink);
          px(f, r.X + rw - 1, y, 1, hgt, f.ink);
        }
      }
      px(f, r.X - Math.round(5 * c), r.top, Math.round(10 * c) + rw, Math.max(1, Math.round(c)), f.ink);
      // a peg at the other corner and the string between
      const ph = Math.max(4, Math.round(7 * c));
      const pxr = bx + bw - Math.round(2 * c);
      px(f, pxr, r.foot - ph, rw, ph, f.ink);
      const y0 = r.foot - Math.round(ph * 0.8);
      for (let x = r.X + rw; x < pxr; x++) {
        const t = (x - r.X) / Math.max(1, pxr - r.X);
        const sag = Math.round(Math.sin(t * Math.PI) * 2 * c);
        f.g.fillStyle = f.ink;
        f.g.fillRect(x, y0 + sag, 1, 1);
      }
    }
  }

  function siteList(): BuildSite[] {
    if (!lastFx || !world || !st) return [];
    const f = lastFx;
    const c = cssPx();
    const [fx, fy, fw, fh] = framedRect(st);
    const kc = view?.keepClear ?? [];
    const rods = siteRods(f);
    return specs().map((sp) => {
      const [bx, by, bw, bh] = siteBox(sp, f.sc);
      const r = rods.get(sp.type);
      const ax = r ? r.X + 1 : bx;
      const ay = r ? r.top : by + bh;
      const x = (ax - f.camL) / c;
      const y = (ay - f.camT) / c;
      const box: Rect = { x: (bx - f.camL) / c, y: (by - f.camT) / c, w: bw / c, h: bh / c };
      const onScreen = x >= fx / c && x <= (fx + fw) / c && y >= fy / c && y <= (fy + fh) / c && x >= 0 && y >= 0 && x <= st!.cssW && y <= st!.cssH;
      const covered = kc.some((r2) => x >= r2.x && x <= r2.x + r2.w && y - 30 >= r2.y - 40 && y - 30 <= r2.y + r2.h);
      return { type: sp.type, lane: sp.lane, x, y, box, world: { x: sp.x, y: sp.e }, onScreen, covered };
    });
  }

  // --- cues -------------------------------------------------------------------------------------------
  function drawCues(f: FX, now: number) {
    if (!world) return;
    const c = f.cssPx;
    if (now - crankGlint < 1 / 12 + 0.001) {
      const well = firstOf(world, 'well');
      if (well) {
        const s = objScale(well, f.sc);
        const [X, Y] = objBase(well, f.sc);
        const W = well.w * s;
        const fh = well.h * s;
        const cx = Math.round(X + W * 0.42);
        const cy = Math.round(Y - fh);
        const r = Math.max(Math.round(3 * c), Math.round(0.7 * s));
        px(f, cx - r, cy - r, 2 * r + 1, 2 * r + 1, f.ink);
        const cr = Math.max(2, Math.round(0.45 * s));
        for (let i = 0; i <= cr; i++) px(f, cx + Math.round(i * 1.3), cy + i, Math.max(1, Math.round(c)), Math.max(1, Math.round(c)), f.paper);
      }
    }
    if (jug) {
      const t = now - jug.t0;
      if (t > 0.7) jug = null;
      else drawJugWobble(f, world, jug.house, f.view.reducedMotion ? 1 : t);
    }
    if (door) {
      const t = now - door.t0;
      if (t > 6) door = null;
      else {
        const o = houseObj(world, door.house);
        if (o) {
          const s = objScale(o, f.sc);
          let [X, Y] = objBase(o, f.sc);
          if (o.p & 1) Y -= Math.round(2.2 * s * f.sc.E);
          const wpx = o.w * s;
          const hpx = o.h * s;
          const x0 = Math.round(X - wpx / 2);
          const dw = Math.max(1, Math.round(wpx * 0.16));
          const dh = Math.max(2, Math.round(hpx * 0.42));
          const dx = Math.round(x0 + wpx * (0.22 + 0.1 * o.v));
          if (dw >= 3) {
            // open door: the dark opening stays, the leaf swings out to the left as a thin bright panel
            px(f, dx - Math.max(1, Math.round(dw * 0.45)), Y - dh, Math.max(1, Math.round(dw * 0.45)), dh, f.paper);
            px(f, dx - Math.max(1, Math.round(dw * 0.45)), Y - dh, 1, dh, f.ink);
            px(f, dx - Math.max(1, Math.round(dw * 0.45)), Y - dh, Math.max(1, Math.round(dw * 0.45)), 1, f.ink);
          }
        }
      }
    }
  }

  /** The spring glints in the far hills (plan v2 a.1, R2-3): every 2 s for 2 frames (12 fps). It sits on
   *  the far hillside (springFarX, springDrop below the ridge), placed once by the opening shot. */
  let springDrop = 0;
  let springCss: { x: number; y: number } | null = null;
  function drawSpringGlint(f: FX, par: number, now: number) {
    springCss = null;
    if (!world || !st || springFarX === null) return;
    if (world.objs.some((o) => o.k === 'spring')) return;
    const fL = Math.round(f.camL * par);
    const xs = springFarX - fL; // screen column
    if (xs < 4 || xs > f.W - 4) return;
    const scale = farScale(f.sc);
    const seg = Math.round(900 * scale);
    const land = farLand(world.land, world.league, springFarX, seg).land;
    const X = f.camL + xs;
    const ridge = -farLift(f.sc, farProfile(land, springFarX, scale), land);
    // a little larger on big screens, so it reads at a glance
    const c = f.cssPx * (st.cssW >= 1000 ? 1.5 : st.cssW >= 700 ? 1.25 : 1);
    const y0 = Math.min(ridge + springDrop, -Math.round(44 * c));
    springCss = { x: xs / c, y: (y0 - f.camT) / c };
    // the spring as a small engraving (review H2): a rock face with a dark cleft, a waterfall into a pool,
    // the broken arches of the old aqueduct beside it and two cypresses
    const k = `spring:${Math.round(c * 100)}:${f.view.clearSurfaces ? 1 : 0}`;
    const e = f.sprites.get(k, Math.round(-40 * c), Math.round(-12 * c), Math.round(84 * c), Math.round(44 * c), f.sc.pitch, f.view.clearSurfaces, f.day, f.nightPal, (g) => paintSpring(g, c, f.sc.u ?? 1));
    f.g.drawImage(e.img[f.night ? 1 : 0], X + e.ox, y0 + e.oy);
    const fr = Math.floor(now * 12) % 24;
    const on = f.view.reducedMotion ? true : fr < 2;
    if (on) {
      // glint on the pool: a small four-pointed star in water colour with a paper centre
      const gx = X + Math.round(3 * c);
      const gy = y0 + Math.round(23 * c);
      const r = Math.max(3, Math.round(5 * c));
      const lw = Math.max(1, Math.round(c));
      px(f, gx - r, gy, 2 * r + lw, lw, f.water);
      px(f, gx, gy - r, lw, 2 * r + lw, f.water);
      px(f, gx - lw, gy - lw, 3 * lw, 3 * lw, f.paper);
    }
  }

  function placeSpringGlint(sc: Scale, par: number, camL: number) {
    if (!st || !world) return;
    const [fx, fy, fw] = framedRect(st);
    const c = cssPx();
    const fL = Math.round(camL * par);
    const scale = farScale(sc);
    const seg = Math.round(900 * scale);
    const kc = view?.keepClear ?? [];
    const groundY = groundBase(st) + Math.round(cam.dy) + Math.round(autoDy);
    let best: { x: number; drop: number; score: number } | null = null;
    for (const fr of [0.12, 0.2, 0.88, 0.8, 0.3, 0.7, 0.06, 0.94]) {
      const xs = Math.round(fx + fw * fr);
      const Xf = fL + xs;
      const land = farLand(world.land, world.league, Xf, seg).land;
      const ridgeY = groundY - farLift(sc, farProfile(land, Xf, scale), land);
      // just below the ridge band, and below any keep-clear area over this column
      let y = Math.max(ridgeY + Math.round(34 * c), fy + Math.round(20 * c));
      const xc = xs / c;
      for (const r of kc) if (xc >= r.x - 14 && xc <= r.x + r.w + 14 && r.y * c < groundY) y = Math.max(y, Math.round((r.y + r.h + 10) * c));
      if (y > groundY - Math.round(40 * c)) continue;
      const score = y - ridgeY;
      if (!best || score < best.score) best = { x: Xf, drop: y - ridgeY, score };
    }
    if (best) { springFarX = best.x; springDrop = best.drop; }
    else { springFarX = fL + Math.round(fx + fw * 0.12); springDrop = Math.round(34 * c); }
  }

  function newBackdrop(): Backdrop {
    const far = makeCanvas(1, 1) as HTMLCanvasElement;
    const near = makeCanvas(1, 1) as HTMLCanvasElement;
    const gf = far.getContext('2d', { alpha: false }) as CanvasRenderingContext2D;
    const gn = near.getContext('2d') as CanvasRenderingContext2D;
    return { far, near, gf, gn, state: '', seen: '', still: 0, fx0: 0, nx0: 0, y0: 0, w: 0, h: 0 };
  }

  function resetCtx(c: CanvasRenderingContext2D) {
    c.setTransform(1, 0, 0, 1, 0, 0);
    c.globalAlpha = 1;
    c.imageSmoothingEnabled = false;
  }

  /** Compose the backdrop for the current view (exactly the stage: a larger source image is slower to copy). */
  function buildBackdrop(b: Backdrop, state: string, fL: number, camL: number, camT: number, mode: number, paper: string) {
    if (!st || !world) return;
    const w = st.W;
    const h = st.H;
    if (b.far.width !== w || b.far.height !== h) {
      for (const c of [b.far, b.near]) { c.width = w; c.height = h; }
    }
    b.fx0 = fL;
    b.nx0 = camL;
    b.y0 = camT;
    b.w = w;
    b.h = h;
    resetCtx(b.gf);
    resetCtx(b.gn);
    b.gf.fillStyle = paper;
    b.gf.fillRect(0, 0, w, h);
    layers.compose(b.gf, st, cache, world, cam.z, mode, 'far', b.fx0, b.y0, w, h, paper);
    b.gn.clearRect(0, 0, w, h);
    layers.compose(b.gn, st, cache, world, cam.z, mode, 'near', b.nx0, b.y0, w, h, paper);
    b.state = state;
    backdropBuilds++;
  }

  /** Draw the tiles that changed (keys) again into the backdrop. */
  function patchBackdrop(b: Backdrop, keys: string[], mode: number, paper: string) {
    if (!st || !world) return;
    const only = new Set(keys);
    resetCtx(b.gf);
    resetCtx(b.gn);
    layers.compose(b.gf, st, cache, world, cam.z, mode, 'far', b.fx0, b.y0, b.w, b.h, paper, only);
    layers.compose(b.gn, st, cache, world, cam.z, mode, 'near', b.nx0, b.y0, b.w, b.h, paper, only);
  }

  // --- frame ------------------------------------------------------------------------------------------
  function frame(v: SceneView, dt: number) {
    view = v;
    if (!st) return;
    const now = v.now;
    lastNow = now;
    const ck = paletteKey(v.palette);
    if (!colors || colors.key !== ck) {
      colors = stageColors(v.palette);
      cache.setPalette(colors.day, colors.night);
      sprites.clear();
      ending = ending ? { ...ending, e: null } : null;
    }
    vig.palette = v.palette;
    vig.flat = v.clearSurfaces;
    if (v.clearSurfaces !== flat) {
      flat = v.clearSurfaces;
      cache.flush();
      sprites.clear();
    }
    if (v.phase !== phase) {
      phase = v.phase;
      userZoomed = false;
      gLift = 0;
      // the phase moment normally moves the camera; without one (load, debug jump) the zoom follows here
      if (world && st && !storyActive()) { const z = playZoom(v); pendingZoom = { z, front: frontOf(phase, z) }; }
    }
    updateWorld(v, now);
    updateGrow(now);
    if (!world) return;
    if (ending) { drawEnding(v, now); return; }
    cast.update(v.cast, now);
    moments.update(now, v.reducedMotion);
    for (const k of moments.ended.splice(0)) if (k === 'firstWater') figures.people0 = 0;
    const mz = maxZoomFor(phase);
    if (cam.z > mz && !storyActive()) cam.setZoom(mz, now);
    let front: number | null = null;
    let plazaOn = world.firstWater;
    const m = moments.cur;
    let sc = scaleFor(cam.z, st);
    if (m) {
      const t = now - m.t0;
      if (m.kind === 'firstWater') {
        const ch = world.lines.find((l) => l.k === 'channel');
        if (ch) {
          const p = v.reducedMotion ? 1 : Math.min(1, t / 4);
          cam.tween = null;
          cam.cx = ch.x0 + (ch.x1 + 20 - ch.x0) * p;
          const [ca, cb] = lineCols(ch, sc);
          front = ca + (cb - ca) * p;
          plazaOn = t >= 4 || v.reducedMotion;
          if (plazaOn && !figures.people0) figures.people0 = now;
        }
      } else if (m.kind === 'phase' && t < 0.05 && !storyActive()) {
        const z = playZoom(v, m.data || phase);
        if (held()) pendingZoom = { z, front: frontOf(m.data || phase, z) };
        else {
          cam.setZoom(z, now, !v.reducedMotion);
          cam.frontX = frontOf(m.data || phase, z);
          cam.lastInput = -1e9;
          userZoomed = false;
        }
      }
    }
    if (pendingZoom && !held() && !storyActive()) {
      cam.setZoom(pendingZoom.z, now, !v.reducedMotion);
      cam.frontX = pendingZoom.front;
      cam.lastInput = -1e9;
      pendingZoom = null;
    }
    // review 3: the composed plate follows the town as it grows (zoom kept within a size bucket)
    if (phase >= 2 && !userZoomed && !storyActive() && !held() && !m && !pendingZoom && cam.fade(now) >= 1) {
      const f = fitShot(phase);
      if (f && f.z !== cam.z) {
        cam.setZoom(f.z, now, !v.reducedMotion);
        cam.frontX = f.cx;
      } else if (f && Math.abs(f.cx - cam.frontX) > halfView(cam.z) * 0.1) cam.frontX = f.cx;
    }
    updateStory(v, now);
    sc = scaleFor(cam.z, st);
    const [fx, fy, fw, fh] = framedRect(st);
    const follow = (!m || m.kind !== 'firstWater') && !held() && !story;
    cam.update(now, dt, follow, fw / sc.S / 2);
    layers.invalidate(`${worldRev}:${skipRev}:${flat}`);
    const par = v.reducedMotion || v.fewerEffects ? 1 : 0.3;
    const fv = frameVertical(v, sc, dt, par);
    // sky rule: moving the picture up was not enough, so the camera goes one step closer (not after the
    // player chose a zoom, not during story shots or a hold)
    // phase 1: never closer than the zoom that holds the crank well and the village (review 2 H3)
    const zMin = phase <= 1 ? playZoom(v) : Math.max(0, playZoom(v) - 3);
    if (phase <= 1 && fv.sky > SKY_MAX && fv.settled && !userZoomed && !story && !held() && !m && cam.z > zMin && cam.fade(now) >= 1) {
      cam.setZoom(cam.z - 1, now, !v.reducedMotion);
      // the frame keeps the phase's subject (well and town) at the new width
      cam.frontX = frontOf(phase, cam.z);
    } else if (phase >= 2 && userZoomed && fv.sky > SKY_MAX && fv.settled && !userZoomed && !story && !held() && !m && cam.fade(now) >= 1 && gLift < 0.26) {
      // the closest zoom is reached: the town moves up and the river bed below it grows instead
      gLift = Math.min(0.26, gLift + fv.sky - SKY_AIM + 0.02);
    }

    const W = st.W;
    const H = st.H;
    const k = 1; // canvas backing store = art pixels
    const ground = groundBase(st) + Math.round(cam.dy) + Math.round(autoDy);
    lastGround = ground;
    const cxOff = frameCx(st);
    const ns = nightState(v, now);
    const fade = cam.fade(now);
    // dynamic layer in world art coordinates
    const camL = Math.round(cam.cx * sc.S - cxOff);
    const paperCss = css(ns.base ? colors.nPaper : colors.paper);
    // the backdrop is used when only one level is drawn, opaque, in one light (no crossfade, no fallback
    // level, no dusk line); it is (re)built once the view has stayed the same for BACKDROP_STILL frames
    const fL = Math.round(camL * par);
    const camTi = Math.round(-ground);
    let bd: Backdrop | null = null;
    const changed = cache.takeChanged();
    if (backdropOn && fade >= 1 && ns.to === ns.base && !(layers.missing > 0 && prevZ >= 0 && prevZ !== cam.z)) {
      const state = `${cam.z}|${par}|${ns.base}|${paperCss}|${W}x${H}|${layers.nearTop(world, cam.z, st)}|${cache.gen}`;
      const b = backdrop ?? (backdrop = newBackdrop());
      const inside = fL === b.fx0 && camL === b.nx0 && camTi === b.y0 && b.w === W && b.h === H;
      if (b.state === state && inside) {
        bd = b;
        // tiles that came or changed since (a building finished growing, a pending tile arrived)
        if (changed.length) patchBackdrop(b, changed, ns.base, paperCss);
      } else {
        // not while the camera glides: then the tiles are drawn as before
        const at = `${state}|${fL}|${camL}|${camTi}`;
        if (b.seen === at) b.still++;
        else { b.seen = at; b.still = 1; }
        if (b.still >= BACKDROP_STILL) {
          buildBackdrop(b, state, fL, camL, camTi, ns.base, paperCss);
          bd = b;
        }
      }
    }
    g.setTransform(1, 0, 0, 1, 0, 0);
    g.imageSmoothingEnabled = false;
    if (!bd) {
      g.fillStyle = paperCss;
      g.fillRect(0, 0, canvas.width, canvas.height);
    }
    const camT = -ground;
    const night = (ns.to !== ns.base ? (ns.clip !== null && ns.clip < W / 2 ? ns.to : ns.alpha > 0.5 ? ns.to : ns.base) : ns.base) === 1;
    const f: FX = {
      g, sc, w: world, camL, camT, W, H, t: now, view: v,
      ink: css(night ? colors.nInk : colors.ink), paper: css(night ? colors.nPaper : colors.paper),
      water: css(colors.water), glint: css(night ? colors.nInk : colors.paper), night, sprites,
      day: colors.day, nightPal: colors.night, cssPx: cssPx(), plazaOn, front,
    };
    if (m?.kind === 'complete') f.plazaOn = true;
    if (v.frame || v.keepClear) {
      let top = fy;
      for (const r of v.keepClear ?? []) if ((r.y + r.h) * cssPx() < fy + fh * 0.4) top = Math.max(top, Math.round((r.y + r.h) * cssPx()));
      f.skyTop = top - Math.round(f.H * 0.04);
    }
    hits = [];
    anchors = [];
    if (springFarX === null || story?.kind === 'opening') placeSpringGlint(sc, par, camL);
    // behind the near layer (so buildings stand in front): the cloud banks under the UI's sky-side
    // text, the decorative clouds and the distant spring
    const behind = () => {
      g.setTransform(k, 0, 0, k, -camL * k, -camT * k);
      g.globalAlpha = 1;
      drawCloudBanks(f, v.keepClear ?? [], fy + fh * 0.42);
      sky.drawDecor(f);
      drawSpringGlint(f, par, now);
    };
    const drawAll = (mode: number, clipX: number | null, alpha: number, request: boolean) => {
      if (fade < 1 && cam.fromZ >= 0) {
        const q = Math.pow(2, cam.fromZ - cam.z);
        layers.draw(g, st!, cache, world!, skip, flat, { z: cam.fromZ, cx: cam.cx, cxOff, ground, q, alpha, mode, clipX, request: false, parallax: par });
      }
      // fallback: previous zoom level scaled underneath while tiles are pending
      if (layers.missing > 0 && prevZ >= 0 && prevZ !== cam.z) {
        layers.draw(g, st!, cache, world!, skip, flat, { z: prevZ, cx: cam.cx, cxOff, ground, q: Math.pow(2, prevZ - cam.z), alpha, mode, clipX, request: false, parallax: par });
      }
      layers.draw(g, st!, cache, world!, skip, flat, { z: cam.z, cx: cam.cx, cxOff, ground, q: 1, alpha: fade < 1 ? alpha * fade : alpha, mode, clipX, request, parallax: par, between: request ? behind : undefined });
    };
    backdropUsed = !!bd;
    if (bd) {
      // tile requests and the missing count as when drawing
      layers.draw(g, st, cache, world, skip, flat, { z: cam.z, cx: cam.cx, cxOff, ground, q: 1, alpha: 1, mode: ns.base, clipX: null, request: true, parallax: par, paint: false });
      g.drawImage(bd.far, 0, 0);
      g.save();
      behind();
      g.restore();
      g.drawImage(bd.near, 0, 0);
    } else {
      drawAll(ns.base, null, 1, true);
      if (ns.to !== ns.base) drawAll(ns.to, ns.clip, ns.alpha, false);
    }
    if (layers.missing === 0 && fade >= 1) prevZ = cam.z;
    // idle prefetch of the next zoom level (zoom out) and night tiles come with every tile
    if (!cache.busy() && cache.room() && layers.missing === 0 && cam.z < mz) {
      layers.draw(g, st, cache, world, skip, flat, { z: cam.z + 1, cx: cam.cx, cxOff, ground, q: 0.5, alpha: 0, mode: 0, clipX: null, request: true, parallax: par, paint: false });
    }
    cache.pump();

    g.setTransform(k, 0, 0, k, -camL * k, -camT * k);
    lastFx = f;
    drawGrowing(f, now);
    drawWater(f);
    drawSites(f);
    figures.draw(f, now);
    cast.door = door;
    cast.draw(f, now);
    drawCues(f, now);
    drawEvents(f, now, world, sky, prevL, (x, y, r, t) => addHitCss(x, y, r, t, 0, f), (t, X, Y) => anchors.push({ t, X, Y }));
    sky.drawStorm(f, (x, y, r) => addHitCss(x, y, r, { kind: 'cloud' }, 0, f), (X, Y) => anchors.push({ t: { kind: 'cloud' }, X, Y }));
    drawRain(f);
    if (look(v).crankRing) drawCrank(f, world);
    sky.spawn(now, dt, v.reducedMotion || v.fewerEffects ? 0 : v.incomePerSec, () => {
      const hs = world!.houses.filter((i) => i !== undefined);
      if (!hs.length) return null;
      const o = world!.objs[hs[Math.floor(Math.random() * hs.length)]];
      const b = objBox(o, sc);
      if (b[0] + b[2] < camL || b[0] > camL + W) return null;
      return [Math.round(b[0] + b[2] / 2), Math.round(b[1])];
    });
    sky.drawFeedback(f, now);
    if (milestone && now - milestone.t0 < 0.4) {
      const o = [...world.objs].reverse().find((x) => x.k === milestone!.k);
      if (o) {
        const [bx, by, bw, bh] = objBox(o, sc);
        const p = (now - milestone.t0) / 0.4;
        px(f, bx + bw * p - 2, by, 3, bh, f.paper);
      }
    }
    // anchors are tappable too (the UI hangs its legend letters there)
    for (const a of anchors) addHitCss(a.X, a.Y, 0, a.t, 0, f);
    // house hit areas (any visible house)
    const c = cssPx();
    for (const i of world.houses) {
      if (i === undefined) continue;
      const o = world.objs[i];
      const [bx, by, bw, bh] = objBox(o, sc);
      if (bx + bw < camL || bx > camL + W) continue;
      const x0 = (bx - camL) / c;
      const y0 = (by - camT) / c;
      hits.push({ x: x0 + bw / c / 2, y: y0 + bh / c / 2, r: 0, t: { kind: 'house', index: houseIndex(world, o) }, prio: 3, rect: [x0, y0, bw / c, bh / c] });
    }
    const well = firstOf(world, 'well');
    if (well) {
      const [bx, by, bw, bh] = objBox(well, sc);
      addHitCss(bx + bw / 2, by + bh / 2, Math.max(bw, bh) * 0.7, { kind: 'well' }, 1, f);
    }
    lastFraming = {
      world: { x: fx / c, y: fy / c, w: fw / c, h: fh / c },
      skyFrac: fv.sky,
      groundY: ground / c,
      zoom: cam.z,
    };
  }

  // --- ending -----------------------------------------------------------------------------------------
  function drawEnding(v: SceneView, now: number) {
    if (!st || !colors || !ending) return;
    if (!ending.e) {
      const [fx, fy, fw, fh] = framedRect(st);
      ending.e = buildEnding({ W: st.W, H: st.H, fx, fy, fw, fh, pitch: st.pitch, cp: cssPx(), u: st.u ?? 1 }, colors, flat);
    }
    const e = ending.e;
    // the ride starts once the first screen is built (one landscape per frame)
    const fx0 = framedRect(st)[0];
    const fw0 = framedRect(st)[2];
    const first = Math.ceil(fw0 / e.seg) + 1;
    let ready = true;
    for (let j = 0; j < Math.min(first, e.segs.length); j++) if (!e.segs[j]) { ready = false; e.build(j); break; }
    if (!ready) ending.t0 = now;
    const t = ending.reduced ? 0.5 : Math.min(1, (now - ending.t0) / ending.dur);
    const x = Math.round((e.panW - fw0) * t) - fx0;
    endingLand = ENDING_LANDS[Math.max(0, Math.min(ENDING_LANDS.length - 1, Math.floor((x + fx0 + fw0 / 2) / e.seg)))];
    if (ready) {
      const j0 = Math.max(0, Math.floor(x / e.seg));
      const j1 = Math.min(e.segs.length - 1, Math.floor((x + st.W) / e.seg));
      let built = false;
      for (let j = j0; j <= Math.min(e.segs.length - 1, j1 + 1) && !built; j++) if (!e.segs[j]) built = e.build(j);
    }
    g.setTransform(1, 0, 0, 1, 0, 0);
    g.imageSmoothingEnabled = false;
    g.fillStyle = css(colors.paper);
    g.fillRect(0, 0, canvas.width, canvas.height);
    for (let j = 0; j < e.segs.length; j++) {
      const c = e.segs[j];
      if (c && j * e.seg - x < st.W && (j + 1) * e.seg - x > 0) g.drawImage(c, j * e.seg - x, 0);
    }
    // rain in water colour (still image: a fixed pattern)
    const rt = v.reducedMotion ? 0 : now;
    const n = Math.round((st.W * st.H) / 5000);
    const len = Math.max(3, Math.round(5 * cssPx()));
    g.fillStyle = css(colors.water);
    for (let i = 0; i < n; i++) {
      const hx = ((i * 2654435761) >>> 0) / 4294967296;
      const hy = ((i * 2246822519 + 11) >>> 0) / 4294967296;
      const X = Math.round((hx * st.W + rt * 40 + x * 0.2) % st.W);
      const Y = Math.round((hy * st.H * 0.9 + rt * 260) % (st.H * 0.9));
      g.fillRect(X, Y, 1, len);
    }
    hits = [];
    if (!ending.done && (ending.reduced || t >= 1)) {
      ending.done = true;
      const cb = ending.onDone;
      queueMicrotask(cb);
    }
  }

  function targetX(t: Parameters<SceneApi['focus']>[0]): number | null {
    if (!world) return null;
    const v = view;
    switch (t.kind) {
      case 'well': return world.wellX;
      case 'house': return houseObj(world, t.index)?.x ?? null;
      case 'thirst': return v?.city.thirst ? houseObj(world, v.city.thirst.house)?.x ?? null : null;
      case 'leak': {
        const lk = v?.city.leaks.find((l) => l.id === t.id);
        if (!lk || !lastFx) return null;
        const p = leakPos(lastFx, lk.slot);
        return p ? p[0] / lastFx.sc.S : null;
      }
      case 'cloud': return v?.city.cloud ? world.ext[0] + (world.ext[1] - world.ext[0]) * (0.25 + 0.5 * v.city.cloud.x) : null;
      case 'inaug': {
        const iv = v?.city.inaug.find((i) => i.id === t.id);
        return iv ? typeX(world, iv.type) : null;
      }
      case 'type': return typeX(world, t.id);
      case 'upgrade': return upgradeX(world, t.id);
      case 'lane': return laneX(world, t.lane);
    }
  }

  const sameTarget = (a: HitTarget, b: HitTarget) => a.kind === b.kind && (!('id' in a) || ('id' in b && a.id === b.id)) && (a.kind !== 'house' || (b.kind === 'house' && a.index === b.index));

  const api: SceneApi = {
    resize(cssW, cssH, dpr) {
      // Device-pixel raster (review M1): the art pixel is the device pixel, so the engraving is as
      // crisp as the type around it; hatch pitch and line weights grow with the pixel ratio.
      const k = 1;
      const mobile = cssW < 600;
      const W = Math.max(1, Math.round((cssW * dpr) / k));
      const H = Math.max(1, Math.round((cssH * dpr) / k));
      if (canvas.width !== W) canvas.width = W;
      if (canvas.height !== H) canvas.height = H;
      const occl = view ? Math.round((view.uiOccludeBottom * dpr) / k) : mobile ? Math.round(H * 0.44) : 0;
      const ns: Stage = { cssW, cssH, dpr, k, W, H, mobile, occl, pitch: stagePitch(mobile, dpr), u: lineUnit(dpr) };
      if (st) Object.assign(ns, { fT: st.fT, fR: st.fR, fB: st.fB, fL: st.fL, gAt: st.gAt, comp: st.comp });
      const changed = !st || st.W !== W || st.H !== H || st.k !== k || st.dpr !== dpr || st.mobile !== mobile;
      const first = !st;
      st = ns;
      if (changed) {
        cache.setCap(W * H * 5 * 6);
        cache.flush();
        sprites.clear();
        prevZ = -1;
        autoDyInit = false;
        if (ending) ending.e = null;
        if (view) applyFrame(view);
      }
      if (first && view) cam.z = playZoom(view);
    },
    frame(v, dt) {
      if (!st) return;
      if (!world) cam.z = playZoom(v);
      applyFrame(v);
      frame(v, dt);
    },
    onEvent(e: GameEvent, v: SceneView) {
      view = v;
      const now = v.now;
      switch (e.type) {
        case 'phase': moments.push('phase', e.phase); break;
        case 'firstWater': moments.push('firstWater'); break;
        case 'complete': moments.push('complete'); break;
        case 'milestone': milestone = { k: TYPE_KIND[e.id] ?? 'house', t0: now }; break;
        case 'section': {
          updateWorld(v, now);
          const ch = world?.lines.find((l) => l.k === 'channel');
          if (ch && !held()) cam.frontX = ch.x0 + (ch.x1 - ch.x0) * ch.built;
          break;
        }
        case 'bonus': {
          if (!world || !lastFx) break;
          const tx = e.reason === 'thirst' && v.city.thirst ? houseObj(world, v.city.thirst.house) : null;
          const o = tx ?? houseObj(world, 0);
          if (o) {
            const b = objBox(o, lastFx.sc);
            for (let i = 0; i < 3; i++) sky.addCoin(Math.round(b[0] + (b[2] * (i + 1)) / 4), Math.round(b[1]), now + i * 0.08);
          }
          break;
        }
        default: break;
      }
    },
    hitTest(x, y) {
      let best: Hit | null = null;
      let bd = Infinity;
      for (const h of hits) {
        let d: number;
        if (h.rect) {
          const [x0, y0, w, hh] = h.rect;
          const ex = Math.max(0, (44 - w) / 2);
          const ey2 = Math.max(0, (44 - hh) / 2);
          if (x < x0 - ex || x > x0 + w + ex || y < y0 - ey2 || y > y0 + hh + ey2) continue;
          d = Math.hypot(x - h.x, y - h.y);
        } else {
          d = Math.hypot(x - h.x, y - h.y);
          if (d > h.r) continue;
        }
        const score = h.prio * 1000 + d;
        if (score < bd) { bd = score; best = h; }
      }
      return best ? best.t : null;
    },
    carry(target, onArrive) {
      const x = targetX(target) ?? (world ? world.plazaX : 10);
      figures.carry(x, lastNow, cam.z >= 3, onArrive);
    },
    busy: () => figures.busy(),
    zoomIn() { if (storyActive()) return; if (cam.z > 0) { cam.setZoom(Math.ceil(cam.z) - 1, lastNow, !view?.reducedMotion); cam.lastInput = lastNow; userZoomed = true; } },
    zoomOut() { if (storyActive()) return; if (cam.z < maxZoomFor(phase)) { cam.setZoom(Math.min(maxZoomFor(phase), Math.floor(cam.z) + 1), lastNow, !view?.reducedMotion); cam.lastInput = lastNow; userZoomed = true; } },
    zoomLevel: () => cam.z,
    maxZoom: () => maxZoomFor(phase),
    pan(dx, dy) {
      if (!st || storyActive()) return;
      const sc = scaleFor(cam.z, st);
      const c = cssPx();
      cam.tween = null;
      cam.cx -= Math.round(dx * c) / sc.S;
      cam.dy = Math.max(-st.H * 0.15, Math.min(st.H * 0.3, cam.dy + Math.round(dy * c)));
      cam.lastInput = lastNow;
    },
    focus(t) {
      if (storyActive()) return;
      const x = targetX(t);
      if (x === null) return;
      cam.goTo(x, lastNow, view?.reducedMotion ? 0.001 : 0.3);
      cam.lastInput = lastNow;
    },
    overview() {
      if (!world || !st) return { frame: [0, 1], marks: [] };
      const [a, b] = world.ext;
      const sc = scaleFor(cam.z, st);
      const half = framedRect(st)[2] / sc.S / 2;
      const to01 = (x: number) => Math.max(0, Math.min(1, (x - a) / (b - a)));
      const marks: OverviewMark[] = [];
      const c = view?.city;
      if (c) {
        if (c.thirst) { const o = houseObj(world, c.thirst.house); if (o) marks.push({ x: to01(o.x), kind: 'thirst' }); }
        for (const lk of c.leaks) { const p = lastFx ? leakPos(lastFx, lk.slot) : null; if (p) marks.push({ x: to01(p[0] / sc.S), kind: 'leak' }); }
        if (c.cloud) marks.push({ x: 0.25 + 0.5 * c.cloud.x, kind: 'cloud' });
        for (const iv of c.inaug) { const x = typeX(world, iv.type); if (x !== null) marks.push({ x: to01(x), kind: 'inaug' }); }
      }
      return { frame: [to01(cam.cx - half), to01(cam.cx + half)], marks };
    },
    drawOverview(ctx, w, h, v) {
      if (!world) return;
      const cl = stageColors(v.palette);
      const o = api.overview();
      drawOverviewStrip(ctx, w, h, world, o.frame, o.marks, { ink: css(cl.ink), paper: css(cl.paper), water: css(cl.water) }, v.flow.D > 0 ? 1 : 0);
    },
    jumpTo(x01) {
      if (!world || storyActive()) return;
      cam.tween = null;
      cam.cx = world.ext[0] + (world.ext[1] - world.ext[0]) * Math.max(0, Math.min(1, x01));
      cam.lastInput = lastNow;
    },
    momentPlaying: () => moments.playing(),
    skipMoment() {
      const cur = moments.cur;
      if (cur?.kind === 'firstWater') figures.people0 = 0;
      // a skipped phase moment still owes its camera step (review: phase 3/5 stayed at the phase-1 zoom)
      if (cur?.kind === 'phase' && world && view && !userZoomed) {
        const ph = cur.data || view.phase;
        const z = playZoom(view, ph);
        pendingZoom = { z, front: frontOf(ph, z) };
      }
      moments.skip();
    },
    snapshot(width, height, v, caption) {
      return renderStill(v, { width, height, caption, cx: cam.cx }).canvas;
    },
    screenPos(t) {
      if (!lastFx || !world) return null;
      const f = lastFx;
      const c = cssPx();
      if (t.kind === 'house' || t.kind === 'thirst') {
        const idx = t.kind === 'house' ? t.index : view?.city.thirst?.house ?? 0;
        const o = houseObj(world, idx);
        if (!o) return null;
        const [bx, by, bw] = objBox(o, f.sc);
        return { x: (bx + bw / 2 - f.camL) / c, y: (by - f.camT) / c };
      }
      const h = hits.find((x) => x.t.kind === t.kind && (!('id' in t) || ('id' in x.t && x.t.id === t.id)));
      if (h) return { x: h.x, y: h.y };
      const x = targetX(t);
      return x === null ? null : { x: (x * f.sc.S - f.camL) / c, y: lastGround / c };
    },
    describe() {
      const c = view?.city;
      return { phase, houses: c ? c.count.house + 4 * c.count.alley : 0, arches: c ? c.count.channel + c.count.aqueduct : 0 };
    },

    // --- plan v2 ---------------------------------------------------------------------------------------
    sites: () => siteList(),
    figures() {
      if (!lastFx || !st) return [];
      const f = lastFx;
      const c = cssPx();
      const [fx, fy, fw, fh] = framedRect(st);
      const out: FigureAnchor[] = [];
      const add = (id: FigureId, X: number, Y: number, h: number, house?: number) => {
        const x = (X - f.camL) / c;
        const y = (Y - f.camT) / c;
        const onScreen = x >= fx / c && x <= (fx + fw) / c && y >= fy / c && y <= (fy + fh) / c;
        const a: FigureAnchor = { id, x, y, height: h / c, onScreen };
        if (house !== undefined) a.house = house;
        out.push(a);
      };
      const m = figures.lastMaster;
      if (m) add('master', m.X, m.Y - m.h, m.h);
      for (const a of cast.anchors) add(a.id, a.X, a.Y, a.h, a.house);
      return out;
    },
    figureAt(x, y) {
      return figureAtList(api.figures!(), x, y);
    },
    eventAnchors() {
      if (!lastFx || !st) return [];
      const f = lastFx;
      const c = cssPx();
      const [fx, fy, fw, fh] = framedRect(st).map((v) => v / c);
      const out: EventAnchor[] = [];
      const m = 22;
      for (const a of anchors) {
        if (out.some((o) => sameTarget(o.target, a.t))) continue;
        const x = (a.X - f.camL) / c;
        const y = (a.Y - f.camT) / c;
        const inside = x >= fx && x <= fx + fw && y >= fy && y <= fy + fh;
        let edge: EventAnchor['edge'] = null;
        if (!inside) {
          const side = x < fx ? 'left' : x > fx + fw ? 'right' : y < fy ? 'top' : 'bottom';
          edge = { side, x: Math.max(fx + m, Math.min(fx + fw - m, x)), y: Math.max(fy + m, Math.min(fy + fh - m, y)) };
        }
        out.push({ target: a.t, x, y, onScreen: inside, edge });
      }
      return out;
    },
    setCamera(mode: CameraMode) {
      const now = lastNow;
      const v = view;
      if (mode.kind === 'play') {
        if (story && story.kind !== 'toPlay') {
          const wasOpening = story.kind === 'opening';
          story = v?.reducedMotion ? null : { kind: 'toPlay', t0: now };
          if (wasOpening && world && v) {
            const z = playZoom(v);
            cam.setZoom(z, now, !v.reducedMotion);
            cam.frontX = frontOf(v.phase, z);
            if (v.reducedMotion) { cam.tween = null; cam.cx = cam.frontX; } else cam.goTo(cam.frontX, now, 0.3);
            cam.lastInput = now;
          }
        }
        if (ending) ending = null;
        return;
      }
      if (mode.shot === 'opening') {
        story = { kind: 'opening' };
        autoDy = 0;
        return;
      }
      const back = { cx: cam.cx, z: cam.z };
      story = { kind: 'spring', t0: now, dur: Math.max(1, mode.seconds ?? 3), back, to: springShot(), phase };
    },
    holdCamera(seconds) {
      holdUntil = Math.max(holdUntil, lastNow + Math.max(0, seconds));
      cam.tween = null;
    },
    cue(cu: SceneCue) {
      const now = lastNow;
      if (cu.kind === 'crankGlint') crankGlint = now;
      else if (cu.kind === 'jugWobble') jug = { house: cu.house, t0: now };
      else door = { house: cu.house, t0: now };
    },
    vignette(subject, cssW, cssH, dpr, onReady) {
      return vig.get(subject, cssW, cssH, dpr, onReady);
    },
    framing() {
      if (lastFraming) return lastFraming;
      return { world: { x: 0, y: 0, w: st?.cssW ?? 0, h: st?.cssH ?? 0 }, skyFrac: 0, groundY: 0, zoom: cam.z };
    },
    playEnding(v, onDone) {
      view = v;
      ending = { e: null, t0: v.now, dur: 16, onDone, done: false, reduced: v.reducedMotion };
      if (v.reducedMotion && st && colors) drawEnding(v, v.now);
    },
  };
  (api as unknown as { _debug: () => unknown })._debug = () => ({
    cache: cache.stats(), z: cam.z, cx: cam.cx, missing: layers.missing, grow: grow.size, moment: moments.cur?.kind ?? null,
    story: story?.kind ?? null, autoDy, E: lastFx?.sc.E, B: lastFx?.sc.B, S: lastFx?.sc.S, held: held(), userZoomed, lines: world && lastFx ? world.lines.map((l) => ({ k: l.k, q: !!l.qanat, x0: Math.round(l.x0), x1: Math.round(l.x1), th: troughH(l, lastFx!.sc), y: Math.round(rimY(l, Math.round((l.x0 + l.x1) / 2 * lastFx!.sc.S), lastFx!.sc) - lastFx!.camT) })) : null, spring: springCss, backdrop: backdropUsed, backdropBuilds,
  });
  (api as unknown as { _vignettes: Vignettes })._vignettes = vig;
  (api as unknown as { endingLand: () => string | null }).endingLand = () => (ending ? endingLand : null);
  // review 2 M3/M2 (outside api.ts on purpose, optional for the UI): boxes of everything that stands in the
  // visible world, canvas CSS px: buildings, wells, and the arches and troughs of channel and aqueduct
  // (cut into narrow pieces), so price tags and banderoles keep off them
  (api as unknown as { solids: () => { x: number; y: number; w: number; h: number }[] }).solids = () => {
    const f = lastFx;
    if (!f || !world || !st || ending) return [];
    // once per drawn frame and camera place (the UI asks several times a frame)
    const key = `${f.camL}|${f.camT}|${f.sc.z}|${worldRev}|${skipRev}`;
    if (solidsMemo && solidsMemo.key === key) return solidsMemo.boxes;
    const c = cssPx();
    const sc = f.sc;
    const out: { x: number; y: number; w: number; h: number }[] = [];
    const L = f.camL;
    const R = f.camL + st.W;
    for (const o of world.objs) {
      if (o.k === 'tree' || o.k === 'palm' || o.k === 'stone' || o.k === 'square' || o.k === 'stairs' || o.k === 'bridge') continue;
      const [bx, by, bw, bh] = objBox(o, sc);
      if (bx + bw < L || bx > R || bw <= 0 || bh <= 0) continue;
      out.push({ x: (bx - L) / c, y: (by - f.camT) / c, w: bw / c, h: bh / c });
    }
    const piece = Math.max(8, Math.round(28 * c));
    for (const l of world.lines) {
      const [ca, cb] = lineCols(l, sc);
      for (let X = Math.max(ca, L - piece); X < Math.min(cb, R + piece); X += piece) {
        const xm = Math.min(cb, X + piece);
        const top = Math.min(rimY(l, X, sc), rimY(l, xm, sc)) - Math.round(6 * c);
        const bot = l.k === 'pipe' ? Math.max(rimY(l, X, sc), rimY(l, xm, sc)) + Math.round(6 * c) : Math.max(groundYAt(world, X, sc), groundYAt(world, xm, sc));
        if (bot <= top) continue;
        out.push({ x: (X - L) / c, y: (top - f.camT) / c, w: (xm - X) / c, h: (bot - top) / c });
      }
    }
    solidsMemo = { key, boxes: out };
    return out;
  };
  // review 3: composition measure of the current picture (subject and filler share of the framed area)
  (api as unknown as { _composition: () => unknown })._composition = () => {
    const f = lastFx;
    if (!f || !world || !st || ending) return null;
    const [fx, fy, fw, fh] = framedRect(st);
    return composition(world, f.sc, f.camL, f.camT, fx, fy, fw, fh, Math.max(4, Math.round(6 * cssPx())));
  };
  // tests and measurements: off = draw without the cached backdrop and the cached or batched water
  // (the reference picture the cached drawing must match pixel for pixel)
  (api as unknown as { _backdrop: (on: boolean) => void })._backdrop = (on: boolean) => { backdropOn = on; if (!on) backdrop = null; setBatched(on); };
  return api;
}
