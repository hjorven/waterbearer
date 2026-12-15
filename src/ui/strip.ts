// The strip of plates (plan v2 e.1, e.2, e.4, e.5): phone and tablet portrait at the bottom, phone
// landscape as the right column. Fixed lane order Source, Channel, Town, Workshop; the bottleneck is
// only marked (ink label, dam sign, word), never moved to the front. Tap buys with the chosen amount,
// hold 500 ms opens the plate sheet. Order and places freeze for 1.5 s after a purchase (lock.ts).
import { price as fmtCoins, inTime, num, rate, t } from '../i18n';
import type { Game } from '../core/state';
import { lanes } from '../core/economy';
import type { SceneApi } from '../render/api';
import { attr, h, text, toggle, labelInName } from './dom';
import { coin, damSign } from './ornament';
import { LANE_ORDER, offers, upcoming, type Offer, type OfferLane } from './offers';
import type { Shop } from './shop';
import { vignetteEl } from './vignettes';

export const HOLD_MS = 500;

export function offerName(o: Offer, short = false): string {
  if (o.kind === 'upgrade') return t(`upgrade.${o.id}.${short ? 'short' : 'name'}`);
  return t(`build.${o.id}.${short ? 'short' : 'name'}`);
}

export function laneName(l: OfferLane): string {
  return l === 'W' ? t('ui.workshop') : t(`lane.${l}.name`);
}

export function offerAria(o: Offer): string {
  const name = offerName(o);
  if (o.unlockAt !== undefined) return t('aria.entryUpcoming', { name, cost: fmtCoins(o.cost), n: fmtCoins(o.unlockAt) });
  if (o.preview) return t('aria.entryPreview', { name, cost: fmtCoins(o.cost) });
  if (o.section !== null) return t('aria.section', { n: o.section, of: 10, cost: fmtCoins(o.cost) });
  if (o.kind === 'upgrade') return t('aria.upgrade', { name, cost: fmtCoins(o.cost) }) + (o.ok ? '' : `, ${t('ui.affordableIn', { t: inTime(o.wait) })}`);
  const base = { name, n: o.owned, gain: rate(o.gain), cost: fmtCoins(o.cost) };
  return o.ok ? t('aria.entry', base) : t('aria.entryWhen', { ...base, t: inTime(o.wait) });
}

/** Press-and-hold on a button without a click afterwards (plan v2 e.8 Nr. 3, f "Halten"). */
export function holdable(el: HTMLElement, onHold: () => void, onTap: (ev: MouseEvent) => void) {
  let timer = 0;
  let held = false;
  let sx = 0;
  let sy = 0;
  el.addEventListener('pointerdown', (e) => {
    held = false;
    sx = e.clientX;
    sy = e.clientY;
    window.clearTimeout(timer);
    timer = window.setTimeout(() => { held = true; onHold(); }, HOLD_MS);
  });
  el.addEventListener('pointermove', (e) => { if (Math.abs(e.clientX - sx) + Math.abs(e.clientY - sy) > 10) window.clearTimeout(timer); });
  for (const ev of ['pointerup', 'pointercancel', 'pointerleave']) el.addEventListener(ev, () => window.clearTimeout(timer));
  el.addEventListener('contextmenu', (e) => e.preventDefault());
  el.addEventListener('click', (e) => {
    if (held) { held = false; e.preventDefault(); return; }
    onTap(e);
  });
}

export function qtyGroup(shop: Shop, cls: string) {
  const el = h('div', { class: `qty ${cls}`, role: 'radiogroup', 'aria-label': t('aria.qty') });
  const opts: [1 | 10 | 'max', string][] = [[1, t('ui.x1')], [10, t('ui.x10')], ['max', t('ui.qtyMax')]];
  const btns = opts.map(([q, label]) => {
    const b = h('button', { type: 'button', class: 'q', role: 'radio', text: label });
    b.addEventListener('click', () => shop.setQty(q));
    b.addEventListener('keydown', (e) => {
      if (e.key !== 'ArrowDown' && e.key !== 'ArrowUp' && e.key !== 'ArrowLeft' && e.key !== 'ArrowRight') return;
      e.preventDefault();
      shop.nextQty();
      btns[opts.findIndex(([x]) => x === shop.qty)].focus();
    });
    el.append(b);
    return b;
  });
  const sync = () => opts.forEach(([q], i) => {
    attr(btns[i], 'aria-checked', String(q === shop.qty));
    btns[i].tabIndex = q === shop.qty ? 0 : -1;
    toggle(btns[i], 'on', q === shop.qty);
  });
  shop.onQty(sync);
  sync();
  return el;
}

