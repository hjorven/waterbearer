// Event chips (4.5.7): top right of the stage, at most 3 stacked, a thin bar shows the time left.
// One tap handles the event directly.
import { EV } from '../core/config';
import { has } from '../core/economy';
import type { City } from '../core/state';
import type { HitTarget } from '../render/api';
import { t } from '../i18n';
import { attr, clear, h, setVar, srLabel } from './dom';
import { icon } from './icons';

interface ChipData { key: string; target: HitTarget; label: string; ico: string; p: number }

export function chipList(c: City, gameTime: number): ChipData[] {
  const out: ChipData[] = [];
  if (c.thirst) {
    out.push({ key: `t${c.thirst.id}`, target: { kind: 'thirst', id: c.thirst.id }, label: t('chip.thirst'), ico: 'jug', p: (c.thirst.until - gameTime) / EV.thirstVisible });
  }
  if (c.cloud) {
    out.push({ key: `c${c.cloud.id}`, target: { kind: 'cloud' }, label: t('chip.cloud'), ico: 'cloud', p: (c.cloud.until - gameTime) / EV.cloudVisible });
  }
  for (const i of c.inaug) {
    out.push({ key: `i${i.id}`, target: { kind: 'inaug', id: i.id }, label: `${t('chip.inaug')}: ${t(`build.${i.type}.short`)}`, ico: 'bucket', p: 1 - (gameTime - i.since) / EV.inaugurationAuto });
  }
  for (const l of c.leaks) {
    const p = has(c, 'repairCrew') ? 1 - (gameTime - l.t0) / EV.repairCrewDelay : 1;
    out.push({ key: `l${l.id}`, target: { kind: 'leak', id: l.id }, label: t('chip.leak'), ico: 'leak', p });
  }
  return out.slice(0, 3);
}

export function createChips(onTap: (target: HitTarget) => void, compact: () => boolean = () => false) {
  const el = h('div', { class: 'chips', role: 'group', 'aria-label': t('ui.events') });
  let key = '';
  let open = false;
  const bars = new Map<string, HTMLElement>();
  // phone: one chip and a small "+2" that opens the rest, so the stack never covers the town (M8)
  const more = h('button', { class: 'chip more', type: 'button' });
  more.addEventListener('click', () => { open = !open; key = ''; });
  return {
    el,
    frame(c: City, gameTime: number) {
      const all = chipList(c, gameTime);
      if (all.length <= 1) open = false;
      const fold = compact() && all.length > 1 && !open;
      const list = fold ? all.slice(0, 1) : all;
      const k = `${list.map((x) => x.key).join()}|${fold ? all.length : open && compact() ? 'o' : ''}`;
      if (k !== key) {
        key = k;
        clear(el);
        el.classList.toggle('fold', fold);
        bars.clear();
        for (const d of list) {
          const bar = h('span', { class: 'tbar', 'aria-hidden': 'true' });
          const b = h('button', { class: 'chip', type: 'button', 'data-chip': d.target.kind },
            icon(d.ico), h('span', { text: d.label }), icon('chevron'), bar);
          b.querySelectorAll('.ico')[1]?.classList.add('chev');
          attr(b, 'aria-label', d.label);
          b.addEventListener('click', () => onTap(d.target));
          el.append(b);
          bars.set(d.key, bar);
        }
        if (fold || (open && compact() && all.length > 1)) {
          clear(more);
          more.append(h('span', { text: fold ? `+${all.length - 1}` : '−' }));
          srLabel(more, fold ? t('ui.moreEvents', { n: all.length - 1 }) : t('ui.fewerEvents'));
          attr(more, 'aria-expanded', fold ? 'false' : 'true');
          el.append(more);
        }
      }
      for (const d of list) {
        const bar = bars.get(d.key);
        if (bar) setVar(bar, '--p', Math.max(0, Math.min(1, d.p)).toFixed(3));
      }
    },
  };
}
