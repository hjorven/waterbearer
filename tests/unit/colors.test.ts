import { describe, expect, it } from 'vitest';
import { WATER_COLOURS, contrast, parseHex, scheme, DEFAULT_WATER, PAPER, INK } from '../../src/ui/colors';

function hueOf(h: string): number {
  const [r, g, b] = parseHex(h).map((x) => x / 255);
  const max = Math.max(r, g, b), min = Math.min(r, g, b), d = max - min;
  if (!d) return 0;
  const x = max === r ? (g - b) / d + (g < b ? 6 : 0) : max === g ? (b - r) / d + 2 : (r - g) / d + 4;
  return x * 60;
}

describe('water colours (plan v2 d.2)', () => {
  it('default is #0092c4, nine colours in the plan order', () => {
    expect(WATER_COLOURS[0].water).toBe(DEFAULT_WATER);
    expect(WATER_COLOURS.map((w) => w.name)).toEqual(['turquoise', 'patina', 'green', 'lime', 'gold', 'orange', 'vermilion', 'crimson', 'magenta']);
  });
  it('paper and ink are fixed', () => {
    expect(scheme(200).paper).toEqual(parseHex(PAPER));
    expect(scheme(10).ink).toEqual(parseHex(INK));
    expect(contrast(parseHex(INK), parseHex(PAPER))).toBeGreaterThan(15);
  });
  for (const w of WATER_COLOURS) {
    it(`${w.name} ${w.water} meets both limits against the fixed scheme`, () => {
      const s = scheme();
      const c = parseHex(w.water);
      expect(contrast(c, s.paper)).toBeGreaterThanOrEqual(3.1);
      expect(contrast(s.ink, c)).toBeGreaterThanOrEqual(4.5);
      expect(contrast(parseHex(w.text), s.paper)).toBeGreaterThanOrEqual(4.5);
      expect(contrast(s.inkSoft, s.paper)).toBeGreaterThanOrEqual(4.5);
      const hu = hueOf(w.water);
      expect(hu < 225 || hu > 290, `hue ${hu}`).toBe(true);
    });
  }
});
