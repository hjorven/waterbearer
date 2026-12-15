// Build list (4.2, 4.5.4): lanes with unlocked types plus one preview, bottleneck lane first.
// Click buys 1, Shift 10, Alt max; touch uses the 1/10/Max switch. Long press shows info and never buys.
import { EV, LANES, MILESTONES, TYPES, type Lane, type TypeId } from '../core/config';
import { bestInLane, channelProject, gainOf, income, lanes, nextCost, sectionCost, typeCostN, typeVisible } from '../core/economy';
import { maxAffordable } from '../core/buy';
import type { City } from '../core/state';
import type { Qty, Session } from '../game/session';
import { inTime, num, rate, t } from '../i18n';
import { attr, h, setVar, text, toggle } from './dom';
import { buildIcon, icon } from './icons';
import { hideInfo, infoLines, infoOpenFor, showInfo } from './info';

interface Entry {
  id: TypeId; el: HTMLElement; buy: HTMLButtonElement; nm: HTMLElement; n: HTMLElement; per: HTMLElement;
  plus: HTMLElement; mile: HTMLElement; price: HTMLElement; when: HTMLElement;
}

export interface ListHooks {
  qty(): Qty;
  bought(ok: boolean, id: TypeId): void;
  layout(): string;
  previews(): boolean;
  gaugesShown(): boolean;
  foremanLane(l: Lane): boolean;
}

const LONG_PRESS = 500;

