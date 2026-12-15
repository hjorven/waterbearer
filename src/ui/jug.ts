// Buy bar: 1/10/Max switch, the jug button "Best buy" / "Saving for" and the separate × (4.5.6).
import { UPGRADE, TYPE } from '../core/config';
import { bestBuy } from '../core/buy';
import { has, income, upgradeCost } from '../core/economy';
import type { Qty, Session } from '../game/session';
import { duration, inTime, rate, t } from '../i18n';
import { attr, h, setVar, text, toggle } from './dom';
import { icon } from './icons';

export interface JugHooks {
  pressed(result: 'bought' | 'saving' | 'none'): void;
  foremanOn(lane: 'S' | 'C' | 'T'): boolean;
}

export function createJug(session: Session, hooks: JugHooks) {
  let qty: Qty = 1;
  const qbtn = ([1, 10, 'max'] as Qty[]).map((q) => {
    const b = h('button', { type: 'button', 'aria-pressed': q === 1 ? 'true' : 'false', text: q === 'max' ? t('ui.qtyMax') : String(q) });
    b.addEventListener('click', () => {
      qty = q;
      qbtn.forEach((x, i) => attr(x, 'aria-pressed', String([1, 10, 'max'][i] === q)));
      session.rev++;
    });
    return b;
  });
  const qtyEl = h('div', { class: 'qty', role: 'group', 'aria-label': t('ui.qty') }, ...qbtn);
  const wv = h('span', { class: 'wv', 'aria-hidden': 'true' });
  const l1 = h('span', { class: 'l1' });
  const l2 = h('span', { class: 'l2' });
  const l3 = h('span', { class: 'l3' });
  const best = h('button', { class: 'best', type: 'button' }, wv, l1, l2, l3, h('kbd', { text: 'B', 'aria-hidden': 'true' }));
  const x = h('button', { class: 'xsave', type: 'button', hidden: true }, icon('close'));
  const hint = h('div', { class: 'shint', hidden: true, role: 'status' });
  const el = h('div', { class: 'buy' }, hint, qtyEl, best, x);
  let hintTimer = 0;

  function press() {
    const r = session.pressJug();
    if (r === 'saving') {
      best.classList.remove('wobble');
      void best.offsetWidth;
      best.classList.add('wobble');
      const b = bestBuy(session.city);
      const left = b ? (b.cost - session.city.coins) / Math.max(income(session.city), 1e-9) : 0;
      text(hint, t('ui.savingHint', { t: duration(left) }));
      hint.hidden = false;
      window.clearTimeout(hintTimer);
      hintTimer = window.setTimeout(() => (hint.hidden = true), 3000);
    }
    hooks.pressed(r);
  }
  best.addEventListener('click', press);
  x.addEventListener('click', () => {
    session.dismissSaving();
    hint.hidden = true;
  });

  return {
    el,
    qty: () => qty,
    press,
    update() {
      const c = session.city;
      const b = bestBuy(c);
      const inc = Math.max(income(c), 1e-9);
      best.disabled = !b;
      x.hidden = !b || b.kind !== 'upgrade';
      if (!b) {
        text(l1, t('ui.bestBuy'));
        text(l2, t('ui.nothing'));
        text(l3, '');
        setVar(best, '--fill', 0);
        attr(best, 'aria-label', `${t('ui.bestBuy')}: ${t('ui.nothing')}`);
        return;
      }
      if (b.kind === 'upgrade') {
        const name = t(`upgrade.${b.id}.short`);
        const cost = upgradeCost(c, UPGRADE[b.id]);
        text(l1, t('ui.savingFor'));
        text(l2, name);
        const when = b.ready ? t('ui.buyNow') : inTime((cost - c.coins) / inc);
        text(l3, when);
        setVar(best, '--fill', Math.min(1, c.coins / cost).toFixed(3));
        toggle(best, 'ready', b.ready);
        attr(best, 'aria-label', `${t('ui.savingFor')}: ${t(`upgrade.${b.id}.name`)}, ${when}`);
        attr(x, 'aria-label', t('ui.stopSaving', { name: t(`upgrade.${b.id}.name`) }));
        return;
      }
      const name = t(`build.${b.id}.short`);
      const lane = TYPE[b.id].lane;
      const fore = hooks.foremanOn(lane) && has(c, lane === 'S' ? 'foremanS' : lane === 'C' ? 'foremanC' : 'foremanT');
      const when = b.ready ? '' : fore ? t('ui.foremanBuys') : inTime((b.cost - c.coins) / inc);
      text(l1, t('ui.bestBuy'));
      text(l2, name);
      text(l3, `+${rate(b.gain)}/s${when ? ' · ' + when : ''}`);
      setVar(best, '--fill', 0);
      toggle(best, 'ready', b.ready);
      attr(best, 'aria-label', `${t('ui.bestBuy')}: ${t(`build.${b.id}.name`)}, +${rate(b.gain)}/s${when ? ', ' + when : ''}`);
    },
  };
}

export type Jug = ReturnType<typeof createJug>;
