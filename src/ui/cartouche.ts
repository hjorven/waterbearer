// Title cartouche (plan v2 c.1, d.4): line 1 the town goal with five chapter marks I to V, line 2 the
// families. Under it the chapter line with a scale of ten fields (two parts where the plan says so).
import type { Goals } from '../core/phases';
import { ratchet } from '../core/phases';
import { t } from '../i18n';
import { h, text, attr, toggle } from './dom';
import { chapterMarks, scale, scrollEnd } from './ornament';

export const ROMAN = ['', 'I', 'II', 'III', 'IV', 'V'];

export function townGoalText(key: string): string {
  return key === 'goal.town' ? t('goal.town') : t(`goal.townLand.${key.split('.').pop()}`);
}

export function createCartouche() {
  const goal = h('span', { class: 'cart-goal' });
  const marks = chapterMarks();
  const l1 = h('div', { class: 'cart-l1' }, goal, marks.el);
  const l2 = h('div', { class: 'cart-l2' });
  const mid = h('div', { class: 'cart-mid' }, l1, l2);
  const el = h('header', { class: 'cartouche', role: 'group' }, scrollEnd(), mid, scrollEnd(true));

  const no = h('span', { class: 'chap-no' });
  const ctext = h('span', { class: 'chap-goal' });
  const sc = scale(10, 76);
  const fold = h('span', { class: 'chap-fold', 'aria-hidden': 'true' });
  const chapter = h('div', { class: 'chapter' }, h('span', { class: 'chap-t' }, no, ctext), sc.el, fold);
  let mem: { key: string; p: number } | null = null;
  let foldTimer = 0;

  return {
    el,
    chapter,
    update(g: Goals) {
      const gt = townGoalText(g.town.key);
      text(goal, gt);
      marks.set((g.town.progress ?? 0) * 5);
      const n = Number(g.town.vars?.n ?? 0);
      const fam = g.town.vars?.stayed ? t('goal.townStayed', { n }) : t('goal.families', { n });
      text(l2, fam);
      attr(el, 'aria-label', `${gt}. ${fam}. ${ROMAN[g.chapter.chapter]} / V`);
      const ch = g.chapter;
      mem = ratchet(mem, ch);
      text(no, `${ROMAN[ch.chapter]} · `);
      const vars: Record<string, string | number> = { ...(ch.vars ?? {}) };
      text(ctext, t(ch.key === 'goal.found' ? 'goal.chFound' : ch.key, vars));
      sc.set(mem.p);
      attr(chapter, 'aria-label', t('aria.chapterLine', { r: ROMAN[ch.chapter], goal: ctext.textContent ?? '', p: Math.round(mem.p * 100) }));
    },
    /** Compact and landscape: a chronicle line replaces the chapter line for 4 s (plan v2 e.2). */
    fold(s: string | null, ms = 4000) {
      window.clearTimeout(foldTimer);
      if (s === null) { toggle(chapter, 'folded', false); return; }
      text(fold, s);
      toggle(chapter, 'folded', true);
      foldTimer = window.setTimeout(() => toggle(chapter, 'folded', false), ms);
    },
  };
}

export type Cartouche = ReturnType<typeof createCartouche>;
