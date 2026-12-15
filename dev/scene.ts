// Standalone harness for the scene renderer. URL: dev/scene.html?case=phase3&w=1440&h=900
// Cases: phase1..phase5, great (great channel under construction), firstwater, land-<id>, night, clear,
// crank, carry, contact (contact sheet + hatched-area statistics).
import { TYPES, UPGRADES, type LandId, type TypeId, type UpgradeId } from '../src/core/config';
import { lanes, income } from '../src/core/economy';
import { phaseOf } from '../src/core/phases';
import { newCity, type City } from '../src/core/state';
import type { SceneApi, SceneView } from '../src/render/api';
import { createScene } from '../src/render/scene';
import { renderStill } from '../src/render/still';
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
  if (['night', 'clear', 'crank', 'carry', 'firstwater'].includes(name)) ph = 3;
  if (name === 'night5') ph = 5;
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
    ups(c, UPGRADES.map((u) => u.id));
  }
  if (name === 'phase3' || name.startsWith('land-') || name === 'night' || name === 'clear') {
    c.leaks = [{ id: 901, t0: c.t - 10, slot: 2 }, { id: 902, t0: c.t - 4, slot: 6 }];
    c.cloud = { id: 903, until: c.t + 15, x: 0.45 };
    c.thirst = { id: 904, house: 7, until: c.t + 40 };
    c.inaug = [{ id: 905, type: 'market', since: c.t - 5 }];
  }
  if (name === 'phase5') c.rainUntil = c.t + 30;
  for (const t of TYPES) if (c.count[t.id] > 0) c.firstBuilt[t.id] = 0;
  c.life = 1e12;
  return c;
}

function layoutFor(w: number) {
  document.body.classList.toggle('phone', w < 600);
  document.body.classList.toggle('tab', w >= 600 && w <= 1280);
}

const canvas = document.getElementById('stage') as HTMLCanvasElement;
const ov = document.getElementById('ov') as HTMLCanvasElement;
const info = document.getElementById('info')!;
const W = innerWidth;
layoutFor(W);

declare global {
  interface Window { __scene?: SceneApi; __stats?: unknown; __fps?: (s: number) => Promise<{ fps: number; p95: number; worst: number }>; __ready?: boolean; __city?: City }
}

if (CASE === 'contact') {
  document.body.classList.add('contact');
  contactSheet(buildCity, document.getElementById('main')!).then((stats) => {
    window.__stats = stats;
    window.__ready = true;
  });
} else {
  const city = buildCity(CASE);
  window.__city = city;
  const scene = createScene(canvas);
  window.__scene = scene;
  const night = CASE.startsWith('night') ? 1 : 0;
  let crank: SceneView['crank'] = CASE === 'crank' ? { fill: 0.62, sweetFrom: 0.88 } : null;
  let holding: SceneView['holding'] = null;
  const mkView = (now: number): SceneView => {
    const ph = phaseOf(city);
    return {
      city, flow: lanes(city), phase: ph, incomePerSec: income(city), now, gameTime: city.t + (now % 1), night,
      palette: { water: P.get('water') ?? '#0092c4', hue: Number(P.get('hue') ?? 196) },
      reducedMotion: P.get('rm') === '1', fewerEffects: P.get('fe') === '1', clearSurfaces: CASE === 'clear',
      crank, holding, mobile: W < 600,
      uiOccludeBottom: W < 600 ? (document.getElementById('drawer')!.getBoundingClientRect().height) : 0,
    };
  };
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
  let started = false;
  const loop = (t: number) => {
    const dt = Math.min(0.1, (t - last) / 1000);
    last = t;
    times.push(t);
    if (times.length > 2000) times.splice(0, 1000);
    const v = mkView(t / 1000);
    if (!started) {
      started = true;
      if (CASE === 'firstwater') scene.onEvent({ type: 'firstWater' }, v);
    }
    scene.frame(v, dt);
    if (W < 600) {
      const g = ov.getContext('2d')!;
      g.setTransform(devicePixelRatio, 0, 0, devicePixelRatio, 0, 0);
      scene.drawOverview(g, ov.width / devicePixelRatio, ov.height / devicePixelRatio, v);
    }
    const d = (scene as unknown as { _debug: () => { cache: { tiles: number; pending: number; mb: number }; z: number } })._debug();
    info.textContent = `${CASE} z${d.z} tiles ${d.cache.tiles} pend ${d.cache.pending} ${d.cache.mb.toFixed(0)}MB`;
    window.__ready = d.cache.pending === 0 && (scene as unknown as { _debug: () => { missing: number } })._debug().missing === 0;
    requestAnimationFrame(loop);
  };
  requestAnimationFrame(loop);
  window.__fps = (s: number) => new Promise((res) => {
    const t0 = performance.now();
    const n0 = times.length;
    setTimeout(() => {
      const ts = times.slice(n0);
      const d = ts.slice(1).map((x, i) => x - ts[i]).sort((a, b) => a - b);
      res({ fps: (ts.length - 1) / ((performance.now() - t0) / 1000), p95: d[Math.floor(d.length * 0.95)] ?? 0, worst: d[d.length - 1] ?? 0 });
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
      const h = scene.hitTest(e.offsetX, e.offsetY);
      info.textContent = JSON.stringify(h);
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
