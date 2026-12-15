// Phone drawer (4.4): three snap points, tap or drag the grip, tabs per lane plus Upgrades,
// and the overview strip above the stage.
import { LANES, type Lane } from '../core/config';
import type { SceneApi, SceneView } from '../render/api';
import { t } from '../i18n';
import { attr, h, setVar, toggle } from './dom';
import { icon } from './icons';

export type Snap = 'small' | 'medium' | 'large';
const ORDER: Snap[] = ['small', 'medium', 'large'];

export function snapFrac(s: Snap, vh: number): number {
  if (s === 'small') return 0.22;
  if (s === 'large') return 0.78;
  return vh < 800 ? 0.48 : 0.44;
}

export interface DrawerHooks {
  chosen(s: Snap): void;
  tab(tab: Lane | 'up'): void;
}

export function createDrawer(app: HTMLElement, side: HTMLElement, hooks: DrawerHooks) {
  const grip = h('button', { class: 'grip', type: 'button', 'aria-label': t('ui.drawer') });
  const tabBtns = new Map<Lane | 'up', HTMLButtonElement>();
  const tabs = h('div', { class: 'tabs', role: 'tablist' });
  for (const k of [...LANES, 'up'] as (Lane | 'up')[]) {
    const b = h('button', { type: 'button', role: 'tab', 'aria-selected': 'false', 'data-tab': k },
      h('span', { class: 'dm' }), h('span', { text: k === 'up' ? t('ui.upgrades') : t(`lane.${k}.name`) }));
    b.addEventListener('click', () => hooks.tab(k));
    tabs.append(b);
    tabBtns.set(k, b);
  }
  let snap: Snap = 'medium';
  let px = 0;
  let drag: { y: number; h: number; moved: boolean } | null = null;
  let suppress = false;

  function apply(hpx?: number) {
    const main = app.querySelector('.main') as HTMLElement;
    const max = Math.max(120, (main?.clientHeight ?? window.innerHeight) - 40);
    px = Math.round(Math.min(max, hpx ?? window.innerHeight * snapFrac(snap, window.innerHeight)));
    setVar(app, '--drawer-h', `${px}px`);
    toggle(side, 'small', snap === 'small' && hpx === undefined);
    toggle(app, 'drawer-large', snap === 'large' && hpx === undefined);
    attr(grip, 'aria-expanded', snap === 'small' ? 'false' : 'true');
  }

  grip.addEventListener('pointerdown', (e) => {
    grip.setPointerCapture?.(e.pointerId);
    drag = { y: e.clientY, h: px, moved: false };
  });
  grip.addEventListener('pointermove', (e) => {
    if (!drag) return;
    const dy = e.clientY - drag.y;
    if (Math.abs(dy) > 5) drag.moved = true;
    if (drag.moved) {
      side.classList.add('dragging');
      toggle(side, 'small', false);
      apply(drag.h - dy);
    }
  });
  const end = () => {
    if (!drag) return;
    const moved = drag.moved;
    drag = null;
    side.classList.remove('dragging');
    if (!moved) return;
    suppress = true;
    const vh = window.innerHeight;
    let best: Snap = snap;
    let bd = Infinity;
    for (const s of ORDER) {
      const d = Math.abs(snapFrac(s, vh) * vh - px);
      if (d < bd) { bd = d; best = s; }
    }
    set(best, true);
  };
  grip.addEventListener('pointerup', end);
  grip.addEventListener('pointercancel', end);
  grip.addEventListener('click', () => {
    if (suppress) { suppress = false; return; }
    const i = ORDER.indexOf(snap);
    set(ORDER[(i + 1) % ORDER.length], true);
  });

  function set(s: Snap, byUser: boolean) {
    snap = s;
    apply();
    if (byUser) hooks.chosen(s);
  }

  return {
    grip,
    tabs,
    set,
    snap: () => snap,
    height: () => px,
    relayout: () => apply(),
    showTab(cur: Lane | 'up', neck: Lane | null, visible: (l: Lane) => boolean) {
      for (const [k, b] of tabBtns) {
        attr(b, 'aria-selected', String(k === cur));
        b.hidden = k !== 'up' && !visible(k);
        const dm = b.querySelector('.dm')!;
        const want = k === neck;
        if (want !== !!dm.firstChild) {
          while (dm.firstChild) dm.removeChild(dm.firstChild);
          if (want) dm.append(icon('dam'));
        }
      }
      toggle(side, 'tab-up', cur === 'up');
    },
  };
}

export function createOverview(scene: SceneApi) {
  const canvas = h('canvas', { 'aria-label': t('ui.overview'), role: 'button', tabindex: '-1' });
  const el = h('div', { class: 'ovw' }, canvas);
  let last = 0;
  canvas.addEventListener('pointerup', (e) => {
    const r = canvas.getBoundingClientRect();
    scene.jumpTo((e.clientX - r.left) / r.width);
  });
  return {
    el,
    frame(v: SceneView, nowMs: number) {
      if (nowMs - last < 100 || el.offsetParent === null) return;
      last = nowMs;
      const r = canvas.getBoundingClientRect();
      const dpr = window.devicePixelRatio || 1;
      const w = Math.round(r.width * dpr);
      const hh = Math.round(r.height * dpr);
      if (!w || !hh) return;
      if (canvas.width !== w) canvas.width = w;
      if (canvas.height !== hh) canvas.height = hh;
      const g = canvas.getContext('2d');
      if (!g) return;
      g.setTransform(dpr, 0, 0, dpr, 0, 0);
      scene.drawOverview(g, r.width, r.height, v);
    },
  };
}
