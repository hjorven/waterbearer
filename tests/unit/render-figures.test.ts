import { describe, expect, it } from 'vitest';
import { figureAtList } from '../../src/render/cast';

describe('figures (plan v2 a.3, R2-2)', () => {
  const list = [
    { id: 'master' as const, x: 100, y: 200, height: 12 },
    { id: 'oldWoman' as const, x: 160, y: 198, height: 12 },
    { id: 'child' as const, x: 300, y: 205, height: 8 },
  ];
  it('figureAt at the reported head anchor hits that figure', () => {
    for (const f of list) expect(figureAtList(list, f.x, f.y)).toBe(f.id);
  });
  it('the hit area is at least 44 px even for tiny figures', () => {
    expect(figureAtList(list, 300 + 21, 205 + 4 + 21)).toBe('child');
    expect(figureAtList(list, 300 + 30, 205)).toBe(null);
  });
});