/** Phone: one button that cycles ×1 → ×10 → Max (three 44 px radios do not fit beside the plates). */
export function qtyCycle(shop: Shop) {
  const qv = h('span', { class: 'qv' });
  const qn = h('span', { class: 'qn', text: t('ui.qtyWord') });
  const el = h('button', { type: 'button', class: 'qtycyc' }, qv, ' ', qn);
  const word = () => (shop.qty === 1 ? t('ui.x1') : shop.qty === 10 ? t('ui.x10') : t('ui.qtyMax'));
  const sync = () => { text(qv, word()); };
  el.addEventListener('click', () => shop.nextQty());
  shop.onQty(sync);
  sync();
  return el;
}

/** One size smaller when a name does not fit its plate (review 06 M5). */
export function fitText(el: HTMLElement) {
  el.classList.remove('tight', 'wrap');
  if (el.scrollWidth <= el.clientWidth + 0.5) return;
  el.classList.add('tight');
  // still too wide (narrow landscape plates): two lines, broken at a space or soft hyphen
  if (el.scrollWidth > el.clientWidth + 0.5) el.classList.add('wrap');
}

interface PlateEl { o: Offer; btn: HTMLButtonElement; own: HTMLElement; name: HTMLElement; price: HTMLElement; pv: Text; when: HTMLElement; mani: HTMLElement }

export interface StripCtx {
  game(): Game;
  scene: SceneApi;
  shop: Shop;
  water(): string;
  showTags(): boolean;
  showWorkshop(): boolean;
  reducedMotion(): boolean;
  openSheet(o: Offer, from: HTMLElement): void;
  plateSize(): [number, number];
  /** The plate with the manicule: the one next step of the now line, else the best in the bottleneck lane. */
  pointKey(): string | null;
}

