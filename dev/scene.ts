// Standalone harness for the scene renderer. URL: dev/scene.html?case=phase3&w=1440&h=900
//
// Cases: phase1..phase5, great (great channel under construction), firstwater, land-<id>, night, clear,
// crank, carry, contact (contact sheet + hatched-area statistics), and for plan v2:
//   events     3 leaks, storm cloud, thirsty house and an inauguration at once (phase 3)
//   opening    phase-1 town in the story opening shot (story=opening is implied)
//   complete   finished town (phase 5, treatment works), river full
//   ending     the final ride over the lands (SceneApi.playEnding)
//   vignettes  contact sheet of all vignettes (15 types, all upgrades) in the four plate sizes
//
// Parameters (plan v2, all optional; without them the harness shows the v1 layout with header/drawer):
//   frame=t,r,b,l      SceneView.frame in CSS px. Switches to the full-window "Blatt" layout: the canvas
//                      covers the window, the frame insets are painted as opaque paper bands.
//   ground=0.66        SceneView.groundAt
//   device=phone|phoneLandscape|tablet|tabletLandscape|desktop   SceneView.device
//   clear=x,y,w,h;...  SceneView.keepClear (drawn as dashed boxes)
//   sites=house,alley  SceneView.sites with look.siteMarks = true
//   rings=0            look.eventRings = false
//   crankring=0        look.crankRing = false
//   river=0.12         SceneView.riverLevel; riverto=1&riversec=4 animates it after 1 s
//   cast=oldWoman:waiting,child:idle   SceneView.cast
//   story=opening|spring   setCamera({ kind: 'story', shot }); spring also takes secs=3
//   cue=crankGlint|jugWobble:0|doorOpen:0   fires the cue every 2 s
//   hold=1.5           holdCamera(seconds) after the first frame
//   worker=0           tiles on the main thread (no worker)
//   pal=v2             fixed paper/ink (#F6F1E6 / #1E1A15); default with frame=
//   dpr=2.625          vignettes case: device pixel ratio to raster at (default devicePixelRatio)
//   rm=1 fe=1          reduced motion, fewer effects; seed=, land=, hue=, water=
// Globals for scripts: __scene, __ready, __view(), __fps(seconds), __frameMs (main-thread frame time).
import { TYPES, UPGRADES, type LandId, type TypeId, type UpgradeId } from '../src/core/config';
import { lanes, income } from '../src/core/economy';
import { phaseOf } from '../src/core/phases';
import { newCity, type City } from '../src/core/state';
import type { CameraMode, DeviceClass, FigureId, FigureState, Insets, Rect, SceneApi, SceneView, VignetteSubject } from '../src/render/api';
import { createScene } from '../src/render/scene';
import { renderStill } from '../src/render/still';
import { Vignettes } from '../src/render/vignettes';
import { contactSheet } from './contact';

const P = new URLSearchParams(location.search);
const CASE = P.get('case') ?? 'phase3';

function setCounts(c: City, n: Partial<Record<TypeId, number>>) {
  for (const [k, v] of Object.entries(n)) {
    c.count[k as TypeId] = v!;
    c.bought[k as TypeId] = v!;
  }
}

function ups(c: City, list: UpgradeId[]) {
  for (const u of list) if (!c.upgrades.includes(u)) c.upgrades.push(u);
}

