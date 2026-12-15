// Legend letters and banderoles (plan v2 e.9, a.3). Every open event stays live and tappable in the
// world; only the labelling is limited: at most 3 marks, one per kind (cloud, thirst, inaugurations
// bundled "D ×2", leaks bundled "C ×3"); with four kinds open the leak mark goes (leaks have no
// deadline, they stay in the picture and in "Now in town"). Letters follow the first appearance in
// the session and then stay. Off the picture: an edge mark with a manicule; a tap moves the camera
// there and handles the event. Banderoles hang at a figure or its house for 5 s.
import type { City } from '../core/state';
import type { EventAnchor, FigureId, HitTarget, SceneApi } from '../render/api';
import { t } from '../i18n';
import { attr, h, text, toggle } from './dom';
import { banderoleEnd } from './ornament';
import type { Item } from './place';

export type EvKind = 'cloud' | 'thirst' | 'inaug' | 'leak';
const KINDS: EvKind[] = ['cloud', 'thirst', 'inaug', 'leak'];
export const MAX_MARKS = 3;

export function openEvents(c: City): { kind: EvKind; target: HitTarget }[] {
  const out: { kind: EvKind; target: HitTarget }[] = [];
  if (c.cloud) out.push({ kind: 'cloud', target: { kind: 'cloud' } });
  if (c.thirst) out.push({ kind: 'thirst', target: { kind: 'thirst', id: c.thirst.id } });
  for (const i of c.inaug) out.push({ kind: 'inaug', target: { kind: 'inaug', id: i.id } });
  for (const l of c.leaks) out.push({ kind: 'leak', target: { kind: 'leak', id: l.id } });
  return out;
}

export function eventLabel(kind: EvKind, c: City, tg: HitTarget): string {
  if (kind === 'inaug' && tg.kind === 'inaug') {
    const i = c.inaug.find((x) => x.id === tg.id);
    return i ? `${t('chip.inaug')}: ${t(`build.${i.type}.name`)}` : t('chip.inaug');
  }
  return t(`chip.${kind}`);
}

/** Which kinds get a mark (plan v2 e.9). */
export function markedKinds(open: EvKind[]): EvKind[] {
  const kinds = KINDS.filter((k) => open.includes(k));
  if (kinds.length > MAX_MARKS) return kinds.filter((k) => k !== 'leak').slice(0, MAX_MARKS);
  return kinds;
}

interface Mark { kind: EvKind; el: HTMLButtonElement; letter: HTMLElement; mani: HTMLElement; w: number; h: number }

export interface LegendCtx {
  scene: SceneApi;
  city(): City;
  activate(tg: HitTarget): void;
  announce(s: string): void;
  plateSize(): { w: number; h: number };
}

export function createLegend(ctx: LegendCtx, layer: HTMLElement) {
  const letters = new Map<EvKind, string>();
  const marks = new Map<EvKind, Mark>();
  let prevOpen = new Set<string>();

  function letterOf(k: EvKind) {
    let l = letters.get(k);
    if (!l) { l = 'ABCD'[letters.size] ?? '?'; letters.set(k, l); }
    return l;
  }

  function mark(k: EvKind): Mark {
    let m = marks.get(k);
    if (m) return m;
    const letter = h('span', { class: 'lt', 'aria-hidden': 'true' });
    const mani = h('span', { class: 'emani', 'aria-hidden': 'true', text: '☞' });
    const el = h('button', { type: 'button', class: 'letter off', 'data-kind': k }, letter, mani);
    el.addEventListener('pointerdown', (e) => e.stopPropagation());
    el.addEventListener('click', () => {
      const first = openEvents(ctx.city()).find((e) => e.kind === k);
      if (first) ctx.activate(first.target);
    });
    layer.append(el);
    m = { kind: k, el, letter, mani, w: 44, h: 44 };
    marks.set(k, m);
    return m;
  }

  function anchors(): EventAnchor[] {
    if (typeof ctx.scene.eventAnchors === 'function') return ctx.scene.eventAnchors() ?? [];
    const ps = ctx.plateSize();
    return openEvents(ctx.city()).map((e) => {
      const p = ctx.scene.screenPos(e.target) ?? { x: -100, y: -100 };
      const on = p.x >= 0 && p.x <= ps.w && p.y >= 0 && p.y <= ps.h;
      const side = p.x < 0 ? 'left' : p.x > ps.w ? 'right' : p.y < 0 ? 'top' : 'bottom';
      return { target: e.target, x: p.x, y: p.y, onScreen: on, edge: on ? null : { side, x: Math.max(0, Math.min(ps.w, p.x)), y: Math.max(0, Math.min(ps.h, p.y)) } } as EventAnchor;
    });
  }

  return {
    letters: () => new Map(letters),
    /** Every frame. Returns placement items (priority 0). */
    items(enabled: boolean): Item[] {
      const c = ctx.city();
      const open = openEvents(c);
      // a line for screen readers per new event
      const now = new Set(open.map((e) => JSON.stringify(e.target)));
      for (const e of open) if (!prevOpen.has(JSON.stringify(e.target))) { letterOf(e.kind); if (enabled) ctx.announce(eventLabel(e.kind, c, e.target)); }
      prevOpen = now;
      const kinds = enabled ? markedKinds([...new Set(open.map((e) => e.kind))]) : [];
      const an = anchors();
      const items: Item[] = [];
      const ps = ctx.plateSize();
      for (const k of KINDS) {
        const m = marks.get(k);
        if (!kinds.includes(k)) { if (m) toggle(m.el, 'off', true); continue; }
        const mk = mark(k);
        const evs = open.filter((e) => e.kind === k);
        const n = evs.length;
        const L = letterOf(k);
        text(mk.letter, n > 1 ? `${L} ×${n}` : L);
        toggle(mk.el, 'bundle', n > 1);
        attr(mk.el, 'aria-label', `${t('ui.legend', { l: L, name: eventLabel(k, c, evs[0].target) })}${n > 1 ? ` ×${n}` : ''}`);
        const ks = new Set(evs.map((e) => JSON.stringify(e.target)));
        const mine = an.filter((a) => ks.has(JSON.stringify(a.target)));
        const a = mine.find((x) => x.onScreen) ?? mine[0];
        if (!a) { toggle(mk.el, 'off', true); continue; }
        const w = n > 1 ? 64 : 44;
        let x: number;
        let y: number;
        if (a.onScreen) {
          x = a.x - w / 2;
          y = a.y - (k === 'cloud' ? 22 : 52);
          toggle(mk.el, 'edge', false);
        } else {
          const e = a.edge ?? { side: 'right', x: ps.w, y: ps.h / 2 };
          // the manicule sticks out 20 px on its side: keep the whole mark 8 px inside the plate (M9)
          const m = { l: e.side === 'left' ? 30 : 8, r: e.side === 'right' ? 30 : 8, t: e.side === 'top' ? 30 : 8, b: e.side === 'bottom' ? 30 : 8 };
          x = Math.max(m.l, Math.min(ps.w - w - m.r, e.x - w / 2));
          y = Math.max(m.t, Math.min(ps.h - 44 - m.b, e.y - 22));
          toggle(mk.el, 'edge', true);
          mk.el.dataset.side = e.side;
        }
        items.push({ el: mk.el, x, y, w, h: 44, prio: 0, visible: true });
      }
      return items;
    },
  };
}

