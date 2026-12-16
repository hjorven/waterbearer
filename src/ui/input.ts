// Pointer input on the world (plan v2 e.8 "Tippen auf der Welt", f): hold or tap the well to crank,
// drag the bucket or tap a house to carry, pan with one finger, pinch, double tap and wheel to zoom
// (from phase 2). A tap counts only under 10 px and 350 ms and never during or right after a
// two-finger gesture. Also the stage helper buttons "Crank the well" / "Carry to …" that are
// visually hidden until focused (e.10).
import type { FigureId, HitTarget, SceneApi } from '../render/api';
import type { Hand } from '../game/hand';
import { h } from './dom';

export const TAP_PX = 10;
export const TAP_MS = 350;

export interface InputHooks {
  tap(target: HitTarget | null): void;
  carry(target: HitTarget): void;
  crankStart(): void;
  figure(id: FigureId): void;
  input(): void;
  zoomAllowed(): boolean;
  skipCard(): void;
}

export function installInput(canvas: HTMLCanvasElement, scene: SceneApi, hand: Hand, hooks: InputHooks) {
  interface P { id: number; x: number; y: number; sx: number; sy: number; moved: boolean; mode: 'crank' | 'drag' | 'pan'; t0: number }
  const ptrs = new Map<number, P>();
  let pinch = 0;
  let gestureEnd = 0;
  let lastTap = { t: 0, x: 0, y: 0 };
  const now = () => performance.now() / 1000;

  function pos(e: PointerEvent | MouseEvent) {
    const r = canvas.getBoundingClientRect();
    return { x: e.clientX - r.left, y: e.clientY - r.top };
  }

  canvas.addEventListener('pointerdown', (e) => {
    hooks.input();
    const { x, y } = pos(e);
    canvas.setPointerCapture?.(e.pointerId);
    let mode: P['mode'] = 'pan';
    if (!scene.momentPlaying()) {
      const tg = scene.hitTest(x, y);
      if (tg?.kind === 'well') {
        if (hand.holding()) mode = 'drag';
        else if (hand.press(now())) { mode = 'crank'; hooks.crankStart(); }
      }
    }
    ptrs.set(e.pointerId, { id: e.pointerId, x, y, sx: x, sy: y, moved: false, mode, t0: performance.now() });
    if (ptrs.size === 2) {
      const [a, b] = [...ptrs.values()];
      pinch = Math.hypot(a.x - b.x, a.y - b.y);
      if (hand.state === 'crank') hand.cancel(now());
      for (const p of ptrs.values()) p.mode = 'pan';
    }
  });
  canvas.addEventListener('pointermove', (e) => {
    const p = ptrs.get(e.pointerId);
    if (!p) return;
    const { x, y } = pos(e);
    if (ptrs.size === 2) {
      p.x = x; p.y = y;
      const [a, b] = [...ptrs.values()];
      const d = Math.hypot(a.x - b.x, a.y - b.y);
      if (hooks.zoomAllowed()) {
        if (pinch > 0 && d / pinch > 1.4) { scene.zoomIn(); pinch = d; }
        else if (pinch > 0 && d / pinch < 0.7) { scene.zoomOut(); pinch = d; }
      }
      return;
    }
    if (Math.abs(x - p.sx) + Math.abs(y - p.sy) >= TAP_PX) p.moved = true;
    if (p.mode === 'pan' && p.moved) scene.pan(x - p.x, y - p.y);
    p.x = x; p.y = y;
  });
  const end = (e: PointerEvent, cancelled: boolean) => {
    const p = ptrs.get(e.pointerId);
    if (!p) return;
    const wasMulti = ptrs.size >= 2;
    ptrs.delete(e.pointerId);
    if (wasMulti || pinch > 0) gestureEnd = performance.now();
    if (ptrs.size < 2) pinch = 0;
    const { x, y } = pos(e);
    if (p.mode === 'crank') { hand.release(now()); return; }
    if (cancelled) return;
    if (p.mode === 'drag') {
      const tg = scene.hitTest(x, y);
      if (tg && (tg.kind === 'house' || tg.kind === 'thirst' || tg.kind === 'inaug')) hooks.carry(tg);
      else if (!p.moved) hooks.tap(tg);
      return;
    }
    // tap: < 10 px, < 350 ms, not in or right after a two-finger gesture
    if (p.moved || performance.now() - p.t0 >= TAP_MS || wasMulti || performance.now() - gestureEnd < 300 || ptrs.size > 0) return;
    const tn = performance.now();
    if (hooks.zoomAllowed() && tn - lastTap.t < 320 && Math.hypot(x - lastTap.x, y - lastTap.y) < 30) {
      scene.zoomIn();
      lastTap = { t: 0, x: 0, y: 0 };
      return;
    }
    lastTap = { t: tn, x, y };
    hooks.skipCard();
    const tg = scene.hitTest(x, y);
    if (tg) { hooks.tap(tg); return; }
    const fig = scene.figureAt?.(x, y);
    if (fig) { hooks.figure(fig); return; }
    hooks.tap(null);
  };
  canvas.addEventListener('pointerup', (e) => end(e, false));
  canvas.addEventListener('pointercancel', (e) => end(e, true));
  canvas.addEventListener('lostpointercapture', (e) => { if (ptrs.has(e.pointerId)) end(e, true); });
  let wheelT = 0;
  canvas.addEventListener('wheel', (e) => {
    e.preventDefault();
    hooks.input();
    if (!hooks.zoomAllowed()) return;
    const tm = performance.now();
    if (tm - wheelT < 180) return;
    wheelT = tm;
    if (e.deltaY > 0) scene.zoomOut(); else if (e.deltaY < 0) scene.zoomIn();
  }, { passive: false });
  canvas.addEventListener('contextmenu', (e) => e.preventDefault());
  canvas.addEventListener('gesturestart', (e) => e.preventDefault());

  return {
    /** Two-finger gesture running or ended less than 300 ms ago. */
    gesture: () => ptrs.size >= 2 || performance.now() - gestureEnd < 300,
  };
}

/** Stage helpers for keyboard and screen readers: first in the stage, hidden until focused. */
export function stageButtons(crankLabel: string) {
  const crank = h('button', { type: 'button', class: 'word sr-focus stagebtn crankbtn', text: crankLabel });
  const carry = h('button', { type: 'button', class: 'word sr-focus stagebtn carrybtn' });
  const el = h('div', { class: 'stagebtns' }, crank, carry);
  return { el, crank, carry };
}
