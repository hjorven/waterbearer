// Three gauges S, C, T (4.5.3): water fill, dashed line for delivered D, bottleneck with thicker frame,
// dam sign and the word after the L/s value. The largest value fills 85 %.
import { LANES, type Lane } from '../core/config';
import type { Flow } from '../core/economy';
import { rate, t } from '../i18n';
import { attr, h, setVar, text, toggle } from './dom';
import { icon } from './icons';

export function createGauges() {
  const el = h('div', { class: 'gauges' });
  const parts = {} as Record<Lane, { g: HTMLElement; fill: HTMLElement; dl: HTMLElement; num: HTMLElement; dam: SVGElement; word: HTMLElement; val: HTMLElement }>;
  for (const l of LANES) {
    const dam = icon('dam');
    const fill = h('span', { class: 'fill' });
    const dl = h('span', { class: 'dline' });
    const val = h('span');
    const unit = h('span', { class: 'u', text: `\u00a0${t('ui.ls', { n: '' }).trim()}` });
    const word = h('span', { class: 'nw' });
    const num = h('div', { class: 'num' }, h('span', {}, val, unit), word);
    const g = h('div', { class: 'g', role: 'img' },
      h('div', { class: 'name' }, h('span', { class: 'nm', text: t(`lane.${l}.name`) }), dam, h('span', { class: 'k', text: t(`lane.${l}.letter`) })),
      h('div', { class: 'bar' }, fill, dl),
      num);
    el.append(g);
    parts[l] = { g, fill, dl, num, dam, word, val };
  }
  // one-time hint when the bottleneck first moves (onboarding at the gauges)
  const hint = h('div', { class: 'nhint', hidden: true, role: 'status' });
  el.append(hint);
  let hintTimer = 0;
  hint.addEventListener('click', () => { hint.hidden = true; });
  return {
    el,
    hint(msg: string) {
      text(hint, msg);
      hint.hidden = false;
      window.clearTimeout(hintTimer);
      hintTimer = window.setTimeout(() => { hint.hidden = true; }, 9000);
    },
    update(f: Flow) {
      const max = Math.max(f.S, f.C, f.T, 1e-9);
      const sc = 0.85 / max;
      LANES.forEach((l, i) => {
        const p = parts[l];
        const neck = f.bottleneck === l;
        toggle(p.g, 'neck', neck);
        toggle(el, `n${i}`, neck);
        (p.dam as unknown as HTMLElement).style.setProperty('display', neck ? 'inline' : 'none');
        setVar(p.g, '--f', (f[l] * sc).toFixed(4));
        setVar(p.g, '--d', (f.D * sc).toFixed(4));
        text(p.val, rate(f[l]));
        text(p.word, neck ? `\u00a0· ${t('ui.bottleneck')}` : '');
        attr(p.g, 'aria-label', t(neck ? 'aria.gaugeNeck' : 'aria.gauge', { lane: t(`lane.${l}.name`), n: rate(f[l]) }));
      });
    },
  };
}
