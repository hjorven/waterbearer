import { describe, expect, it } from 'vitest';
import { formatCoins, formatDuration, formatFull, formatIn, formatRate, formatShort } from '../../src/i18n/format';

const W = { s: 's', min: 'min', h: 'h', overDay: 'over a day', inX: 'in {t}' };
const WD = { s: 's', min: 'min', h: 'h', overDay: 'über 1 Tag', inX: 'in {t}' };

describe('short numbers', () => {
  const cases: [number, string, string][] = [
    [0, '0', '0'],
    [5, '5', '5'],
    [12.5, '12.5', '12,5'],
    [482, '482', '482'],
    [999, '999', '999'],
    [999.4, '999', '999'],
    [999.6, '1.00K', '1,00 Tsd.'],
    [1000, '1.00K', '1,00 Tsd.'],
    [3150, '3.15K', '3,15 Tsd.'],
    [9800, '9.80K', '9,80 Tsd.'],
    [14100, '14.1K', '14,1 Tsd.'],
    [48230, '48.2K', '48,2 Tsd.'],
    [482000, '482K', '482 Tsd.'],
    [999999, '1.00M', '1,00 Mio.'],
    [1e6, '1.00M', '1,00 Mio.'],
    [1.24e6, '1.24M', '1,24 Mio.'],
    [999.4e6, '999M', '999 Mio.'],
    [3.5e9, '3.50B', '3,50 Mrd.'],
    [2.1e12, '2.10T', '2,10 Bio.'],
    [999e12, '999T', '999 Bio.'],
  ];
  for (const [n, en, de] of cases) {
    it(`${n}`, () => {
      expect(formatShort(n, 'en')).toBe(en);
      expect(formatShort(n, 'de')).toBe(de);
    });
  }
  it('beyond trillions uses an exponent', () => {
    expect(formatShort(1.5e15, 'en')).toBe('1.50e15');
  });
});

describe('full numbers and coins', () => {
  it('groups digits', () => {
    expect(formatFull(48230, 'en')).toBe('48,230');
    expect(formatFull(48230, 'de')).toBe('48.230');
    expect(formatFull(999999, 'en')).toBe('999,999');
    expect(formatFull(1234567, 'de')).toBe('1.234.567');
  });
  it('coin counter shows all digits up to 999,999', () => {
    expect(formatCoins(6420.7, 'en')).toBe('6,420');
    expect(formatCoins(999999.9, 'en')).toBe('999,999');
    expect(formatCoins(1.24e6, 'en')).toBe('1.24M');
    expect(formatCoins(1.24e6, 'de')).toBe('1,24 Mio.');
    expect(formatCoins(0.55, 'en')).toBe('0.5');
    expect(formatCoins(12.34, 'de')).toBe('12,3');
  });
});

describe('rates', () => {
  it('one decimal under 100', () => {
    expect(formatRate(0.4, 'en')).toBe('0.4');
    expect(formatRate(12.5, 'de')).toBe('12,5');
    expect(formatRate(99.94, 'en')).toBe('99.9');
    expect(formatRate(0.06, 'en')).toBe('0.06');
    expect(formatRate(348, 'en')).toBe('348');
    expect(formatRate(1140, 'en')).toBe('1.14K');
    expect(formatRate(1140, 'de')).toBe('1,14 Tsd.');
  });
});

describe('times', () => {
  it('formats durations at the thresholds', () => {
    expect(formatIn(40, W)).toBe('in 40 s');
    expect(formatIn(59, W)).toBe('in 59 s');
    expect(formatIn(60, W)).toBe('in 1 min');
    expect(formatIn(170, W)).toBe('in 3 min');
    expect(formatIn(3540, W)).toBe('in 59 min');
    expect(formatIn(3599, W)).toBe('in 1 h');
    expect(formatIn(4800, W)).toBe('in 1 h 20 min');
    expect(formatIn(86399, W)).toBe('in 24 h');
    expect(formatIn(86400, W)).toBe('over a day');
    expect(formatIn(Infinity, WD)).toBe('über 1 Tag');
    expect(formatDuration(11520, W)).toBe('3 h 12 min');
  });
});
