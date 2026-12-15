// The scene renderer: implements SceneApi (render/api.ts). Reads game state only.
import type { GameEvent } from '../core/events';
import type { HitTarget, OverviewMark, SceneApi, SceneView } from './api';
import { SpriteCache, TileCache } from './cache';
import { Camera, defaultZoom, groundFrac, maxZoomFor, scaleFor, type Stage } from './camera';
import { artPixel, rasterPitch } from './engrave';
import { px, type FX } from './fx';
import { Figures } from './figures';
import { Layers } from './layers';
import { Moments } from './moments';
import { drawOverviewStrip } from './overview';
import { css, stageColors, type StageColors } from './palette';
import { Sky } from './sky';
import { objBase, objScale, objSpan, drawObj } from './sprites/index';
import { lineCols } from './sprites/lines';
import { firstOf, phaseFront, houseIndex, houseObj, laneX, objBox, typeX, upgradeX } from './targets';
import { renderStill } from './still';
import { drawCrank } from './ring';
import { drawRain, drawWater, leakPos } from './water';
import { drawEvents } from './marks';
import { layout, layoutKey, TYPE_KIND, type World } from './world';

interface Grow { t0: number; dur: number; settle: number }
interface Hit { x: number; y: number; r: number; t: HitTarget; prio: number; rect?: [number, number, number, number] }

