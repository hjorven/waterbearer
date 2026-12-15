// Stroke icons, 24 px grid, 1.6 px line (design 3.9). Parts with class "w" are filled with water.
// Building icons are small engraved drawings in the same stroke style.
import type { TypeId } from '../core/config';

const NS = 'http://www.w3.org/2000/svg';

type Part = string | { d: string; w?: boolean; f?: boolean };

const UI: Record<string, Part[]> = {
  sound: ['M4 9h4l5-4v14l-5-4H4z', 'M16 9c1.5 1.5 1.5 4.5 0 6', 'M18.5 6.5c3 3 3 8 0 11'],
  mute: ['M4 9h4l5-4v14l-5-4H4z', 'M16 9l6 6M22 9l-6 6'],
  menu: ['M4 7h16M4 12h16M4 17h16'],
  plus: ['M5 12h14M12 5v14'],
  minus: ['M5 12h14'],
  close: ['M6 6l12 12M18 6L6 18'],
  dam: ['M3 20V8h18v12', 'M3 14h18', 'M9 8v6', 'M15 14v6'],
  jug: ['M7 4h10l-1 3c2 1 3 3 3 6 0 4-3 7-7 7s-7-3-7-7c0-3 1-5 3-6z', { d: 'M6 15h12c-.5 3-3 5-6 5s-5.5-2-6-5z', w: true }],
  leak: ['M12 3c3 5 6 8 6 12a6 6 0 0 1-12 0c0-4 3-7 6-12z', 'M11 9l2 3-2 2 1 3'],
  cloud: ['M7 15a4 4 0 0 1 0-8 5 5 0 0 1 9.5-1A4 4 0 0 1 17 15z', { d: 'M8 18l-1 3M12 18l-1 3M16 18l-1 3', w: true }],
  bucket: ['M5 8h14l-2 12H7z', 'M8 8c0-3 8-3 8 0', { d: 'M6 12h12l-1 7H7z', w: true }],
  house: ['M4 20V10l8-6 8 6v10z', 'M10 20v-5h4v5'],
  chevron: ['M9 6l6 6-6 6'],
  share: ['M12 3v12', 'M7 8l5-5 5 5', 'M5 13v7h14v-7'],
  coin: [],
};

const BUILD: Record<TypeId, Part[]> = {
  well: ['M5 20V13h14v7', 'M4 13h16', 'M7 13V6h10v7', 'M5 6h14', 'M12 6v4', { d: 'M9 10h6v3H9z', w: true }],
  wheel: ['M12 4a8 8 0 1 0 0.01 0z', 'M12 4v16M4 12h16M6.3 6.3l11.4 11.4M17.7 6.3L6.3 17.7', { d: 'M3 20h18v2H3z', w: true }],
  spring: ['M4 20V11l8-6 8 6v9', 'M9 20v-5a3 3 0 0 1 6 0v5', { d: 'M11 17h2v5h-2z', w: true }],
  pump: ['M4 20V10h10v10', 'M14 14h6v6', 'M6 10l5-4 5 3', 'M17 14V4h2v10', { d: 'M8 13h2v7H8z', w: true }],
  dam: ['M3 8c6 2 12 2 18 0v12H3z', 'M3 14h18', 'M8 9v11M16 9v11', { d: 'M3 4h18v3H3z', w: true }],
  carrier: ['M12 4a2 2 0 1 0 0.01 0z', 'M12 7v7l-3 6M12 14l3 6', 'M5 9h14', 'M5 9v3M19 9v3', { d: 'M3 12h4v3H3zM17 12h4v3h-4z', w: true }],
  cart: ['M3 16h12', 'M5 16a2 2 0 1 0 0.01 0zM13 16a2 2 0 1 0 0.01 0z', 'M4 9h10v7H4z', 'M14 11h4l2 3v2h-2', { d: 'M5 11h8v4H5z', w: true }],
  channel: ['M3 9h18', 'M3 9v11M21 9v11', 'M5 20v-5a3 3 0 0 1 6 0v5M13 20v-5a3 3 0 0 1 6 0v5', { d: 'M3 6h18v3H3z', w: true }],
  pipe: ['M3 20l12-12', 'M5 20l12-12', 'M15 3h5v9h-5z', { d: 'M16 8h3v3h-3z', w: true }],
  aqueduct: ['M3 6h18M3 13h18', 'M4 13v7M20 13v7', 'M6 20v-3a2 2 0 0 1 4 0v3M14 20v-3a2 2 0 0 1 4 0v3', 'M6 13v-3a2 2 0 0 1 4 0v3M14 13v-3a2 2 0 0 1 4 0v3', { d: 'M3 3h18v3H3z', w: true }],
  house: ['M5 20V11l7-6 7 6v9z', 'M10 20v-5h4v5', { d: 'M16 16h3v4h-3z', w: true }],
  alley: ['M2 20V12l4-4 4 4v8', 'M10 20V10l4-4 4 4v10', 'M18 20v-7l3-2v9', { d: 'M5 17h2v3H5z', w: true }],
  market: ['M3 20V12h18v8', 'M3 12l3-4h12l3 4', 'M8 20v-4h8v4', { d: 'M11 13h2v3h-2z', w: true }],
  bath: ['M4 20v-8a8 8 0 0 1 16 0v8', 'M2 20h20', 'M12 4v-2', { d: 'M7 16h10v4H7z', w: true }],
  newtown: ['M2 20V9h6v11', 'M8 20V5h8v15', 'M16 20V11h6v9', 'M2 9l3-3 3 3M16 11l3-3 3 3', { d: 'M2 21h20v1H2z', w: true }],
};

function make(parts: Part[], cls: string): SVGSVGElement {
  const s = document.createElementNS(NS, 'svg');
  s.setAttribute('viewBox', '0 0 24 24');
  s.setAttribute('class', cls);
  s.setAttribute('aria-hidden', 'true');
  s.setAttribute('focusable', 'false');
  for (const p of parts) {
    const path = document.createElementNS(NS, 'path');
    const d = typeof p === 'string' ? p : p.d;
    path.setAttribute('d', d);
    if (typeof p !== 'string' && p.w) path.setAttribute('class', 'w');
    s.append(path);
  }
  return s;
}

export function icon(name: keyof typeof UI | string): SVGSVGElement {
  if (name === 'coin') {
    const s = make([], 'ico coin');
    for (const r of [8.5, 4.5]) {
      const c = document.createElementNS(NS, 'circle');
      c.setAttribute('cx', '12');
      c.setAttribute('cy', '12');
      c.setAttribute('r', String(r));
      s.append(c);
    }
    return s;
  }
  return make(UI[name] ?? [], 'ico');
}

export function buildIcon(id: TypeId): SVGSVGElement {
  return make(BUILD[id], 'bico');
}
