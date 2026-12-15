// Top bar (4.5.1): coins with a rolling counter, income, cistern, goal line (4.5.2), sound and menu.
import type { TypeId, UpgradeId } from '../core/config';
import { income, nextCost, upgradeCost } from '../core/economy';
import { goalOf, type Goal } from '../core/phases';
import type { City } from '../core/state';
import { coins as fmtCoins, num, rate, t } from '../i18n';
import { attr, clear, h, setVar, text, toggle } from './dom';
import { icon } from './icons';

export interface TopbarHooks {
  onGoal(goal: Goal): void;
  onSound(): void;
  onMenu(): void;
  onFound(): void;
}

class Odometer {
  el = h('span', { class: 'val odo', 'aria-hidden': 'true' });
  private shape = '';
  private digits: HTMLElement[] = [];

  /** `perSec`: how fast the value grows; digits that would change more than twice a second snap. */
  set(s: string, perSec = 0) {
    const shape = s.replace(/\d/g, '0');
    if (shape !== this.shape) {
      this.shape = shape;
      clear(this.el);
      this.digits = [];
      for (const ch of s) {
        if (/\d/.test(ch)) {
          const strip = h('span');
          for (let i = 0; i < 10; i++) strip.append(h('span', { text: String(i) }));
          const d = h('span', { class: 'dg' }, strip);
          this.digits.push(strip);
          this.el.append(d);
        } else this.el.append(h('span', { class: 'sp', text: ch }));
      }
    }
    let i = 0;
    const dot = s.search(/[.,]\d$/);
    const digitsAfter = dot >= 0 ? s.length - dot - 1 : 0;
    const total = s.replace(/\D/g, '').length;
    for (const ch of s) {
      if (/\d/.test(ch)) {
        const place = Math.pow(10, total - i - 1 - digitsAfter);
        const strip = this.digits[i++];
        toggle(strip.parentElement!, 'fast', perSec / place > 2);
        if (strip.dataset.d !== ch) {
          strip.dataset.d = ch;
          setVar(strip, '--d', ch);
        }
      }
    }
  }
}

export function goalText(g: Goal): string {
  if (g.key === 'goal.missing' && g.vars) {
    const list = String(g.vars.list).split('|').filter(Boolean).map((k) => t(k)).join(', ');
    const more = Number(g.vars.more);
    return more > 0 ? t('goal.missingMore', { list, more }) : t('goal.missing', { list });
  }
  return t(g.key, g.vars);
}

export function goalProgress(c: City, g: Goal): number {
  if (g.progress !== undefined) return g.progress;
  const tg = g.target;
  if (!tg) return 0;
  if (tg.kind === 'found') return 1;
  if (tg.kind === 'type' && tg.id) return Math.min(1, c.coins / Math.max(1e-9, nextCost(c, tg.id as TypeId)));
  if (tg.kind === 'upgrade' && tg.id) return Math.min(1, c.coins / Math.max(1e-9, upgradeCost(c, tg.id as UpgradeId)));
  return 0;
}

export function createTopbar(hooks: TopbarHooks) {
  const odo = new Odometer();
  const coinsSr = h('span', { class: 'sr' });
  const rateEl = h('span', { class: 'rate' });
  const cis = h('span', { class: 'cis', hidden: true });
  const coinsBox = h('div', { class: 'coins' }, icon('coin'), odo.el, coinsSr, rateEl, cis);
  const gtxt = h('span', { class: 'txt' });
  const segs = h('span', { class: 'segs', 'aria-hidden': 'true' });
  const gbar = h('span', { class: 'gbar', 'aria-hidden': 'true' }, h('i'));
  const goalBtn = h('button', { class: 'goal', type: 'button' },
    h('span', { class: 'lbl', text: t('goal.label') }),
    h('span', { class: 'row' }, gtxt), segs, gbar);
  const foundBtn = h('button', { class: 'btn primary fbtn', type: 'button', hidden: true, text: t('ui.found') });
  const soundBtn = h('button', { class: 'ib sound', type: 'button' });
  const menuBtn = h('button', { class: 'ib menubtn', type: 'button' }, icon('menu'));
  const dot = h('span', { class: 'dot', hidden: true });
  menuBtn.append(dot);
  const brand = h('div', { class: 'brand' }, t('game.titleA'), h('i', { text: t('game.titleB') }));
  const el = h('header', { class: 'top' }, brand, coinsBox, goalBtn, foundBtn,
    h('div', { class: 'icons' }, soundBtn, menuBtn));

  let goal: Goal = { key: '' };
  let segN = -1;
  let soundState = '';
  goalBtn.addEventListener('click', () => hooks.onGoal(goal));
  foundBtn.addEventListener('click', () => hooks.onFound());
  soundBtn.addEventListener('click', () => hooks.onSound());
  menuBtn.addEventListener('click', () => hooks.onMenu());

  return {
    el,
    goalBtn,
    /** Every frame: interpolated coins. */
    frame(shown: number, incomePerSec: number) {
      const s = fmtCoins(shown);
      odo.set(s, incomePerSec);
      text(coinsSr, t('aria.coins', { n: s, r: rate(incomePerSec) }));
      text(rateEl, t('ui.perSecond', { n: rate(incomePerSec) }));
    },
    /** After ticks and purchases. */
    update(c: City, foundOpen: boolean): Goal {
      const g = goalOf(c);
      goal = g;
      text(gtxt, goalText(g));
      // counted goals (ten carriers) get one segment per piece, like the channel sections
      const nSeg = g.segments ?? (g.key === 'goal.tenCarriers' ? 10 : 0);
      if (nSeg) {
        if (segN !== nSeg) {
          segN = nSeg;
          clear(segs);
          for (let i = 0; i < nSeg; i++) segs.append(h('span'));
        }
        const on = Math.round((g.progress ?? 0) * nSeg);
        [...segs.children].forEach((s, i) => toggle(s, 'on', i < on));
      }
      segs.hidden = !nSeg;
      gbar.hidden = !!nSeg;
      setVar(gbar, '--p', goalProgress(c, g).toFixed(3));
      foundBtn.hidden = !(c.complete && !foundOpen);
      // small leftovers (a reload, a language switch) are not worth a label: from one minute of income on (N2)
      cis.hidden = c.cistern < Math.max(0.5, income(c) * 60);
      if (!cis.hidden) {
        text(cis, t('ui.cistern', { n: num(c.cistern) }));
        attr(cis, 'title', t('ui.cisternLabel', { n: num(c.cistern) }));
      }
      return g;
    },
    sound(on: boolean) {
      const st = on ? 'on' : 'off';
      if (st === soundState) return;
      soundState = st;
      clear(soundBtn);
      soundBtn.append(icon(on ? 'sound' : 'mute'));
      attr(soundBtn, 'aria-label', t('ui.sound'));
      attr(soundBtn, 'aria-pressed', on ? 'true' : 'false');
      attr(soundBtn, 'title', on ? t('ui.soundOn') : t('ui.soundOff'));
    },
    menuDot(on: boolean) {
      dot.hidden = !on;
      attr(menuBtn, 'aria-label', on ? t('ui.menuBackup') : t('ui.menu'));
    },
  };
}

export type Topbar = ReturnType<typeof createTopbar>;