export function createBuildList(session: Session, hooks: ListHooks) {
  const el = h('div', { class: 'list' });
  const laneEls = {} as Record<Lane, { sec: HTMLElement; items: HTMLElement; tag: HTMLElement; head: HTMLButtonElement }>;
  const entries = new Map<TypeId, Entry>();
  const expanded = new Set<Lane>();
  let order = '';
  let cur: Lane = 'S';
  let userTab = false;

  for (const l of LANES) {
    const tag = h('span', { class: 'tag' }, icon('dam'), h('span', { text: t('ui.bottleneck') }));
    const head = h('button', { class: 'exp', type: 'button', 'aria-expanded': 'true' },
      h('span', { class: 'k', text: t(`lane.${l}.letter`) }), h('span', { text: t(`lane.${l}.name`) }), tag);
    head.addEventListener('click', () => {
      if (hooks.layout() !== 'tabp') return;
      if (expanded.has(l)) expanded.delete(l); else expanded.add(l);
      session.rev++;
    });
    const items = h('div', { class: 'items' });
    const sec = h('section', { class: 'lane', 'data-lane': l, 'aria-label': t(`lane.${l}.name`) }, h('h3', {}, head), items);
    el.append(sec);
    laneEls[l] = { sec, items, tag, head };
  }

  for (const ty of TYPES) {
    const nm = h('span', { class: 'nm' });
    const n = h('span', { class: 'n' });
    const per = h('span');
    const plus = h('span', { class: 'plus' });
    const mile = h('span', { class: 'mile', 'aria-hidden': 'true' }, h('i'));
    const when = h('small');
    const price = h('span', { class: 'pv' });
    const buy = h('button', { class: 'buyb', type: 'button' },
      h('span', { class: 'meta' }, h('span', { class: 't' }, nm, n), h('span', { class: 's' }, per, plus), mile),
      h('span', { class: 'price', 'aria-hidden': 'true' }, price, when));
    const ico = h('button', { class: 'icob', type: 'button', 'aria-label': t('ui.info', { name: t(`build.${ty.id}.name`) }) }, buildIcon(ty.id));
    const item = h('div', { class: 'item', 'data-id': ty.id }, ico, buy);
    const e: Entry = { id: ty.id, el: item, buy, nm, n, per, plus, mile, price, when };
    entries.set(ty.id, e);
    laneEls[ty.lane].items.append(item);

    const info = () => showInfo(item, ty.id, t(`build.${ty.id}.name`), infoLines(session.city, ty.id));
    ico.addEventListener('click', () => (infoOpenFor() === ty.id ? hideInfo() : info()));
    let timer = 0;
    let longDone = false;
    buy.addEventListener('pointerdown', (ev) => {
      longDone = false;
      if (ev.pointerType === 'mouse') return;
      timer = window.setTimeout(() => { longDone = true; info(); }, LONG_PRESS);
    });
    const stop = () => window.clearTimeout(timer);
    buy.addEventListener('pointerup', stop);
    buy.addEventListener('pointercancel', () => { stop(); hideInfo(); });
    buy.addEventListener('pointerleave', (ev) => { stop(); if (ev.pointerType === 'mouse' || longDone) hideInfo(); });
    buy.addEventListener('contextmenu', (ev) => ev.preventDefault());
    item.addEventListener('mouseenter', () => { timer = window.setTimeout(info, 350); });
    item.addEventListener('mouseleave', () => { stop(); if (infoOpenFor() === ty.id) hideInfo(); });
    buy.addEventListener('click', (ev) => {
      if (longDone) { longDone = false; ev.preventDefault(); return; }
      if (item.classList.contains('preview')) return;
      const q: Qty = ev.altKey ? 'max' : ev.shiftKey ? 10 : hooks.qty();
      const ok = session.buyType(ty.id, q);
      hooks.bought(ok, ty.id);
      if (infoOpenFor() === ty.id) info();
    });
  }

  function costFor(c: City, id: TypeId, q: Qty): { cost: number; n: number } {
    if (id === 'channel' && channelProject(c)) return { cost: sectionCost(c), n: 1 };
    if (q === 1) return { cost: nextCost(c, id), n: 1 };
    const n = q === 10 ? 10 : Math.max(1, maxAffordable(c, id));
    return { cost: typeCostN(c, id, n), n };
  }

  function reorder(neck: Lane | null) {
    const want = neck ? [neck, ...LANES.filter((l) => l !== neck)] : LANES;
    const key = want.join('');
    if (key === order) return;
    const first = order !== '';
    order = key;
    const before = new Map(LANES.map((l) => [l, laneEls[l].sec.getBoundingClientRect().top]));
    for (const l of want) el.append(laneEls[l].sec);
    if (!first || hooks.layout() === 'phone' || document.documentElement.classList.contains('no-motion')) return;
    for (const l of LANES) {
      const s = laneEls[l].sec;
      const dy = before.get(l)! - s.getBoundingClientRect().top;
      if (!dy) continue;
      s.style.setProperty('transition', 'none');
      s.style.setProperty('transform', `translateY(${dy}px)`);
      requestAnimationFrame(() => {
        s.style.setProperty('transition', 'transform .3s ease');
        s.style.setProperty('transform', 'translateY(0)');
      });
    }
  }

  return {
    el,
    update() {
      const c = session.city;
      const f = lanes(c);
      const neck = hooks.gaugesShown() ? f.bottleneck : null;
      reorder(neck);
      const inc = Math.max(income(c), 1e-9);
      const q = hooks.qty();
      const layout = hooks.layout();
      if (!userTab && neck) cur = neck;
      let shownLanes = 0;
      for (const l of LANES) {
        const L = laneEls[l];
        const types = TYPES.filter((x) => x.lane === l);
        const vis = types.filter((x) => typeVisible(c, x) || c.count[x.id] > 0);
        const preview = hooks.previews() ? types.find((x) => !vis.includes(x)) : undefined;
        L.sec.hidden = vis.length === 0;
        if (vis.length) shownLanes++;
        toggle(L.sec, 'neck', neck === l);
        L.tag.hidden = neck !== l;
        toggle(L.sec, 'cur', cur === l);
        const collapsed = layout === 'tabp' && neck !== l && !expanded.has(l);
        toggle(L.sec, 'collapsed', collapsed);
        attr(L.head, 'aria-expanded', layout === 'tabp' ? String(!collapsed) : null);
        const best = bestInLane(c, l);
        for (const ty of types) {
          const e = entries.get(ty.id)!;
          const isPrev = preview === ty;
          e.el.hidden = !vis.includes(ty) && !isPrev;
          if (e.el.hidden) continue;
          toggle(e.el, 'preview', isPrev);
          toggle(e.el, 'top1', !!best && best.id === ty.id);
          const name = t(`build.${ty.id}.name`);
          text(e.nm, name);
          const count = c.count[ty.id];
          const project = ty.id === 'channel' && channelProject(c);
          const { cost, n } = costFor(c, ty.id, q);
          text(e.price, num(cost));
          if (isPrev) {
            text(e.n, '');
            text(e.per, t('ui.preview'));
            text(e.plus, '');
            text(e.when, '');
            attr(e.buy, 'aria-disabled', 'true');
            attr(e.buy, 'aria-label', t('aria.entryPreview', { name, cost: num(cost) }));
            toggle(e.el, 'can', false);
            continue;
          }
          attr(e.buy, 'aria-disabled', null);
          text(e.n, project ? t('ui.sections', { n: c.sections, of: EV.greatChannelSections }) : t('ui.owned', { n: count }));
          text(e.per, t('ui.ls', { n: rate(ty.rate) }));
          const gain = project ? 0 : gainOf(c, ty.id, n);
          text(e.plus, project ? t('ui.section') : `+${rate(gain)}/s`);
          const can = c.coins >= cost - 1e-9;
          toggle(e.el, 'can', can);
          const secs = (cost - c.coins) / inc;
          const fore = hooks.foremanLane(l) && neck === l;
          text(e.when, can ? '' : fore && best?.id === ty.id ? t('ui.foremanBuys') : inTime(secs));
          const prev = [...MILESTONES].reverse().find((m) => m <= count) ?? 0;
          const next = MILESTONES.find((m) => m > count);
          setVar(e.mile, '--m', next ? ((count - prev) / (next - prev)).toFixed(3) : '1');
          e.mile.hidden = project;
          const label = project
            ? t('aria.section', { n: c.sections, of: EV.greatChannelSections, cost: num(cost) })
            : t(can ? 'aria.entry' : 'aria.entryWhen', { name, n: count, gain: rate(gain), cost: num(cost), t: inTime(secs) });
          attr(e.buy, 'aria-label', label);
        }
      }
      for (const l of LANES) toggle(laneEls[l].sec, 'only', shownLanes === 1);
    },
    setTab(l: Lane, byUser = true) {
      cur = l;
      userTab = byUser;
      for (const x of LANES) toggle(laneEls[x].sec, 'cur', x === l);
    },
    resetTab() {
      userTab = false;
    },
    tab: () => cur,
    entry(id: TypeId) {
      return entries.get(id)?.el ?? null;
    },
    laneVisible(l: Lane) {
      return !laneEls[l].sec.hidden;
    },
    milestone(id: TypeId) {
      const e = entries.get(id);
      if (!e || e.el.hidden) return;
      const x = h('span', { class: 'x2', 'aria-hidden': 'true', text: '×2' });
      e.el.append(x);
      window.setTimeout(() => x.remove(), 700);
    },
    flash(id: TypeId) {
      const e = entries.get(id);
      if (!e) return;
      e.el.classList.remove('flash');
      void e.el.offsetWidth;
      e.el.classList.add('flash');
      e.el.scrollIntoView({ block: 'nearest', behavior: 'smooth' });
    },
    firstButton(l: Lane): HTMLButtonElement | null {
      for (const ty of TYPES) {
        if (ty.lane !== l) continue;
        const e = entries.get(ty.id)!;
        if (!e.el.hidden) return e.buy;
      }
      return null;
    },
  };
}

export type BuildList = ReturnType<typeof createBuildList>;
