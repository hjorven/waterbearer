// Plan v2 g.7: the "UI 2" step on load. Idempotent, SAVE_VERSION unchanged.
import { describe, expect, it } from 'vitest';
import { newGame, SAVE_VERSION } from '../../src/core/state';
import { phaseOf } from '../../src/core/phases';
import { serialize, parse } from '../../src/save/storage';
import { mapWater, upgradeUi2, UI2 } from '../../src/save/migrate';
import { WATER_COLOURS } from '../../src/ui/colors';
import { runBot } from '../parity/bot';

function phase3() {
  const g = newGame(7);
  g.city = runBot({ maxT: 40 * 60 }).city;
  return g;
}

describe('UI 2 migration (plan v2 g.7)', () => {
  it('keeps the save version', () => {
    expect(SAVE_VERSION).toBe(2);
  });
  it('phase 3 save: opening, chapter cards I to III and ghosts count as seen', () => {
    const g = phase3();
    expect(phaseOf(g.city)).toBe(3);
    expect(upgradeUi2(g)).toBe(true);
    const s = g.meta.momentsSeen;
    for (const b of ['open1', 'open2', 'oldWoman', 'child', 'ch2@1', 'ch3@1', 'firstWater', 'miller', 'plan', 'mason']) expect(s, b).toContain(`beat:${b}`);
    expect(s).not.toContain('beat:ch4@1');
    expect(s).toContain(UI2);
    for (const k of ['crank', 'house', 'buy', 'thirst']) expect(g.meta.hints[`ghost.${k}`]).toBe(3);
  });
  it('fresh save: nothing seen, ghosts stay', () => {
    const g = newGame(1);
    upgradeUi2(g);
    expect(g.meta.momentsSeen).toEqual([UI2]);
    expect(g.meta.hints['ghost.crank']).toBeUndefined();
    expect(g.settings.water).toBe(0);
  });
  it('a second call changes nothing', () => {
    const g = phase3();
    g.settings.water = 4;
    upgradeUi2(g);
    const once = JSON.stringify(g);
    expect(upgradeUi2(g)).toBe(false);
    expect(JSON.stringify(g)).toBe(once);
  });
  it('water colour: magenta stays magenta, cobalt becomes turquoise', () => {
    expect(WATER_COLOURS[mapWater(4)].name).toBe('magenta');
    expect(WATER_COLOURS[mapWater(1)].name).toBe('turquoise');
    expect(WATER_COLOURS[mapWater(8)].name).toBe('gold');
    expect(mapWater(99)).toBe(0);
  });
  it('runs when a v1 save is loaded', () => {
    const g = phase3();
    g.settings.water = 5; // crimson in v1
    const r = parse(serialize(g));
    expect(r.ok).toBe(true);
    if (!r.ok) return;
    expect(r.game.meta.momentsSeen).toContain(UI2);
    expect(WATER_COLOURS[r.game.settings.water].name).toBe('crimson');
    expect(r.game.v).toBe(2);
  });
});
