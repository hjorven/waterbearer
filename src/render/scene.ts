// The scene renderer: implements SceneApi (render/api.ts). Reads game state only.
import type { GameEvent } from '../core/events';
import type {
  BuildSite, CameraMode, EventAnchor, FigureAnchor, FigureId, Framing, HitTarget, OverviewMark, Rect, SceneApi, SceneCue, SceneView,
} from './api';
import { SpriteCache, TileCache } from './cache';
import { Camera, defaultZoom, frameCx, framedRect, groundBase, maxZoomFor, scaleFor, type Stage } from './camera';
import { Cast, drawJugWobble, figureAtList } from './cast';
import { artPixel, rasterPitch } from './engrave';
import { buildEnding, type Ending } from './ending';
import { px, type FX } from './fx';
import { Figures } from './figures';
import { minIn, skyline } from './framing';
import { Layers } from './layers';
import { Moments } from './moments';
import { drawOverviewStrip } from './overview';
import { ey, farLift, type Scale } from './paint';
import { css, paletteKey, stageColors, type StageColors } from './palette';
import { Sky } from './sky';
import { siteSpecs, type SiteSpec } from './sites';
import { objBase, objScale, objSpan, drawObj } from './sprites/index';
import { lineCols, rimY } from './sprites/lines';
import { firstOf, phaseFront, houseIndex, houseObj, laneX, objBox, typeX, upgradeX } from './targets';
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
  let milestone: { k: string; t0: number } | null = null;
  // plan v2 state
  let holdUntil = -1e9;
  let pendingZoom: { z: number; front: number } | null = null;
  let autoDy = 0;
  let autoDyInit = false;
  let userZoomed = false;
  let story: Story | null = null;
  let lastFraming: Framing | null = null;
  let lastGround = 0;
  let crankGlint = -1e9;
  let jug: { house: number; t0: number } | null = null;
  let door: { house: number; t0: number } | null = null;
  let springFarX: number | null = null; // far-layer x of the distant spring glint (opening shot)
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
      const fresh = nw.objs.filter((o) => !old.has(o.id) && !['tree', 'palm', 'dam', 'stairs', 'bridge', 'scaffold', 'square', 'source', 'ruin'].includes(o.k));
      const houses = fresh.filter((o) => o.k === 'house');
      const step = houses.length > 1 ? Math.min(2, 20 / houses.length) : 0;
      let hi = 0;
      for (const o of fresh) {
        const delay = o.k === 'house' ? step * hi++ : 0;
        grow.set(o.id, { t0: now + delay, dur: o.k === 'house' ? 0.4 : 0.3, settle: 0 });
      }
      const last = fresh.filter((o) => o.k !== 'house').pop() ?? houses[0];
      // phase 1: the camera keeps the crank well and the first houses in view, new wells go off to the left (M9)
      if (last && !moments.playing()) cam.frontX = v.phase === 1 ? phaseFront(nw, 1) : last.x;
    } else {
      grow.clear();
      cam.frontX = phaseFront(nw, v.phase);
      if (!story) cam.cx = cam.frontX;
      autoDyInit = false;
    }
    world = nw;
    worldRev++;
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
      const bot = Y + Math.round(sc.fg * 0.5) + 6;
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
    return `${sc.S.toFixed(4)}|${sc.fg}|${sc.far}|${sc.band}`;
  }

  function applyFrame(v: SceneView) {
    if (!st) return;
    const art = (x: number) => Math.max(0, Math.round((x * st!.dpr) / st!.k));
    const fr = v.frame;
    const occl = Math.round((v.uiOccludeBottom * st.dpr) / st.k);
    const n: Partial<Stage> = fr
      ? { fT: art(fr.top), fR: art(fr.right), fB: art(fr.bottom), fL: art(fr.left), gAt: v.groundAt ?? null, occl }
      : { fT: undefined, fR: undefined, fB: undefined, fL: undefined, gAt: v.groundAt ?? null, occl };
    if (n.fT === st.fT && n.fR === st.fR && n.fB === st.fB && n.fL === st.fL && n.gAt === st.gAt && n.occl === st.occl) return;
    const before = scaleSig(st);
    Object.assign(st, n);
    if (scaleSig(st) !== before) {
      cache.flush();
      sprites.clear();
      prevZ = -1;
    }
  }

  function playZoom(v: SceneView, ph = v.phase): number {
    return Math.min(maxZoomFor(ph), defaultZoom(ph, v.mobile, v.device));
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
    const [, , fw] = framedRect(st);
    let best = { cx: 5, z: maxZoomFor(1) };
    for (let z = 0; z <= 4; z++) {
      const sc = scaleFor(z, st);
      let a = Infinity;
      let b = -Infinity;
      for (const o of objs) { const [x0, x1] = objSpan(o, sc); a = Math.min(a, x0); b = Math.max(b, x1); }
      // the master stands left of the well; keep a little room for her
      a -= Math.round(1.2 * sc.S);
      if (b - a <= fw * 0.94) { best = { cx: (a + b) / 2 / sc.S, z }; break; }
    }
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
  function frameVertical(v: SceneView, sc: Scale, dt: number, par: number): { sky: number; top: number; settled: boolean } {
    if (!world || !st) return { sky: 0, top: 0, settled: false };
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
      let dy = 0;
      if (dy > dyMax) dy = dyMax;
      if (dy < dyMin) dy = Math.min(dyMin, dyMax);
      // the ground line stays inside the frame: between 30 % and the frame bottom
      const lo = fy + fh * Math.max(0.3, (st.gAt ?? 0.5) - 0.12) - (base + userDy);
      const hi = fy + fh - 6 - (base + userDy);
      want = Math.max(lo, Math.min(hi, dy));
      if (!autoDyInit || v.reducedMotion) { autoDy = want; autoDyInit = true; }
      else autoDy += (want - autoDy) * (1 - Math.exp(-dt * 4));
      if (Math.abs(want - autoDy) < 0.5) autoDy = want;
    }
    const groundY = base + Math.round(cam.dy) + Math.round(autoDy);
    const sky = Math.max(0, Math.min(1, (groundY + top - fy) / fh));
    return { sky, top, settled: Math.abs(want - autoDy) < 1 };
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
      // the wheel stands in the brook: its footprint reaches down into the foreground
      return [b[0], b[1], b[2], b[3] + Math.round(sc.fg * 0.42)];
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

  function drawSites(f: FX) {
    const v = f.view;
    if (!look(v).siteMarks || !v.sites?.length) return;
    const want = new Set(v.sites);
    const c = f.cssPx;
    const lw = Math.max(1, Math.round(1.5 * c));
    const dash = Math.max(2, Math.round(4 * c));
    const gap = Math.max(2, Math.round(3 * c));
    for (const sp of specs()) {
      if (!want.has(sp.type)) continue;
      const [bx, by, bw, bh] = siteBox(sp, f.sc).map(Math.round) as [number, number, number, number];
      if (bx + bw < f.camL - 20 || bx > f.camL + f.W + 20) continue;
      // dashed footprint (outline of the coming building)
      const seg = (x0: number, y0: number, len: number, horiz: boolean) => {
        for (let t = 0; t < len; t += dash + gap) {
          const l = Math.min(dash, len - t);
          if (horiz) px(f, x0 + t, y0, l, lw, f.ink);
          else px(f, x0, y0 + t, lw, l, f.ink);
        }
      };
      seg(bx, by, bw, true);
      seg(bx, by + bh - lw, bw, true);
      seg(bx, by, bh, false);
      seg(bx + bw - lw, by, bh, false);
      // stake at the left foot with a pointed top, a small peg at the right foot, the string between
      const footY = by + bh;
      const sh = Math.max(8, Math.round(18 * c));
      const sw = Math.max(2, Math.round(2 * c));
      const sx = bx - sw - Math.round(2 * c);
      px(f, sx, footY - sh, sw, sh, f.ink);
      px(f, sx + Math.floor(sw / 2), footY - sh - Math.max(1, Math.round(2 * c)), 1, Math.max(1, Math.round(2 * c)), f.ink);
      const ph = Math.max(4, Math.round(7 * c));
      const pxr = bx + bw + Math.round(2 * c);
      px(f, pxr, footY - ph, sw, ph, f.ink);
      const y0 = footY - Math.round(sh * 0.62);
      const y1 = footY - ph + 1;
      const x0 = sx + sw;
      const n = Math.max(2, pxr - x0);
      for (let i = 0; i < n; i++) {
        const t = i / n;
        const sag = Math.round(Math.sin(t * Math.PI) * 2 * c);
        f.g.fillStyle = f.ink;
        f.g.fillRect(x0 + i, Math.round(y0 + (y1 - y0) * t + sag), 1, 1);
      }
    }
  }

  function siteList(): BuildSite[] {
    if (!lastFx || !world || !st) return [];
    const f = lastFx;
    const c = cssPx();
    const [fx, fy, fw, fh] = framedRect(st);
    const kc = view?.keepClear ?? [];
    return specs().map((sp) => {
      const [bx, by, bw, bh] = siteBox(sp, f.sc);
      const ax = bx - Math.round(2 * c) - 1;
      const ay = by + bh;
      const x = (ax - f.camL) / c;
      const y = (ay - f.camT) / c;
      const box: Rect = { x: (bx - f.camL) / c, y: (by - f.camT) / c, w: bw / c, h: bh / c };
      const onScreen = x >= fx / c && x <= (fx + fw) / c && y >= fy / c && y <= (fy + fh) / c && x >= 0 && y >= 0 && x <= st!.cssW && y <= st!.cssH;
      const covered = kc.some((r) => x >= r.x && x <= r.x + r.w && y >= r.y && y <= r.y + r.h);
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
          if (o.p === 1) Y -= Math.round(2.2 * s * f.sc.E);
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
    const scale = Math.max(1, f.sc.pitch / 5);
    const seg = Math.round(900 * scale);
    const land = farLand(world.land, world.league, springFarX, seg).land;
    const X = f.camL + xs;
    const ridge = -farLift(f.sc, farProfile(land, springFarX, scale), land);
    const c = f.cssPx;
    const len = Math.max(8, Math.round(20 * c));
    const y0 = Math.min(ridge + springDrop, -len - Math.round(14 * c));
    const lw = Math.max(1, Math.round(c));
    springCss = { x: xs / c, y: (y0 - f.camT) / c };
    // a dark cleft in the hillside, a thin run of water down from it, a small pool below
    px(f, X - lw, y0 - lw, 3 * lw, 2 * lw, f.ink);
    for (let i = 0; i < len; i++) px(f, X + Math.round(Math.sin(i * 0.35) * 1.2 * c), y0 + lw + i, lw, 1, f.water);
    px(f, X - Math.round(5 * c), y0 + lw + len, Math.round(11 * c), lw, f.water);
    px(f, X - Math.round(3 * c), y0 - lw - Math.round(2 * c), Math.round(7 * c), lw, f.ink);
    const fr = Math.floor(now * 12) % 24;
    const on = f.view.reducedMotion ? true : fr < 2;
    if (on) {
      const r = Math.max(2, Math.round(3 * c));
      px(f, X - r, y0 + lw + 2, 2 * r + lw, lw, f.water);
      px(f, X, y0 + lw + 2 - r, lw, 2 * r + lw, f.water);
      px(f, X, y0 + lw + 2, lw, lw, f.paper);
    }
  }

  function placeSpringGlint(sc: Scale, par: number, camL: number) {
    if (!st || !world) return;
    const [fx, fy, fw] = framedRect(st);
    const c = cssPx();
    const fL = Math.round(camL * par);
    const scale = Math.max(1, sc.pitch / 5);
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
    if (v.phase !== phase) { phase = v.phase; userZoomed = false; }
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
        if (held()) pendingZoom = { z, front: phaseFront(world, m.data || phase) };
        else {
          cam.setZoom(z, now, !v.reducedMotion);
          cam.frontX = phaseFront(world, m.data || phase);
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
    if (fv.sky > SKY_MAX && fv.settled && !userZoomed && !story && !held() && !m && cam.z > Math.max(0, playZoom(v) - 2) && cam.fade(now) >= 1) {
      cam.setZoom(cam.z - 1, now, !v.reducedMotion);
    }

    const W = st.W;
    const H = st.H;
    const k = 1; // canvas backing store = art pixels
    const ground = groundBase(st) + Math.round(cam.dy) + Math.round(autoDy);
    lastGround = ground;
    const cxOff = frameCx(st);
    const ns = nightState(v, now);
    g.setTransform(1, 0, 0, 1, 0, 0);
    g.imageSmoothingEnabled = false;
    g.fillStyle = css(ns.base ? colors.nPaper : colors.paper);
    g.fillRect(0, 0, canvas.width, canvas.height);
    const fade = cam.fade(now);
    const drawAll = (mode: number, clipX: number | null, alpha: number, request: boolean) => {
      if (fade < 1 && cam.fromZ >= 0) {
        const q = Math.pow(2, cam.fromZ - cam.z);
        layers.draw(g, st!, cache, world!, skip, flat, { z: cam.fromZ, cx: cam.cx, cxOff, ground, q, alpha, mode, clipX, request: false, parallax: par });
      }
      // fallback: previous zoom level scaled underneath while tiles are pending
      if (layers.missing > 0 && prevZ >= 0 && prevZ !== cam.z) {
        layers.draw(g, st!, cache, world!, skip, flat, { z: prevZ, cx: cam.cx, cxOff, ground, q: Math.pow(2, prevZ - cam.z), alpha, mode, clipX, request: false, parallax: par });
      }
      layers.draw(g, st!, cache, world!, skip, flat, { z: cam.z, cx: cam.cx, cxOff, ground, q: 1, alpha: fade < 1 ? alpha * fade : alpha, mode, clipX, request, parallax: par });
    };
    drawAll(ns.base, null, 1, true);
    if (ns.to !== ns.base) drawAll(ns.to, ns.clip, ns.alpha, false);
    if (layers.missing === 0 && fade >= 1) prevZ = cam.z;
    // idle prefetch of the next zoom level (zoom out) and night tiles come with every tile
    if (!cache.busy() && cache.room() && layers.missing === 0 && cam.z < mz) {
      layers.draw(g, st, cache, world, skip, flat, { z: cam.z + 1, cx: cam.cx, cxOff, ground, q: 0.5, alpha: 0, mode: 0, clipX: null, request: true, parallax: par });
    }
    cache.pump();

    // dynamic layer in world art coordinates
    const camL = Math.round(cam.cx * sc.S - cxOff);
    const camT = -ground;
    g.setTransform(k, 0, 0, k, -camL * k, -camT * k);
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
    lastFx = f;
    hits = [];
    anchors = [];
    if (springFarX === null || story?.kind === 'opening') placeSpringGlint(sc, par, camL);
    drawSpringGlint(f, par, now);
    drawGrowing(f, now);
    drawWater(f);
    drawSites(f);
    figures.draw(f, now);
    cast.door = door;
    cast.draw(f, now);
    drawCues(f, now);
    drawEvents(f, now, world, sky, prevL, (x, y, r, t) => addHitCss(x, y, r, t, 0, f), (t, X, Y) => anchors.push({ t, X, Y }));
    sky.drawClouds(f, (x, y, r) => addHitCss(x, y, r, { kind: 'cloud' }, 0, f), (X, Y) => anchors.push({ t: { kind: 'cloud' }, X, Y }));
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
    if (!ending.e) ending.e = buildEnding(st.W, st.H, st.pitch, colors, flat);
    const e = ending.e;
    const t = ending.reduced ? 0.5 : Math.min(1, (now - ending.t0) / ending.dur);
    const x = Math.round((e.panW - st.W) * t);
    g.setTransform(1, 0, 0, 1, 0, 0);
    g.imageSmoothingEnabled = false;
    g.drawImage(e.canvas, -x, 0);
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
      const k = artPixel(dpr);
      const mobile = cssW < 600;
      // The backing store is in art pixels; the UI's CSS sets image-rendering: pixelated, so the
      // browser scales it by k without smoothing (no per-frame upscaling on the main thread).
      const W = Math.max(1, Math.round((cssW * dpr) / k));
      const H = Math.max(1, Math.round((cssH * dpr) / k));
      if (canvas.width !== W) canvas.width = W;
      if (canvas.height !== H) canvas.height = H;
      const occl = view ? Math.round((view.uiOccludeBottom * dpr) / k) : mobile ? Math.round(H * 0.44) : 0;
      const ns: Stage = { cssW, cssH, dpr, k, W, H, mobile, occl, pitch: rasterPitch(mobile) };
      if (st) Object.assign(ns, { fT: st.fT, fR: st.fR, fB: st.fB, fL: st.fL, gAt: st.gAt });
      const changed = !st || st.W !== W || st.H !== H || st.k !== k || st.dpr !== dpr || st.mobile !== mobile;
      const first = !st;
      st = ns;
      if (changed) {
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
      phase = v.phase;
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
    zoomIn() { if (storyActive()) return; if (cam.z > 0) { cam.setZoom(cam.z - 1, lastNow, !view?.reducedMotion); cam.lastInput = lastNow; userZoomed = true; } },
    zoomOut() { if (storyActive()) return; if (cam.z < maxZoomFor(phase)) { cam.setZoom(cam.z + 1, lastNow, !view?.reducedMotion); cam.lastInput = lastNow; userZoomed = true; } },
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
      if (moments.cur?.kind === 'firstWater') figures.people0 = 0;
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
            cam.frontX = phaseFront(world, v.phase);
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
    story: story?.kind ?? null, autoDy, held: held(), userZoomed, spring: springCss,
  });
  (api as unknown as { _vignettes: Vignettes })._vignettes = vig;
  return api;
}
