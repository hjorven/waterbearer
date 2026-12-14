// Listening page for the sound engine: one button per sound, water variants A/B/C, offline peak check.
import { AudioEngine, buildMaster, type DebugSound } from '../src/audio/engine';
import type { AmbienceState } from '../src/audio/api';
import { Ambience } from '../src/audio/ambience';
import { TYPE, type Lane, type TypeId } from '../src/core/config';
import type { GameEvent } from '../src/core/events';
import { LANE_BASE, scaleFreq } from '../src/audio/quantize';
import { activeVoices, bell, chainClick, chord, creak, hammering, hissClick, jugKnock, stoneKnock, uiSound, woodKnock } from '../src/audio/voices';
import { drip, gurgle, pourOut, splash, type Variant } from '../src/audio/water';
import { bird, cheer, cricket, festival, firstWater, rush } from '../src/audio/moments';

const audio = new AudioEngine();
const main = document.getElementById('main')!;
const stateEl = document.getElementById('state')!;

for (const ev of ['pointerup', 'touchend', 'click', 'keydown'] as const) {
  window.addEventListener(ev, () => audio.unlock(), { passive: true });
}
document.addEventListener('visibilitychange', () => (document.hidden ? audio.suspend() : audio.resume()));
setInterval(() => {
  stateEl.textContent = audio.running() ? 'Sound on.' : 'Sound off. Click anywhere to start.';
  document.body.dataset.voices = String(activeVoices());
  document.body.dataset.ctx = audio.context()?.ctx.state ?? 'none';
}, 300);

function el<K extends keyof HTMLElementTagNameMap>(tag: K, text = '', cls = ''): HTMLElementTagNameMap[K] {
  const e = document.createElement(tag);
  if (text) e.textContent = text;
  if (cls) e.className = cls;
  return e;
}
function section(title: string): HTMLElement {
  const s = el('section');
  s.append(el('h2', title));
  main.append(s);
  return s;
}
function row(parent: HTMLElement, label: string): HTMLElement {
  const r = el('div', '', 'row');
  r.append(el('span', label, 'label'));
  parent.append(r);
  return r;
}
function button(parent: HTMLElement, label: string, fn: () => void): HTMLButtonElement {
  const b = el('button', label);
  b.type = 'button';
  b.addEventListener('click', fn);
  parent.append(b);
  return b;
}
/** Button that acts while held: start on pointerdown, stop on release/leave. */
function holdButton(parent: HTMLElement, label: string, start: () => void, stop: () => void): HTMLButtonElement {
  const b = el('button', label);
  b.type = 'button';
  let on = false;
  const end = () => {
    if (!on) return;
    on = false;
    b.classList.remove('on');
    stop();
  };
  b.addEventListener('pointerdown', () => {
    audio.unlock();
    on = true;
    b.classList.add('on');
    start();
  });
  b.addEventListener('pointerup', end);
  b.addEventListener('pointerleave', end);
  b.addEventListener('pointercancel', end);
  parent.append(b);
  return b;
}
function slider(parent: HTMLElement, min: number, max: number, step: number, value: number, fn: (v: number) => void): HTMLInputElement {
  const i = el('input');
  i.type = 'range';
  i.min = String(min);
  i.max = String(max);
  i.step = String(step);
  i.value = String(value);
  const out = el('span', '', 'mono');
  const upd = () => {
    out.textContent = i.value;
    fn(Number(i.value));
  };
  i.addEventListener('input', upd);
  parent.append(i, out);
  out.textContent = i.value;
  return i;
}

// ---------------------------------------------------------------- volumes
let sfx = 0.5;
let ambVol = 0.3;
let muted = false;
{
  const s = section('Volume');
  const r1 = row(s, 'Effects');
  slider(r1, 0, 1, 0.05, sfx, (v) => audio.setVolumes((sfx = v), ambVol, muted));
  const r2 = row(s, 'Ambience');
  slider(r2, 0, 1, 0.05, ambVol, (v) => audio.setVolumes(sfx, (ambVol = v), muted));
  const r3 = row(s, '');
  const m = button(r3, 'Mute', () => {
    muted = !muted;
    m.classList.toggle('on', muted);
    audio.setVolumes(sfx, ambVol, muted);
  });
}