export function buildCity(name: string): City {
  const land = (name.startsWith('land-') ? name.slice(5) : P.get('land') ?? 'river') as LandId;
  const c = newCity(1, 0, Number(P.get('seed') ?? 1234));
  c.land = land;
  c.t = 2400;
  c.opened = true;
  let ph = name.startsWith('land-') ? 3 : Number(name.replace(/\D/g, '')) || 3;
  if (name === 'great') ph = 2.5;
  if (['night', 'clear', 'crank', 'carry', 'firstwater', 'events'].includes(name)) ph = 3;
  if (name === 'night5' || name === 'complete') ph = 5;
  if (name === 'opening') ph = 1;
  if (ph >= 1) setCounts(c, { well: 1, house: 3 });
  if (ph >= 2) {
    setCounts(c, { well: 9, wheel: 2, carrier: 14, cart: 3, house: 26, alley: 3 });
    ups(c, ['bucket', 'yoke', 'foremanC', 'sandFilter', 'cistern1']);
  }
  if (ph === 2.5) c.sections = 6;
  if (ph >= 3) {
    setCounts(c, { well: 22, wheel: 12, spring: 3, carrier: 31, cart: 14, channel: 6, house: 44, alley: 12, market: 2 });
    ups(c, ['windlass', 'pavedPaths', 'foremanS', 'foremanT', 'repairCrew']);
    c.sections = 0;
  }
  if (ph >= 4) {
    setCounts(c, { well: 50, wheel: 30, spring: 14, pump: 3, carrier: 60, cart: 30, channel: 24, pipe: 4, house: 90, alley: 30, market: 9, bath: 2 });
    ups(c, ['cistern2', 'gravelFilter', 'guildSeal', 'limeMortar', 'townPlan', 'bookOfSprings']);
  }
  if (ph >= 5) {
    setCounts(c, { well: 300, wheel: 260, spring: 150, pump: 60, dam: 14, carrier: 300, cart: 250, channel: 200, pipe: 120, aqueduct: 40, house: 300, alley: 250, market: 160, bath: 80, newtown: 30 });
    ups(c, UPGRADES.map((u) => u.id).filter((u) => name === 'complete' || u !== 'treatment'));
  }
  if (name === 'complete') c.complete = true;
  if (name === 'phase3' || name.startsWith('land-') || name === 'night' || name === 'clear') {
    c.leaks = [{ id: 901, t0: c.t - 10, slot: 2 }, { id: 902, t0: c.t - 4, slot: 6 }];
    c.cloud = { id: 903, until: c.t + 15, x: 0.45 };
    c.thirst = { id: 904, house: 7, until: c.t + 40 };
    c.inaug = [{ id: 905, type: 'market', since: c.t - 5 }];
  }
  if (name === 'events') {
    c.leaks = [{ id: 901, t0: c.t - 10, slot: 1 }, { id: 902, t0: c.t - 4, slot: 4 }, { id: 906, t0: c.t - 2, slot: 6 }];
    c.cloud = { id: 903, until: c.t + 1e6, x: 0.45 };
    c.thirst = { id: 904, house: 7, until: c.t + 1e6 };
    c.inaug = [{ id: 905, type: 'market', since: c.t - 5 }];
  }
  if (name === 'phase5') c.rainUntil = c.t + 30;
  for (const t of TYPES) if (c.count[t.id] > 0) c.firstBuilt[t.id] = 0;
  c.life = ph <= 1 ? 30 : ph < 3 ? 6000 : 1e12;
  return c;
}

const nums = (s: string | null) => (s ? s.split(',').map(Number) : null);
const FRAME = nums(P.get('frame'));
const frame: Insets | undefined = FRAME ? { top: FRAME[0] ?? 0, right: FRAME[1] ?? 0, bottom: FRAME[2] ?? 0, left: FRAME[3] ?? 0 } : undefined;
const keepClear: Rect[] = (P.get('clear') ?? '').split(';').filter(Boolean).map((r) => { const [x, y, w, h] = r.split(',').map(Number); return { x, y, w, h }; });
const sites = (P.get('sites') ?? '').split(',').filter(Boolean) as TypeId[];
const castP: Partial<Record<FigureId, FigureState>> = {};
for (const it of (P.get('cast') ?? '').split(',').filter(Boolean)) { const [id, s] = it.split(':'); castP[id as FigureId] = (s ?? 'idle') as FigureState; }
const fixedPal = P.get('pal') === 'v2' || (!!frame && P.get('pal') !== 'v1');