// ---------------------------------------------------------------------------------------------
// Banderoles (Spruchband): one line at a figure or its house, 5 s.
// ---------------------------------------------------------------------------------------------

export interface BannerCtx {
  scene: SceneApi;
  city(): City;
}

const HOUSE_OF: Partial<Record<FigureId, number>> = { oldWoman: 0, child: 0, miller: 1, mason: 2, hillFamily: 2, townBuilder: 1 };

export function createBanners(ctx: BannerCtx, layer: HTMLElement) {
  const txt = h('span', { class: 'bd-t' });
  const el = h('div', { class: 'banderole off', 'aria-hidden': 'true' }, banderoleEnd(), txt, banderoleEnd(true));
  layer.append(el);
  let cur: { fig: FigureId; until: number } | null = null;
  let w = 0;

  function anchor(fig: FigureId): { x: number; y: number } | null {
    const figs = ctx.scene.figures?.();
    const f = figs?.find((x) => x.id === fig);
    // the figure itself whenever it is drawn, also when it is small: the line belongs to who speaks,
    // never to a roof (review 06 M4); the house only when the figure is not in the picture
    if (f && f.onScreen && f.height >= 2) return { x: f.x, y: f.y };
    if (f && !f.onScreen) return null;
    const c = ctx.city();
    const house = fig === 'thirstyFamily' && c.thirst ? c.thirst.house : f?.house ?? HOUSE_OF[fig] ?? 0;
    const tg: HitTarget = fig === 'thirstyFamily' && c.thirst ? { kind: 'thirst', id: c.thirst.id } : { kind: 'house', index: Math.min(house, Math.max(0, c.count.house - 1)) };
    return ctx.scene.screenPos(tg);
  }

  return {
    say(fig: FigureId, s: string, sec = 5) {
      text(txt, s);
      w = 0;
      cur = { fig, until: performance.now() + sec * 1000 };
    },
    active: () => !!cur && performance.now() < cur.until,
    items(): Item[] {
      if (!cur || performance.now() > cur.until) { cur = null; toggle(el, 'off', true); return []; }
      const a = anchor(cur.fig);
      if (!a) { toggle(el, 'off', true); return []; }
      if (!w) w = el.offsetWidth || 160;
      // the band sits just above the head, its middle over the figure; if that would lie across houses
      // or arches, it rises above their roofs (review 2 M2: the line never covers the village)
      const x = a.x - w / 2;
      let y = a.y - 32;
      const solids = (ctx.scene as { solids?: () => { x: number; y: number; w: number; h: number }[] }).solids?.() ?? [];
      for (let i = 0; i < 4; i++) {
        let top = y;
        for (const b of solids) if (b.x < x + w && x < b.x + b.w && b.y < y + 30 && y < b.y + b.h) top = Math.min(top, b.y - 34);
        if (top === y) break;
        y = top;
      }
      if (y < a.y - 200) y = a.y - 32;
      return [{ el, x, y, w, h: 30, prio: 2, visible: true }];
    },
  };
}
