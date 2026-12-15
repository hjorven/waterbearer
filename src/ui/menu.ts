// Menu (4.5.11): Chronicle, Achievements, Workshop book, Settings, Save, About.
import { TALENTS, UPGRADES } from '../core/config';
import { ACHIEVEMENTS } from '../core/achievements';
import { landFor, talentsFor, type Game } from '../core/state';
import { num, t } from '../i18n';
import { attr, clear, h } from './dom';
import { icon } from './icons';
import { entryText, isRoutine } from './chronicle';
import { settingsTab, type SettingsCtx } from './settings';
import { saveTab, type SaveCtx } from './savetab';

export type MenuTab = 'chronicle' | 'achievements' | 'workshop' | 'settings' | 'save' | 'about';

export interface MenuCtx extends SettingsCtx, SaveCtx {
  game(): Game;
  share(): void;
  version: string;
  workshop(): boolean;
  closed(): void;
}

function chronicleTab(ctx: MenuCtx) {
  const g = ctx.game();
  const box = h('div');
  const share = h('button', { class: 'btn', type: 'button' }, icon('share'), t('menu.shareChronicle'));
  share.addEventListener('click', () => ctx.share());
  box.append(h('div', { class: 'acts' }, share));
  if (!g.meta.chronicle.length) box.append(h('p', { text: t('menu.emptyChronicle') }));
  // grouped by town, newest town first; milestones in plain text, everyday lines softer
  const towns = [...new Set(g.meta.chronicle.map((e) => e.town))].sort((a, b) => b - a);
  for (const nr of towns) {
    box.append(h('h3', { text: t('menu.town', { n: nr, land: t(`land.${landFor(nr)}.name`) }) }));
    const ul = h('ul', { class: 'chr' });
    for (const e of g.meta.chronicle.filter((x) => x.town === nr).reverse()) {
      ul.append(h('li', { class: isRoutine(e) ? 'rt' : '' }, h('b', { text: t('ui.dayShort', { n: e.day }) }), entryText(e)));
    }
    box.append(ul);
  }
  return box;
}

function achievementsTab(ctx: MenuCtx) {
  const g = ctx.game();
  const ul = h('ul', { class: 'ach' });
  for (const a of ACHIEVEMENTS) {
    const on = g.meta.achievements.includes(a.id);
    ul.append(h('li', { class: on ? '' : 'off' },
      h('b', { text: t(`achievement.${a.id}.name`) }),
      h('span', { text: t(`achievement.${a.id}.desc`) }),
      h('span', { class: 'st', text: on ? t('menu.achieved') : t('menu.locked') })));
  }
  return h('div', {}, ul);
}

function workshopTab(ctx: MenuCtx) {
  const g = ctx.game();
  const c = g.city;
  const box = h('div');
  box.append(h('p', { text: t('menu.town', { n: c.nr, land: t(`land.${c.land}.name`) }) }));
  box.append(h('h3', { text: t('menu.bought') }));
  const ups = h('ul', { class: 'wb' });
  for (const u of UPGRADES) if (c.upgrades.includes(u.id)) ups.append(h('li', {}, h('span', { text: t(`upgrade.${u.id}.name`) }), h('span', { class: 'soft', text: t(`upgrade.${u.id}.desc`) })));
  if (!ups.childElementCount) ups.append(h('li', { text: t('menu.noneBought') }));
  box.append(ups);
  box.append(h('h3', { text: t('menu.talents') }));
  box.append(h('p', { text: t('menu.knowledge', { n: num(g.meta.knowledge) }) }));
  const have = talentsFor(g.meta.knowledge);
  const tl = h('ul', { class: 'wb' });
  for (const x of TALENTS) {
    tl.append(h('li', { class: have.has(x.id) ? '' : 'off' },
      h('span', {}, h('b', { text: t(`talent.${x.id}.name`) }), ` · ${t(`talent.${x.id}.desc`)}`),
      h('span', { class: 'mono', text: have.has(x.id) ? t('menu.achieved') : t('menu.talentAt', { n: x.at }) })));
  }
  box.append(tl);
  return box;
}

function aboutTab(ctx: MenuCtx) {
  return h('div', {},
    h('div', { class: 'about-title' }, t('game.titleA'), h('i', { text: t('game.titleB') })),
    h('p', { class: 'soft', text: t('game.subtitle') }),
    h('p', { text: t('about.text') }),
    h('p', {}, t('about.made'), ' ', h('a', { href: 'https://jorven.de', rel: 'noopener', target: '_blank', text: t('about.portfolio') })),
    h('p', { text: t('about.privacy') }),
    h('p', { class: 'soft', text: t('about.fonts') }),
    h('p', { class: 'soft mono', text: t('about.version', { v: ctx.version }) }));
}

export function openMenu(ctx: MenuCtx, start: MenuTab = 'chronicle') {
  const back = document.activeElement;
  const tabs: MenuTab[] = ['chronicle', 'achievements', ...(ctx.workshop() ? ['workshop' as MenuTab] : []), 'settings', 'save', 'about'];
  const body = h('div', { class: 'mbody', role: 'tabpanel', tabindex: '0' });
  const bar = h('div', { class: 'mtabs', role: 'tablist' });
  const close = h('button', { class: 'ib', type: 'button', 'aria-label': t('ui.close') }, icon('close'));
  const el = h('div', { class: 'menu', role: 'dialog', 'aria-modal': 'true', 'aria-label': t('menu.title') },
    h('div', { class: 'mh' }, h('h2', { text: t('menu.title') }), close), bar, body);
  const btns = new Map<MenuTab, HTMLButtonElement>();
  function show(tab: MenuTab) {
    for (const [k, b] of btns) attr(b, 'aria-selected', String(k === tab));
    clear(body);
    const content = tab === 'chronicle' ? chronicleTab(ctx) : tab === 'achievements' ? achievementsTab(ctx)
      : tab === 'workshop' ? workshopTab(ctx) : tab === 'settings' ? settingsTab(ctx, () => show('settings'))
        : tab === 'save' ? saveTab(ctx) : aboutTab(ctx);
    body.append(content);
    body.scrollTop = 0;
  }
  for (const tab of tabs) {
    const b = h('button', { type: 'button', role: 'tab', 'data-tab': tab, text: t(`menu.${tab}`) });
    b.addEventListener('click', () => show(tab));
    bar.append(b);
    btns.set(tab, b);
  }
  const done = () => {
    el.remove();
    document.removeEventListener('keydown', key, true);
    if (back instanceof HTMLElement) back.focus();
    ctx.closed();
  };
  const key = (e: KeyboardEvent) => { if (e.key === 'Escape') { e.preventDefault(); done(); } };
  document.addEventListener('keydown', key, true);
  close.addEventListener('click', done);
  document.body.append(el);
  show(tabs.includes(start) ? start : 'chronicle');
  btns.get(start)?.focus();
  return done;
}
