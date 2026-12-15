// Style sample "Das Blatt" (03-plan.md). Static and clickable, uses the real renderer and the real core
// for prices, gains, bottleneck and best buy. URL: /dev/style/?scene=p1|p3|buy&lang=en|de&safe=1
// No inline styles or scripts (CSP): positions are set through the CSSOM, which CSP allows.
import { TYPES, UPGRADE, type TypeId, type UpgradeId } from '../../src/core/config';
import { gainOf, income, lanes, nextCost, typeVisible, upgradeCost } from '../../src/core/economy';
import { bestBuy, savingTarget } from '../../src/core/buy';
import { phaseOf } from '../../src/core/phases';
import { newCity, type City } from '../../src/core/state';
import type { HitTarget, SceneView } from '../../src/render/api';
import { createScene } from '../../src/render/scene';
import { layout } from '../../src/render/world';
import { banderoleEnd, bell, coin, damSign, defs, jug, rule, scrollEnd, seal, segments, stake } from './ornament';
import { T, fill, num, roman, type Lang } from './text';
import { setWorld, vignette } from './vignette';

const P = new URLSearchParams(location.search);
const SCENE = (P.get('scene') ?? 'p3') as 'p1' | 'p3' | 'buy';
const LANG = (P.get('lang') ?? 'en') as Lang;
const t = T[LANG];
const W = innerWidth;
const Hh = innerHeight;
const DEVICE = W < 600 ? 'phone' : W >= 1100 && W > Hh ? 'pc' : 'tablet';
const HUE = 38; // renderer paper/ink hue; 03-plan.md fixes paper #F6F1E6 and ink #1E1A15 in palette.ts

document.documentElement.lang = LANG;
document.body.dataset.device = DEVICE;
document.body.dataset.scene = SCENE;
if (P.get('safe') === '1') document.body.classList.add('safe');

// ---------- the town ----------
function setCounts(c: City, n: Partial<Record<TypeId, number>>) {
  for (const [k, v] of Object.entries(n)) { c.count[k as TypeId] = v!; c.bought[k as TypeId] = v!; }
}

function makeCity(): City {
  const c = newCity(1, 0, 1234);
  c.opened = true;
  if (SCENE === 'p1') {
    c.t = 8;
    setCounts(c, { well: 1, house: 3 });
    c.coins = 0;
    c.life = 0;
    return c;
  }
  c.t = 2700;
  setCounts(c, { well: 22, wheel: 12, spring: 3, carrier: 31, cart: 14, channel: 6, house: 44, alley: 12, market: SCENE === 'buy' ? 3 : 2 });
  c.upgrades.push('bucket', 'yoke', 'foremanC', 'sandFilter', 'cistern1', 'windlass', 'pavedPaths');
  for (const ty of TYPES) if (c.count[ty.id] > 0) c.firstBuilt[ty.id] = 0;
  c.life = 92000;
  c.coins = SCENE === 'buy' ? 2140 : 9140;
  c.thirst = { id: 904, house: 9, until: c.t + 40 };
  c.cloud = { id: 903, until: c.t + 15, x: DEVICE === 'phone' ? 0.62 : 0.9 };
  return c;
}

const city = makeCity();
const phase = phaseOf(city);
const flow = lanes(city);
const inc = income(city);
setWorld(layout(city, Math.max(3, phase)));

// ---------- helpers ----------
function el<K extends keyof HTMLElementTagNameMap>(tag: K, cls = '', text?: string): HTMLElementTagNameMap[K] {
  const e = document.createElement(tag);
  if (cls) e.className = cls;
  if (text !== undefined) e.textContent = text;
  return e;
}
const coinsTxt = (n: number) => num(n, LANG);
const families = (c: City) => c.count.house + 4 * c.count.alley + 12 * c.count.market + 40 * c.count.bath + 150 * c.count.newtown;