// ---------------------------------------------------------------- water (the stars)
const VARIANTS: Variant[] = ['A', 'B', 'C'];
{
  const s = section('Water: compare A / B / C');
  const r1 = row(s, 'Splash (perfect)');
  for (const v of VARIANTS) button(r1, `Splash ${v}`, () => (audio.setWater({ splash: v }), audio.perfect()));
  const r2 = row(s, 'Gurgle');
  let fill = 0.5;
  for (const v of VARIANTS) button(r2, `Gurgle ${v}`, () => (audio.setWater({ gurgle: v }), audio.pour(fill)));
  const r3 = row(s, 'Fill level');
  slider(r3, 0, 1, 0.05, fill, (x) => (fill = x));
  const r4 = row(s, 'Pour (hold)');
  for (const v of VARIANTS) {
    let timer = 0;
    let f = 0;
    holdButton(r4, `Pour ${v}`, () => {
      audio.setWater({ gurgle: v });
      f = 0;
      timer = window.setInterval(() => {
        f = Math.min(1, f + 0.017);
        audio.pour(f);
      }, 50);
    }, () => clearInterval(timer));
  }
  const r5 = row(s, 'Stream loop');
  for (const v of VARIANTS) button(r5, `Stream ${v}`, () => {
    audio.setWater({ stream: v });
    ambOn = true;
    pushAmbience();
  });
  button(r5, 'Stream off', () => {
    ambOn = false;
    pushAmbience();
  });
}

// ---------------------------------------------------------------- hand feedback
{
  const s = section('Hand work (immediate)');
  const r = row(s, '');
  holdButton(r, 'Crank (hold)', () => audio.crank(true), () => audio.crank(false));
  button(r, 'Perfect splash', () => audio.perfect());
  button(r, 'Coin now', () => audio.coinNow());
  button(r, 'Coin run x8', () => {
    for (let i = 0; i < 8; i++) setTimeout(() => audio.coinNow(), i * 140);
  });
  const r2 = row(s, 'UI');
  for (const k of ['click', 'wobble', 'open', 'close'] as const) button(r2, k, () => audio.ui(k));
  const r3 = row(s, 'Parts');
  const parts: DebugSound[] = ['creak', 'chain', 'hammer', 'drip', 'rush', 'bird', 'cricket'];
  for (const p of parts) button(r3, p, () => audio.debugPlay(p));
}

// ---------------------------------------------------------------- game events
const SAMPLE: { label: string; e: GameEvent }[] = [
  { label: 'bought well', e: { type: 'bought', id: 'well', n: 1 } },
  { label: 'bought carrier', e: { type: 'bought', id: 'carrier', n: 1 } },
  { label: 'bought house', e: { type: 'bought', id: 'house', n: 1 } },
  { label: 'bought market', e: { type: 'bought', id: 'market', n: 1 } },
  { label: 'bought aqueduct', e: { type: 'bought', id: 'aqueduct', n: 1 } },
  { label: 'foreman bought', e: { type: 'foremanBought', id: 'cart', n: 1 } },
  { label: 'first', e: { type: 'first', id: 'wheel' } },
  { label: 'milestone S', e: { type: 'milestone', id: 'well', n: 25 } },
  { label: 'milestone C', e: { type: 'milestone', id: 'carrier', n: 25 } },
  { label: 'milestone T', e: { type: 'milestone', id: 'house', n: 25 } },
  { label: 'upgrade', e: { type: 'upgrade', id: 'bucket', by: 'player' } },
  { label: 'section', e: { type: 'section', n: 3 } },
  { label: 'phase', e: { type: 'phase', phase: 2 } },
  { label: 'thirst', e: { type: 'thirst', house: 1 } },
  { label: 'thirst missed', e: { type: 'thirstMissed' } },
  { label: 'leak', e: { type: 'leak', slot: 0 } },
  { label: 'leak fixed', e: { type: 'leakFixed', auto: false } },
  { label: 'rain (60 s)', e: { type: 'rain' } },
  { label: 'inaugurated', e: { type: 'inaugurated', id: 'market', byHand: true } },
  { label: 'bonus', e: { type: 'bonus', coins: 50, reason: 'thirst' } },
  { label: 'bucket', e: { type: 'bucket', litres: 10, perfect: false } },
  { label: 'opened (return)', e: { type: 'opened' } },
  { label: 'first water', e: { type: 'firstWater' } },
  { label: 'complete (festival)', e: { type: 'complete' } },
];
{
  const s = section('Game events');
  const r = row(s, '');
  for (const { label, e } of SAMPLE) {
    const lane: Lane | undefined = 'id' in e && e.id in TYPE ? TYPE[e.id as TypeId].lane : undefined;
    button(r, label, () => audio.event(e, lane));
  }
}

