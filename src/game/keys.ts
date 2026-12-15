// Keyboard (plan v2 e.6): codes, not keys (e.code). Space cranks and Enter carries when the stage or
// nothing has focus; 1 to 4 jump to a lane (focus its first entry), Q amount, B jug, D stop saving,
// M sound, L ledger, Z/X and +/- zoom, arrows move the camera. Single keys can be switched off
// (singleKeys, WCAG 2.1.4). No combination with Alt or Ctrl.
import type { App } from './app';
import type { Controller } from './controller';

function typing(a: Element | null): boolean {
  return !!a && (a.tagName === 'INPUT' || a.tagName === 'TEXTAREA' || a.tagName === 'SELECT' || (a as HTMLElement).isContentEditable);
}

export function installKeys(app: App, ctl: Controller, toggleSound: () => void) {
  const now = () => performance.now() / 1000;
  const blocked = () => !!document.querySelector('.moment-veil, .block, .sheet-veil');
  const neutral = (a: Element | null) => !a || a === document.body || a === app.canvas || a === app.stagebtns.crank || a === app.stagebtns.carry;
  window.addEventListener('keydown', (e) => {
    ctl.input();
    if (blocked()) return;
    const a = document.activeElement;
    if (e.code === 'Space' && neutral(a)) {
      e.preventDefault();
      if (!e.repeat && app.hand.press(now())) app.crankStarted();
      return;
    }
    if ((e.code === 'Enter' || e.code === 'NumpadEnter') && (a === document.body || a === app.canvas || !a) && app.hand.holding()) {
      e.preventDefault();
      app.carryDefault();
      return;
    }
    if (!ctl.game.settings.singleKeys || e.ctrlKey || e.metaKey || e.altKey || typing(a)) return;
    if (e.repeat) return;
    const c = e.code;
    if (c === 'Digit1' || c === 'Digit2' || c === 'Digit3' || c === 'Digit4') {
      e.preventDefault();
      app.focusLane((['S', 'C', 'T', 'W'] as const)[Number(c.slice(5)) - 1]);
    } else if (c === 'KeyQ') { e.preventDefault(); app.shop.nextQty(); }
    else if (c === 'KeyB') { e.preventDefault(); app.pressJug(); }
    else if (c === 'KeyD') { e.preventDefault(); app.dismissSaving(); }
    else if (c === 'KeyM') { e.preventDefault(); toggleSound(); }
    else if (c === 'KeyL') { e.preventDefault(); app.openBook('ledger'); }
    else if (c === 'KeyZ' || c === 'Equal' || c === 'NumpadAdd') { e.preventDefault(); ctl.scene.zoomIn(); }
    else if (c === 'KeyX' || c === 'Minus' || c === 'NumpadSubtract') { e.preventDefault(); ctl.scene.zoomOut(); }
    else if (c.startsWith('Arrow') && neutral(a)) {
      e.preventDefault();
      const d = ({ ArrowLeft: [80, 0], ArrowRight: [-80, 0], ArrowUp: [0, 40], ArrowDown: [0, -40] } as Record<string, number[]>)[c] ?? [0, 0];
      ctl.scene.pan(d[0], d[1]);
    }
  });
  window.addEventListener('keyup', (e) => {
    if (e.code === 'Space' && app.hand.state === 'crank') {
      e.preventDefault();
      app.hand.releaseKey(now());
    }
  });
  window.addEventListener('blur', () => app.hand.cancel(now()));
}
