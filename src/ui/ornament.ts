// Engraved ornaments as SVG in the hatch style of the world (plan v2 d.4, d.5): seal, bell, coin, jug,
// scroll ends, banderole ends, stake, dam sign, rule, scale, chapter marks, house glyph.
// Fixed hex colours or currentColor only (no var() in presentation attributes, Safari), document-wide
// unique pattern ids, no style attributes (CSP).
const NS = 'http://www.w3.org/2000/svg';
export const INK = '#1E1A15';
export const PAPER = '#F6F1E6';
/** The water colour can change: SVG parts in water use the class "w" (fill: var(--water) in CSS). */

let uid = 0;

export function svg(w: number, h: number, cls: string, parts: string): SVGSVGElement {
  const s = document.createElementNS(NS, 'svg');
  s.setAttribute('viewBox', `0 0 ${w} ${h}`);
  s.setAttribute('class', cls);
  s.setAttribute('aria-hidden', 'true');
  s.setAttribute('focusable', 'false');
  s.innerHTML = parts;
  return s;
}

/** One hidden SVG with the shared hatch patterns (url(#wb-h45) etc.). Insert once per document. */
export function defs(): SVGSVGElement {
  const s = svg(0, 0, 'defs', `
    <defs>
      <pattern id="wb-h45" width="3" height="3" patternUnits="userSpaceOnUse" patternTransform="rotate(45)">
        <line x1="0" y1="0" x2="0" y2="3" stroke="${INK}" stroke-width="0.9"/></pattern>
      <pattern id="wb-h135" width="3" height="3" patternUnits="userSpaceOnUse" patternTransform="rotate(-45)">
        <line x1="0" y1="0" x2="0" y2="3" stroke="${INK}" stroke-width="0.9"/></pattern>
      <pattern id="wb-hh" width="3" height="3" patternUnits="userSpaceOnUse">
        <line x1="0" y1="1.5" x2="3" y2="1.5" stroke="${INK}" stroke-width="0.8"/></pattern>
    </defs>`);
  s.classList.add('defs');
  return s;
}

