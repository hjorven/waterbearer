// The voices of the plate (plan v2 a.2, a.8): the chronicle line (6 s, italic), short messages
// (saving), the caption field with an engraved initial at the bottom of the plate, the chapter card
// (2 s) and one shared aria-live region. The initial is aria-hidden; the whole sentence is in a
// visually hidden span next to it (N7).
import { t } from '../i18n';
import { h, text, toggle } from './dom';
import { rule } from './ornament';
import { ROMAN } from './cartouche';
import type { Cartouche } from './cartouche';

export function createCaption(live: HTMLElement, cart: Cartouche, folded: () => boolean) {
  const chron = h('p', { class: 'chronicle', 'aria-hidden': 'true' });
  let chronTimer = 0;

  // caption field
  const title = h('div', { class: 'cap-title', text: t('game.title') });
  const lines = h('div', { class: 'cap-lines' });
  const field = h('div', { class: 'capfield', hidden: true }, rule(), title, lines);

  // chapter card
  const cno = h('div', { class: 'card-no' });
  const cname = h('div', { class: 'card-name' });
  const cline = h('div', { class: 'card-line' });
  const card = h('div', { class: 'chcard', hidden: true, 'aria-hidden': 'true' }, cno, cname, rule(), cline);
  let cardTimer = 0;

  function announce(s: string) {
    // one announcement per entry: clear, then set on the next frame
    live.textContent = '';
    window.setTimeout(() => { live.textContent = s; }, 30);
  }

  function line(s: string, sec: number, cls: string) {
    window.clearTimeout(chronTimer);
    if (folded()) {
      cart.fold(s, Math.min(sec, 4) * 1000);
      return;
    }
    text(chron, s);
    chron.className = `chronicle show ${cls}`;
    chronTimer = window.setTimeout(() => { chron.className = 'chronicle'; }, sec * 1000);
  }

  function sentence(s: string, initial: boolean): HTMLElement {
    const p = h('p', { class: 'cap-line' });
    if (initial && s.length > 1) {
      p.append(h('span', { class: 'initial', 'aria-hidden': 'true', text: s[0] }), h('span', { 'aria-hidden': 'true', text: s.slice(1) }), h('span', { class: 'sr', text: s }));
    } else {
      p.append(h('span', { text: s }));
    }
    return p;
  }

  return {
    chron,
    field,
    card,
    announce,
    /** Chronicle entry (italic, 6 s). */
    chronicle(s: string, sec = 6) { line(s, sec, ''); announce(s); },
    /** Short upright message (saving: 3 s). */
    message(s: string, sec = 3) { line(s, sec, 'msg'); announce(s); },
    /** "Next: …" line with a manicule (plan v2 c.1, level 3). */
    hideLine() { window.clearTimeout(chronTimer); chron.className = 'chronicle'; cart.fold(null); },
    /** Caption field: opening (with the small game title) or a big moment. */
    caption(s: string, opts: { title?: boolean; append?: boolean; initial?: boolean; small?: boolean } = {}) {
      field.hidden = false;
      toggle(field, 'out', false);
      toggle(field, 'with-title', !!opts.title);
      if (!opts.append) lines.replaceChildren();
      const p = sentence(s, opts.initial ?? !opts.append);
      if (opts.small) p.classList.add('small');
      lines.append(p);
      announce(s);
    },
    closeCaption(animate = true) {
      if (field.hidden) return;
      if (!animate) { field.hidden = true; return; }
      toggle(field, 'out', true);
      window.setTimeout(() => { if (field.classList.contains('out')) { field.hidden = true; toggle(field, 'out', false); } }, 320);
    },
    captionOpen: () => !field.hidden,
    /** Chapter card: roman number, title, one line, 2 s. */
    chapterCard(n: number, name: string, ln: string, sec = 2) {
      text(cno, ROMAN[n] ?? String(n));
      text(cname, name);
      text(cline, ln);
      card.hidden = false;
      window.clearTimeout(cardTimer);
      cardTimer = window.setTimeout(() => { card.hidden = true; }, sec * 1000);
      announce(`${ROMAN[n]} · ${name}. ${ln}`);
    },
    cardOpen: () => !card.hidden,
    skipCard() { window.clearTimeout(cardTimer); card.hidden = true; },
    lineShown: () => chron.classList.contains('show'),
  };
}

export type Caption = ReturnType<typeof createCaption>;
