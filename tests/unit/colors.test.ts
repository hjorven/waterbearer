import { describe, expect, it } from 'vitest';
import { WATER_COLOURS, contrast, parseHex, scheme, DEFAULT_WATER } from '../../src/ui/colors';

describe('water colours', () => {
  it('default is #0092c4', () => {
    expect(WATER_COLOURS[0].water).toBe(DEFAULT_WATER);
  });
  it('offers most of the 12 portfolio accents', () => {
    expect(WATER_COLOURS.length).toBeGreaterThanOrEqual(8);
    expect(WATER_COLOURS.length).toBeLessThanOrEqual(12);
  });
  for (const w of WATER_COLOURS) {
    it(`${w.name} ${w.water} meets the band`, () => {
      const s = scheme(w.hue);
      const c = parseHex(w.water);
      expect(contrast(c, s.paper)).toBeGreaterThanOrEqual(3.1);
      expect(contrast(s.ink, c)).toBeGreaterThanOrEqual(4.5);
      expect(contrast(parseHex(w.text), s.paper)).toBeGreaterThanOrEqual(4.5);
      expect(contrast(s.inkSoft, s.paper)).toBeGreaterThanOrEqual(4.5);
      // night stage
      expect(contrast(s.nInk, s.nPaper)).toBeGreaterThanOrEqual(4.5);
      expect(contrast(c, s.nPaper)).toBeGreaterThanOrEqual(3);
    });
  }
});
