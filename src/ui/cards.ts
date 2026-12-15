// Welcome back (4.5.9) and Found a new town (4.5.10).
import { LANDS, type LandId } from '../core/config';
import type { AwayResult } from '../core/offline';
import { knowledgeGain, newTalents } from '../core/prestige';
import { landFor, type Game } from '../core/state';
import { coins as fmtCoins, duration, num, t } from '../i18n';
import { h } from './dom';
import { icon } from './icons';

const NS = 'http://www.w3.org/2000/svg';
let returnFocus: Element | null = null;

function veil(card: HTMLElement, onClose: (() => void) | null, label: string) {
  returnFocus = document.activeElement;
  const v = h('div', { class: 'veil', role: 'dialog', 'aria-modal': 'true', 'aria-label': label }, card);
  card.tabIndex = -1;
  document.body.append(v);
  card.focus();
  const close = () => {
    v.remove();
    document.removeEventListener('keydown', key, true);
    if (returnFocus instanceof HTMLElement) returnFocus.focus();
    onClose?.();
  };
  const key = (e: KeyboardEvent) => {
    if (e.key === 'Escape' && onClose) { e.preventDefault(); close(); }
  };
  document.addEventListener('keydown', key, true);
  return { v, close };
}

export function showWelcome(r: AwayResult, opts: { foremenHidden: boolean }, onClose: () => void) {
  const rows = h('div', { class: 'rows' });
  rows.append(h('span', { text: t('welcome.bandFull', { c: fmtCoins(r.full) }) }));
  if (r.band1 > 0) rows.append(h('span', { text: t('welcome.band1', { pct: Math.round(r.rate1 * 100), h: r.hours1, c: fmtCoins(r.band1) }) }));
  if (r.band2 > 0) rows.append(h('span', { text: t('welcome.band2', { c: fmtCoins(r.band2) }) }));
  if (r.band3 > 0) rows.append(h('span', { text: t('welcome.band3', { c: fmtCoins(r.band3) }) }));
  const card = h('div', { class: 'card welcome' },
    h('div', { class: 'wave', 'aria-hidden': 'true' }),
    h('h2', { text: t('welcome.title') }),
    h('p', { text: t('welcome.away', { time: duration(r.seconds), coins: num(r.total) }) }),
    h('div', { class: 'big', text: `+${fmtCoins(r.total)}` }),
    rows,
    h('p', { class: 'soft', text: `${t('welcome.fullRate')} ${t('welcome.limit', { pct: Math.round(r.rate1 * 100), h: r.hours1 })}` }),
    h('p', { text: t('welcome.foremenLeave') }),
    opts.foremenHidden ? h('p', { text: t('welcome.foremenHidden') }) : null,
    h('p', { class: 'kicker', text: t('welcome.tap') }));
  const { v, close } = veil(card, onClose, t('welcome.title'));
  v.addEventListener('click', close);
  card.addEventListener('keydown', (e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); close(); } });
  return close;
}

/** Tiny line drawing of each landscape (not engraved; the panorama of 4.5.10). */
const LAND_ART: Record<LandId, { ink: string; water: string }> = {
  river: { ink: 'M0 26c10-6 20-8 30-4s20 2 30-4 M14 30h28', water: 'M0 32h60' },
  hill: { ink: 'M0 34h12v-6h10v-6h10v-6h10v18h18 M22 22h0', water: 'M2 30h10' },
  steppe: { ink: 'M0 30h60 M6 30v-8h48v8 M12 22v8M20 22v8M28 22v8M36 22v8M44 22v8', water: 'M6 21h48' },
  lagoon: { ink: 'M10 22h16v-6l8-4 8 4v6h8 M14 22v10M24 22v10M36 22v10M46 22v10', water: 'M0 30c8-2 16 2 24 0s16-2 24 0 12 2 12 0' },
  cliff: { ink: 'M0 34h20l6-26h6l4 10h8l6 16h10 M30 14h6v-6', water: 'M34 8v16' },
  oasis: { ink: 'M0 30c10-8 20-8 30 0s20 8 30 0 M30 24v-10 M30 14c-4-2-6 0-8 2M30 14c4-2 6 0 8 2', water: 'M20 34h20' },
};

function landSvg(l: LandId): SVGSVGElement {
  const s = document.createElementNS(NS, 'svg');
  s.setAttribute('viewBox', '0 0 60 40');
  s.setAttribute('aria-hidden', 'true');
  for (const [d, cls] of [[LAND_ART[l].ink, ''], [LAND_ART[l].water, 'w']]) {
    const p = document.createElementNS(NS, 'path');
    p.setAttribute('d', d);
    if (cls) p.setAttribute('class', cls);
    s.append(p);
  }
  return s;
}

export interface FoundHooks { found(): void; keep(): void; share(): void }

export function showFound(g: Game, hooks: FoundHooks) {
  const c = g.city;
  const gain = knowledgeGain(c.nr);
  const after = g.meta.knowledge + gain;
  const tal = newTalents(g.meta.knowledge, after);
  const next = landFor(c.nr + 1);
  const league = c.nr >= 6;
  const lands = h('div', { class: 'lands' });
  LANDS.forEach((l, i) => {
    const done = i < Math.min(c.nr, 6);
    const isNext = !league && l === next;
    lands.append(h('div', { class: `land${done ? ' done' : ''}${isNext ? ' next' : ''}` }, landSvg(l),
      h('span', { text: t(`land.${l}.name`) }),
      h('span', { class: 'st', text: done ? t('found.done') : isNext ? t('found.town', { n: c.nr + 1 }) : '' })));
  });
  const talents = h('ul');
  for (const id of tal) talents.append(h('li', {}, h('b', { text: t(`talent.${id}.name`) }), ` · ${t(`talent.${id}.desc`)}`));
  if (!tal.length) talents.append(h('li', { class: 'soft', text: t('found.noTalents') }));
  const landName = league ? `${t('found.league')} · ${t(`land.${next}.name`)}` : t(`land.${next}.name`);
  const foundBtn = h('button', { class: 'btn primary', type: 'button', text: t('found.button') });
  const note = h('p', { class: 'soft', hidden: true, text: t('found.confirmNote') });
  const keep = h('button', { class: 'btn', type: 'button', text: t('found.keep') });
  const share = h('button', { class: 'btn', type: 'button' }, icon('share'), t('found.share'));
  const card = h('div', { class: 'card found' },
    h('p', { class: 'kicker', text: t('found.title') }),
    h('h2', { text: t('found.heading') }),
    lands,
    h('div', { class: 'gain', text: t('found.knowledge', { n: gain }) }),
    h('p', { class: 'soft', text: t('found.total', { n: after }) }),
    h('p', { text: t('found.next', { land: landName }) }),
    h('p', { class: 'soft', text: t('found.rule', { rule: t(`land.${next}.rule`) }) }),
    h('p', { class: 'kicker', text: t('found.talents') }),
    talents,
    note,
    h('div', { class: 'acts' }, foundBtn, keep, share));
  const { close } = veil(card, () => hooks.keep(), t('found.heading'));
  let armed = false;
  foundBtn.addEventListener('click', () => {
    if (!armed) {
      armed = true;
      foundBtn.textContent = t('found.confirm', { land: t(`land.${next}.name`) });
      note.hidden = false;
      return;
    }
    close();
    hooks.found();
  });
  keep.addEventListener('click', () => close());
  share.addEventListener('click', () => hooks.share());
  return close;
}
