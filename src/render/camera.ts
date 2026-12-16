// Camera: 9 zoom levels, pan in whole art pixels, follow the water front, crossfade between levels.
import { EXAG, SYM, VIEW_W, type Scale } from './paint';

/** A per-level table read at a (possibly fractional) zoom: below 0 the first entry, between levels a blend. */
function lvl(t: readonly number[], z: number) {
  const q = Math.max(0, Math.min(t.length - 1, z));
  const i = Math.floor(q);
  return i >= t.length - 1 ? t[i] : t[i] + (t[i + 1] - t[i]) * (q - i);
}

export interface Stage {
  cssW: number;
  cssH: number;
  dpr: number;
  k: number; // art pixel in device px
  W: number; // art px
  H: number;
  mobile: boolean;
  occl: number; // art px covered at the bottom
  pitch: number;
  /** Line unit in art px (device-pixel raster); missing = 1. */
  u?: number;
  /** plan v2: frame insets in art px (top, right, bottom, left); zero without SceneView.frame. */
  fT?: number;
  fR?: number;
  fB?: number;
  fL?: number;
  /** plan v2: ground line as a fraction of the framed height (SceneView.groundAt), null = v1 rule. */
  gAt?: number | null;
  /** review 3: the composed plate of phases 2-5 (vertical exaggeration and building scale by aspect). */
  comp?: boolean;
}

/** Framed rectangle in art px: x, y, w, h (canvas minus frame insets and the bottom occlusion). */
export function framedRect(st: Stage): [number, number, number, number] {
  const l = st.fL ?? 0;
  const r = st.fR ?? 0;
  const t = st.fT ?? 0;
  const b = Math.max(st.occl, st.fB ?? 0);
  return [l, t, Math.max(1, st.W - l - r), Math.max(1, st.H - t - b)];
}

/** Horizontal centre of the framed rectangle (art px from the canvas left). */
export function frameCx(st: Stage): number {
  const [x, , w] = framedRect(st);
  return x + w / 2;
}

/** Art y of the ground line (before automatic and user vertical offsets). */
export function groundBase(st: Stage): number {
  if (st.gAt !== undefined && st.gAt !== null) {
    const [, y, , h] = framedRect(st);
    return Math.round(y + st.gAt * h);
  }
  return Math.round(groundFrac(st) * st.H);
}

const DEFAULT_Z = [0, 2, 3, 5, 6];
const DEFAULT_Z_MOBILE = [0, 1, 3, 4, 5];
const MAX_Z = [1, 3, 5, 6, 8];

export type DeviceKind = 'phone' | 'phoneLandscape' | 'tablet' | 'tabletLandscape' | 'desktop';

/** Default zoom of a phase. `device` (plan v2 e) replaces `mobile` when given:
 *  phone = phone steps, phoneLandscape = one step further out, tablet = one step closer than the
 *  phone steps (phase 3: Z2 instead of Z4 on the desktop), tabletLandscape/desktop = desktop steps. */
export function defaultZoom(phase: number, mobile: boolean, device?: DeviceKind): number {
  const p = Math.max(1, Math.min(5, phase)) - 1;
  const mz = MAX_Z[p];
  switch (device) {
    case 'phone': return DEFAULT_Z_MOBILE[p];
    case 'phoneLandscape': return Math.min(mz, DEFAULT_Z_MOBILE[p] + 1);
    case 'tablet': return p >= 1 ? Math.max(0, DEFAULT_Z_MOBILE[p] - 1) : DEFAULT_Z_MOBILE[p];
    case 'tabletLandscape':
    case 'desktop': return DEFAULT_Z[p];
    default: return (mobile ? DEFAULT_Z_MOBILE : DEFAULT_Z)[p];
  }
}

export function maxZoomFor(phase: number): number {
  return MAX_Z[Math.max(1, Math.min(5, phase)) - 1];
}

export function groundFrac(st: Stage): number {
  return st.mobile ? 0.47 : 0.78;
}

