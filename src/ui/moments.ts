// Engraved sheets for the big moments (plan v2 a.6, a.7, e.7): the letter with a seal (new town,
// welcome back), the title sheet with a wax seal (town complete: the first tap breaks the seal, the
// second confirms founding), and the end of the first league town ("Finis").
import { KNOWLEDGE_PRICE } from '../core/config';
import { knowledgeGain, newTalents } from '../core/prestige';
import { landFor, type Game } from '../core/state';
import type { AwayResult } from '../core/offline';
import { duration, num, t, townName } from '../i18n';
import { h, toggle } from './dom';
import { rule, seal, waxSeal } from './ornament';

let returnFocus: Element | null = null;

function veil(card: HTMLElement, label: string, onClose: (() => void) | null, cls: string) {
  returnFocus = document.activeElement;
  const v = h('div', { class: `moment-veil ${cls}`, role: 'dialog', 'aria-modal': 'true', 'aria-label': label }, card);
  const game = document.getElementById('game')!;
  game.append(v);
  // review 2 M7: while a sheet is open, the strip under it is put away (no plate text peeks out)
  game.classList.add('veiled');
  const close = () => {
    v.remove();
    if (!game.querySelector('.moment-veil')) game.classList.remove('veiled');
    document.removeEventListener('keydown', key, true);
    if (returnFocus instanceof HTMLElement && returnFocus.isConnected) returnFocus.focus();
    onClose?.();
  };
  const key = (e: KeyboardEvent) => {
    if (e.key === 'Escape' && onClose) { e.preventDefault(); e.stopPropagation(); close(); }
    if (e.key === 'Tab') {
      const f = [...card.querySelectorAll<HTMLElement>('button, [href]')];
      if (!f.length) return;
      const i = f.indexOf(document.activeElement as HTMLElement);
      if (e.shiftKey && i <= 0) { e.preventDefault(); f[f.length - 1].focus(); }
      else if (!e.shiftKey && i === f.length - 1) { e.preventDefault(); f[0].focus(); }
    }
  };
  document.addEventListener('keydown', key, true);
  return { v, close };
}

/** A letter with a seal: one sentence, then the town starts (a.6). */
export function showLetter(nr: number, onClose: () => void) {
  const land = nr >= 7 ? 'league' : landFor(nr);
  // the league writes to the seventh town and on (review 2 M6)
  const from = nr >= 7 ? t('story.letterLeague') : t('story.letterFrom', { land: t(`land.${landFor(nr)}.name`) });
  const go = h('button', { type: 'button', class: 'word big primary', text: t('ui.read') });
  const card = h('div', { class: 'letter-card' },
    h('div', { class: 'l-seal' }, seal()),
    h('p', { class: 'l-from', text: from }),
    rule(),
    h('p', { class: 'l-text', text: t(`story.letter.${land}`) }),
    h('div', { class: 'acts' }, go));
  const { close } = veil(card, from, onClose, 'veil-letter');
  go.addEventListener('click', close);
  go.focus();
}

/** Welcome back (a.4, g.8): the sum, the cistern bands, the foremen note. */
export function showWelcome(r: AwayResult, opts: { foremenHidden: boolean; target?: { name: string; run: () => void } }, onClose: () => void) {
  const rows = h('ul', { class: 'w-rows' });
  rows.append(h('li', { text: t('welcome.bandFull', { c: num(r.full) }) }));
  if (r.band1 > 0) rows.append(h('li', { text: t('welcome.band1', { pct: Math.round(r.rate1 * 100), h: r.hours1, c: num(r.band1) }) }));
  if (r.band2 > 0) rows.append(h('li', { text: t('welcome.band2', { c: num(r.band2) }) }));
  if (r.band3 > 0) rows.append(h('li', { text: t('welcome.band3', { c: num(r.band3) }) }));
  const ok = h('button', { type: 'button', class: 'word big primary', text: t('ui.read') });
  const acts = h('div', { class: 'acts' }, ok);
  const card = h('div', { class: 'letter-card welcome' },
    h('div', { class: 'l-seal' }, seal()),
    h('h2', { class: 'l-title', text: t('welcome.title') }),
    rule(),
    h('p', { class: 'l-text', text: t('story.away') }),
    h('p', { text: t('welcome.away', { time: r.seconds >= 86400 ? t('time.overDay') : duration(r.seconds), coins: num(r.total) }) }),
    h('div', { class: 'l-big', text: `+${num(r.total)}` }),
    rows,
    h('p', { class: 'soft', text: `${t('welcome.fullRate')} ${t('welcome.limit', { pct: Math.round(r.rate1 * 100), h: r.hours1 })}` }),
    h('p', { text: t('welcome.foremenLeave') }),
    opts.foremenHidden ? h('p', { text: t('welcome.foremenHidden') }) : null,
    acts);
  const { close } = veil(card, t('welcome.title'), onClose, 'veil-letter');
  if (opts.target) {
    const tg = opts.target;
    const go = h('button', { type: 'button', class: 'word big', text: t('welcome.toTarget', { name: tg.name }) });
    go.addEventListener('click', () => { close(); tg.run(); });
    acts.append(go);
  }
  ok.addEventListener('click', close);
  ok.focus();
  return close;
}

