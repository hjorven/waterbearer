// Build sites in the world (plan v2 e.8 Nr. 1, 2): at most 3 signs at the stakes the renderer reports
// (SceneApi.sites, fallback: near the well, the road and the last house). Fixed ranking: the type that
// became visible last first, then lane order; never by bottleneck. A shown sign stays at least 10 s
// while it is in the picture. The sign is a DOM button (>= 60 x 44) with short name and price.
import type { Lane, TypeId } from '../core/config';
import { TYPE, TYPES } from '../core/config';
import type { Game } from '../core/state';
import type { BuildSite, SceneApi } from '../render/api';
import { price as fmtCoins, t } from '../i18n';
import { h, text, toggle, labelInName } from './dom';
import { stake } from './ornament';
import type { Offer } from './offers';
import type { Box, Item } from './place';
import type { Shop } from './shop';
import { shortWait } from './strip';

export const MAX_SITES = 3;
export const SITE_HOLD_S = 10;

interface Sign { id: TypeId; el: HTMLButtonElement; n: HTMLElement; p: HTMLElement; when: HTMLElement; since: number; o: Offer | null; site: BuildSite | null; w: number; h: number; tagW: number; txt: string; label: string }

export interface SitesCtx {
  game(): Game;
  scene: SceneApi;
  shop: Shop;
  offers(): Offer[];
  gesture(): boolean; // two-finger gesture running or just ended
  plateSize(): { w: number; h: number };
}