// ---------- frame ----------
const app = document.getElementById('game')!;
app.append(defs());
const plate = el('div', 'plate');
const canvas = el('canvas', 'world');
canvas.setAttribute('role', 'img');
canvas.setAttribute('aria-label', SCENE === 'p1' ? 'A dry valley. A well and three houses with closed shutters.' : 'Arches carry water from the hills to the town.');
const viewBox = el('div', 'view');
viewBox.append(canvas);
plate.append(viewBox);
const mark = el('div', 'platemark');
plate.append(mark);
app.append(plate);

// corner buttons: seal = menu / ledger, bell = sound
const sealBtn = el('button', 'corner seal-btn');
sealBtn.setAttribute('aria-label', `${t.menu} · ${t.ledger}`);
sealBtn.append(seal());
const bellBtn = el('button', 'corner bell-btn');
bellBtn.setAttribute('aria-label', t.sound);
bellBtn.setAttribute('aria-pressed', 'false');
bellBtn.append(bell(SCENE === 'p1'));
plate.append(sealBtn, bellBtn);

// title cartouche
function cartouche(line1: string, line2: string, cls = ''): HTMLElement {
  const c = el('header', `cartouche ${cls}`);
  const l = scrollEnd();
  const r = scrollEnd();
  r.classList.add('right');
  const mid = el('div', 'cart-mid');
  mid.append(el('div', 'cart-l1', line1), el('div', 'cart-l2', line2));
  c.append(l, mid, r);
  return c;
}

if (SCENE === 'p1') {
  plate.append(cartouche(t.subtitle, t.title, 'title'));
} else {
  const fam = families(city);
  const cart = cartouche(`${t.land} · ${t.day} ${roman(4)}`, fill(t.townGoal.replace(' of {of}', '').replace(' von {of}', ''), { n: fam }));
  plate.append(cart);
  const chap = el('div', 'chapter');
  const ct = el('span', 'chap-t');
  ct.append(el('span', 'chap-no', `${roman(phase)} · `), document.createTextNode(t.chapterGoal));
  chap.append(ct, segments(6, 10, 110));
  plate.append(chap);
  const chron = el('p', 'chronicle', t.chronicle);
  chron.setAttribute('aria-live', 'polite');
  plate.append(chron);
}

// ---------- opening (phase 1, story) ----------
let ghost: HTMLElement | null = null;
if (SCENE === 'p1') {
  const op = el('div', 'opening');
  const p1 = el('p', 'op1');
  const ini = el('span', 'initial', t.open1[0]);
  p1.append(ini, document.createTextNode(t.open1.slice(1)));
  const p2 = el('p', 'op2', t.open2);
  op.append(rule(), p1, p2);
  plate.append(op);
  ghost = el('div', 'ghost');
  ghost.setAttribute('aria-hidden', 'true');
  ghost.append(el('span', 'hand', '☞'), el('span', 'ghost-l', t.hint));
  plate.append(ghost);
  const tab = el('div', 'tabno', `${t.plate} I`);
  plate.append(tab);
  op.addEventListener('click', () => op.classList.toggle('dim'));
}

// ---------- the water meter ----------
function meter(value: number, rate: number): HTMLElement {
  const m = el('div', 'meter');
  m.setAttribute('role', 'status');
  m.setAttribute('aria-label', `${coinsTxt(value)} coins, plus ${num(rate, LANG)} per second`);
  m.append(coin());
  const drum = el('div', 'drum');
  const digits = String(Math.floor(value)).padStart(6, '0');
  for (let i = 0; i < digits.length; i++) {
    const d = el('span', `dg${i === digits.length - 1 ? ' run' : ''}${i < digits.length - String(Math.floor(value)).length ? ' lead' : ''}`, digits[i]);
    drum.append(d);
  }
  m.append(drum);
  const r = el('span', 'rate', `+${num(rate, LANG)}${t.perSec}`);
  m.append(r);
  return m;
}

let meterEl: HTMLElement | null = null;
if (SCENE !== 'p1') {
  meterEl = meter(city.coins, inc);
  plate.append(meterEl);
  plate.append(el('div', 'tabno', `${t.plate} ${roman(phase)}`));
}

