// Title cartouche (plan v2 c.1, d.4): line 1 the town goal with five chapter marks I to V, line 2 the
// families. Under it the chapter line with a scale of ten fields (two parts where the plan says so).
import type { Goals } from '../core/phases';
import { ratchet } from '../core/phases';
import { count, t } from '../i18n';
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
  let famKey = '';
  /** Line 2 always whole (review 06 H7): full sentence, else the short one, else one size smaller. */
  function fitFamilies(full: string, short: string) {
    const k = `${full}|${el.clientWidth}`;
    if (k === famKey && l2.isConnected) return;
    famKey = k;
    toggle(l2, 'tight', false);
    toggle(l2, 'tighter', false);
    toggle(l2, 'snug', false);
    text(l2, full);
    if (!l2.isConnected || l2.clientWidth === 0) { famKey = ''; return; }
    if (l2.scrollWidth <= l2.clientWidth + 0.5) return;
    // review 2 N1: the full sentence a little smaller comes before the short form, so the same phone
    // does not say "3 families stayed" here and "3 families have stayed" there
    toggle(l2, 'snug', true);
    if (l2.scrollWidth <= l2.clientWidth + 0.5) return;
    toggle(l2, 'snug', false);
    text(l2, short);
    if (l2.scrollWidth <= l2.clientWidth + 0.5) return;
    toggle(l2, 'tight', true);
    if (l2.scrollWidth > l2.clientWidth + 0.5) toggle(l2, 'tighter', true);
  }
  let foldTimer = 0;

  return {
    el,
    chapter,
    /** chKey: the chapter line's key when it must agree with the next step (nextstep.chapterKey). */
    update(g: Goals, chKey: string = g.chapter.key) {
      const gt = townGoalText(g.town.key);
      text(goal, gt);
      // review 2 M5: line 1 always keeps its five chapter marks; a long goal first closes its spacing
      toggle(l1, 'tight', false);
      if (l1.isConnected && (l1.scrollWidth > l1.clientWidth + 0.5 || goal.scrollWidth > goal.clientWidth + 0.5)) toggle(l1, 'tight', true);
      marks.set((g.town.progress ?? 0) * 5);
      const n = count(Number(g.town.vars?.n ?? 0));
      const stayed = !!g.town.vars?.stayed;
      const fam = t(stayed ? 'goal.townStayed' : 'goal.families', { n });
      fitFamilies(fam, t(stayed ? 'goal.townStayedShort' : 'goal.familiesShort', { n }));
      attr(el, 'aria-label', `${gt}. ${fam}. ${ROMAN[g.chapter.chapter]} / V`);
      const ch = g.chapter;
      mem = ratchet(mem, ch);
      text(no, `${ROMAN[ch.chapter]} · `);
      const vars: Record<string, string | number> = { ...(ch.vars ?? {}) };
      text(ctext, t(chKey === 'goal.found' ? 'goal.chFound' : chKey, vars));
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
