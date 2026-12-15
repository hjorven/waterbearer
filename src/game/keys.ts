// Keyboard (4.2): Space cranks only when the stage or nothing has focus, Enter carries,
// B best buy, 1/2/3 lanes, M sound, Z/X zoom, arrows pan. Single keys can be switched off (WCAG 2.1.4).
import { LANES } from '../core/config';
import type { App } from './app';
import type { Controller } from './controller';

function neutral(app: App, a: Element | null): boolean {
  return !a || a === document.body || a === app.canvas || a === app.stage.crankBtn || a === app.stage.carryBtn || a === app.stage.cv;
}

function typing(a: Element | null): boolean {
  return !!a && (a.tagName === 'INPUT' || a.tagName === 'TEXTAREA' || a.tagName === 'SELECT' || (a as HTMLElement).isContentEditable);
}

export function installKeys(app: App, ctl: Controller, toggleSound: () => void) {
  const now = () => performance.now() / 1000;
  const blocked = () => !!document.querySelector('.menu, .veil, .block');
  window.addEventListener('keydown', (e) => {
    ctl.input();
    if (blocked()) return;
    if (e.key === 'Escape' && ctl.scene.momentPlaying()) { ctl.skipMoment(); return; }
    const a = document.activeElement;
    if (e.key === ' ' && neutral(app, a)) {
      e.preventDefault();
      if (!e.repeat) app.hand.press(now());
      return;
    }
    if (e.key === 'Enter' && neutral(app, a) && app.hand.holding()) {
      e.preventDefault();
      const th = ctl.city.thirst;
      app.hand.carry(th ? { kind: 'thirst', id: th.id } : { kind: 'house', index: 0 });
      return;
    }
    if (!ctl.game.settings.singleKeys || e.ctrlKey || e.metaKey || e.altKey || typing(a)) return;
    const k = e.key.toLowerCase();
    if (k === 'b') { e.preventDefault(); app.jug.press(); }
    else if (k === '1' || k === '2' || k === '3') {
      const lane = LANES[Number(k) - 1];
      if (!app.list.laneVisible(lane)) return;
      e.preventDefault();
      if (app.layout() === 'phone') {
        if (app.drawer.snap() === 'small') app.drawer.set('medium', false);
        app.list.setTab(lane, true);
        ctl.session.rev++;
        app.refresh(true);
      }
      app.list.firstButton(lane)?.focus();
    } else if (k === 'm') { e.preventDefault(); toggleSound(); }
    else if (k === 'z') { e.preventDefault(); ctl.scene.zoomIn(); }
    else if (k === 'x') { e.preventDefault(); ctl.scene.zoomOut(); }
    else if (e.key.startsWith('Arrow') && neutral(app, a)) {
      e.preventDefault();
      const d = { ArrowLeft: [80, 0], ArrowRight: [-80, 0], ArrowUp: [0, 40], ArrowDown: [0, -40] }[e.key] ?? [0, 0];
      ctl.scene.pan(d[0], d[1]);
    }
  });
  window.addEventListener('keyup', (e) => {
    if (e.key === ' ' && app.hand.state === 'crank') {
      e.preventDefault();
      app.hand.release(now());
    }
  });
  window.addEventListener('blur', () => app.hand.cancel(now()));
  // focus is never hidden behind the drawer (WCAG 2.4.11)
  document.addEventListener('focusin', (e) => {
    if (app.layout() !== 'phone' || app.drawer.snap() === 'small') return;
    const tg = e.target as HTMLElement;
    if (!app.stage.el.contains(tg) && !app.top.el.contains(tg)) return;
    const r = tg.getBoundingClientRect();
    if (r.bottom > window.innerHeight - app.drawer.height()) app.drawer.set('small', false);
  });
}