/** Book: a seal with a double ring, a beaded edge and the monogram W. */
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
    <path d="M11 14 H14.5 M25.5 14 H29" stroke="${INK}" stroke-width="1"/>
    <circle class="dot w" cx="33" cy="7" r="4"/>`);
}

/** Sound: an engraved bell; muted draws a stroke through it. */
export function bell(): SVGSVGElement {
  return svg(40, 40, 'orn bell', `
    <path d="M20 7 C14 7 12 12 12 18 C12 24 10 26 8 29 H32 C30 26 28 24 28 18 C28 12 26 7 20 7 Z" fill="${PAPER}" stroke="${INK}" stroke-width="1.4"/>
    <path d="M23 9.5 C26 11 26.6 14 26.6 18.5 C26.6 23.5 28 25.5 29.6 28 H23 Z" fill="url(#wb-h45)"/>
    <path d="M17 5 Q20 2.5 23 5" fill="none" stroke="${INK}" stroke-width="1.3"/>
    <path d="M7 29 H33" stroke="${INK}" stroke-width="1.6"/>
    <circle cx="20" cy="32.5" r="2.4" fill="${INK}"/>
    <g class="strike"><path d="M7 35 L33 5" stroke="${PAPER}" stroke-width="4"/><path d="M7 35 L33 5" stroke="${INK}" stroke-width="1.6"/></g>`);
}

/** Coin: an as in profile, double ring, hatched half. */
export function coin(): SVGSVGElement {
  return svg(20, 20, 'orn coin', `
    <circle cx="10" cy="10" r="8.6" fill="${PAPER}" stroke="${INK}" stroke-width="1.3"/>
    <circle cx="10" cy="10" r="6.4" fill="none" stroke="${INK}" stroke-width="0.6"/>
    <path d="M10 4.6 C12.6 4.8 13.6 7 13 8.6 C14.2 9.6 13.6 10.6 12.8 10.8 C13.2 12.6 12.4 14.6 10 15.4 C8.6 13.6 8 11.4 8.6 9.4 C8.2 7.4 8.6 5.6 10 4.6 Z" fill="url(#wb-h45)" stroke="${INK}" stroke-width="0.7"/>`);
}

const JUG_BODY = 'M14 8 H34 L32 13 C40 17 43 26 42 35 C41 46 34 53 24 53 C14 53 7 46 6 35 C5 26 8 17 16 13 Z';

/** Jug for the best buy. Returns the svg and a setter for the water level (0..1). */
export function jug(): { el: SVGSVGElement; level(f: number): void } {
  const id = `wb-jug${++uid}`;
  const el = svg(48, 58, 'orn jug', `
    <clipPath id="${id}"><path d="${JUG_BODY}"/></clipPath>
    <path d="${JUG_BODY}" fill="${PAPER}"/>
    <rect class="w lvl" x="0" y="53" width="48" height="5" clip-path="url(#${id})"/>
    <path class="lvl-line" d="M7 53 H41" stroke="${INK}" stroke-width="0.8"/>
    <path d="M31 15 C38 19 40 27 39.4 35 C38.6 44 33 50 27 51.4 C32 47 35 42 35.4 34 C35.8 26 34 19 31 15 Z" fill="url(#wb-h45)"/>
    <path d="${JUG_BODY}" fill="none" stroke="${INK}" stroke-width="1.6" stroke-linejoin="round"/>
    <path d="M12 6 H36" stroke="${INK}" stroke-width="2.4"/>
    <path d="M34 16 C44 14 47 22 41 30" fill="none" stroke="${INK}" stroke-width="1.6"/>
    <path class="shine" d="M13 22 C11 27 11 33 13 38" fill="none" stroke="${PAPER}" stroke-width="2.2"/>`);
  const rect = el.querySelector('.lvl') as SVGRectElement;
  const line = el.querySelector('.lvl-line') as SVGPathElement;
  let last = -1;
  return {
    el,
    level(f: number) {
      const q = Math.round(Math.max(0, Math.min(1, f)) * 40) / 40;
      if (q === last) return;
      last = q;
      const y = 53 - 40 * q;
      rect.setAttribute('y', y.toFixed(1));
      rect.setAttribute('height', (58 - y).toFixed(1));
      line.setAttribute('d', q > 0.02 && q < 0.98 ? `M5 ${y.toFixed(1)} H43` : 'M0 0');
    },
  };
}

/** Scroll end of a cartouche (Rollwerk). Mirror with CSS for the right end. */
export function scrollEnd(right = false): SVGSVGElement {
  const s = svg(30, 56, `orn scroll${right ? ' right' : ''}`, `
    <path d="M30 3 H13 C5 3 2 9 5 14 C7 18 13 17.5 13 13.5 C13 10.5 9.5 9.8 8.6 12.4" fill="none" stroke="${INK}" stroke-width="1.4"/>
    <path d="M30 53 H13 C5 53 2 47 5 42 C7 38 13 38.5 13 42.5 C13 45.5 9.5 46.2 8.6 43.6" fill="none" stroke="${INK}" stroke-width="1.4"/>
    <path d="M5 14 C9 22 9 34 5 42" fill="none" stroke="${INK}" stroke-width="1.4"/>
    <path d="M13 13.5 C15 22 15 34 13 42.5 H30 V13.5 Z" fill="${PAPER}"/>
    <path d="M6.2 16 C9.8 23 9.8 33 6.2 40 C9 38.6 11 39.2 12.2 40.6 C13.6 33 13.6 23 12.2 15.4 C11 16.8 9 17.4 6.2 16 Z" fill="url(#wb-h135)"/>
    <path d="M13 13.5 C15 22 15 34 13 42.5" fill="none" stroke="${INK}" stroke-width="0.9"/>
    <path d="M30 6 H14.5 M30 50 H14.5" stroke="${INK}" stroke-width="0.6"/>`);
  s.setAttribute('preserveAspectRatio', 'none');
  return s;
}

/** Banderole end (speech ribbon). */
export function banderoleEnd(right = false): SVGSVGElement {
  return svg(22, 34, `orn band${right ? ' right' : ''}`, `
    <path d="M22 4 H8 L2 12 L8 20 H22 Z" fill="${PAPER}" stroke="${INK}" stroke-width="1.2" stroke-linejoin="miter"/>
    <path d="M22 4 L16 0.8 V20 H22" fill="url(#wb-h45)" stroke="${INK}" stroke-width="1"/>`);
}

/** The dam sign that marks the bottleneck (form, not colour). */
export function damSign(): SVGSVGElement {
  return svg(16, 14, 'orn dam', `
    <path d="M1 13 V3 C5.5 4.6 10.5 4.6 15 3 V13 Z" fill="url(#wb-hh)" stroke="${INK}" stroke-width="1.2"/>
    <path d="M5.5 4.4 V13 M10.5 4.4 V13" stroke="${INK}" stroke-width="0.9"/>`);
}

/** Stake with cord: the build site marker. */
export function stake(): SVGSVGElement {
  return svg(24, 70, 'orn stake', `
    <path d="M10 68 V14 L12 10 L14 14 V68 Z" fill="${PAPER}" stroke="${INK}" stroke-width="1.2"/>
    <path d="M12 14 V68 H14 V14 Z" fill="url(#wb-h45)"/>
    <path d="M7 68 H17" stroke="${INK}" stroke-width="1.2"/>
    <path d="M12 16 C9 19 6 20 2 20" fill="none" stroke="${INK}" stroke-width="0.9"/>`);
}

/** Fleuron rule: line with a lozenge in the middle. */
export function rule(): SVGSVGElement {
  const s = svg(120, 10, 'orn rule', `
    <path d="M0 5 H52 M68 5 H120" stroke="${INK}" stroke-width="0.8"/>
    <path d="M60 1 L65 5 L60 9 L55 5 Z" fill="url(#wb-h45)" stroke="${INK}" stroke-width="0.9"/>
    <circle cx="49" cy="5" r="1.1" fill="${INK}"/><circle cx="71" cy="5" r="1.1" fill="${INK}"/>`);
  return s;
}

/** Scale (Maßstab): `total` fields, the first n·total filled with water; hatched every other one. */
export function scale(total = 10, w = 76): { el: SVGSVGElement; set(p: number): void } {
  const el = svg(w, 9, 'orn seg', '');
  let last = -1;
  const draw = (p: number) => {
    const n = Math.round(Math.max(0, Math.min(1, p)) * total * 2) / 2; // half fields
    if (n === last) return;
    last = n;
    const sw = (w - 1) / total;
    let s = `<rect x="0.5" y="1.5" width="${w - 1}" height="6" fill="${PAPER}"/>`;
    for (let i = 0; i < total; i++) {
      const x = 0.5 + i * sw;
      const f = Math.max(0, Math.min(1, n - i));
      if (f > 0) s += `<rect class="w" x="${x.toFixed(2)}" y="1.5" width="${(sw * f).toFixed(2)}" height="6"/>`;
      else if (i % 2 === 1) s += `<rect x="${x.toFixed(2)}" y="1.5" width="${sw.toFixed(2)}" height="6" fill="url(#wb-hh)"/>`;
      if (i > 0) s += `<path d="M${x.toFixed(2)} 1.5 V7.5" stroke="${INK}" stroke-width="0.8"/>`;
    }
    s += `<rect x="0.5" y="1.5" width="${w - 1}" height="6" fill="none" stroke="${INK}" stroke-width="1"/>`;
    el.innerHTML = s;
  };
  draw(0);
  return { el, set: draw };
}

/** Five chapter marks I to V: reached = water, current = half, later = open (circles 9 px). */
export function chapterMarks(): { el: SVGSVGElement; set(progress5: number): void } {
  const el = svg(62, 11, 'orn marks', '');
  let last = -1;
  const set = (p5: number) => {
    const q = Math.floor(p5 + 1e-9);
    if (q === last) return;
    last = q;
    let s = '';
    for (let i = 0; i < 5; i++) {
      const cx = 5.5 + i * 12.75;
      // reached = full of water, the current chapter = half (plan v2 c.1, review 06 N1), later = empty
      const cur = Math.min(4, Math.floor(p5 + 1e-9));
      const f = i < cur || p5 >= 5 - 1e-9 ? 1 : i === cur ? 0.5 : 0;
      const id = `wb-mk${++uid}`;
      s += `<circle cx="${cx}" cy="5.5" r="4.5" fill="${PAPER}"/>`;
      if (f >= 0.999) s += `<circle class="w" cx="${cx}" cy="5.5" r="4.5"/>`;
      else if (f > 0) s += `<clipPath id="${id}"><rect x="${cx - 5}" y="${(10 - 9 * f).toFixed(2)}" width="10" height="10"/></clipPath><circle class="w" cx="${cx}" cy="5.5" r="4.5" clip-path="url(#${id})"/>`;
      s += `<circle cx="${cx}" cy="5.5" r="4.5" fill="none" stroke="${INK}" stroke-width="1.1"/>`;
    }
    el.innerHTML = s;
  };
  set(0);
  return { el, set };
}

/** Wax seal of the title sheet; `broken` splits it. */
export function waxSeal(): SVGSVGElement {
  let rim = '';
  for (let i = 0; i < 18; i++) {
    const a = (i / 18) * Math.PI * 2;
    rim += `${i ? 'L' : 'M'}${(40 + Math.cos(a) * (i % 2 ? 33 : 36)).toFixed(1)} ${(40 + Math.sin(a) * (i % 2 ? 33 : 36)).toFixed(1)} `;
  }
  return svg(80, 80, 'orn wax', `
    <path class="w" d="${rim}Z" stroke="${INK}" stroke-width="1.4"/>
    <circle cx="40" cy="40" r="25" fill="none" stroke="${INK}" stroke-width="1"/>
    <circle cx="40" cy="40" r="21" fill="url(#wb-h45)" opacity="1"/>
    <circle cx="40" cy="40" r="17" fill="${PAPER}" stroke="${INK}" stroke-width="0.8"/>
    <path d="M30 33 L34.5 49 L40 37 L45.5 49 L50 33" fill="none" stroke="${INK}" stroke-width="2.4"/>
    <path class="crack" d="M40 3 L37 20 L43 31 L36 47 L42 60 L39 77" fill="none" stroke="${PAPER}" stroke-width="3"/>`);
}