// ---------------------------------------------------------------- coins
{
  const s = section('Town income (quantised, max 6 per half bar)');
  let cps = 50;
  const r1 = row(s, 'Coins/s (log10)');
  slider(r1, 0, 5, 0.5, Math.log10(cps), (v) => (cps = Math.pow(10, v)));
  const r2 = row(s, 'Lanes');
  for (const lane of ['S', 'C', 'T'] as Lane[]) {
    let timer = 0;
    const b = button(r2, `Income ${lane}`, () => {
      if (timer) {
        clearInterval(timer);
        timer = 0;
        b.classList.remove('on');
        return;
      }
      b.classList.add('on');
      audio.income(cps, lane);
      timer = window.setInterval(() => audio.income(cps, lane), 1000);
    });
  }
}

// ---------------------------------------------------------------- ambience
let ambOn = false;
const amb: AmbienceState = { delivered: 100, phase: 1, night: false, raining: false, townSize: 10 };
function pushAmbience(): void {
  audio.ambience(ambOn ? amb : { ...amb, delivered: 0 });
  if (!ambOn) audio.setVolumes(sfx, 0, muted);
  else audio.setVolumes(sfx, ambVol, muted);
}
setInterval(() => ambOn && audio.ambience(amb), 1000);
{
  const s = section('Ambience');
  const r0 = row(s, '');
  const t = button(r0, 'Ambience on', () => {
    ambOn = !ambOn;
    t.classList.toggle('on', ambOn);
    pushAmbience();
  });
  const n = button(r0, 'Night', () => {
    amb.night = !amb.night;
    n.classList.toggle('on', amb.night);
    pushAmbience();
  });
  const rn = button(r0, 'Raining', () => {
    amb.raining = !amb.raining;
    rn.classList.toggle('on', amb.raining);
    pushAmbience();
  });
  const r1 = row(s, 'Delivered (log10 L/s)');
  slider(r1, 0, 6, 0.25, 2, (v) => ((amb.delivered = Math.pow(10, v)), pushAmbience()));
  const r2 = row(s, 'Phase');
  slider(r2, 1, 5, 1, 1, (v) => ((amb.phase = v), pushAmbience()));
  const r3 = row(s, 'Town size');
  slider(r3, 0, 200, 5, 10, (v) => ((amb.townSize = v), pushAmbience()));
}

