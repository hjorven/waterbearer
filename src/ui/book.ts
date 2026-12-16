// The book (plan v2 d.1, e.6, e.10, g.8): ledger (head with land and day, "Crank the well", "Carry to …",
// "Closer / Wider", lane scale; lanes in fixed order; workshop; "Now in town"; foot with amount and
// jug), chronicle, achievements, settings, save, about. PC and tablet landscape: a fixed right page.
// Phone and tablet portrait: a dialog sheet with a focus trap; closing returns the focus to the seal.
import { ACHIEVEMENTS } from '../core/achievements';
import { TALENTS } from '../core/config';
import { lanes } from '../core/economy';
import { landFor, talentsFor, type Game } from '../core/state';
import type { HitTarget, SceneApi } from '../render/api';
import { price as fmtCoins, num, rate, t, townName } from '../i18n';
import { attr, clear, h, text, toggle } from './dom';
import { coin, damSign } from './ornament';
import { LANE_ORDER, offers, upcoming, type Offer, type OfferLane } from './offers';
import { holdable, laneName, offerAria, offerName, qtyGroup, shortWait } from './strip';
import type { Shop } from './shop';
import { vignetteEl } from './vignettes';
import { dayOf, entryText, isRoutine } from './chronicle';
import { settingsTab, type SettingsCtx } from './settings';
import { saveTab, type SaveCtx } from './savetab';

export type Page = 'ledger' | 'chronicle' | 'achievements' | 'settings' | 'save' | 'about';
const PAGES: Page[] = ['ledger', 'chronicle', 'achievements', 'settings', 'save', 'about'];

export interface BookCtx extends SettingsCtx, SaveCtx {
  game(): Game;
  scene: SceneApi;
  shop: Shop;
  water(): string;
  version: string;
  debug: boolean;
  crank(): void;
  carry(): void;
  carryLabel(): string;
  canCarry(): boolean;
  canCrank(): boolean;
  zoom(dir: 1 | -1): void;
  events(): { target: HitTarget; label: string }[];
  activate(target: HitTarget): void;
  openSheet(o: Offer, from: HTMLElement): void;
  jugEl: HTMLElement;
  share(): void;
  showWorkshop(): boolean;
  showQty(): boolean;
  closed(): void;
  /** Row with the manicule (same as the strip: the one next step, else the best in the bottleneck lane). */
  pointKey(): string | null;
}

interface Row { o: Offer; btn: HTMLButtonElement; meta: HTMLElement; pv: Text; when: HTMLElement; sr: HTMLElement }