// ---------- plates (strip) and ledger ----------
interface Offer { id: string; kind: 'type' | 'upgrade'; lane: 'S' | 'C' | 'T' | 'U'; cost: number; gain: number; owned: number; preview: boolean }

function offers(c: City): Offer[] {
  const out: Offer[] = [];
  for (const lane of ['S', 'C', 'T'] as const) {
    let preview = false;
    for (const ty of TYPES.filter((x) => x.lane === lane)) {
      const vis = typeVisible(c, ty) || ty.tier <= 2;
      if (!vis) {
        if (preview) break;
        preview = true;
      }
      out.push({ id: ty.id, kind: 'type', lane, cost: nextCost(c, ty.id), gain: gainOf(c, ty.id), owned: c.count[ty.id], preview: !vis });
      if (!vis) break;
    }
  }
  return out;
}

const best = bestBuy(city);
const saving = savingTarget(city);
const bestTypeId = (() => {
  // the plate with the manicule: best offer in the bottleneck lane (shown even while the jug saves)
  const lane = flow.bottleneck;
  let b: Offer | null = null;
  for (const o of offers(city)) if (o.lane === lane && !o.preview && (!b || o.cost / o.gain < b.cost / b.gain)) b = o;
  return b?.id;
})();

function secondsTo(cost: number): number { return Math.max(0, Math.ceil((cost - city.coins) / Math.max(inc, 1e-9))); }

function plateBtn(o: Offer, size: [number, number], n: number): HTMLButtonElement {
  const b = el('button', `tplate${o.preview ? ' preview' : ''}${o.id === bestTypeId ? ' best' : ''}${city.coins >= o.cost ? ' ok' : ''}`);
  const name = t.names[o.id] ?? o.id;
  b.setAttribute('aria-label', `${name}, ${o.owned} ${t.owned}, ${coinsTxt(o.cost)}${city.coins < o.cost ? ', ' + fill(t.in, { s: secondsTo(o.cost) + ' s' }) : ''}`);
  b.dataset.id = o.id;
  b.append(el('span', 'tno', `${t.plate} ${roman(n)}`));
  if (o.owned > 0) b.append(el('span', 'own', String(o.owned)));
  const v = vignette(o.id, size[0], size[1], devicePixelRatio, HUE);
  b.append(v);
  b.append(el('span', 'tname', t.shorts[o.id] ?? name));
  const pr = el('span', 'price');
  pr.append(coin(), document.createTextNode(coinsTxt(o.cost)));
  b.append(pr);
  if (city.coins < o.cost && !o.preview) b.append(el('span', 'when', fill(t.in, { s: fmtSec(secondsTo(o.cost)) })));
  if (o.id === bestTypeId) b.append(el('span', 'mani', '☞'));
  b.addEventListener('click', () => buy(b, o));
  return b;
}

function fmtSec(s: number): string {
  if (s < 90) return `${s} s`;
  return `${Math.round(s / 60)} min`;
}

function laneTag(lane: 'S' | 'C' | 'T'): HTMLElement {
  const d = el('div', `lanetag${flow.bottleneck === lane ? ' neck' : ''}`);
  d.append(el('span', 'lt', t.lanes[lane]));
  if (flow.bottleneck === lane) {
    const ds = damSign();
    d.append(ds);
    d.setAttribute('title', t.bottleneck);
  }
  return d;
}