// ---------------------------------------------------------------- offline peak check
type Render = (c: BaseAudioContext, out: AudioNode, t: number) => void;
const D4 = LANE_BASE.C;
export const OFFLINE: Record<string, [Render, number]> = {
  woodKnock: [(c, o, t) => woodKnock(c, o, t), 0.6],
  stoneKnock: [(c, o, t) => stoneKnock(c, o, t), 0.8],
  hammering: [(c, o, t) => hammering(c, o, t), 0.9],
  coinBell: [(c, o, t) => bell(c, o, t, scaleFreq(LANE_BASE.S, 0), 0.34), 0.6],
  milestone: [(c, o, t) => chord(c, o, t, [0, 2, 3].map((d) => scaleFreq(LANE_BASE.T, d)), 0.42), 1],
  hissClick: [(c, o, t) => hissClick(c, o, t), 0.7],
  chain: [(c, o, t) => chainClick(c, o, t), 0.2],
  creak: [(c, o, t) => creak(c, o, t), 0.3],
  jug: [(c, o, t) => jugKnock(c, o, t), 0.4],
  ui: [(c, o, t) => (uiSound(c, o, t, 'click'), uiSound(c, o, t + 0.1, 'wobble'), uiSound(c, o, t + 0.5, 'open')), 1],
  splashA: [(c, o, t) => splash(c, o, t, 'A', 0.8, 1.2), 0.7],
  splashB: [(c, o, t) => splash(c, o, t, 'B', 0.8, 1.2), 0.7],
  splashC: [(c, o, t) => splash(c, o, t, 'C', 0.8, 1.2), 0.7],
  gurgleA: [(c, o, t) => gurgle(c, o, t, 0.8, 'A'), 0.4],
  gurgleB: [(c, o, t) => gurgle(c, o, t, 0.8, 'B'), 0.4],
  gurgleC: [(c, o, t) => gurgle(c, o, t, 0.8, 'C'), 0.4],
  drip: [(c, o, t) => drip(c, o, t), 0.3],
  pourOut: [(c, o, t) => pourOut(c, o, t), 0.9],
  rush: [(c, o, t) => rush(c, o, t), 2.8],
  cheer: [(c, o, t) => cheer(c, o, t), 2.8],
  firstWater: [(c, o, t) => firstWater(c, o, t), 7.8],
  festival: [(c, o, t) => festival(c, o, t, 0.42), 12.5],
  bird: [(c, o, t) => bird(c, o, t), 0.8],
  cricket: [(c, o, t) => cricket(c, o, t), 1.2],
  bonusRun: [(c, o, t) => { for (let i = 0; i < 4; i++) bell(c, o, t + i * 0.07, scaleFreq(D4, i * 2 + 5), 0.2, 0.28); }, 0.8],
};

function ambienceRender(variant: Variant, full: boolean): Render {
  return (c, o, t) => {
    const a = new Ambience(c, o, variant);
    a.start(t);
    a.apply({ delivered: full ? 1e6 : 10, phase: full ? 5 : 1, night: false, raining: full, townSize: full ? 200 : 0 }, t);
    for (let k = 0; k < 16; k++) a.tick(t + k * 0.25);
  };
}
OFFLINE.streamA_full = [ambienceRender('A', true), 4];
OFFLINE.streamB_full = [ambienceRender('B', true), 4];
OFFLINE.streamC_full = [ambienceRender('C', true), 4];
OFFLINE.streamC_quiet = [ambienceRender('C', false), 4];

export interface PeakRow { name: string; peak: number; rms: number }

/** Render one sound through the real master chain (effects and ambience at 100 %) and measure it. */
async function measure(name: string, fn: Render, seconds: number): Promise<PeakRow> {
  const sr = 44100;
  const c = new OfflineAudioContext(1, Math.ceil(sr * (seconds + 0.2)), sr);
  const bus = buildMaster(c, 1, 1);
  const out = name.startsWith('stream') ? bus.amb : bus.sfx;
  fn(c, out, 0.05);
  const buf = await c.startRendering();
  const d = buf.getChannelData(0);
  let peak = 0;
  let sum = 0;
  for (let i = 0; i < d.length; i++) {
    const x = Math.abs(d[i]);
    if (x > peak) peak = x;
    sum += x * x;
  }
  return { name, peak, rms: Math.sqrt(sum / d.length) };
}

export async function measureAll(): Promise<PeakRow[]> {
  const rows: PeakRow[] = [];
  for (const [name, [fn, s]] of Object.entries(OFFLINE)) rows.push(await measure(name, fn, s));
  return rows;
}

{
  const s = section('Offline level check (effects and ambience at 100 %)');
  const r = row(s, '');
  const out = el('div');
  s.append(out);
  button(r, 'Measure peaks', async () => {
    out.textContent = 'Rendering ...';
    const rows = await measureAll();
    const tbl = el('table');
    const head = el('tr');
    head.append(el('th', 'sound'), el('th', 'peak'), el('th', 'rms'));
    tbl.append(head);
    for (const x of rows) {
      const tr = el('tr');
      const bad = x.peak >= 0.9 || x.peak < 0.005;
      tr.append(el('td', x.name), el('td', x.peak.toFixed(3), bad ? 'bad' : ''), el('td', x.rms.toFixed(4)));
      tbl.append(tr);
    }
    out.replaceChildren(tbl);
    document.body.dataset.peaks = JSON.stringify(rows);
  });
}