export function createBook(ctx: BookCtx) {
  // ---- ledger ----
  const landDay = h('div', { class: 'lg-land' });
  const crankB = h('button', { type: 'button', class: 'word act', text: t('ui.crankWell') });
  const carryB = h('button', { type: 'button', class: 'word act' });
  crankB.addEventListener('click', () => ctx.crank());
  carryB.addEventListener('click', () => ctx.carry());
  const closer = h('button', { type: 'button', class: 'word zoomw', text: t('ui.closer') });
  const wider = h('button', { type: 'button', class: 'word zoomw', text: t('ui.wider') });
  closer.addEventListener('click', () => ctx.zoom(1));
  wider.addEventListener('click', () => ctx.zoom(-1));
  const scaleRows = (['S', 'C', 'T'] as const).map((l) => {
    const fill = h('span', { class: 'sc-fill' });
    const d = h('span', { class: 'sc-d' });
    const v = h('span', { class: 'sc-v' });
    const dam = h('span', { class: 'sc-dam', 'aria-hidden': 'true' }, damSign());
    const row = h('div', { class: 'sc-row' }, h('span', { class: 'sc-n', text: t(`lane.${l}.name`) }), h('span', { class: 'sc-bar', 'aria-hidden': 'true' }, fill, d), v, dam);
    return { l, row, fill, d, v };
  });
  const scale = h('div', { class: 'lg-scale', role: 'group', 'aria-label': t('ui.flowScale') }, ...scaleRows.map((r) => r.row));
  const head = h('header', { class: 'lg-head' }, landDay, h('div', { class: 'lg-acts' }, crankB, carryB), h('div', { class: 'lg-zoom' }, closer, h('span', { class: 'dotsep', text: '·', 'aria-hidden': 'true' }), wider), scale);
  const body = h('div', { class: 'lg-body' });
  const nowList = h('div', { class: 'lg-now' });
  const nowSec = h('section', { class: 'lg-lane now' }, h('h3', { class: 'lg-h', text: t('ui.nowInTown') }), nowList);
  const qty = qtyGroup(ctx.shop, 'in-ledger');
  const foot = h('footer', { class: 'lg-foot' }, qty, ctx.jugEl);
  const ledger = h('div', { class: 'page ledger' }, head, body, nowSec, foot);
  const rows = new Map<string, Row>();
  const heads = new Map<OfferLane, { el: HTMLElement; neck: HTMLElement }>();
  const sections = new Map<OfferLane, HTMLElement>();
  let order = '';
  let evKey = '';

  function laneHead(l: OfferLane) {
    let x = heads.get(l);
    if (!x) {
      const neck = h('span', { class: 'lg-neck' }, damSign(), h('span', { text: t('ui.bottleneck') }));
      x = { el: h('h3', { class: 'lg-h' }, h('span', { text: laneName(l) }), neck), neck };
      heads.set(l, x);
    }
    return x;
  }

  function makeRow(o: Offer): Row {
    const btn = h('button', { type: 'button', class: 'lg-row', 'data-key': o.key });
    const meta = h('span', { class: 'lg-meta' });
    const pv = document.createTextNode('');
    const when = h('span', { class: 'when' });
    const sr = h('span', { class: 'sr' });
    btn.append(
      vignetteEl(ctx.scene, { kind: o.kind === 'upgrade' ? 'upgrade' : 'type', id: o.id } as never, 56, 36, ctx.water()),
      h('span', { class: 'lg-mid' }, h('span', { class: 'lg-name', text: offerName(o) }), ' ', meta),
      ' ', h('span', { class: 'lg-price' }, h('span', { class: 'pv' }, coin(), pv), ' ', when),
      ' ', h('span', { class: 'mani', 'aria-hidden': 'true', text: '☞' }), sr);
    const r: Row = { o, btn, meta, pv, when, sr };
    holdable(btn, () => ctx.openSheet(r.o, btn), () => ctx.shop.buy(r.o, 'ledger', btn));
    return r;
  }

  function fillRow(r: Row, o: Offer, best: string | null) {
    r.o = o;
    const m = o.unlockAt !== undefined ? t('ui.unlockAt', { n: fmtCoins(o.unlockAt) }) : o.preview ? '' : o.section !== null ? t('ui.sectionN', { n: o.section + 1 })
      : o.kind === 'upgrade' ? (o.saving ? `${t('goal.now.saving1')} · ${shortWait(o.wait)}` : t(`upgrade.${o.id}.desc`))
        : `${t('ui.ownedN', { n: num(o.owned) })} · ${t('ui.perSecond', { n: rate(o.gain) })}`;
    text(r.meta, m);
    r.pv.textContent = fmtCoins(o.cost);
    text(r.when, o.preview || o.ok ? '' : t('ui.inT', { t: shortWait(o.wait) }));
    toggle(r.btn, 'preview', o.preview);
    toggle(r.btn, 'ok', o.ok);
    toggle(r.btn, 'best', o.key === best);
    toggle(r.btn, 'saving', o.saving);
    text(r.sr, `. ${offerAria(o)}${o.key === best ? `. ${t('ui.best')}` : ''}`);
  }

  function updateLedger(locked: boolean) {
    const g = ctx.game();
    const c = g.city;
    text(landDay, t('ui.landDay', { land: townName(c.nr, c.land), n: dayOf(c.t) }));
    text(carryB, ctx.carryLabel());
    carryB.disabled = !ctx.canCarry();
    crankB.disabled = !ctx.canCrank();
    const f = lanes(c);
    const mx = Math.max(f.S, f.C, f.T, 1e-9);
    for (const r of scaleRows) {
      r.fill.style.setProperty('width', `${Math.round((f[r.l] / mx) * 100)}%`);
      r.d.style.setProperty('left', `${Math.round((f.D / mx) * 100)}%`);
      text(r.v, t('ui.ls', { n: rate(f[r.l]) }));
      toggle(r.row, 'neck', f.bottleneck === r.l);
    }
    const all = offers(g).filter((o) => o.lane !== 'W' || ctx.showWorkshop() || o.id === 'bucket' || o.id === 'yoke');
    // as in the strip: the next entry that will come is already written in, dashed (review 06 H6)
    const next = upcoming(g);
    if (next && !all.some((o) => o.key === next.key)) all.push(next);
    const best = ctx.pointKey();
    const byKey = new Map(all.map((o) => [o.key, o]));
    if (locked && order) {
      for (const r of rows.values()) { const o = byKey.get(r.o.key); if (o) fillRow(r, o, best); else toggle(r.btn, 'ok', false); }
    } else {
      const plan: [OfferLane, Row[]][] = [];
      const keys: string[] = [];
      for (const l of LANE_ORDER) {
        const list = all.filter((o) => o.lane === l);
        if (!list.length) continue;
        const hd = laneHead(l);
        toggle(hd.neck, 'off', l === 'W' || l !== f.bottleneck);
        const rs: Row[] = [];
        for (const o of list) {
          let r = rows.get(o.key);
          if (!r) { r = makeRow(o); rows.set(o.key, r); }
          fillRow(r, o, best);
          rs.push(r);
          keys.push(o.key);
        }
        plan.push([l, rs]);
        keys.push(`|${l}`);
      }
      for (const [k] of rows) if (!byKey.has(k)) rows.delete(k);
      const ord = keys.join(',');
      if (ord !== order) {
        order = ord;
        const focused = document.activeElement;
        const secs = plan.map(([l, rs]) => {
          let sec = sections.get(l);
          if (!sec) { sec = h('section', { class: 'lg-lane', 'data-lane': l }); sections.set(l, sec); }
          sec.replaceChildren(laneHead(l).el, ...rs.map((r) => r.btn));
          return sec;
        });
        body.replaceChildren(...secs);
        if (focused instanceof HTMLElement && body.contains(focused)) focused.focus();
      }
    }
    // now in town
    const evs = ctx.events();
    const ek = evs.map((e) => e.label + JSON.stringify(e.target)).join('|');
    if (ek !== evKey) {
      evKey = ek;
      clear(nowList);
      if (!evs.length) nowList.append(h('p', { class: 'soft', text: t('ui.nothingNow') }));
      for (const e of evs) {
        const b = h('button', { type: 'button', class: 'word evt', text: e.label });
        b.addEventListener('click', () => ctx.activate(e.target));
        nowList.append(b);
      }
    }
    qty.hidden = !ctx.showQty();
  }

  // ---- other pages ----
  function chroniclePage() {
    const g = ctx.game();
    const box = h('div', { class: 'page text' });
    const share = h('button', { type: 'button', class: 'word', text: t('menu.shareChronicle') });
    share.addEventListener('click', () => ctx.share());
    box.append(h('div', { class: 'acts' }, share));
    if (!g.meta.chronicle.length) box.append(h('p', { text: t('menu.emptyChronicle') }));
    const towns = [...new Set(g.meta.chronicle.map((e) => e.town))].sort((a, b) => b - a);
    for (const nr of towns) {
      box.append(h('h3', { text: t('menu.town', { n: nr, land: townName(nr, landFor(nr)) }) }));
      const ul = h('ul', { class: 'chr' });
      for (const e of g.meta.chronicle.filter((x) => x.town === nr).reverse()) {
        ul.append(h('li', { class: isRoutine(e) ? 'rt' : '' }, h('b', { text: t('ui.dayShort', { n: e.day }) }), ' ', entryText(e)));
      }
      box.append(ul);
    }
    return box;
  }

  function achievementsPage() {
    const g = ctx.game();
    const ul = h('ul', { class: 'ach' });
    for (const a of ACHIEVEMENTS) {
      const on = g.meta.achievements.includes(a.id);
      ul.append(h('li', { class: on ? 'on' : 'off' },
        h('b', { text: t(`achievement.${a.id}.name`) }),
        h('span', { text: t(`achievement.${a.id}.desc`) }),
        h('span', { class: 'st', text: on ? t('menu.achieved') : t('menu.locked') })));
    }
    const have = talentsFor(g.meta.knowledge);
    const tl = h('ul', { class: 'ach' });
    for (const x of TALENTS) {
      tl.append(h('li', { class: have.has(x.id) ? 'on' : 'off' },
        h('b', { text: t(`talent.${x.id}.name`) }), h('span', { text: t(`talent.${x.id}.desc`) }),
        h('span', { class: 'st', text: have.has(x.id) ? t('menu.achieved') : t('menu.talentAt', { n: x.at }) })));
    }
    return h('div', { class: 'page text' }, ul, h('h3', { text: t('menu.talents') }), h('p', { text: t('menu.knowledge', { n: num(g.meta.knowledge) }) }), tl);
  }

  function aboutPage() {
    const g = ctx.game();
    const share = h('button', { type: 'button', class: 'word', text: t('ui.share') });
    share.addEventListener('click', () => ctx.share());
    const fh = g.meta.hints;
    const f = (k: string) => (fh[`funnel.${k}`] === undefined ? '–' : String(fh[`funnel.${k}`]));
    return h('div', { class: 'page text about' },
      h('div', { class: 'about-title', text: t('game.title') }),
      h('p', { class: 'soft', text: t('game.subtitle') }),
      h('p', { text: t('about.text') }),
      h('div', { class: 'acts' }, share),
      h('p', {}, t('about.made'), ' ', h('a', { href: 'https://jorven.de', rel: 'noopener', target: '_blank', text: t('about.portfolio') })),
      h('p', { text: t('about.privacy') }),
      h('p', { class: 'soft', text: t('hint.ios') }),
      h('p', { class: 'soft', text: t('settings.silentHint') }),
      h('p', { class: 'soft', text: t('about.fonts') }),
      ctx.debug ? h('p', { class: 'soft funnel', text: t('ui.debugFunnel', { a: f('crank'), b: f('coin'), c: f('buy'), d: f('carrier') }) }) : null,
      h('p', { class: 'soft', text: t('about.version', { v: ctx.version }) }));
  }

  // ---- shell ----
  const ribbons = h('nav', { class: 'ribbons', 'aria-label': t('menu.title') });
  const pageBox = h('div', { class: 'pagebox' });
  const closeB = h('button', { type: 'button', class: 'word close', text: t('ui.close') });
  const el = h('aside', { class: 'book', 'aria-label': t('ui.book') }, h('div', { class: 'book-top' }, ribbons, closeB), pageBox);
  let page: Page = 'ledger';
  let modal = false;
  let isOpen = false;
  let back: HTMLElement | null = null;
  const rb = new Map<Page, HTMLButtonElement>();
  for (const p of PAGES) {
    const b = h('button', { type: 'button', class: 'ribbon', text: t(p === 'ledger' ? 'menu.ledger' : `menu.${p}`) });
    b.addEventListener('click', () => show(p));
    rb.set(p, b);
    ribbons.append(b);
  }

  function show(p: Page) {
    page = p;
    for (const [k, b] of rb) { attr(b, 'aria-current', k === p ? 'page' : null); toggle(b, 'on', k === p); }
    if (p === 'ledger') { pageBox.replaceChildren(ledger); updateLedger(false); }
    else {
      const content = p === 'chronicle' ? chroniclePage() : p === 'achievements' ? achievementsPage()
        : p === 'settings' ? h('div', { class: 'page text' }, settingsTab(ctx, () => show('settings')))
          : p === 'save' ? h('div', { class: 'page text' }, saveTab(ctx)) : aboutPage();
      pageBox.replaceChildren(content);
    }
    pageBox.scrollTop = 0;
  }
  show('ledger');

  const key = (e: KeyboardEvent) => {
    if (!modal || !isOpen) return;
    if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); close(); return; }
    if (e.key !== 'Tab') return;
    const f = [...el.querySelectorAll<HTMLElement>('button:not([disabled]), [href], input, textarea, select, [tabindex="0"]')].filter((x) => x.offsetParent !== null);
    if (!f.length) return;
    const i = f.indexOf(document.activeElement as HTMLElement);
    if (e.shiftKey && i <= 0) { e.preventDefault(); f[f.length - 1].focus(); }
    else if (!e.shiftKey && (i === f.length - 1 || i < 0)) { e.preventDefault(); f[0].focus(); }
  };
  document.addEventListener('keydown', key, true);

  function open(p: Page = 'ledger', from: HTMLElement | null = null) {
    back = from;
    show(p);
    if (!modal) { (rb.get(p) ?? crankB).focus(); return; }
    isOpen = true;
    el.hidden = false;
    toggle(el, 'open', true);
    attr(el, 'role', 'dialog');
    attr(el, 'aria-modal', 'true');
    (p === 'ledger' ? crankB.disabled ? rb.get('ledger')! : crankB : rb.get(p)!).focus();
  }
  function close() {
    if (!modal) return;
    isOpen = false;
    toggle(el, 'open', false);
    el.hidden = true;
    back?.focus();
    ctx.closed();
  }
  closeB.addEventListener('click', close);

  return {
    el,
    ledger,
    page: () => page,
    show,
    open,
    close,
    isOpen: () => (modal ? isOpen : true),
    /** Fixed right page (PC, tablet landscape) or dialog sheet (phone, tablet portrait). */
    setModal(m: boolean) {
      modal = m;
      toggle(el, 'fixed', !m);
      toggle(el, 'modal', m);
      if (m) { el.hidden = !isOpen; if (isOpen) { attr(el, 'role', 'dialog'); attr(el, 'aria-modal', 'true'); } }
      else { el.hidden = false; attr(el, 'role', null); attr(el, 'aria-modal', null); }
    },
    update(locked: boolean) {
      if (modal && !isOpen) return;
      if (page === 'ledger') updateLedger(locked);
    },
    rowOf: (k: string) => rows.get(k)?.btn ?? null,
    firstOf(l: OfferLane) { for (const r of rows.values()) if (r.o.lane === l && r.o.unlockAt === undefined && r.btn.isConnected) return r.btn; return null; },
    crankBtn: crankB,
    carryBtn: carryB,
  };
}

export type Book = ReturnType<typeof createBook>;
