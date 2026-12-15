import { describe, expect, it } from 'vitest';
import { hslToRgb, stageColors } from '../../src/render/palette';

describe('renderer palette (plan v2 d.2, R1-1)', () => {
  it('fixed paper and ink are used exactly; night swaps the roles', () => {
    const c = stageColors({ water: '#0092c4', hue: 196, paper: '#F6F1E6', ink: '#1E1A15' });
    expect(c.paper).toEqual([0xf6, 0xf1, 0xe6]);
    expect(c.ink).toEqual([0x1e, 0x1a, 0x15]);
    expect(c.nPaper).toEqual([0x1e, 0x1a, 0x15]);
    expect(c.nInk).toEqual([0xf6, 0xf1, 0xe6]);
    expect(c.water).toEqual([0x00, 0x92, 0xc4]);
  });

  it('without the fields the colours follow the hue as in version 1', () => {
    const c = stageColors({ water: '#0092c4', hue: 196 });
    // v1 rule: paper hsl(h 45% 94%), ink hsl(h 48% 11%), night paper hsl(h 55% 12%), night ink hsl(h 62% 89%)
    expect(c.paper).toEqual(hslToRgb(196, 45, 94));
    expect(c.ink).toEqual(hslToRgb(196, 48, 11));
    expect(c.nPaper).toEqual(hslToRgb(196, 55, 12));
    expect(c.nInk).toEqual(hslToRgb(196, 62, 89));
    expect(c.paper).toEqual([233, 243, 247]);
  });

  it('the key changes with the fixed colours (caches are rebuilt)', () => {
    expect(stageColors({ water: '#0092c4', hue: 196 }).key).not.toBe(stageColors({ water: '#0092c4', hue: 196, paper: '#F6F1E6', ink: '#1E1A15' }).key);
  });
});