export function scaleFor(z: number, st: Stage): Scale {
  const [fx, , fw, fh] = framedRect(st);
  const framedCss = st.fL !== undefined ? (fw * st.k) / st.dpr : st.cssW;
  const refW = Math.max(framedCss, 640);
  const S = (refW / VIEW_W(z)) * (st.dpr / st.k);
  const gy = groundBase(st);
  const below = st.fB !== undefined ? framedRect(st)[1] + fh - gy : st.H - st.occl - gy;
  void fx;
  const v2 = st.gAt !== undefined && st.gAt !== null;
  const cp = st.dpr / st.k;
  // plan v2: the foreground fills everything below the ground line (no empty band under it, H1)
  const fg = Math.max(Math.round(36 * cp), v2 ? below : Math.min(Math.round(0.22 * st.H), below));
  // review 3: on tall frames (phone and tablet portrait) the town climbs higher and its buildings are a
  // little larger, so it fills the plate instead of a thin band (vertical exaggeration by frame aspect)
  const asp = fh / Math.max(1, fw);
  // (review 3b: milder, so the rows of a tall town overlap like roofs on a hill, never stacked towers)
  const kE = st.comp ? Math.max(1, Math.min(1.6, 1 + (asp - 0.75) * 0.9)) : 1;
  const kB = 1 + (kE - 1) * 0.2;
  return {
    z, S, E: lvl(EXAG, z) * kE, B: lvl(SYM, z) * kB, fg, pitch: st.pitch, cp, u: st.u ?? 1,
    // plan v2 (groundAt set): a long far range whose usual height reaches up to about 13 % below the
    // frame top, its peaks and gaps evened out (farK), so the sky above the town is never an empty sheet
    // (sky rule, plan v2 e.0)
    far: v2 ? Math.max(20, Math.round((gy - framedRect(st)[1] - 0.13 * fh) / 0.62)) : Math.round(gy * (st.mobile ? 0.75 : 0.62)),
    farK: v2 ? 0.4 : 1,
    band: Math.round(st.H * 0.08),
  };
}

export class Camera {
  z = 0;
  cx = 5; // world centre (m)
  dy = 0; // vertical pan (art px)
  fromZ = -1;
  fadeT0 = 0;
  lastInput = -1e9;
  frontX = 5;
  tween: { x0: number; x1: number; t0: number; dur: number } | null = null;
  ext: [number, number] = [-30, 40];

  setZoom(z: number, now: number, fade = true) {
    if (z === this.z) return;
    this.fromZ = fade ? this.z : -1;
    this.fadeT0 = now;
    this.z = z;
  }

  fade(now: number): number {
    if (this.fromZ < 0) return 1;
    const t = (now - this.fadeT0) / 0.25;
    if (t >= 1) {
      this.fromZ = -1;
      return 1;
    }
    return t;
  }

  goTo(x: number, now: number, dur = 0.3) {
    this.tween = { x0: this.cx, x1: x, t0: now, dur };
  }

  clamp(halfViewM: number) {
    const [a, b] = this.ext;
    const lo = a + halfViewM * 0.4;
    const hi = b - halfViewM * 0.4;
    this.cx = lo > hi ? (a + b) / 2 : Math.max(lo, Math.min(hi, this.cx));
  }

  update(now: number, dt: number, follow: boolean, halfViewM: number) {
    if (this.tween) {
      const t = Math.min(1, (now - this.tween.t0) / Math.max(0.001, this.tween.dur));
      const e = t < 0.5 ? 2 * t * t : 1 - Math.pow(-2 * t + 2, 2) / 2;
      this.cx = this.tween.x0 + (this.tween.x1 - this.tween.x0) * e;
      if (t >= 1) this.tween = null;
    } else if (follow && now - this.lastInput > 5) {
      const k = 1 - Math.exp(-dt * 1.2);
      this.cx += (this.frontX - this.cx) * k;
      this.dy += (0 - this.dy) * k;
    }
    this.clamp(halfViewM);
  }
}
