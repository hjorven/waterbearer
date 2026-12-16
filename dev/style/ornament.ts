// Engraved ornaments as SVG in the hatch style of the world: seal (menu), bell (sound), coin, jug,
// scroll ends of cartouches, banderole ends, stake with tag, dam sign. Ink lines, hatch patterns,
// water only where there is water. No inline style attributes (CSP), presentation attributes only.
const NS = 'http://www.w3.org/2000/svg';
export const INK = '#2a200f';
export const PAPER = '#f7f2e9';
export const WATER = '#0092c4';

export function svg(w: number, h: number, cls: string, parts: string): SVGSVGElement {
  const s = document.createElementNS(NS, 'svg');
  s.setAttribute('viewBox', `0 0 ${w} ${h}`);
  s.setAttribute('class', cls);
  s.setAttribute('aria-hidden', 'true');
  s.setAttribute('focusable', 'false');
  s.innerHTML = parts;
  return s;
}

/** One hidden SVG with the shared hatch patterns (referenced as url(#h45) etc.). */
export function defs(): SVGSVGElement {
  const s = svg(0, 0, 'defs', `
    <defs>
      <pattern id="h45" width="3" height="3" patternUnits="userSpaceOnUse" patternTransform="rotate(45)">
        <line x1="0" y1="0" x2="0" y2="3" stroke="${INK}" stroke-width="0.9"/></pattern>
      <pattern id="h135" width="3" height="3" patternUnits="userSpaceOnUse" patternTransform="rotate(-45)">
        <line x1="0" y1="0" x2="0" y2="3" stroke="${INK}" stroke-width="0.9"/></pattern>
      <pattern id="hh" width="3" height="3" patternUnits="userSpaceOnUse">
        <line x1="0" y1="1.5" x2="3" y2="1.5" stroke="${INK}" stroke-width="0.8"/></pattern>
      <pattern id="hx" width="3" height="3" patternUnits="userSpaceOnUse" patternTransform="rotate(45)">
        <line x1="0" y1="0" x2="0" y2="3" stroke="${INK}" stroke-width="0.8"/>
        <line x1="0" y1="1.5" x2="3" y2="1.5" stroke="${INK}" stroke-width="0.8"/></pattern>
    </defs>`);
  s.classList.add('defs');
  return s;
}


/** Menu: a seal with a double ring, a beaded edge and the monogram W. */
export function seal(): SVGSVGElement {
  let beads = '';
  for (let i = 0; i < 24; i++) {
    const a = (i / 24) * Math.PI * 2;
    beads += `<circle cx="${(20 + Math.cos(a) * 17.2).toFixed(2)}" cy="${(20 + Math.sin(a) * 17.2).toFixed(2)}" r="0.9" fill="${INK}"/>`;
  }
  return svg(40, 40, 'orn seal', `
    <circle cx="20" cy="20" r="19" fill="${PAPER}" stroke="${INK}" stroke-width="1.4"/>
    ${beads}
    <circle cx="20" cy="20" r="15" fill="none" stroke="${INK}" stroke-width="0.8"/>
    <path d="M12.5 14 L16 27 L20 17.5 L24 27 L27.5 14" fill="none" stroke="${INK}" stroke-width="2" stroke-linejoin="miter"/>
    <path d="M11 14 H14.5 M25.5 14 H29" stroke="${INK}" stroke-width="1"/>`);
}

/** Sound: an engraved bell. muted draws a stroke through it. */
export function bell(muted: boolean): SVGSVGElement {
  return svg(40, 40, 'orn bell', `
    <path d="M20 7 C14 7 12 12 12 18 C12 24 10 26 8 29 H32 C30 26 28 24 28 18 C28 12 26 7 20 7 Z" fill="${PAPER}" stroke="${INK}" stroke-width="1.4"/>
    <path d="M23 9.5 C26 11 26.6 14 26.6 18.5 C26.6 23.5 28 25.5 29.6 28 H23 Z" fill="url(#h45)"/>
    <path d="M17 5 Q20 2.5 23 5" fill="none" stroke="${INK}" stroke-width="1.3"/>
    <path d="M7 29 H33" stroke="${INK}" stroke-width="1.6"/>
    <circle cx="20" cy="32.5" r="2.4" fill="${INK}"/>
    ${muted ? `<path d="M7 35 L33 5" stroke="${PAPER}" stroke-width="4"/><path d="M7 35 L33 5" stroke="${INK}" stroke-width="1.6"/>` : ''}`);
}

