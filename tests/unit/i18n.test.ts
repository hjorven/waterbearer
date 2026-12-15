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

describe('language detection', () => {
  it('follows ?lang, saved choice and navigator.languages', () => {
    expect(detectLang(null, '?lang=de', ['en-US'])).toBe('de');
    expect(detectLang('en', '', ['de-DE'])).toBe('en');
    expect(detectLang(null, '', ['de-AT', 'en'])).toBe('de');
    expect(detectLang(null, '', ['fr', 'de'])).toBe('en');
  });
});
