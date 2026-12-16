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
  let canvasW = 0;
  let extra = 0;
  let phase = 1;
  const clearEls: HTMLElement[] = [];
  /** Panels beside the world (fixed ledger page, landscape strip): if one ever lies over the canvas,
   *  its width goes into SceneView.frame so the camera keeps the town out from under it (review 06 H8). */
  const sideEls: HTMLElement[] = [];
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
    // review 3: the canvas stretches to the plate in CSS, so a width change (the ledger opening beside the
    // plate) must be checked against the size given to the scene, not the canvas box (it squashed the plate)
    if (H !== canvasH || pw !== canvasW) {
      canvasH = H;
      canvasW = pw;
      canvas.style.setProperty('height', `${H}px`);
      scene.resize(pw, H, window.devicePixelRatio || 1);
    }
  }

  const ro = new ResizeObserver(() => { classify(); fit(); });
  ro.observe(root);
  ro.observe(plate);
  classify();

  /** Rectangles of UI drawn over the world (cartouche, chapter line, meter, corners), canvas px,
   *  cut to the canvas (parts outside it are no business of the camera). */
  function keepClear(): Rect[] {
    const cr = canvas.getBoundingClientRect();
    const out: Rect[] = [];
    for (const e of [...clearEls, ...sideEls]) {
      if (!e.isConnected || e.offsetParent === null || e.classList.contains('modal')) continue;
      const b = e.getBoundingClientRect();
      const x0 = Math.max(b.left, cr.left);
      const y0 = Math.max(b.top, cr.top);
      const x1 = Math.min(b.right, cr.right);
      const y1 = Math.min(b.bottom, cr.bottom);
      if (x1 - x0 < 1 || y1 - y0 < 1) continue;
      out.push({ x: x0 - cr.left, y: y0 - cr.top, w: x1 - x0, h: y1 - y0 });
    }
    return out;
  }

  /** How far side panels reach into the canvas from the right and from the bottom, CSS px. */
  function covered(): { right: number; bottom: number } {
    const cr = canvas.getBoundingClientRect();
    let right = 0;
    let bottom = 0;
    for (const e of sideEls) {
      if (!e.isConnected || e.offsetParent === null || e.classList.contains('modal')) continue;
      const b = e.getBoundingClientRect();
      if (b.width < 1 || b.left >= cr.right || b.right <= cr.left || b.top >= cr.bottom || b.bottom <= cr.top) continue;
      if (b.left > cr.left + cr.width / 2) right = Math.max(right, Math.round(cr.right - b.left));
      else if (b.top > cr.top + cr.height / 2) bottom = Math.max(bottom, Math.round(cr.bottom - b.top));
    }
    return { right, bottom };
  }

  return {
    root, plate, view, canvas, over, live,
    device: () => device,
    compact: () => compact,
    size: () => size,
    /** Elements that the placement rule and the camera keep clear (plan v2 e.0). */
    keepClearOf(...els: HTMLElement[]) { clearEls.push(...els); },
    /** Side panels (ledger page, landscape strip) that must never hide the town. */
    sidePanels(...els: HTMLElement[]) { sideEls.push(...els); },
    keepClear,
    onDevice(l: () => void) { listeners.push(l); },
    setPhase(p: number) { if (p !== phase) { phase = p; fit(); } },
    refit: fit,
    /** Fields of SceneView owned by the plate. */
    viewFields(): Pick<SceneView, 'device' | 'frame' | 'groundAt' | 'keepClear' | 'mobile' | 'uiOccludeBottom'> {
      const cov = covered();
      return {
        device,
        mobile: device === 'phone',
        frame: { top: 0, right: cov.right, bottom: extra + cov.bottom, left: 0 },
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
