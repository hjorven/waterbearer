// Plate sheet and jug sheet (plan v2 e.7, e.8): a small engraved sheet over the plate. Plate: count,
// output each, +x/s, next milestone, "Build 10" and "Max". Jug: "Don't save for this".
import { MILESTONES, TYPE, type TypeId } from '../core/config';
import { price as fmtCoins, rate, t } from '../i18n';
import type { Game } from '../core/state';
import { h } from './dom';
import { rule } from './ornament';
import type { Offer } from './offers';
import { offerName } from './strip';
import type { Shop } from './shop';

let open: { close(): void } | null = null;

/** Generic sheet: dialog with focus trap; Escape and the close word give the focus back. */
export function sheet(title: string, body: (HTMLElement | null)[], actions: { label: string; run: () => void; primary?: boolean }[], back: HTMLElement | null, cls = '') {
  open?.close();
  const acts = h('div', { class: 'acts' });
  const close = h('button', { type: 'button', class: 'word close', text: t('ui.close') });
  const card = h('div', { class: `sheet-card ${cls}`, role: 'dialog', 'aria-modal': 'true', 'aria-label': title },
    h('div', { class: 'sheet-head' }, h('h2', { text: title }), close), rule(), ...body.filter(Boolean) as HTMLElement[], acts);
  const veil = h('div', { class: 'sheet-veil' }, card);
  for (const a of actions) {
    const b = h('button', { type: 'button', class: a.primary ? 'word big primary' : 'word big', text: a.label });
    b.addEventListener('click', () => { done(); a.run(); });
    acts.append(b);
  }
  const key = (e: KeyboardEvent) => {
    if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); done(); return; }
    if (e.key !== 'Tab') return;
    const f = [...card.querySelectorAll<HTMLElement>('button, [href], input, textarea, select')].filter((x) => !x.hidden);
    if (!f.length) return;
    const i = f.indexOf(document.activeElement as HTMLElement);
    if (e.shiftKey && i <= 0) { e.preventDefault(); f[f.length - 1].focus(); }
    else if (!e.shiftKey && i === f.length - 1) { e.preventDefault(); f[0].focus(); }
  };
  function done() {
    veil.remove();
    document.removeEventListener('keydown', key, true);
    if (open === handle) open = null;
    back?.focus();
  }
  close.addEventListener('click', done);
  veil.addEventListener('click', (e) => { if (e.target === veil) done(); });
  document.addEventListener('keydown', key, true);
  document.getElementById('game')!.append(veil);
  (acts.firstElementChild as HTMLElement | null ?? close).focus();
  const handle = { close: done };
  open = handle;
  return handle;
}

export function sheetOpen() { return !!open; }

export function plateSheet(g: Game, o: Offer, shop: Shop, back: HTMLElement) {
  const c = g.city;
  const rows: HTMLElement[] = [];
  const name = offerName(o);
  if (o.kind === 'upgrade') {
    rows.push(h('p', { text: t(`upgrade.${o.id}.desc`) }));
    rows.push(h('p', { class: 'num', text: fmtCoins(o.cost) }));
    return sheet(name, rows, [{ label: t('ui.buy'), primary: true, run: () => shop.buy(o, 'sheet', null) }], back, 'plate-sheet');
  }
  const id = o.id as TypeId;
  const n = c.count[id];
  rows.push(h('p', { text: t('ui.plateInfo', { name, n, each: t('ui.perPiece', { n: rate(TYPE[id].rate) }), gain: t('ui.perSecond', { n: rate(o.gain) }) }) }));
  const next = MILESTONES.find((m) => m > n);
  rows.push(h('p', { class: 'soft', text: next === undefined ? t('ui.allMilestones') : next <= 100 ? t('ui.nextMilestone', { n: next }) : t('ui.nextMilestoneSmall', { n: next }) }));
  if (o.section !== null) rows.push(h('p', { text: t('ui.sectionN', { n: o.section + 1 }) }));
  const acts = o.section !== null || o.preview ? [] : [
    { label: t('ui.build10'), primary: true, run: () => shop.buy(o, 'sheet', null, 10) },
    { label: t('ui.qtyMax'), run: () => shop.buy(o, 'sheet', null, 'max') },
  ];
  return sheet(name, rows, acts, back, 'plate-sheet');
}

export function jugSheet(name: string | null, saving: boolean, dismiss: () => void, back: HTMLElement) {
  const rows = [h('p', { text: saving && name ? t('ui.savingFor') + ' ' + name : t('ui.best') + (name ? `: ${name}` : '') })];
  return sheet(t('ui.best'), rows, saving ? [{ label: t('ui.dontSave'), primary: true, run: dismiss }] : [], back, 'jug-sheet');
}
