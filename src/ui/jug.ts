// The jug (plan v2 e.8 Nr. 5): best buy, unchanged pressBestBuy. While it saves for an upgrade and the
// coins do not reach, a press buys nothing: the jug wobbles and the chronicle line says how long.
// Full jug = shine and the word "Buy"; it buys only when pressed, never by itself.
// Hold 500 ms opens the jug sheet with "Don't save for this" (Session.dismissSaving).
import { price as fmtCoins, t } from '../i18n';
import type { Game } from '../core/state';
import { h, text, toggle, labelInName } from './dom';
import { jug as jugSvg } from './ornament';
import { jugState, type JugState } from './offers';
import { holdable, shortWait } from './strip';

export function jugName(s: JugState, short: boolean): string {
  if (!s.id) return t('ui.nothing');
  if (s.rest) return t('ui.greatRest');
  return t(s.upgrade ? `upgrade.${s.id}.${short ? 'short' : 'name'}` : `build.${s.id}.${short ? 'short' : 'name'}`);
}

export interface JugCtx {
  game(): Game;
  press(el: HTMLElement): void;
  hold(): void;
}

export function createJug(ctx: JugCtx, cls: string) {
  const j = jugSvg();
  const l1 = h('span', { class: 'jl1', 'aria-hidden': 'true' });
  const l2 = h('span', { class: 'jl2', 'aria-hidden': 'true' });
  const l3 = h('span', { class: 'jl3', 'aria-hidden': 'true' });
  const el = h('button', { type: 'button', class: `jugbtn ${cls}` }, j.el, h('span', { class: 'jtext' }, l1, ' ', l2, ' ', l3));
  holdable(el, () => ctx.hold(), () => ctx.press(el));

  return {
    el,
    update() {
      const s = jugState(ctx.game());
      const full = s.kind === 'ready';
      j.level(s.kind === 'none' ? 0 : s.kind === 'saving' || s.kind === 'buy' ? s.fill : 1);
      toggle(el, 'full', full);
      toggle(el, 'saving', s.kind === 'saving');
      const name = jugName(s, false);
      // in the strip the name has two short lines: "Foreman" / "Source", never cut (review 06 H4)
      const shown = cls === 'instrip' ? name.replace(' · ', '\u00a0· ') : name;
      if (s.kind === 'saving') {
        text(l1, t('goal.now.saving1'));
        text(l2, shown);
        text(l3, `${shortWait(s.wait)}`);
        labelInName(el, t('aria.jugSaving', { name, s: Number.isFinite(s.wait) ? s.wait : 0 }));
      } else if (full) {
        text(l1, t('ui.buy'));
        text(l2, shown);
        text(l3, fmtCoins(s.cost));
        labelInName(el, t('aria.jugReady', { name, cost: fmtCoins(s.cost) }));
      } else {
        text(l1, t('ui.best'));
        text(l2, shown);
        text(l3, s.id ? fmtCoins(s.cost) : '');
        labelInName(el, s.id ? t('aria.jug', { name, cost: fmtCoins(s.cost) }) : t('ui.nothing'));
      }
    },
    wobble() {
      el.classList.remove('wobble');
      void el.offsetWidth;
      el.classList.add('wobble');
    },
  };
}

export type Jug = ReturnType<typeof createJug>;
