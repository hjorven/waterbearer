// The plate (plan v2 d.1, e.0): paper, plate mark, the world canvas inside, device classes from the
// size of #game, safe areas, and what the renderer needs to frame the world (device, frame, groundAt,
// keepClear). Layout itself is CSS (tokens.css, plate.css); this module measures and reports.
import type { DeviceClass, Rect, SceneApi, SceneView } from '../render/api';
import { h, toggle } from './dom';
import { defs } from './ornament';

export function deviceOf(w: number, hgt: number): DeviceClass {
  if (w < 600 && hgt >= w) return 'phone';
  if (hgt < 500 && w > hgt) return 'phoneLandscape';
  if (w < 1000 && hgt >= w) return 'tablet';
  if (w < 1300 && w > hgt) return 'tabletLandscape';
  return 'desktop';
}

export function isCompact(d: DeviceClass, hgt: number) {
  return d === 'phone' && hgt < 600;
}

/** Ground line as a fraction of the framed height (plan v2 api.ts groundAt). */
export function groundFor(d: DeviceClass, phase: number): number {
  if (d === 'phone') return phase <= 1 ? 0.62 : 0.66;
  if (phase >= 3) return 0.9;
  return phase <= 1 ? 0.62 : 0.78;
}

export function createPlate(root: HTMLElement, scene: SceneApi, canvas: HTMLCanvasElement) {
  const view = h('div', { class: 'view' }, canvas);
  const mark = h('div', { class: 'platemark', 'aria-hidden': 'true' });
  /** World overlay: sites, legend letters, banderoles, ghost hand (positions via CSSOM). */
  const over = h('div', { class: 'over' });
  const plate = h('div', { class: 'plate' }, view, mark, over);
  const live = h('div', { class: 'sr', 'aria-live': 'polite', id: 'live' });
  root.append(defs(), plate, live);

  let device: DeviceClass = 'phone';
  let compact = false;
  let size = { w: 0, h: 0 };
  let canvasH = 0;
  let extra = 0;
  let phase = 1;
  const clearEls: HTMLElement[] = [];
  const listeners: (() => void)[] = [];
  /** R1 present: the renderer frames by itself (frame, groundAt, keepClear). */
  const framed = () => typeof scene.framing === 'function';

  function classify() {
    const r = root.getBoundingClientRect();
    size = { w: Math.round(r.width), h: Math.round(r.height) };
    const d = deviceOf(size.w, size.h);
    const cp = isCompact(d, size.h);
    if (d !== device || cp !== compact || !root.dataset.device) {
      device = d;
      compact = cp;
      root.dataset.device = d;
      toggle(root, 'compact', cp);
      toggle(root, 'wide', d === 'desktop' && size.w >= 1800);
      for (const l of listeners) l();
    }
  }

  function fit() {
    const r = plate.getBoundingClientRect();
    const pw = Math.max(1, Math.round(r.width));
    const ph = Math.max(1, Math.round(r.height));
    if (framed()) {
      extra = 0;
    } else {
      // Fallback for a renderer without groundAt: the canvas runs on below the plate (cut by .view),
      // so the renderer's fixed ground line (47 % phone, 78 % else) lands where the plan wants it.
      const want = groundFor(device, phase);
      const gf = device === 'phone' ? 0.47 : 0.78;
      extra = Math.max(0, Math.round((ph * want) / gf) - ph);
    }
    const H = ph + extra;
    if (H !== canvasH || pw !== Math.round(canvas.getBoundingClientRect().width)) {
      canvasH = H;
      canvas.style.setProperty('height', `${H}px`);
      scene.resize(pw, H, window.devicePixelRatio || 1);
    }
  }

  const ro = new ResizeObserver(() => { classify(); fit(); });
  ro.observe(root);
  ro.observe(plate);
  classify();

  /** Rectangles of UI drawn over the world (cartouche, chapter line, meter, corners), canvas px. */
  function keepClear(): Rect[] {
    const cr = canvas.getBoundingClientRect();
    const out: Rect[] = [];
    for (const e of clearEls) {
      if (!e.isConnected || e.offsetParent === null) continue;
      const b = e.getBoundingClientRect();
      if (b.width < 1 || b.height < 1) continue;
      out.push({ x: b.left - cr.left, y: b.top - cr.top, w: b.width, h: b.height });
    }
    return out;
  }

  return {
    root, plate, view, canvas, over, live,
    device: () => device,
    compact: () => compact,
    size: () => size,
    /** Elements that the placement rule and the camera keep clear (plan v2 e.0). */
    keepClearOf(...els: HTMLElement[]) { clearEls.push(...els); },
    keepClear,
    onDevice(l: () => void) { listeners.push(l); },
    setPhase(p: number) { if (p !== phase) { phase = p; fit(); } },
    refit: fit,
    /** Fields of SceneView owned by the plate. */
    viewFields(): Pick<SceneView, 'device' | 'frame' | 'groundAt' | 'keepClear' | 'mobile' | 'uiOccludeBottom'> {
      return {
        device,
        mobile: device === 'phone',
        frame: { top: 0, right: 0, bottom: extra, left: 0 },
        groundAt: groundFor(device, phase),
        keepClear: keepClear(),
        uiOccludeBottom: extra,
      };
    },
    /** Canvas-relative point -> plate-relative point (overlay coordinates). */
    toPlate(x: number, y: number) {
      const pr = plate.getBoundingClientRect();
      const cr = canvas.getBoundingClientRect();
      return { x: x + cr.left - pr.left, y: y + cr.top - pr.top };
    },
    /** Visible world part of the canvas in canvas px (plate box). */
    worldBox() {
      const pr = plate.getBoundingClientRect();
      return { w: pr.width, h: pr.height };
    },
  };
}

export type Plate = ReturnType<typeof createPlate>;
