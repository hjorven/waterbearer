// Water meter (plan v2 d.4): counter wheels in cells, leading zeros soft, the last wheel in water.
// Sits on the lower plate edge on the left. Income per second appears with the first carrier.
import { coins as fmtCoins, rate, t } from '../i18n';
import { attr, h, text, toggle } from './dom';
import { coin } from './ornament';

export function createMeter() {
  const drum = h('div', { class: 'drum', 'aria-hidden': 'true' });
  const short = h('span', { class: 'short', 'aria-hidden': 'true' });
  const r = h('span', { class: 'rate', 'aria-hidden': 'true' });
  const sr = h('span', { class: 'sr' });
  const el = h('div', { class: 'meter', hidden: true }, sr, coin(), drum, short, r);
  const cells: HTMLElement[] = [];
  let last = '';
  let lastSr = 0;

  function digits(n: number) {
    // whole coins on the wheels up to 9,999,999; beyond that the short form next to the wheels
    const big = n >= 1e7;
    const s = big ? '' : String(Math.floor(Math.max(0, n))).padStart(6, '0');
    toggle(el, 'big', big);
    if (big) text(short, fmtCoins(n));
    if (s === last) return;
    last = s;
    while (cells.length < s.length) { const c = h('span'); cells.unshift(c); drum.prepend(c); }
    while (cells.length > s.length) cells.shift()!.remove();
    const lead = s.length - String(Math.floor(Math.max(0, n))).length;
    for (let i = 0; i < s.length; i++) {
      const c = cells[i];
      text(c, s[i]);
      const cls = `${i < lead ? 'lead' : ''}${i === s.length - 1 ? ' run' : ''}`.trim();
      if (c.className !== cls) c.className = cls;
    }
  }

  return {
    el,
    frame(value: number, inc: number, showRate: boolean) {
      digits(value);
      toggle(r, 'off', !showRate || inc <= 0);
      if (showRate && inc > 0) text(r, t('ui.perSecond', { n: rate(inc) }));
      const now = performance.now();
      if (now - lastSr > 2000) {
        lastSr = now;
        text(sr, showRate && inc > 0 ? t('aria.meterRate', { n: fmtCoins(value), r: rate(inc) }) : t('aria.meter', { n: fmtCoins(value) }));
      }
    },
    show(on: boolean) { if (el.hidden === on) { el.hidden = !on; attr(el, 'data-in', on ? '1' : null); } },
  };
}

export type Meter = ReturnType<typeof createMeter>;
