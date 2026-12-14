// Camera: 9 zoom levels, pan in whole art pixels, follow the water front, crossfade between levels.
import { EXAG, SYM, VIEW_W, type Scale } from './paint';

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
}

const DEFAULT_Z = [0, 2, 4, 6, 7];
const DEFAULT_Z_MOBILE = [0, 1, 3, 5, 6];
const MAX_Z = [1, 3, 5, 6, 8];

export function defaultZoom(phase: number, mobile: boolean): number {
  const p = Math.max(1, Math.min(5, phase)) - 1;
  return (mobile ? DEFAULT_Z_MOBILE : DEFAULT_Z)[p];
}

export function maxZoomFor(phase: number): number {
  return MAX_Z[Math.max(1, Math.min(5, phase)) - 1];
}

export function groundFrac(st: Stage): number {
  return st.mobile ? 0.47 : 0.78;
}

export function scaleFor(z: number, st: Stage): Scale {
  const refW = Math.max(st.cssW, 640);
  const S = (refW / VIEW_W(z)) * (st.dpr / st.k);
  const gy = Math.round(groundFrac(st) * st.H);
  const below = st.H - st.occl - gy;
  const fg = Math.max(36, Math.min(Math.round(0.22 * st.H), below));
  return {
    z, S, E: EXAG[z], B: SYM[z], fg, pitch: st.pitch,
    far: Math.round(gy * (st.mobile ? 0.75 : 0.62)),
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