export function createStrip(ctx: StripCtx, jugEl: HTMLElement) {
  const row = h('div', { class: 'plates', role: 'group', 'aria-label': t('ui.plates') });
  const qty = qtyGroup(ctx.shop, 'in-strip');
  const cyc = qtyCycle(ctx.shop);
  const el = h('nav', { class: 'strip', 'aria-label': t('ui.plates'), hidden: true }, row, qty, cyc, jugEl);
  const plates = new Map<string, PlateEl>();
  const tags = new Map<OfferLane, { el: HTMLElement; lt: HTMLElement; dam: HTMLElement }>();
  let order = '';
  let lastTouch = 0;
  let lastNeck = '';
  let vsize = '';
  // names and prices are measured; measure again once the engraved fonts have arrived
  const refit = () => { for (const p of plates.values()) { p.name.dataset.w = ''; p.pv.textContent = ''; } };
  try { document.fonts?.addEventListener('loadingdone', refit); void document.fonts?.ready.then(refit); } catch { /* old browser */ }
  for (const ev of ['pointerdown', 'wheel', 'touchstart']) row.addEventListener(ev, () => { lastTouch = performance.now(); }, { passive: true });

  function tag(l: OfferLane) {
    let tg = tags.get(l);
    if (!tg) {
      const lt = h('span', { class: 'lt', text: laneName(l) });
      const dam = h('span', { class: 'neckmark', 'aria-hidden': 'true' }, damSign(), h('span', { class: 'nw', text: t('ui.bottleneck') }));
      tg = { el: h('div', { class: 'lanetag', 'data-lane': l, role: 'heading', 'aria-level': '3' }, lt, dam), lt, dam };
      tags.set(l, tg);
    }
    return tg;
  }

  function make(o: Offer): PlateEl {
    const btn = h('button', { type: 'button', class: 'tplate', 'data-key': o.key });
    const own = h('span', { class: 'own', 'aria-hidden': 'true' });
    const name = h('span', { class: 'tname', 'aria-hidden': 'true' });
    const pv = document.createTextNode('');
    const price = h('span', { class: 'price', 'aria-hidden': 'true' }, coin(), pv);
    const when = h('span', { class: 'when', 'aria-hidden': 'true' });
    const mani = h('span', { class: 'mani', 'aria-hidden': 'true', text: '☞' });
    const [w, hh] = ctx.plateSize();
    btn.append(vignetteEl(ctx.scene, { kind: o.kind === 'upgrade' ? 'upgrade' : 'type', id: o.id } as never, w, hh, ctx.water()), name, ' ', price, ' ', when, ' ', own, ' ', mani);
    const p: PlateEl = { o, btn, own, name, price, pv, when, mani };
    holdable(btn, () => ctx.openSheet(p.o, btn), () => ctx.shop.buy(p.o, 'plate', btn));
    return p;
  }

  function fill(p: PlateEl, o: Offer, best: string | null) {
    p.o = o;
    const up = o.unlockAt !== undefined;
    text(p.own, o.owned > 0 && !up ? String(o.owned) : '');
    const nm = offerName(o, true);
    if (p.name.textContent !== nm || p.name.dataset.w !== String(p.btn.clientWidth)) {
      text(p.name, nm);
      if (p.btn.isConnected) { fitText(p.name); p.name.dataset.w = String(p.btn.clientWidth); }
    }
    const pv = fmtCoins(o.cost);
    if (p.pv.textContent !== pv) {
      p.pv.textContent = pv;
      // long prices ("24,5 Mio.") one size smaller on narrow plates, never cut
      p.price.classList.remove('tight');
      if (p.btn.isConnected && p.price.scrollWidth > p.btn.clientWidth - 4) p.price.classList.add('tight');
    }
    const w = up ? t('ui.unlockAt', { n: fmtCoins(o.unlockAt!) })
      : o.section !== null ? t('ui.sectionN', { n: o.section + 1 }) : o.preview || o.ok ? '' : t('ui.inT', { t: shortWait(o.wait) });
    text(p.when, w);
    toggle(p.btn, 'upcoming', up);
    toggle(p.btn, 'preview', o.preview && !up);
    toggle(p.btn, 'ok', o.ok);
    toggle(p.btn, 'best', o.key === best);
    toggle(p.btn, 'saving', o.saving);
    toggle(p.btn, 'section', o.section !== null);
    toggle(p.btn, 'haswhen', !!w);
    labelInName(p.btn, offerAria(o) + (o.key === best ? `. ${t('ui.best')}` : ''));
  }

  function update(locked: boolean) {
    const g = ctx.game();
    const all = offers(g).filter((o) => o.lane !== 'W' || ctx.showWorkshop() || o.id === 'bucket' || o.id === 'yoke');
    // never an empty strip: the next plate that will come, dashed, with its condition (review 06 H6)
    const next = upcoming(g);
    if (next && !all.some((o) => o.key === next.key)) all.push(next);
    const best = ctx.pointKey();
    const sz = ctx.plateSize().join('x') + ctx.water();
    if (sz !== vsize && !locked) {
      vsize = sz;
      for (const p of plates.values()) p.btn.remove();
      plates.clear();
      order = '';
    }
    const byKey = new Map(all.map((o) => [o.key, o]));
    if (locked && order) {
      // freeze: same plates, same places; only texts change
      for (const p of plates.values()) { const o = byKey.get(p.o.key); if (o) fill(p, o, best); else toggle(p.btn, 'ok', false); }
      return;
    }
    const showTags = ctx.showTags();
    const neck = lanes(g.city).bottleneck;
    const keys: string[] = [];
    const nodes: HTMLElement[] = [];
    // review 2 M1: a plate that cannot be bought yet (preview, dashed) never stands before one that can;
    // without lane tags (early game) all previews go to the end of the strip, else to the end of their lane
    const rank = (o: Offer) => (o.preview ? 1 : 0);
    const groups: OfferLane[][] = showTags ? LANE_ORDER.map((l) => [l]) : [LANE_ORDER];
    for (const grp of groups) {
      const lane = grp[0];
      const list = all.filter((o) => grp.includes(o.lane)).map((o, i) => [o, i] as const).sort((a, b) => rank(a[0]) - rank(b[0]) || a[1] - b[1]).map((x) => x[0]);
      if (!list.length) continue;
      if (showTags) {
        const tg = tag(lane);
        toggle(tg.el, 'neck', lane === neck);
        attr(tg.el, 'aria-label', lane === neck ? `${laneName(lane)}, ${t('ui.bottleneck')}` : laneName(lane));
        nodes.push(tg.el);
        keys.push(`#${lane}${lane === neck ? '!' : ''}`);
      }
      for (const o of list) {
        let p = plates.get(o.key);
        if (!p) { p = make(o); plates.set(o.key, p); }
        fill(p, o, best);
        nodes.push(p.btn);
        keys.push(o.key);
      }
    }
    for (const [k, p] of plates) if (!byKey.has(k)) { p.btn.remove(); plates.delete(k); }
    const ord = keys.join(',');
    if (ord !== order) {
      order = ord;
      row.replaceChildren(...nodes);
      for (const p of plates.values()) {
        fitText(p.name);
        p.name.dataset.w = String(p.btn.clientWidth);
        p.price.classList.remove('tight');
        if (p.price.scrollWidth > p.btn.clientWidth - 4) p.price.classList.add('tight');
      }
    }
    toggle(el, 'tags', showTags);
    fitRow();
    autoScroll(neck);
  }

  // review 3: no plate stands half under the amount column or the jug: the plate width is stretched (or
  // shrunk, at most a fifth) so that the row at rest ends exactly at a plate's edge, and the row snaps
  // to whole plates when scrolled
  let fitKey = '';
  function fitRow() {
    if (!row.isConnected || el.hidden) return;
    const cs = getComputedStyle(row);
    if (cs.display !== 'flex' || cs.overflowX === 'hidden') { row.style.removeProperty('--pw'); return; }
    const kids = ([...row.children] as HTMLElement[]).filter((c) => c.offsetWidth > 0 || c.classList.contains('tplate'));
    if (!kids.length) return;
    const pl = parseFloat(cs.paddingLeft) || 0;
    const pr = parseFloat(cs.paddingRight) || 0;
    const gap = parseFloat(cs.columnGap) || 0;
    const cw = row.clientWidth;
    // the window starts at the first item wholly in view (the first item at rest, a lane after autoScroll)
    const sl = row.scrollLeft;
    let k = 0;
    if (sl > 0.5) while (k < kids.length - 1 && kids[k].offsetLeft < sl - 1) k++;
    const isP = kids.map((c) => c.classList.contains('tplate'));
    const key = `${cw}|${k}|${isP.map((b) => (b ? 'p' : 't')).join('')}`;
    if (key === fitKey) return;
    fitKey = key;
    row.style.removeProperty('--pw');
    const first = kids.find((_, i) => isP[i]);
    if (!first) return;
    const pw = first.offsetWidth;
    const wOf = kids.map((c, i) => (isP[i] ? pw : c.offsetWidth));
    // place the window at item k (x0 from the row's left edge); does the rest of the row fill it?
    const x0 = k === 0 ? pl : 0;
    let restW = 0;
    for (let i = k; i < kids.length; i++) restW += wOf[i] + (i > k ? gap : 0);
    const fromEnd = k > 0 && x0 + restW <= cw - pr + 0.5;
    if (k === 0 && x0 + restW <= cw - pr + 0.5) return; // everything is in view
    // walk the items that fit wholly, forwards from k, or backwards from the last one
    const W = fromEnd ? cw - pr : cw - x0;
    const order: number[] = [];
    if (fromEnd) for (let i = kids.length - 1; i >= 0; i--) order.push(i);
    else for (let i = k; i < kids.length; i++) order.push(i);
    let used = 0;
    let n = 0;
    let tagsW = 0;
    let cnt = 0;
    for (const i of order) {
      if (used + wOf[i] > W + 0.5) break;
      used += wOf[i] + gap;
      cnt++;
      if (isP[i]) n++; else tagsW += wOf[i];
    }
    if (n > 0 && cnt < order.length) {
      // stretch the plates in view so that they end exactly at the edge ...
      let w2 = (W - tagsW - (cnt - 1) * gap) / n;
      // ... or shrink them (at most a fifth) to take in one more plate with the lane tags before it
      let extra = 0;
      let j = cnt;
      while (j < order.length && !isP[order[j]]) { extra += wOf[order[j]] + gap; j++; }
      if (j < order.length) {
        const shrunk = (W - tagsW - extra - cnt * gap) / (n + 1);
        if (shrunk >= pw * 0.8 && pw - shrunk < w2 - pw) w2 = shrunk;
      }
      row.style.setProperty('--pw', `${Math.floor(w2 * 100) / 100}px`);
    }
    if (fromEnd) row.scrollLeft = row.scrollWidth - cw;
    else if (k > 0) row.scrollLeft = kids[k].offsetLeft - x0;
  }
  new ResizeObserver(() => { fitKey = ''; fitRow(); }).observe(row);
  row.addEventListener('scrollend', () => fitRow());

  function autoScroll(neck: string) {
    if (!ctx.showTags() || ctx.reducedMotion() || ctx.shop.lock.active()) return;
    if (performance.now() - lastTouch < 5000) return;
    if (neck === lastNeck) return;
    lastNeck = neck;
    const tg = tags.get(neck as OfferLane);
    if (!tg || !tg.el.isConnected) return;
    const vertical = row.scrollHeight > row.clientHeight + 4 && row.scrollWidth <= row.clientWidth + 4;
    if (vertical) row.scrollTop = Math.max(0, tg.el.offsetTop - row.offsetTop - 4);
    else { row.scrollLeft = Math.max(0, tg.el.offsetLeft - 6); fitRow(); }
  }

  return {
    el,
    row,
    qty,
    cyc,
    update,
    plateOf: (key: string) => plates.get(key)?.btn ?? null,
    /** First plate of a lane (keys 1 to 4 on phones jump here). */
    firstOf(l: OfferLane) { for (const p of plates.values()) if (p.o.lane === l && p.o.unlockAt === undefined && p.btn.isConnected) return p.btn; return null; },
    show(on: boolean) { el.hidden = !on; },
  };
}

export function shortWait(s: number): string {
  if (!Number.isFinite(s)) return '…';
  if (s < 90) return `${Math.max(1, Math.round(s))} s`;
  if (s < 5400) return `${Math.round(s / 60)} min`;
  return `${Math.round(s / 3600)} h`;
}

export { num };
