import { describe, expect, it } from 'vitest';
import { isRoutine, trimChronicle, type Entry } from '../../src/ui/chronicle';

const e = (key: string, day = 1): Entry => ({ day, town: 1, key });

describe('chronicle cap (N3)', () => {
  it('drops day and night lines before milestones', () => {
    const list: Entry[] = [e('chronicle.firstBucket'), e('chronicle.firstWater')];
    for (let d = 2; d < 700; d++) { list.push(e(`chronicle.day.${(d % 4) + 1}`, d)); trimChronicle(list); }
    list.push(e('chronicle.complete', 700));
    trimChronicle(list);
    expect(list[0].key).toBe('chronicle.firstBucket');
    expect(list[1].key).toBe('chronicle.firstWater');
    expect(list.filter(isRoutine).length).toBeLessThanOrEqual(120);
    expect(list[list.length - 1].key).toBe('chronicle.complete');
  });
  it('keeps at most 400 lines even with only milestones', () => {
    const list: Entry[] = [];
    for (let i = 0; i < 450; i++) list.push(e(`chronicle.upgrade.u${i}`));
    trimChronicle(list);
    expect(list.length).toBe(400);
    expect(list[0].key).toBe('chronicle.upgrade.u50');
  });
  it('knows routine lines', () => {
    expect(isRoutine(e('chronicle.night.2'))).toBe(true);
    expect(isRoutine(e('chronicle.leakFixed'))).toBe(true);
    expect(isRoutine(e('chronicle.firstWater'))).toBe(false);
    expect(isRoutine(e('chronicle.milestone.25'))).toBe(false);
  });
});