function layoutFor(w: number) {
  document.body.classList.toggle('phone', w < 600);
  document.body.classList.toggle('tab', w >= 600 && w <= 1280);
  if (frame) document.body.classList.add('full');
}

const canvas = document.getElementById('stage') as HTMLCanvasElement;
const ov = document.getElementById('ov') as HTMLCanvasElement;
const info = document.getElementById('info')!;
const W = innerWidth;
layoutFor(W);

declare global {
  interface Window {
    __scene?: SceneApi; __stats?: unknown; __fps?: (s: number) => Promise<{ fps: number; p95: number; worst: number; frameMs: number }>;
    __ready?: boolean; __city?: City; __view?: () => SceneView; __frameMs?: number[]; __case?: string;
  }
}

function overlays() {
  if (!frame) return;
  const main = document.getElementById('main')!;
  const box = (cls: string, st: Partial<CSSStyleDeclaration>) => { const d = document.createElement('div'); d.className = cls; Object.assign(d.style, st); main.appendChild(d); };
  if (frame.top) box('band', { left: '0', right: '0', top: '0', height: `${frame.top}px` });
  if (frame.bottom) box('band', { left: '0', right: '0', bottom: '0', height: `${frame.bottom}px` });
  if (frame.left) box('band', { left: '0', top: '0', bottom: '0', width: `${frame.left}px` });
  if (frame.right) box('band', { right: '0', top: '0', bottom: '0', width: `${frame.right}px` });
  for (const r of keepClear) box('kc', { left: `${r.x}px`, top: `${r.y}px`, width: `${r.w}px`, height: `${r.h}px` });
}

function vignetteSheet(host: HTMLElement) {
  document.body.classList.add('contact', 'vig');
  const dpr = Number(P.get('dpr') ?? devicePixelRatio);
  const v = new Vignettes();
  if (fixedPal || P.get('pal') !== 'v1') v.palette = { water: '#0092c4', hue: 196, paper: '#F6F1E6', ink: '#1E1A15' };
  const subjects: VignetteSubject[] = [...TYPES.map((t) => ({ kind: 'type' as const, id: t.id })), ...UPGRADES.map((u) => ({ kind: 'upgrade' as const, id: u.id }))];
  const sizes: [number, number][] = [[78, 47], [66, 40], [104, 62], [56, 36]];
  const grid = document.createElement('div');
  grid.className = 'vgrid';
  host.appendChild(grid);
  const t0 = performance.now();
  for (const s of subjects) {
    const row = document.createElement('div');
    row.className = 'vrow';
    const lab = document.createElement('span');
    lab.textContent = s.id;
    row.appendChild(lab);
    for (const [w, h] of sizes) {
      const c = v.render(s, w, h, dpr);
      c.style.width = `${w}px`;
      c.style.height = `${h}px`;
      row.appendChild(c);
    }
    grid.appendChild(row);
  }
  info.textContent = `vignettes dpr ${dpr} ${(performance.now() - t0).toFixed(0)} ms`;
  window.__stats = { ms: performance.now() - t0, n: subjects.length * sizes.length };
  window.__ready = true;
}