function jugBtn(cls: string): HTMLButtonElement {
  const j = el('button', `jugbtn ${cls}`);
  const isSaving = !!(best && best.kind === 'upgrade');
  const cost = best ? best.cost : 1;
  const f = Math.min(1, city.coins / cost);
  j.append(jug(isSaving ? f : 1));
  const lbl = el('span', 'jl1', isSaving ? t.saving : t.best);
  const nm = best ? (best.kind === 'upgrade' ? t.shorts[best.id] ?? t.names[best.id] ?? best.id : t.shorts[best.id] ?? best.id) : '';
  const l2 = el('span', 'jl2', nm);
  j.append(lbl, l2);
  if (isSaving) j.append(el('span', 'jl3', fill(t.in, { s: fmtSec(secondsTo(cost)) })));
  j.setAttribute('aria-label', isSaving ? `${t.savingFor} ${t.names[best!.id] ?? best!.id}, ${fill(t.in, { s: fmtSec(secondsTo(cost)) })}` : `${t.best}: ${nm}`);
  j.addEventListener('click', () => {
    if (isSaving && city.coins < cost) {
      j.classList.remove('wobble');
      void j.offsetWidth;
      j.classList.add('wobble');
      say(fill(t.savingLeft, { s: secondsTo(cost) }));
    }
  });
  return j;
}

let strip: HTMLElement | null = null;
if (SCENE !== 'p1' && DEVICE !== 'pc') {
  strip = el('nav', 'strip');
  strip.setAttribute('aria-label', 'Plates');
  const row = el('div', 'plates');
  const size: [number, number] = DEVICE === 'phone' ? [78, 47] : [104, 62];
  let n = 1;
  let lane = '';
  for (const o of offers(city)) {
    if (o.lane !== lane) { lane = o.lane; row.append(laneTag(o.lane as 'S' | 'C' | 'T')); }
    row.append(plateBtn(o, size, n++));
  }
  strip.append(row, jugBtn('instrip'));
  app.append(strip);
  // start the strip at the bottleneck lane (the strip follows the world)
  setTimeout(() => {
    const tag = row.querySelector('.lanetag.neck') as HTMLElement | null;
    if (tag) row.scrollLeft = Math.max(0, tag.offsetLeft - row.offsetLeft - 8);
  }, 200);
}