export function createScene(canvas: HTMLCanvasElement): SceneApi {
  const g = canvas.getContext('2d', { alpha: false }) as CanvasRenderingContext2D;
  const cache = new TileCache();
  const sprites = new SpriteCache();
  const cam = new Camera();
  const layers = new Layers();
  const figures = new Figures();
  const sky = new Sky();
  const moments = new Moments();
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
  let nightMode = -1;
  let dusk: { from: number; to: number; t0: number; dur: number; fade: boolean } | null = null;
  let lastNow = 0;
  const prevL = { leaks: [] as { id: number; slot: number }[] };
  let lastFx: FX | null = null;
  let prevZ = -1;
  let milestone: { k: string; t0: number } | null = null;

  const cssPx = () => (st ? st.dpr / st.k : 1);

  function updateWorld(v: SceneView, now: number) {
    const key = layoutKey(v.city, v.phase);
    if (key === lkey && world) return;
    lkey = key;
    const nw = layout(v.city, v.phase);
    if (world && world.seed === nw.seed && world.land === nw.land) {
      const old = new Set(world.objs.map((o) => o.id));
      const fresh = nw.objs.filter((o) => !old.has(o.id) && !['tree', 'palm', 'dam', 'stairs', 'bridge', 'scaffold', 'square'].includes(o.k));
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
      cam.cx = cam.frontX;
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
      const spr = sprites.get(`g${id}:${sc.z}:${st.W}x${st.H}:${colors!.key}:${flat}`, a, top, b - a, bot - top, st.pitch, flat, colors!.day, colors!.night, (cg) => drawObj(cg, o, sc, world!));
      const p = Math.min(1, (now - gr.t0) / gr.dur);
      const e = p < 1 ? 1 + 2.7 * Math.pow(p - 1, 3) + 1.7 * Math.pow(p - 1, 2) : 1;
      const hgt = Y - top;
      const dy = Math.round((1 - Math.min(1.06, e)) * hgt);
      f.g.save();
      f.g.beginPath();
      f.g.rect(a, top - 20, b - a, Y - top + 20 + (dy < 0 ? 0 : 0) + (o.k === 'wheel' ? bot - Y : 0));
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

  function frame(v: SceneView, dt: number) {
    view = v;
    if (!st) return;
    const now = v.now;
    lastNow = now;
    const ck = `${v.palette.hue}|${v.palette.water}`;
    if (!colors || colors.key !== ck) {
      colors = stageColors(v.palette);
      cache.setPalette(colors.day, colors.night);
      sprites.clear();
    }
    if (v.clearSurfaces !== flat) {
      flat = v.clearSurfaces;
      cache.flush();
      sprites.clear();
    }
    if (v.phase !== phase) phase = v.phase;
    updateWorld(v, now);
    updateGrow(now);
    if (!world) return;
    moments.update(now, v.reducedMotion);
    for (const k of moments.ended.splice(0)) if (k === 'firstWater') figures.people0 = 0;
    const mz = maxZoomFor(phase);
    if (cam.z > mz) cam.setZoom(mz, now);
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
      } else if (m.kind === 'phase' && t < 0.05) {
        const z = Math.min(mz, defaultZoom(m.data || phase, v.mobile));
        cam.setZoom(z, now, !v.reducedMotion);
        cam.frontX = phaseFront(world, m.data || phase);
        cam.lastInput = -1e9;
      }
    }
    sc = scaleFor(cam.z, st);
    cam.update(now, dt, !m || m.kind !== 'firstWater', st.W / sc.S / 2);
    layers.invalidate(`${worldRev}:${skipRev}:${flat}`);

    const W = st.W;
    const H = st.H;
    const k = 1; // canvas backing store = art pixels
    const ground = Math.round(groundFrac(st) * H) + Math.round(cam.dy);
    const ns = nightState(v, now);
    g.setTransform(1, 0, 0, 1, 0, 0);
    g.imageSmoothingEnabled = false;
    g.fillStyle = css(ns.base ? colors.nPaper : colors.paper);
    g.fillRect(0, 0, canvas.width, canvas.height);
    const par = v.reducedMotion || v.fewerEffects ? 1 : 0.3;
    const fade = cam.fade(now);
    const drawAll = (mode: number, clipX: number | null, alpha: number, request: boolean) => {
      if (fade < 1 && cam.fromZ >= 0) {
        const q = Math.pow(2, cam.fromZ - cam.z);
        layers.draw(g, st!, cache, world!, skip, flat, { z: cam.fromZ, cx: cam.cx, ground, q, alpha, mode, clipX, request: false, parallax: par });
      }
      // fallback: previous zoom level scaled underneath while tiles are pending
      if (layers.missing > 0 && prevZ >= 0 && prevZ !== cam.z) {
        layers.draw(g, st!, cache, world!, skip, flat, { z: prevZ, cx: cam.cx, ground, q: Math.pow(2, prevZ - cam.z), alpha, mode, clipX, request: false, parallax: par });
      }
      layers.draw(g, st!, cache, world!, skip, flat, { z: cam.z, cx: cam.cx, ground, q: 1, alpha: fade < 1 ? alpha * fade : alpha, mode, clipX, request, parallax: par });
    };
    drawAll(ns.base, null, 1, true);
    if (ns.to !== ns.base) drawAll(ns.to, ns.clip, ns.alpha, false);
    if (layers.missing === 0 && fade >= 1) prevZ = cam.z;
    // idle prefetch of the next zoom level (zoom out) and night tiles come with every tile
    if (!cache.busy() && cache.room() && layers.missing === 0 && cam.z < mz) {
      layers.draw(g, st, cache, world, skip, flat, { z: cam.z + 1, cx: cam.cx, ground, q: 0.5, alpha: 0, mode: 0, clipX: null, request: true, parallax: par });
    }
    cache.pump();

    // dynamic layer in world art coordinates
    const camL = Math.round(cam.cx * sc.S - W / 2);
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
    lastFx = f;
    hits = [];
    drawGrowing(f, now);
    drawWater(f);
    figures.draw(f, now);
    drawEvents(f, now, world, sky, prevL, (x, y, r, t) => addHitCss(x, y, r, t, 0, f));
    sky.drawClouds(f, (x, y, r) => addHitCss(x, y, r, { kind: 'cloud' }, 0, f));
    drawRain(f);
    drawCrank(f, world);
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
      const changed = !st || st.W !== W || st.H !== H || st.k !== k || st.dpr !== dpr || st.mobile !== mobile;
      const first = !st;
      st = ns;
      if (changed) {
        cache.flush();
        sprites.clear();
        prevZ = -1;
      }
      if (first && view) cam.z = defaultZoom(view.phase, mobile);
    },
    frame(v, dt) {
      if (!st) return;
      if (!world) cam.z = Math.min(maxZoomFor(v.phase), defaultZoom(v.phase, v.mobile));
      if (st.occl !== Math.round((v.uiOccludeBottom * st.dpr) / st.k)) {
        st.occl = Math.round((v.uiOccludeBottom * st.dpr) / st.k);
        cache.flush();
      }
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
          if (ch) cam.frontX = ch.x0 + (ch.x1 - ch.x0) * ch.built;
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
          const ey = Math.max(0, (44 - hh) / 2);
          if (x < x0 - ex || x > x0 + w + ex || y < y0 - ey || y > y0 + hh + ey) continue;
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
    zoomIn() { if (cam.z > 0) { cam.setZoom(cam.z - 1, lastNow, !view?.reducedMotion); cam.lastInput = lastNow; } },
    zoomOut() { if (cam.z < maxZoomFor(phase)) { cam.setZoom(cam.z + 1, lastNow, !view?.reducedMotion); cam.lastInput = lastNow; } },
    zoomLevel: () => cam.z,
    maxZoom: () => maxZoomFor(phase),
    pan(dx, dy) {
      if (!st) return;
      const sc = scaleFor(cam.z, st);
      const c = cssPx();
      cam.tween = null;
      cam.cx -= Math.round(dx * c) / sc.S;
      cam.dy = Math.max(-st.H * 0.15, Math.min(st.H * 0.3, cam.dy + Math.round(dy * c)));
      cam.lastInput = lastNow;
    },
    focus(t) {
      const x = targetX(t);
      if (x === null) return;
      cam.goTo(x, lastNow, view?.reducedMotion ? 0.001 : 0.3);
      cam.lastInput = lastNow;
    },
    overview() {
      if (!world || !st) return { frame: [0, 1], marks: [] };
      const [a, b] = world.ext;
      const sc = scaleFor(cam.z, st);
      const half = st.W / sc.S / 2;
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
      if (!world) return;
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
      return x === null ? null : { x: (x * f.sc.S - f.camL) / c, y: (Math.round(groundFrac(st!) * st!.H)) / c };
    },
    describe() {
      const c = view?.city;
      return { phase, houses: c ? c.count.house + 4 * c.count.alley : 0, arches: c ? c.count.channel + c.count.aqueduct : 0 };
    },
  };
  (api as unknown as { _debug: () => unknown })._debug = () => ({ cache: cache.stats(), z: cam.z, cx: cam.cx, missing: layers.missing, grow: grow.size, moment: moments.cur?.kind ?? null });
  return api;
}
