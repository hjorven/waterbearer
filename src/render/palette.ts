// Stage colours from the palette (design 3.2). Paper and ink follow the water hue.
import type { Palette } from './api';
import { packRGBA } from './engrave';

export type RGB = [number, number, number];

export function hslToRgb(h: number, s: number, l: number): RGB {
  s /= 100;
  l /= 100;
  const k = (n: number) => (n + h / 30) % 12;
  const a = s * Math.min(l, 1 - l);
  const f = (n: number) => l - a * Math.max(-1, Math.min(k(n) - 3, Math.min(9 - k(n), 1)));
  return [Math.round(f(0) * 255), Math.round(f(8) * 255), Math.round(f(4) * 255)];
}

export function parseColor(c: string): RGB {
  const s = c.trim();
  if (s[0] === '#') {
    const hex = s.length === 4 ? s.slice(1).split('').map((x) => x + x).join('') : s.slice(1, 7);
    return [parseInt(hex.slice(0, 2), 16), parseInt(hex.slice(2, 4), 16), parseInt(hex.slice(4, 6), 16)];
  }
  const m = s.match(/[\d.]+/g);
  if (m && m.length >= 3) return [+m[0], +m[1], +m[2]];
  return [0, 146, 196];
}

export const css = (c: RGB) => `rgb(${c[0]},${c[1]},${c[2]})`;

export interface StageColors {
  key: string;
  paper: RGB;
  ink: RGB;
  water: RGB;
  nPaper: RGB;
  nInk: RGB;
  day: Uint32Array; // class -> colour (paper, ink, water, window, none)
  night: Uint32Array;
}

export function stageColors(p: Palette): StageColors {
  const h = p.hue;
  // plan v2 d.2: fixed paper and ink; night swaps the roles (night paper = ink, night ink = paper)
  const fixed = !!(p.paper && p.ink);
  const paper = fixed ? parseColor(p.paper!) : hslToRgb(h, 45, 94);
  const ink = fixed ? parseColor(p.ink!) : hslToRgb(h, 48, 11);
  const nPaper = fixed ? ink : hslToRgb(h, 55, 12);
  const nInk = fixed ? paper : hslToRgb(h, 62, 89);
  const water = parseColor(p.water);
  const pk = (c: RGB) => packRGBA(c[0], c[1], c[2]);
  const day = new Uint32Array([pk(paper), pk(ink), pk(water), pk(paper), 0]);
  const night = new Uint32Array([pk(nPaper), pk(nInk), pk(water), pk(nInk), 0]);
  return { key: paletteKey(p), paper, ink, water, nPaper, nInk, day, night };
}

/** Cache key of a palette (all fields that change the colours). */
export function paletteKey(p: Palette): string {
  return `${p.hue}|${p.water}|${p.paper ?? ''}|${p.ink ?? ''}`;
}