// ledger: right page on PC; on phone and tablet the seal opens it as a sheet (second layer)
function ledger(): HTMLElement {
  const L = el('aside', 'ledger');
  L.setAttribute('aria-label', t.ledger);
  const h = el('header', 'lg-head');
  h.append(el('h2', 'lg-title', t.ledger), el('div', 'lg-sub', t.ledgerSub));
  L.append(h);
  // lane scale: the three lanes as a map scale; the bottleneck has the dam sign
  const sc = el('div', 'lg-scale');
  const mx = Math.max(flow.S, flow.C, flow.T);
  for (const lane of ['S', 'C', 'T'] as const) {
    const v = flow[lane];
    const r = el('div', `sc-row${flow.bottleneck === lane ? ' neck' : ''}`);
    r.append(el('span', 'sc-n', t.lanes[lane]));
    const bar = el('span', 'sc-bar');
    const fillEl = el('span', 'sc-fill');
    fillEl.style.width = `${Math.round((v / mx) * 100)}%`;
    bar.append(fillEl);
    const dl = el('span', 'sc-d');
    dl.style.left = `${Math.round((flow.D / mx) * 100)}%`;
    bar.append(dl);
    r.append(bar, el('span', 'sc-v', `${num(v, LANG)} L/s`));
    if (flow.bottleneck === lane) r.append(damSign());
    sc.append(r);
  }
  L.append(sc);
  const body = el('div', 'lg-body');
  let n = 1;
  const order = (['S', 'C', 'T'] as const).slice().sort((a, b) => (a === flow.bottleneck ? -1 : b === flow.bottleneck ? 1 : 0));
  for (const lane of order) {
    const sec = el('section', `lg-lane${flow.bottleneck === lane ? ' neck' : ''}`);
    const hd = el('h3', 'lg-h');
    hd.append(el('span', 'lg-roman', roman(['S', 'C', 'T'].indexOf(lane) + 1) + '.'), document.createTextNode(` ${t.lanes[lane]}`));
    if (flow.bottleneck === lane) { const s = el('span', 'lg-neck'); s.append(damSign(), document.createTextNode(` ${t.bottleneck}`)); hd.append(s); }
    sec.append(hd);
    for (const o of offers(city).filter((x) => x.lane === lane)) {
      const row = el('button', `lg-row${o.preview ? ' preview' : ''}${o.id === bestTypeId ? ' best' : ''}`);
      row.dataset.id = o.id;
      row.append(vignette(o.id, 56, 36, devicePixelRatio, HUE));
      const mid = el('span', 'lg-mid');
      mid.append(el('span', 'lg-name', t.names[o.id] ?? o.id));
      mid.append(el('span', 'lg-meta', o.preview ? '' : `${o.owned} ${t.owned} · +${num(o.gain, LANG)}${t.perSec}`));
      row.append(mid);
      const pr = el('span', 'lg-price');
      const pv = el('span', 'pv');
      pv.append(coin(), document.createTextNode(coinsTxt(o.cost)));
      pr.append(pv);
      if (city.coins < o.cost && !o.preview) pr.append(el('span', 'when', fill(t.in, { s: fmtSec(secondsTo(o.cost)) })));
      row.append(pr);
      if (o.id === bestTypeId) row.append(el('span', 'mani', '☞'));
      row.setAttribute('aria-label', `${t.names[o.id]}, ${o.owned} ${t.owned}, ${coinsTxt(o.cost)}`);
      row.addEventListener('click', () => buy(row, o));
      sec.append(row);
      n++;
    }
    body.append(sec);
  }
  const ws = el('section', 'lg-lane');
  ws.append(el('h3', 'lg-h', `IV. ${t.workshop}`));
  for (const id of ['foremanS', 'foremanT', 'repairCrew'] as UpgradeId[]) {
    const u = UPGRADE[id];
    const row = el('button', `lg-row up${saving === id ? ' saving' : ''}`);
    row.append(vignette(id, 56, 36, devicePixelRatio, HUE));
    const mid = el('span', 'lg-mid');
    mid.append(el('span', 'lg-name', t.names[id]));
    if (saving === id) mid.append(el('span', 'lg-meta', `${t.savingFor} · ${fill(t.in, { s: fmtSec(secondsTo(upgradeCost(city, u))) })}`));
    row.append(mid);
    const pr = el('span', 'lg-price');
    const pv = el('span', 'pv');
    pv.append(coin(), document.createTextNode(coinsTxt(upgradeCost(city, u))));
    pr.append(pv);
    row.append(pr);
    ws.append(row);
  }
  body.append(ws);
  L.append(body);
  const foot = el('footer', 'lg-foot');
  const qty = el('div', 'qty');
  qty.setAttribute('role', 'radiogroup');
  t.buyN.forEach((q, i) => {
    const b = el('button', `q${i === 0 ? ' on' : ''}`, q);
    b.setAttribute('role', 'radio');
    b.setAttribute('aria-checked', String(i === 0));
    qty.append(b);
  });
  foot.append(qty, jugBtn('inledger'));
  L.append(foot);
  return L;
}

if (SCENE !== 'p1' && DEVICE === 'pc') app.append(ledger());
let sheet: HTMLElement | null = null;
sealBtn.addEventListener('click', () => {
  if (DEVICE === 'pc' || SCENE === 'p1') return;
  if (!sheet) { sheet = ledger(); sheet.classList.add('sheet'); app.append(sheet); }
  sheet.classList.toggle('open');
});

// ---------- caption line for short messages ----------
let sayT = 0;
function say(s: string) {
  const c = plate.querySelector('.chronicle') as HTMLElement | null;
  if (!c) return;
  c.textContent = s;
  c.classList.add('msg');
  clearTimeout(sayT);
  sayT = window.setTimeout(() => { c.classList.remove('msg'); c.textContent = t.chronicle; }, 3000);
}

// ---------- buying: stamp on the plate, scaffold at the site ----------
function buy(btn: HTMLElement, o: Offer) {
  if (city.coins < o.cost) {
    btn.classList.remove('nope');
    void btn.offsetWidth;
    btn.classList.add('nope');
    return;
  }
  city.coins -= o.cost;
  stampOn(btn);
  if (meterEl) { const m = meter(city.coins, inc); meterEl.replaceWith(m); meterEl = m; }
}