/** Coin: an as in profile, double ring, hatched half. */
export function coin(): SVGSVGElement {
  return svg(20, 20, 'orn coin', `
    <circle cx="10" cy="10" r="8.6" fill="${PAPER}" stroke="${INK}" stroke-width="1.3"/>
    <circle cx="10" cy="10" r="6.4" fill="none" stroke="${INK}" stroke-width="0.6"/>
    <path d="M10 4.6 C12.6 4.8 13.6 7 13 8.6 C14.2 9.6 13.6 10.6 12.8 10.8 C13.2 12.6 12.4 14.6 10 15.4 C8.6 13.6 8 11.4 8.6 9.4 C8.2 7.4 8.6 5.6 10 4.6 Z" fill="url(#h45)" stroke="${INK}" stroke-width="0.7"/>`);
}

/** Jug for "best buy". fill 0..1 is the water level; saving shows the water rising. */
export function jug(fill: number): SVGSVGElement {
  const top = 13;
  const bottom = 52;
  const y = bottom - (bottom - top) * Math.max(0, Math.min(1, fill));
  const body = 'M14 8 H34 L32 13 C40 17 43 26 42 35 C41 46 34 53 24 53 C14 53 7 46 6 35 C5 26 8 17 16 13 Z';
  return svg(48, 58, 'orn jug', `
    <clipPath id="jugclip${Math.round(fill * 100)}"><path d="${body}"/></clipPath>
    <path d="${body}" fill="${PAPER}"/>
    <rect x="0" y="${y.toFixed(1)}" width="48" height="${(58 - y).toFixed(1)}" fill="${WATER}" clip-path="url(#jugclip${Math.round(fill * 100)})"/>
    <path d="M${fill > 0.02 ? '7' : '48'} ${y.toFixed(1)} H41" stroke="${INK}" stroke-width="0.8"/>
    <path d="M31 15 C38 19 40 27 39.4 35 C38.6 44 33 50 27 51.4 C32 47 35 42 35.4 34 C35.8 26 34 19 31 15 Z" fill="url(#h45)"/>
    <path d="${body}" fill="none" stroke="${INK}" stroke-width="1.6" stroke-linejoin="round"/>
    <path d="M12 6 H36" stroke="${INK}" stroke-width="2.4"/>
    <path d="M34 16 C44 14 47 22 41 30" fill="none" stroke="${INK}" stroke-width="1.6"/>`);
}

/** Scroll end of a cartouche (Rollwerk). Mirror with CSS for the right end. */
export function scrollEnd(): SVGSVGElement {
  return svg(30, 56, 'orn scroll', `
    <path d="M30 3 H13 C5 3 2 9 5 14 C7 18 13 17.5 13 13.5 C13 10.5 9.5 9.8 8.6 12.4" fill="none" stroke="${INK}" stroke-width="1.4"/>
    <path d="M30 53 H13 C5 53 2 47 5 42 C7 38 13 38.5 13 42.5 C13 45.5 9.5 46.2 8.6 43.6" fill="none" stroke="${INK}" stroke-width="1.4"/>
    <path d="M5 14 C9 22 9 34 5 42" fill="none" stroke="${INK}" stroke-width="1.4"/>
    <path d="M13 13.5 C15 22 15 34 13 42.5 H30 V13.5 Z" fill="${PAPER}"/>
    <path d="M6.2 16 C9.8 23 9.8 33 6.2 40 C9 38.6 11 39.2 12.2 40.6 C13.6 33 13.6 23 12.2 15.4 C11 16.8 9 17.4 6.2 16 Z" fill="url(#h135)"/>
    <path d="M13 13.5 C15 22 15 34 13 42.5" fill="none" stroke="${INK}" stroke-width="0.9"/>
    <path d="M30 6 H14.5 M30 50 H14.5" stroke="${INK}" stroke-width="0.6"/>`);
}