export function createSites(ctx: SitesCtx, layer: HTMLElement) {
  const signs = new Map<TypeId, Sign>();
  const firstSeen = new Map<TypeId, number>();
  let order = 0;
  const own = typeof ctx.scene.sites !== 'function';

  function fallbackSites(): BuildSite[] {
    const sc = ctx.scene;
    const g = ctx.game();
    const out: BuildSite[] = [];
    const ps = ctx.plateSize();
    const well = sc.screenPos({ kind: 'well' });
    const gy = sc.framing?.().groundY;
    const house = sc.screenPos({ kind: 'house', index: Math.max(0, g.city.count.house - 1) });
    const first = sc.screenPos({ kind: 'house', index: 0 });
    for (const ty of TYPES) {
      const base = ty.lane === 'S' ? well : ty.lane === 'T' ? house : first && well ? { x: (first.x + well.x) / 2, y: (first.y + well.y) / 2 } : null;
      if (!base) continue;
      const k = ty.tier - 1;
      const x = base.x + (ty.lane === 'S' ? -40 - 34 * k : ty.lane === 'T' ? 36 + 30 * k : 10 * k);
      const y = gy && gy > 0 ? gy : base.y + (ty.lane === 'C' ? 26 : 0) - 4 * k;
      out.push({ type: ty.id, lane: ty.lane, x, y, box: { x: x - 14, y: y - 4, w: 28, h: 8 }, world: { x: 0, y: 0 }, onScreen: x > 0 && x < ps.w && y > 0 && y < ps.h, covered: false });
    }
    return out;
  }

  function make(id: TypeId): Sign {
    const n = h('span', { class: 'tag-n', 'aria-hidden': 'true' });
    const p = h('span', { class: 'tag-p', 'aria-hidden': 'true' });
    const when = h('span', { class: 'tag-w', 'aria-hidden': 'true' });
    const tag = h('span', { class: 'tag' }, n, ' ', p);
    const el = h('button', { type: 'button', class: `site off${own ? ' own' : ''}`, 'data-type': id }, own ? stake() : null, tag, ' ', when);
    const s: Sign = { id, el, n, p, when, since: performance.now(), o: null, site: null, w: 0, h: 0, tagW: 0, txt: '', label: '' };
    let x0 = 0, y0 = 0, t0 = 0;
    el.addEventListener('pointerdown', (e) => { x0 = e.clientX; y0 = e.clientY; t0 = performance.now(); e.stopPropagation(); });
    el.addEventListener('click', (e) => {
      // a tap only: under 10 px and 350 ms, never during or right after a two-finger gesture (e.8)
      if (e.detail !== 0 && (Math.hypot(e.clientX - x0, e.clientY - y0) >= 10 || performance.now() - t0 >= 350 || ctx.gesture())) return;
      if (!s.o) return;
      const ok = ctx.shop.buy(s.o, 'site', el);
      if (!ok && s.o) {
        text(s.when, t('ui.inT', { t: shortWait(s.o.wait) }));
        toggle(el, 'telling', true);
        labelInName(el, s.label);
        window.setTimeout(() => toggle(el, 'telling', false), 2000);
      }
    });
    layer.append(el);
    return s;
  }

  function choose(list: BuildSite[], offersById: Map<string, Offer>): TypeId[] {
    const now = performance.now();
    let fresh = false;
    for (const o of offersById.values()) if (!firstSeen.has(o.id as TypeId)) { if (!fresh) { fresh = true; order++; } firstSeen.set(o.id as TypeId, order); }
    const usable = (s: BuildSite) => s.onScreen && !s.covered && offersById.has(s.type);
    const shown = [...signs.values()].filter((s) => !s.el.classList.contains('gone'));
    const keep = shown.filter((s) => { const site = list.find((x) => x.type === s.id); return site && usable(site) && now - s.since < SITE_HOLD_S * 1000; }).map((s) => s.id);
    const ranked = list.filter(usable).map((s) => s.type)
      .sort((a, b) => (firstSeen.get(b) ?? 0) - (firstSeen.get(a) ?? 0) || laneIx(TYPE[a].lane) - laneIx(TYPE[b].lane) || TYPE[a].tier - TYPE[b].tier);
    const out = [...keep];
    for (const id of ranked) { if (out.length >= MAX_SITES) break; if (!out.includes(id)) out.push(id); }
    return out;
  }

  let chosen: TypeId[] = [];

  /** The visible tag (top 24 px of the sign) must not lie on a well or a house: probe the scene. */
  function onBuilding(b: Box, tagW: number): boolean {
    const sc = ctx.scene;
    for (const fy of [0.15, 0.85]) {
      for (const fx of [0.05, 0.5, 0.95]) {
        const tg = sc.hitTest(b.x + fx * tagW, b.y + fy * 24);
        if (tg && (tg.kind === 'house' || tg.kind === 'well' || tg.kind === 'thirst')) return true;
      }
    }
    return false;
  }

  /** Boxes of what stands already (well, houses), from their anchors down to the ground: a sign never
   *  hides them (review 06 H3). Rough on purpose: the anchor is the roof top, the box goes to the ground. */
  function standing(): Box[] {
    const sc = ctx.scene;
    const c = ctx.game().city;
    const gy = sc.framing?.().groundY ?? 0;
    const out: Box[] = [];
    const add = (p: { x: number; y: number } | null, half: number) => {
      if (!p) return;
      const bottom = gy > p.y ? gy : p.y + 2 * half;
      out.push({ x: p.x - half, y: p.y, w: 2 * half, h: Math.max(8, bottom - p.y) });
    };
    add(sc.screenPos({ kind: 'well' }), 16);
    for (let i = 0; i < Math.min(c.count.house, 24); i++) add(sc.screenPos({ kind: 'house', index: i }), 18);
    return out;
  }

  return {
    /** Which types have a sign this frame (SceneView.sites). */
    types: () => chosen,
    /** Every frame: anchors follow the world; membership changes only outside the purchase lock. */
    items(enabled: boolean): Item[] {
      if (!enabled) { for (const s of signs.values()) s.el.classList.add('off', 'gone'); chosen = []; return []; }
      const list = own ? fallbackSites() : (ctx.scene.sites!() ?? []);
      const offs = new Map(ctx.offers().filter((o) => o.kind === 'type' && !o.preview).map((o) => [o.id as string, o]));
      if (!ctx.shop.lock.active()) chosen = choose(list, offs);
      const items: Item[] = [];
      // review 2 M3: the real boxes of buildings, wells and arches when the scene offers them
      const solids = (ctx.scene as { solids?: () => Box[] }).solids;
      const avoid = chosen.length ? (solids ? solids() : standing()) : [];
      for (const id of chosen) {
        let s = signs.get(id);
        if (!s) { s = make(id); signs.set(id, s); }
        if (s.el.classList.contains('gone')) { s.el.classList.remove('gone'); s.since = performance.now(); }
        const site = list.find((x) => x.type === id) ?? null;
        const o = offs.get(id) ?? null;
        s.o = o;
        s.site = site;
        if (!o || !site) { s.el.classList.add('off'); continue; }
        const nm = t(`build.${id}.short`);
        const pr = fmtCoins(o.cost);
        const txt = `${nm}|${pr}|${o.section}`;
        if (txt !== s.txt) {
          s.txt = txt;
          text(s.n, o.section !== null ? t('ui.sectionN', { n: o.section + 1 }) : nm);
          text(s.p, pr);
          s.label = o.section !== null ? t('ui.siteSection', { sec: t('ui.sectionN', { n: o.section + 1 }), name: t(`build.${id}.name`), cost: pr }) : t('ui.site', { name: nm, cost: pr });
          s.w = 0;
          s.tagW = 0;
          labelInName(s.el, s.label);
        }
        toggle(s.el, 'ok', o.ok);
        if (!s.w) { s.w = Math.max(60, s.el.offsetWidth); s.h = Math.max(44, s.el.offsetHeight); }
        // the small sign stands on the ground in front of its stake (below the stake foot), so it lies on
        // open ground and never over a well or a house (review 06 H3); it may move up to 24 px, else hides
        const tagW = s.tagW || (s.tagW = (s.el.querySelector('.tag') as HTMLElement | null)?.offsetWidth ?? s.w);
        items.push({ el: s.el, x: site.x - 8, y: site.y + 3, w: s.w, h: s.h, prio: 1, visible: true, avoid, fits: (b) => !onBuilding(b, tagW) });
      }
      for (const [id, s] of signs) if (!chosen.includes(id)) s.el.classList.add('off', 'gone');
      return items;
    },
    signOf: (id: TypeId) => signs.get(id)?.el ?? null,
  };
}

function laneIx(l: Lane) {
  return l === 'S' ? 0 : l === 'C' ? 1 : 2;
}