function stampOn(btn: HTMLElement) {
  btn.querySelector('.stamp')?.remove();
  const s = el('span', 'stamp', t.built);
  btn.append(s);
  btn.classList.add('pressed');
  setTimeout(() => btn.classList.remove('pressed'), 160);
}

// ---------- world overlay: build sites, legend letters, banderole ----------
interface Site { id: TypeId; el: HTMLElement }
const sites: Site[] = [];
const letters: { t: HitTarget; el: HTMLElement }[] = [];
let band: HTMLElement | null = null;

if (SCENE !== 'p1') {
  const want: TypeId[] = DEVICE === 'phone' ? ['market', 'house'] : ['market', 'alley', 'house'];
  for (const id of want) {
    const s = el('button', 'site');
    const cost = nextCost(city, id);
    s.setAttribute('aria-label', fill(t.site, { name: t.names[id], c: coinsTxt(cost), g: num(gainOf(city, id), LANG) }));
    const fp = el('span', 'footprint');
    const tag = el('span', 'tag');
    tag.append(el('span', 'tag-n', t.shorts[id]), el('span', 'tag-p', coinsTxt(cost)));
    s.append(fp, stake(), tag);
    if (city.coins >= cost) s.classList.add('ok');
    s.addEventListener('click', () => {
      const pl = document.querySelector(`.tplate[data-id="${id}"], .lg-row[data-id="${id}"]`) as HTMLElement | null;
      const o = offers(city).find((x) => x.id === id)!;
      if (pl) buy(pl, o);
      s.classList.add('raised');
    });
    plate.append(s);
    sites.push({ id, el: s });
  }
  const mk = (letter: string, tg: HitTarget, label: string) => {
    const b = el('button', 'letter', letter);
    b.setAttribute('aria-label', label);
    b.addEventListener('click', () => say(`${letter} · ${label}`));
    plate.append(b);
    letters.push({ t: tg, el: b });
  };
  mk('A', { kind: 'thirst', id: 904 }, t.legendA);
  mk('B', { kind: 'cloud' }, t.legendB);
  band = el('div', 'banderole');
  const be1 = banderoleEnd();
  const be2 = banderoleEnd();
  be2.classList.add('right');
  band.append(be1, el('span', 'bd-t', t.thirstSay), be2);
  band.setAttribute('aria-hidden', 'true');
  plate.append(band);
  if (SCENE === 'buy') {
    const pl = document.querySelector('.tplate[data-id="market"], .lg-row[data-id="market"]') as HTMLElement | null;
    if (pl) {
      pl.append(el('span', 'stamp still', t.built));
      pl.classList.add('justbought');
    }
  }
}

// ---------- renderer ----------
const scene = createScene(canvas);
let crank: SceneView['crank'] = SCENE === 'p1' ? { fill: 0.34, sweetFrom: 0.88 } : null;
let extra = 0; // canvas extends below the plate on phones so the ground sits at ~64 % (03-plan.md g: SceneView.groundAt)

function fit() {
  const r = plate.getBoundingClientRect();
  const ph = r.height;
  if (W < 600) {
    const want = SCENE === 'p1' ? 0.62 : 0.92;
    const H = Math.round((ph * want) / 0.47);
    extra = Math.max(0, H - ph);
  } else {
    const want = SCENE === 'p1' ? 0.66 : 0.9;
    extra = Math.max(0, Math.round((ph * want) / 0.78) - ph);
  }
  canvas.style.height = `${ph + extra}px`;
  scene.resize(Math.round(r.width), Math.round(ph + extra), devicePixelRatio);
}
new ResizeObserver(fit).observe(plate);
fit();

