// Upgrade chips above the lanes (4.5.5): at most 3 visible, the rest behind "All upgrades".
// The upgrade the jug is saving for carries a small jug sign.
import { UPGRADE, type UpgradeId } from '../core/config';
import { savingTarget, visibleUpgrades } from '../core/buy';
import { upgradeCost } from '../core/economy';
import type { Session } from '../game/session';
import { num, t } from '../i18n';
import { attr, clear, h, text, toggle } from './dom';
import { icon } from './icons';

export function createUpgrades(session: Session, onBuy: (ok: boolean, id: UpgradeId) => void) {
  const chips = h('div', { class: 'upchips' });
  const all = h('button', { class: 'allups', type: 'button', 'aria-expanded': 'false' });
  const list = h('div', { class: 'upall', hidden: true });
  const el = h('div', { class: 'ups', role: 'region', 'aria-label': t('ui.upgrades') }, chips, all, list);
  let open = false;
  let key = '';
  let forceAll = false;
  all.addEventListener('click', () => {
    open = !open;
    key = '';
    session.rev++;
  });

  function chip(id: UpgradeId, long: boolean): HTMLButtonElement {
    const b = h('button', { class: 'up', type: 'button', 'data-up': id },
      h('span', { class: 'un' }, h('span', { class: 'jm' }), h('span', { class: 'unm', text: t(`upgrade.${id}.name`) })),
      long ? h('span', { class: 'ud', text: t(`upgrade.${id}.desc`) }) : null,
      h('span', { class: 'uc' }));
    if (long) {
      const nm = b.querySelector('.un')!;
      const d = b.querySelector('.ud')!;
      const wrap = h('span', { class: 'ul' }, nm, d);
      b.prepend(wrap);
    }
    b.addEventListener('click', () => onBuy(session.buyUpgrade(id), id));
    return b;
  }

  return {
    el,
    /** On the phone the Upgrades tab always shows the full list. */
    setAll(on: boolean) {
      if (forceAll !== on) { forceAll = on; key = ''; }
    },
    update(): boolean {
      const c = session.city;
      const ups = visibleUpgrades(c).sort((a, b) => upgradeCost(c, a) - upgradeCost(c, b));
      el.hidden = ups.length === 0;
      const saving = savingTarget(c);
      const showAll = open || forceAll;
      // the next affordable ones first, then the cheapest
      const top = [...ups].sort((a, b) => Number(c.coins < upgradeCost(c, a)) - Number(c.coins < upgradeCost(c, b))).slice(0, 3)
        .sort((a, b) => upgradeCost(c, a) - upgradeCost(c, b));
      const k = `${ups.map((u) => u.id).join()}|${top.map((u) => u.id).join()}|${showAll}`;
      if (k !== key) {
        key = k;
        clear(chips);
        clear(list);
        if (!forceAll) for (const u of top) chips.append(chip(u.id, false));
        if (showAll) for (const u of ups) list.append(chip(u.id, true));
      }
      chips.hidden = forceAll;
      list.hidden = !showAll;
      all.hidden = forceAll || ups.length <= 3;
      text(all, open ? t('ui.fewerUpgrades') : `${t('ui.allUpgrades')} (${ups.length})`);
      attr(all, 'aria-expanded', String(open));
      for (const b of el.querySelectorAll<HTMLButtonElement>('.up')) {
        const id = b.dataset.up as UpgradeId;
        const cost = upgradeCost(c, UPGRADE[id]);
        const can = c.coins >= cost;
        toggle(b, 'can', can);
        toggle(b, 'saving', saving === id);
        const jm = b.querySelector('.jm')!;
        if ((saving === id) !== !!jm.firstChild) { clear(jm); if (saving === id) jm.append(icon('jug')); }
        text(b.querySelector('.uc')!, num(cost));
        attr(b, 'aria-label', t('aria.upgrade', { name: t(`upgrade.${id}.name`), cost: num(cost) }) + (saving === id ? `, ${t('ui.savingFor')}` : ''));
        attr(b, 'title', t(`upgrade.${id}.desc`));
      }
      return ups.length > 0;
    },
    chipFor(id: UpgradeId): HTMLElement | null {
      return el.querySelector(`[data-up="${id}"]`);
    },
  };
}

export type Upgrades = ReturnType<typeof createUpgrades>;
