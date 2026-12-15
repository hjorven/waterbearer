// The stage: canvas, pointer input (crank, carry, drag the bucket, pan, wheel and pinch zoom),
// zoom buttons, keyboard helpers for crank and carry, big-moment title and short notices.
import type { HitTarget, SceneApi } from '../render/api';
import type { Hand } from '../game/hand';
import { t } from '../i18n';
import { h, text } from './dom';
import { icon } from './icons';

export interface StageHooks {
  /** A tap on an event or house that is not handled by crank and carry. */
  tap(target: HitTarget | null): void;
  /** Bucket carried (to a house, thirsty house or inauguration). */
  carry(target: HitTarget): void;
  skipMoment(): void;
  input(): void;
}

export function createStage(scene: SceneApi, hand: Hand, canvas: HTMLCanvasElement, hooks: StageHooks) {
  const cv = h('div', { class: 'cv', role: 'img' }, canvas);
  const zin = h('button', { class: 'ib', type: 'button', 'aria-label': t('ui.zoomIn') }, icon('plus'));
  const zout = h('button', { class: 'ib', type: 'button', 'aria-label': t('ui.zoomOut') }, icon('minus'));
  zin.addEventListener('click', () => { scene.zoomIn(); hooks.input(); });
  zout.addEventListener('click', () => { scene.zoomOut(); hooks.input(); });
  const zoom = h('div', { class: 'zoom' }, zin, zout);
  const crankBtn = h('button', { class: 'btn sr-focus crankbtn', type: 'button', text: t('ui.crank') });
  const carryBtn = h('button', { class: 'btn sr-focus carrybtn', type: 'button', text: t('ui.carry') });
  const handbtns = h('div', { class: 'handbtns' }, crankBtn, carryBtn);
  const mt = h('div', { class: 'mt' });
  const ms = h('div', { class: 'ms' });
  const skip = h('button', { class: 'btn skip', type: 'button', text: t('ui.skip') });
  skip.addEventListener('click', () => hooks.skipMoment());
  const moment = h('div', { class: 'moment', hidden: true }, ms, mt, skip);
  const notice = h('div', { class: 'notice', hidden: true, role: 'status' });
  const el = h('section', { class: 'stage' }, cv, handbtns, zoom, moment, notice);
  const now = () => performance.now() / 1000;

  // keyboard and pointer on the crank helper button
  crankBtn.addEventListener('pointerdown', (e) => { e.preventDefault(); hand.press(now()); });
  crankBtn.addEventListener('pointerup', () => hand.release(now()));
  crankBtn.addEventListener('click', (e) => { if (e.detail === 0) { hand.press(now()); hand.release(now() + 1.0); } });
  carryBtn.addEventListener('click', () => hooks.carry({ kind: 'house', index: 0 }));

  interface P { id: number; x: number; y: number; sx: number; sy: number; moved: boolean; mode: 'crank' | 'drag' | 'pan'; t0: number }
  const ptrs = new Map<number, P>();
  let pinch = 0;

  function pos(e: PointerEvent) {
    const r = canvas.getBoundingClientRect();
    return { x: e.clientX - r.left, y: e.clientY - r.top };
  }

  canvas.addEventListener('pointerdown', (e) => {
    hooks.input();
    const { x, y } = pos(e);
    canvas.setPointerCapture?.(e.pointerId);
    let mode: P['mode'] = 'pan';
    if (scene.momentPlaying()) { ptrs.set(e.pointerId, { id: e.pointerId, x, y, sx: x, sy: y, moved: false, mode, t0: now() }); return; }
    const tg = scene.hitTest(x, y);
    if (tg?.kind === 'well') {
      if (hand.holding()) mode = 'drag';
      else if (hand.press(now())) mode = 'crank';
    }
    ptrs.set(e.pointerId, { id: e.pointerId, x, y, sx: x, sy: y, moved: false, mode, t0: now() });
    if (ptrs.size === 2) {
      const [a, b] = [...ptrs.values()];
      pinch = Math.hypot(a.x - b.x, a.y - b.y);
      if (hand.state === 'crank') hand.cancel(now());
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
      if (pinch > 0 && d / pinch > 1.4) { scene.zoomIn(); pinch = d; }
      else if (pinch > 0 && d / pinch < 0.7) { scene.zoomOut(); pinch = d; }
      return;
    }
    if (Math.abs(x - p.sx) + Math.abs(y - p.sy) > 6) p.moved = true;
    if (p.mode === 'pan' && p.moved) scene.pan(x - p.x, y - p.y);
    p.x = x; p.y = y;
  });
  const end = (e: PointerEvent, cancelled: boolean) => {
    const p = ptrs.get(e.pointerId);
    if (!p) return;
    ptrs.delete(e.pointerId);
    if (ptrs.size < 2) pinch = 0;
    const { x, y } = pos(e);
    if (p.mode === 'crank') { hand.release(now()); return; }
    if (cancelled) return;
    if (p.mode === 'drag') {
      const tg = scene.hitTest(x, y);
      if (tg && (tg.kind === 'house' || tg.kind === 'thirst' || tg.kind === 'inaug')) hooks.carry(tg);
      return;
    }
    if (p.moved) return;
    if (scene.momentPlaying()) { hooks.tap(null); return; }
    hooks.tap(scene.hitTest(x, y));
  };
  canvas.addEventListener('pointerup', (e) => end(e, false));
  canvas.addEventListener('pointercancel', (e) => end(e, true));
  canvas.addEventListener('lostpointercapture', (e) => { if (ptrs.has(e.pointerId)) end(e, true); });
  let wheelT = 0;
  canvas.addEventListener('wheel', (e) => {
    e.preventDefault();
    hooks.input();
    const tm = performance.now();
    if (tm - wheelT < 180) return;
    wheelT = tm;
    if (e.deltaY > 0) scene.zoomOut(); else if (e.deltaY < 0) scene.zoomIn();
  }, { passive: false });
  canvas.addEventListener('contextmenu', (e) => e.preventDefault());

  let noticeTimer = 0;
  return {
    el,
    cv,
    crankBtn,
    carryBtn,
    zoom,
    frame(holding: boolean) {
      carryBtn.hidden = !holding;
      crankBtn.hidden = holding;
    },
    showMoment(title: string | null, sub: string, canSkip: boolean) {
      moment.hidden = title === null;
      if (title !== null) {
        text(mt, title);
        text(ms, sub);
        ms.hidden = !sub;
        mt.hidden = !title;
        skip.hidden = !canSkip;
      }
    },
    notice(msg: string | null, ms = 4000, action?: { label: string; run: () => void }) {
      window.clearTimeout(noticeTimer);
      notice.hidden = !msg;
      while (notice.firstChild) notice.removeChild(notice.firstChild);
      if (!msg) return;
      notice.append(h('span', { text: msg }));
      if (action) {
        const b = h('button', { class: 'btn', type: 'button', text: action.label });
        b.addEventListener('click', () => { action.run(); });
        notice.append(b);
      }
      const x = h('button', { class: 'ib', type: 'button', 'aria-label': t('hint.dismiss') }, icon('close'));
      x.addEventListener('click', () => { notice.hidden = true; });
      notice.append(x);
      if (ms > 0) noticeTimer = window.setTimeout(() => { notice.hidden = true; }, ms);
    },
  };
}

export type Stage = ReturnType<typeof createStage>;