if (CASE === 'contact') {
  document.body.classList.add('contact');
  contactSheet(buildCity, document.getElementById('main')!).then((stats) => {
    window.__stats = stats;
    window.__ready = true;
  });
} else if (CASE === 'vignettes') {
  vignetteSheet(document.getElementById('main')!);
} else {
  overlays();
  const city = buildCity(CASE);
  window.__city = city;
  window.__case = CASE;
  const scene = createScene(canvas, { worker: P.get('worker') !== '0' });
  window.__scene = scene;
  const night = CASE.startsWith('night') ? 1 : 0;
  let crank: SceneView['crank'] = CASE === 'crank' ? { fill: 0.62, sweetFrom: 0.88 } : null;
  let holding: SceneView['holding'] = null;
  const r0 = P.get('river');
  let river: number | undefined = r0 !== null ? Number(r0) : CASE === 'opening' ? 0.12 : undefined;
  const riverTo = P.get('riverto') !== null ? Number(P.get('riverto')) : null;
  const riverSec = Number(P.get('riversec') ?? 4);
  const device = (P.get('device') ?? undefined) as DeviceClass | undefined;
  const look: SceneView['look'] = {};
  if (P.get('rings') === '0') look.eventRings = false;
  if (P.get('crankring') === '0') look.crankRing = false;
  if (sites.length) look.siteMarks = true;
  if (frame) look.labels = false;
  const mkView = (now: number): SceneView => {
    const ph = phaseOf(city);
    const v: SceneView = {
      city, flow: lanes(city), phase: ph, incomePerSec: income(city), now, gameTime: city.t + (now % 1), night,
      palette: fixedPal ? { water: P.get('water') ?? '#0092c4', hue: Number(P.get('hue') ?? 196), paper: '#F6F1E6', ink: '#1E1A15' } : { water: P.get('water') ?? '#0092c4', hue: Number(P.get('hue') ?? 196) },
      reducedMotion: P.get('rm') === '1', fewerEffects: P.get('fe') === '1', clearSurfaces: CASE === 'clear',
      crank, holding, mobile: device ? device === 'phone' : W < 600,
      uiOccludeBottom: frame ? 0 : W < 600 ? (document.getElementById('drawer')!.getBoundingClientRect().height) : 0,
    };
    if (frame) v.frame = frame;
    if (P.get('ground')) v.groundAt = Number(P.get('ground'));
    if (device) v.device = device;
    if (keepClear.length) v.keepClear = keepClear;
    if (river !== undefined) v.riverLevel = river;
    if (Object.keys(look).length) v.look = look;
    if (sites.length) v.sites = sites;
    if (Object.keys(castP).length) v.cast = castP;
    return v;
  };
  window.__view = () => mkView(performance.now() / 1000);
  const fit = () => {
    const r = canvas.getBoundingClientRect();
    scene.resize(Math.round(r.width), Math.round(r.height), devicePixelRatio);
    const orr = ov.getBoundingClientRect();
    ov.width = Math.round(orr.width * devicePixelRatio);
    ov.height = Math.round(orr.height * devicePixelRatio);
  };
  new ResizeObserver(fit).observe(canvas);
  fit();
  let last = performance.now();
  const times: number[] = [];
  const frameMs: number[] = [];
  window.__frameMs = frameMs;
  let started = 0;
  const storyP = P.get('story') ?? (CASE === 'opening' ? 'opening' : null);
  const cueP = P.get('cue');
  let lastCue = 0;
  const loop = (t: number) => {
    const dt = Math.min(0.1, (t - last) / 1000);
    last = t;
    times.push(t);
    if (times.length > 2000) times.splice(0, 1000);
    if (riverTo !== null && started && t / 1000 - started > 1) {
      const p = Math.min(1, (t / 1000 - started - 1) / riverSec);
      river = (r0 !== null ? Number(r0) : 0.12) + (riverTo - (r0 !== null ? Number(r0) : 0.12)) * p;
    }
    const v = mkView(t / 1000);
    if (!started) {
      started = t / 1000;
      if (CASE === 'firstwater') scene.onEvent({ type: 'firstWater' }, v);
      if (storyP) scene.setCamera?.({ kind: 'story', shot: storyP as 'opening' | 'spring', seconds: Number(P.get('secs') ?? 3) } as CameraMode);
      if (P.get('hold')) scene.holdCamera?.(Number(P.get('hold')));
    }
    if (CASE === 'ending' && started && t / 1000 - started > 0.2 && !(window as unknown as { __endingStarted?: boolean }).__endingStarted) {
      (window as unknown as { __endingStarted?: boolean }).__endingStarted = true;
      scene.playEnding?.(v, () => { (window as unknown as { __endingDone?: boolean }).__endingDone = true; });
    }
    if (cueP && t / 1000 - lastCue > 2) {
      lastCue = t / 1000;
      const [k, n] = cueP.split(':');
      if (k === 'crankGlint') scene.cue?.({ kind: 'crankGlint' });
      else scene.cue?.({ kind: k as 'jugWobble' | 'doorOpen', house: Number(n ?? 0) });
    }
    const f0 = performance.now();
    scene.frame(v, dt);
    frameMs.push(performance.now() - f0);
    if (frameMs.length > 2000) frameMs.splice(0, 1000);
    if (W < 600 && !frame) {
      const g = ov.getContext('2d')!;
      g.setTransform(devicePixelRatio, 0, 0, devicePixelRatio, 0, 0);
      scene.drawOverview(g, ov.width / devicePixelRatio, ov.height / devicePixelRatio, v);
    }
    const d = (scene as unknown as { _debug: () => { cache: { tiles: number; pending: number; mb: number }; z: number; missing: number } })._debug();
    const fr = scene.framing?.();
    info.textContent = `${CASE} z${d.z} tiles ${d.cache.tiles} pend ${d.cache.pending} ${d.cache.mb.toFixed(0)}MB sky ${fr ? (fr.skyFrac * 100).toFixed(0) : '-'}%`;
    window.__ready = CASE === 'ending' ? t / 1000 - started > 0.5 : d.cache.pending === 0 && d.missing === 0 && t / 1000 - started > 0.3;
    requestAnimationFrame(loop);
  };
  requestAnimationFrame(loop);
  window.__fps = (s: number) => new Promise((res) => {
    const t0 = performance.now();
    const n0 = times.length;
    const m0 = frameMs.length;
    setTimeout(() => {
      const ts = times.slice(n0);
      const d = ts.slice(1).map((x, i) => x - ts[i]).sort((a, b) => a - b);
      const fm = frameMs.slice(m0);
      res({ fps: (ts.length - 1) / ((performance.now() - t0) / 1000), p95: d[Math.floor(d.length * 0.95)] ?? 0, worst: d[d.length - 1] ?? 0, frameMs: fm.reduce((a, b) => a + b, 0) / Math.max(1, fm.length) });
    }, s * 1000);
  });
  // simple interaction: drag pans, wheel zooms, tap on the well cranks, tap on a house carries
  let down: { x: number; y: number; moved: boolean } | null = null;
  canvas.addEventListener('pointerdown', (e) => { down = { x: e.offsetX, y: e.offsetY, moved: false }; });
  canvas.addEventListener('pointermove', (e) => {
    if (!down) return;
    const dx = e.offsetX - down.x;
    const dy = e.offsetY - down.y;
    if (Math.abs(dx) + Math.abs(dy) > 3) down.moved = true;
    if (down.moved) { scene.pan(dx, dy); down.x = e.offsetX; down.y = e.offsetY; }
  });
  canvas.addEventListener('pointerup', (e) => {
    if (down && !down.moved) {
      const fig = scene.figureAt?.(e.offsetX, e.offsetY);
      const h = scene.hitTest(e.offsetX, e.offsetY);
      info.textContent = JSON.stringify(fig ? { figure: fig } : h);
      if (h?.kind === 'well') { crank = null; holding = { factor: 1, perfect: true }; }
      else if (h && !scene.busy()) scene.carry(h, () => { holding = null; });
    }
    down = null;
  });
  canvas.addEventListener('wheel', (e) => { if (e.deltaY > 0) scene.zoomOut(); else scene.zoomIn(); e.preventDefault(); }, { passive: false });
  if (P.get('stats') === '1') {
    const st = renderStill(mkView(1), { width: canvas.clientWidth, height: canvas.clientHeight, mobile: W < 600 });
    window.__stats = { hatched: st.hatched, ms: st.ms };
  }
}
