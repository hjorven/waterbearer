// Full-screen blockers as a letter sheet (plan v2 g.8): second tab, newer save, first start of the
// home-screen app, damaged save.
import { t } from '../i18n';
import { h } from './dom';

export function blocker(title: string, body: string, actions: { label: string; primary?: boolean; run: () => void }[], extra?: HTMLElement) {
  const acts = h('div', { class: 'acts' });
  for (const a of actions) {
    const b = h('button', { class: a.primary ? 'word big primary' : 'word big', type: 'button', text: a.label });
    b.addEventListener('click', a.run);
    acts.append(b);
  }
  const card = h('div', { class: 'letter-card' },
    h('h2', { class: 'l-title', text: t('game.title') }),
    h('p', { class: 'kicker', text: title }),
    body ? h('p', { text: body }) : null,
    extra ?? null,
    acts);
  const el = h('div', { class: 'block', role: 'dialog', 'aria-modal': 'true', 'aria-label': title }, card);
  document.body.append(el);
  (acts.firstElementChild as HTMLElement | null)?.focus();
  return el;
}
