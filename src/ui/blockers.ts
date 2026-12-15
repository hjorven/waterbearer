// Full-screen blockers: second tab, newer save, first start of the home-screen app.
import { t } from '../i18n';
import { h } from './dom';

export function blocker(title: string, body: string, actions: { label: string; primary?: boolean; run: () => void }[], extra?: HTMLElement) {
  const acts = h('div', { class: 'acts' });
  for (const a of actions) {
    const b = h('button', { class: a.primary ? 'btn primary' : 'btn', type: 'button', text: a.label });
    b.addEventListener('click', a.run);
    acts.append(b);
  }
  const card = h('div', { class: 'card' },
    h('h2', {}, t('game.titleA'), h('i', { text: t('game.titleB') })),
    h('p', { class: 'kicker', text: title }),
    body ? h('p', { text: body }) : null,
    extra ?? null,
    acts);
  const el = h('div', { class: 'block', role: 'dialog', 'aria-modal': 'true', 'aria-label': title }, card);
  document.body.append(el);
  (acts.firstElementChild as HTMLElement | null)?.focus();
  return el;
}