export interface TitleHooks { found(): void; keep(): void; share(): void }

/** Title sheet (town complete): title, gain, wax seal; tap breaks it, second tap founds. */
export function showTitle(g: Game, hooks: TitleHooks, finis = false) {
  const c = g.city;
  const gain = knowledgeGain(c.nr);
  const after = g.meta.knowledge + gain;
  const tal = newTalents(g.meta.knowledge, after);
  const next = landFor(c.nr + 1);
  const league = c.nr >= 6;
  const land = c.nr >= 7 ? 'league' : c.land;
  const nextName = league ? townName(c.nr + 1, next) : t(`land.${next}.name`);
  const sealBtn = h('button', { type: 'button', class: 'wax-btn', 'aria-label': t('ui.foundSeal') }, waxSeal(), h('span', { class: 'wax-l', text: t('ui.foundSeal') }));
  const note = h('p', { class: 'soft', hidden: true, text: t('ui.sealNote') });
  const keep = h('button', { type: 'button', class: 'word', text: t('found.keep') });
  const share = h('button', { type: 'button', class: 'word', text: t('found.share') });
  const talents = h('ul', { class: 'w-rows' });
  for (const id of tal) talents.append(h('li', {}, h('b', { text: t(`talent.${id}.name`) }), ` · ${t(`talent.${id}.desc`)}`));
  const card = h('div', { class: `title-card${finis ? ' finis' : ''}` },
    h('p', { class: 'tc-kicker', text: finis ? t('story.finis') : t('found.title') }),
    // Finis (plan v2 a.7, review 2 M6): the end of the whole river, not the name of a town again
    h('h2', { class: 'tc-title', text: finis ? t('story.ending.caption') : t(`story.title.${land}`, { land: townName(c.nr, c.land) }) }),
    rule(),
    finis ? h('div', { class: 'tc-moral' },
      h('p', { text: t('story.ending.l1') }), h('p', { text: t('story.ending.l2') }), h('p', { text: t('story.ending.l3') })) : null,
    h('p', { class: 'tc-gain', text: t('found.knowledge', { pct: Math.round(gain * KNOWLEDGE_PRICE * 100) }) }),
    h('p', { class: 'soft', text: t('found.next', { land: nextName }) }),
    tal.length ? talents : null,
    sealBtn, note,
    h('div', { class: 'acts' }, keep, share));
  const { close } = veil(card, t('found.title'), () => hooks.keep(), 'title');
  let armed = false;
  sealBtn.addEventListener('click', () => {
    if (!armed) {
      armed = true;
      toggle(sealBtn, 'broken', true);
      (sealBtn.querySelector('.wax-l') as HTMLElement).textContent = t('ui.foundConfirm', { land: nextName });
      sealBtn.setAttribute('aria-label', t('ui.foundConfirm', { land: nextName }));
      note.hidden = false;
      return;
    }
    close();
    hooks.found();
  });
  keep.addEventListener('click', () => close());
  share.addEventListener('click', () => hooks.share());
  sealBtn.focus();
  return close;
}
