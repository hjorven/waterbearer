// Water colours (plan v2 d.2): nine accents, each moved in lightness until water on the fixed paper
// #F6F1E6 >= 3.1:1 and the fixed ink #1E1A15 on water >= 4.5:1.
import { hslToRgb, type RGB } from '../render/palette';

// Plan v2 d.2: nine colours in this order; cobalt, violet and purple are gone (hue 225 to 290).
export const ACCENTS: { name: string; hue: number; hex: string }[] = [
  { name: 'turquoise', hue: 195, hex: '#00a8dc' },
  { name: 'patina', hue: 166, hex: '#10b08b' },
  { name: 'green', hue: 135, hex: '#1fb043' },
  { name: 'lime', hue: 78, hex: '#9bd400' },
  { name: 'gold', hue: 44, hex: '#f2b200' },
  { name: 'orange', hue: 28, hex: '#ff7a00' },
  { name: 'vermilion', hue: 10, hex: '#ee3a17' },
  { name: 'crimson', hue: 348, hex: '#d6143c' },
  { name: 'magenta', hue: 331, hex: '#ff2e93' },
];

/** Names of the v1 list (index = saved settings.water of a v1 save), for the UI 2 migration (g.7). */
export const OLD_WATER_NAMES = ['turquoise', 'cobalt', 'violet', 'purple', 'magenta', 'crimson', 'vermilion', 'orange', 'gold'];

/** Fixed paper and ink of the "Blatt" (plan v2 d.2). */
export const PAPER = '#F6F1E6';
export const INK = '#1E1A15';
export const INK_SOFT = '#6B5E4C';
export const DEFAULT_WATER = '#0092c4';
export const MIN_WATER_ON_PAPER = 3.1;
export const MIN_INK_ON_WATER = 4.5;

export function luminance([r, g, b]: RGB): number {
  const f = (c: number) => {
    const s = c / 255;
    return s <= 0.03928 ? s / 12.92 : Math.pow((s + 0.055) / 1.055, 2.4);
  };
  return 0.2126 * f(r) + 0.7152 * f(g) + 0.0722 * f(b);
}

export function contrast(a: RGB, b: RGB): number {
  const la = luminance(a);
  const lb = luminance(b);
  return (Math.max(la, lb) + 0.05) / (Math.min(la, lb) + 0.05);
}

export function hex(c: RGB): string {
  return '#' + c.map((x) => x.toString(16).padStart(2, '0')).join('');
}

export function parseHex(h: string): RGB {
  return [parseInt(h.slice(1, 3), 16), parseInt(h.slice(3, 5), 16), parseInt(h.slice(5, 7), 16)];
}

function rgbToHsl([r, g, b]: RGB): [number, number, number] {
  const R = r / 255, G = g / 255, B = b / 255;
  const max = Math.max(R, G, B), min = Math.min(R, G, B);
  const l = (max + min) / 2;
  if (max === min) return [0, 0, l * 100];
  const d = max - min;
  const s = l > 0.5 ? d / (2 - max - min) : d / (max + min);
  let h = max === R ? (G - B) / d + (G < B ? 6 : 0) : max === G ? (B - R) / d + 2 : (R - G) / d + 4;
  h *= 60;
  return [h, s * 100, l * 100];
}

export interface Scheme {
  paper: RGB; ink: RGB; inkSoft: RGB; nPaper: RGB; nInk: RGB;
}

/** The fixed scheme: paper and ink no longer follow the water hue. Night stays hue-based (stage only). */
export function scheme(_h?: number): Scheme {
  void _h;
  return {
    paper: parseHex(PAPER),
    ink: parseHex(INK),
    inkSoft: parseHex(INK_SOFT),
    nPaper: parseHex(INK),
    nInk: parseHex(PAPER),
  };
}

export function hueScheme(h: number): Scheme {
  return {
    paper: hslToRgb(h, 45, 94),
    ink: hslToRgb(h, 48, 11),
    inkSoft: hslToRgb(h, 25, 38),
    nPaper: hslToRgb(h, 55, 12),
    nInk: hslToRgb(h, 62, 89),
  };
}

export function waterOk(water: RGB, s: Scheme): boolean {
  return contrast(water, s.paper) >= MIN_WATER_ON_PAPER && contrast(s.ink, water) >= MIN_INK_ON_WATER;
}

/** Move lightness (same hue and saturation) to the middle of the allowed band. */
export function adjustWater(accent: string, h: number): RGB | null {
  const s = scheme(h);
  const [wh, ws] = rgbToHsl(parseHex(accent));
  const lp = luminance(s.paper);
  const li = luminance(s.ink);
  const hiL = (lp + 0.05) / MIN_WATER_ON_PAPER - 0.05;
  const loL = MIN_INK_ON_WATER * (li + 0.05) - 0.05;
  if (loL > hiL) return null;
  const mid = (loL + hiL) / 2;
  let best: RGB | null = null;
  let bd = Infinity;
  for (let l = 5; l <= 95; l += 0.1) {
    const c = hslToRgb(wh, ws, l);
    if (!waterOk(c, s)) continue;
    const d = Math.abs(luminance(c) - mid);
    if (d < bd) { bd = d; best = c; }
  }
  return best;
}

/** Text in water colour on paper (+x/s): darker until 4.6:1. */
export function waterText(water: RGB, h: number): RGB {
  const s = scheme(h);
  const [wh, ws, wl] = rgbToHsl(water);
  for (let l = wl; l > 0; l -= 0.5) {
    const c = hslToRgb(wh, ws, l);
    if (contrast(c, s.paper) >= 4.6) return c;
  }
  return s.ink;
}

export interface WaterColour { name: string; hue: number; water: string; text: string }

function build(): WaterColour[] {
  const out: WaterColour[] = [];
  for (const a of ACCENTS) {
    const w = a.name === 'turquoise' ? parseHex(DEFAULT_WATER) : adjustWater(a.hex, a.hue);
    if (!w || !waterOk(w, scheme(a.hue))) continue;
    out.push({ name: a.name, hue: a.hue, water: hex(w), text: hex(waterText(w, a.hue)) });
  }
  return out;
}

export const WATER_COLOURS: WaterColour[] = build();

export function waterColour(i: number): WaterColour {
  return WATER_COLOURS[i] ?? WATER_COLOURS[0];
}

/** Page colours as CSS variables, always the day scheme for the UI. */
export function applyPalette(root: HTMLElement, i: number) {
  const w = waterColour(i);
  root.style.setProperty('--water', w.water);
  root.style.setProperty('--water-text', w.text);
}