const mkView = (now: number): SceneView => ({
  city, flow, phase, incomePerSec: inc, now, gameTime: city.t + (now % 1), night: 0,
  palette: { water: '#0092c4', hue: HUE }, reducedMotion: P.get('rm') === '1', fewerEffects: false, clearSurfaces: false,
  crank, holding: null, mobile: W < 600, uiOccludeBottom: extra,
});

function place() {
  const pr = plate.getBoundingClientRect();
  const cr = canvas.getBoundingClientRect();
  const ox = cr.left - pr.left;
  const oy = cr.top - pr.top;
  // build sites: free plots at the edge of town (the real game takes them from world.ts, 03-plan.md g)
  const SPOT: Record<string, Record<string, [number, number]>> = {
    phone: { market: [0.6, 0.72], house: [0.8, 0.5] },
    tablet: { market: [0.56, 0.74], alley: [0.8, 0.66], house: [0.93, 0.6] },
    pc: { market: [0.58, 0.76], alley: [0.8, 0.7], house: [0.93, 0.62] },
  };
  for (const s of sites) {
    const sp = SPOT[DEVICE][s.id];
    if (!sp) { s.el.classList.add('off'); continue; }
    s.el.style.left = `${Math.round(sp[0] * pr.width)}px`;
    s.el.style.top = `${Math.round(sp[1] * pr.height)}px`;
  }
  for (const L of letters) {
    const p = scene.screenPos(L.t);
    if (!p) continue;
    L.el.style.left = `${Math.round(ox + p.x)}px`;
    L.el.style.top = `${Math.round(oy + p.y - (L.t.kind === 'cloud' ? 0 : 34))}px`;
    if (L.t.kind === 'thirst' && band) {
      const bw = band.offsetWidth;
      band.style.left = `${Math.round(Math.max(bw / 2 + 6, Math.min(pr.width - bw / 2 - 6, ox + p.x)))}px`;
      band.style.top = `${Math.round(oy + p.y - 78)}px`;
    }
  }
  if (ghost) {
    const p = scene.screenPos({ kind: 'well' });
    if (p) {
      ghost.style.left = `${Math.round(ox + p.x)}px`;
      ghost.style.top = `${Math.round(oy + p.y)}px`;
    }
  }
}

let started = false;
const loop = (ms: number) => {
  const v = mkView(ms / 1000);
  scene.frame(v, 1 / 60);
  if (!started) { started = true; if (SCENE === 'p1' && DEVICE === 'phone') { scene.focus({ kind: 'well' }); setTimeout(() => scene.pan(-120, 0), 450); } if (SCENE !== 'p1') { if (DEVICE !== 'phone') scene.zoomIn(); if (DEVICE === 'tablet') scene.zoomIn(); scene.focus({ kind: 'lane', lane: 'T' }); } }
  place();
  const d = (scene as unknown as { _debug: () => { cache: { pending: number }; missing: number } })._debug();
  (window as unknown as { __ready: boolean }).__ready = d.cache.pending === 0 && d.missing === 0 && document.fonts.status === 'loaded';
  requestAnimationFrame(loop);
};
requestAnimationFrame(loop);

// clickable: hold the well in phase 1 (ring fills), tap the opening to dim it
canvas.addEventListener('pointerdown', (e) => {
  const r = canvas.getBoundingClientRect();
  const h = scene.hitTest(e.clientX - r.left, e.clientY - r.top);
  if (h?.kind === 'well') { crank = { fill: 0, sweetFrom: 0.88 }; ghost?.classList.add('gone'); }
});
canvas.addEventListener('pointerup', () => { crank = SCENE === 'p1' ? null : crank; });
setInterval(() => { if (crank && SCENE === 'p1' && ghost?.classList.contains('gone')) crank = { ...crank, fill: Math.min(1, crank.fill + 0.05) }; }, 50);

(window as unknown as { __sites: unknown }).__sites = () => sites.map((x) => [x.id, x.el.style.left, x.el.style.top, x.el.className]);
(window as unknown as { __info: unknown }).__info = { phase, flow, inc, best, saving, coins: city.coins, fam: families(city), device: DEVICE };