/** Banderole end (speech ribbon), the curl under the band. */
export function banderoleEnd(): SVGSVGElement {
  return svg(22, 34, 'orn band', `
    <path d="M22 4 H8 L2 12 L8 20 H22 Z" fill="${PAPER}" stroke="${INK}" stroke-width="1.2" stroke-linejoin="miter"/>
    <path d="M22 4 L16 0.8 V20 H22" fill="url(#h45)" stroke="${INK}" stroke-width="1"/>`);
}

/** The dam sign that marks the bottleneck (form, not colour). */
export function damSign(): SVGSVGElement {
  return svg(16, 14, 'orn dam', `
    <path d="M1 13 V3 C5.5 4.6 10.5 4.6 15 3 V13 Z" fill="url(#hh)" stroke="${INK}" stroke-width="1.2"/>
    <path d="M5.5 4.4 V13 M10.5 4.4 V13" stroke="${INK}" stroke-width="0.9"/>`);
}

/** Stake with cord: the build site marker. The tag itself is DOM text. */
export function stake(): SVGSVGElement {
  return svg(24, 70, 'orn stake', `
    <path d="M10 68 V14 L12 10 L14 14 V68 Z" fill="${PAPER}" stroke="${INK}" stroke-width="1.2"/>
    <path d="M12 14 V68 H14 V14 Z" fill="url(#h45)"/>
    <path d="M7 68 H17" stroke="${INK}" stroke-width="1.2"/>
    <path d="M12 16 C9 19 6 20 2 20" fill="none" stroke="${INK}" stroke-width="0.9"/>`);
}

/** Fleuron rule: line with a lozenge in the middle, stretches via CSS. */
export function rule(): SVGSVGElement {
  return svg(120, 10, 'orn rule', `
    <path d="M0 5 H52 M68 5 H120" stroke="${INK}" stroke-width="0.8"/>
    <path d="M60 1 L65 5 L60 9 L55 5 Z" fill="url(#h45)" stroke="${INK}" stroke-width="0.9"/>
    <circle cx="49" cy="5" r="1.1" fill="${INK}"/><circle cx="71" cy="5" r="1.1" fill="${INK}"/>`);
}

/** Section mark for progress: a segmented rule (Maßstab). n of total segments filled with water. */
export function segments(n: number, total: number, w = 120): SVGSVGElement {
  const sw = w / total;
  let s = `<rect x="0.5" y="1.5" width="${w - 1}" height="6" fill="${PAPER}" stroke="${INK}" stroke-width="1"/>`;
  for (let i = 0; i < total; i++) {
    const x = i * sw;
    if (i < n) s += `<rect x="${(x + 0.5).toFixed(1)}" y="1.5" width="${sw.toFixed(1)}" height="6" fill="${WATER}"/>`;
    else if (i % 2 === 1) s += `<rect x="${(x + 0.5).toFixed(1)}" y="1.5" width="${sw.toFixed(1)}" height="6" fill="url(#hh)"/>`;
    if (i > 0) s += `<path d="M${x.toFixed(1)} 1.5 V7.5" stroke="${INK}" stroke-width="0.8"/>`;
  }
  s += `<rect x="0.5" y="1.5" width="${w - 1}" height="6" fill="none" stroke="${INK}" stroke-width="1"/>`;
  return svg(w, 9, 'orn seg', s);
}

/** Small house glyph for the families frieze; home = lit (water jug), away = shuttered. */
export function houseGlyph(home: boolean): SVGSVGElement {
  return svg(12, 12, 'orn hg', `
    <path d="M1.5 11 V5.5 L6 1.8 L10.5 5.5 V11 Z" fill="${home ? 'url(#h45)' : PAPER}" stroke="${INK}" stroke-width="1"/>
    ${home ? `<rect x="4.6" y="7" width="2.8" height="4" fill="${WATER}" stroke="${INK}" stroke-width="0.6"/>` : `<path d="M4.4 7 H7.6 M4.4 8.6 H7.6" stroke="${INK}" stroke-width="0.7"/>`}`);
}
