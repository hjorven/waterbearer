import { describe, expect, it } from 'vitest';
import en from '../../src/i18n/en.json';
import de from '../../src/i18n/de.json';
import { flatten, detectLang } from '../../src/i18n/index';
import { TYPES, UPGRADES, TALENTS, LANDS } from '../../src/core/config';
import { ACHIEVEMENTS } from '../../src/core/achievements';

const E = flatten(en);
const D = flatten(de);
const ph = (s: string) => [...s.matchAll(/\{(\w+)\}/g)].map((m) => m[1]).sort().join(',');

describe('dictionaries', () => {
  it('have identical keys', () => {
    expect(Object.keys(D).sort()).toEqual(Object.keys(E).sort());
  });
  it('have no empty strings', () => {
    for (const [k, v] of [...Object.entries(E), ...Object.entries(D)]) expect(v.trim(), k).not.toBe('');
  });
  it('use the same placeholders in both languages', () => {
    for (const k of Object.keys(E)) expect(ph(D[k]), k).toBe(ph(E[k]));
  });
  it('contain no emojis', () => {
    const re = /\p{Extended_Pictographic}/u;
    for (const [k, v] of [...Object.entries(E), ...Object.entries(D)]) expect(re.test(v), k).toBe(false);
  });
  it('name every building, upgrade, talent, landscape and achievement', () => {
    for (const t of TYPES) { expect(E[`build.${t.id}.name`]).toBeTruthy(); expect(E[`build.${t.id}.short`]).toBeTruthy(); }
    for (const u of UPGRADES) { expect(E[`upgrade.${u.id}.name`]).toBeTruthy(); expect(E[`chronicle.upgrade.${u.id}`]).toBeTruthy(); }
    for (const t of TALENTS) expect(E[`talent.${t.id}.name`]).toBeTruthy();
    for (const l of LANDS) { expect(E[`land.${l}.name`]).toBeTruthy(); expect(E[`chronicle.found.${l}`]).toBeTruthy(); }
    for (const a of ACHIEVEMENTS) { expect(E[`achievement.${a.id}.name`]).toBeTruthy(); expect(E[`achievement.${a.id}.desc`]).toBeTruthy(); }
    for (const t of TYPES) expect(E[`chronicle.first.${t.id}`]).toBeTruthy();
  });
  it('uses the terms of design 7.2', () => {
    expect(E['build.channel.name']).toBe('Arched channel');
    expect(D['build.channel.name']).toBe('Rinne auf Bögen');
    expect(E['upgrade.windlass.name']).toBe('Windlass');
    expect(D['upgrade.windlass.name']).toBe('Seilwinde mit Kurbel');
    expect(E['land.cliff.name']).toBe('Cliff Town');
    expect(E['ui.bestBuy']).toBe('Best buy');
    expect(D['ui.savingFor']).toBe('Spart auf');
  });
  it('chronicle has 80 to 120 lines per language, each under 70 characters', () => {
    for (const d of [E, D]) {
      const lines = Object.entries(d).filter(([k]) => k.startsWith('chronicle.'));
      expect(lines.length).toBeGreaterThanOrEqual(80);
      expect(lines.length).toBeLessThanOrEqual(120);
      for (const [k, v] of lines) {
        const filled = v.replace('{name}', 'Market quarter').replace('{n}', '120').replace('{time}', '3 h 12 min');
        expect(filled.length, k).toBeLessThan(70);
      }
    }
  });
});

describe('story texts (plan v2 a.2, g.4 Nr. 9)', () => {
  const words = (v: string) => v.replace(/\{\w+\}/g, 'X').split(/\s+/).filter((w) => /[\p{L}\d]/u.test(w)).length;
  const story = (d: Record<string, string>) => Object.entries(d).filter(([k]) => /^(story|chapter|banner)\./.test(k));
  it('every story, chapter and banner key exists in both languages', () => {
    for (const k of ['story.open1', 'story.open2', 'story.spring', 'story.firstWater', 'story.complete', 'story.ending.caption', 'banner.oldWoman', 'banner.child', 'banner.miller', 'banner.mason', 'banner.hillFamily', 'banner.townBuilder', 'banner.thirsty', 'banner.thanks', 'chapter.2.line', 'goal.town', 'goal.families', 'goal.ch1', 'ui.crankWell', 'ui.carryHouse']) {
      expect(E[k], k).toBeTruthy();
      expect(D[k], k).toBeTruthy();
    }
  });
  it('story and chapter lines have at most 12 words, banners at most 8', () => {
    for (const d of [E, D]) {
      for (const [k, v] of story(d)) {
        for (const line of v.split('\n')) expect(words(line), `${k}: ${line}`).toBeLessThanOrEqual(k.startsWith('banner.') ? 8 : 12);
      }
    }
  });
  it('no exclamation mark and no tap or click instruction in story texts', () => {
    for (const d of [E, D]) {
      for (const [k, v] of story(d)) {
        expect(v.includes('!'), k).toBe(false);
        expect(/\b(tap|tippe|tipp|klick|click)/i.test(v), k).toBe(false);
      }
    }
  });
  it('uses the wording of the plan', () => {
    expect(E['story.open2']).toBe('You stay. Carry water, and they will come home.');
    expect(D['story.open2']).toBe('Du bleibst. Trag Wasser, dann kommen sie heim.');
    expect(E['goal.town']).toBe('Bring the river back');
    expect(D['goal.town']).toBe('Bring den Fluss zurück');
    expect(E['chronicle.first.house']).toBe('A new house. A family moves in.');
  });
});

describe('language detection', () => {
  it('follows ?lang, saved choice and navigator.languages', () => {
    expect(detectLang(null, '?lang=de', ['en-US'])).toBe('de');
    expect(detectLang('en', '', ['de-DE'])).toBe('en');
    expect(detectLang(null, '', ['de-AT', 'en'])).toBe('de');
    expect(detectLang(null, '', ['fr', 'de'])).toBe('en');
  });
});
