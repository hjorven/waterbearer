// Settings tab of the menu (4.5.11): every setting in one place.
import type { Lane } from '../core/config';
import type { Settings } from '../core/state';
import { t, type Lang } from '../i18n';
import { h } from './dom';
import { WATER_COLOURS } from './colors';

export interface SettingsCtx {
  settings(): Settings;
  set<K extends keyof Settings>(k: K, v: Settings[K]): void;
  setLang(l: Lang): void;
  foremen(): Lane[];
  builder(): boolean;
  lang(): Lang;
  hintsOff(): boolean;
  setHintsOff(v: boolean): void;
  turnHint(): boolean;
  /** Sound is off (muted, or never switched on with the bell). */
  soundOff?(): boolean;
}

function opts<T extends string | number>(label: string, cur: T, list: [T, string][], pick: (v: T) => void) {
  const row = h('div', { class: 'opts', role: 'group', 'aria-label': label });
  for (const [v, name] of list) {
    const b = h('button', { type: 'button', 'aria-pressed': String(v === cur), text: name });
    b.addEventListener('click', () => pick(v));
    row.append(b);
  }
  return h('div', { class: 'set' }, h('span', { class: 'lbl', text: label }), row);
}

function check(label: string, on: boolean, change: (v: boolean) => void) {
  const i = h('input', { type: 'checkbox' }) as HTMLInputElement;
  i.checked = on;
  i.addEventListener('change', () => change(i.checked));
  return h('label', { class: 'chk' }, i, h('span', { text: label }));
}

function slider(label: string, v: number, change: (v: number) => void) {
  const i = h('input', { type: 'range', min: '0', max: '1', step: '0.05', 'aria-label': label }) as HTMLInputElement;
  i.value = String(v);
  i.addEventListener('input', () => change(Number(i.value)));
  return h('div', { class: 'row' }, h('span', { text: label }), i);
}

export function settingsTab(ctx: SettingsCtx, redraw: () => void) {
  const s = ctx.settings();
  const set = <K extends keyof Settings>(k: K, v: Settings[K]) => { ctx.set(k, v); redraw(); };
  const box = h('div');
  box.append(opts(t('settings.language'), ctx.lang(), [['en', t('settings.langEn')], ['de', t('settings.langDe')]], (v) => ctx.setLang(v)));

  const sound = h('div', { class: 'set' }, h('span', { class: 'lbl', text: t('settings.sound') }),
    slider(t('settings.sfx'), s.sfx, (v) => ctx.set('sfx', v)),
    slider(t('settings.ambience'), s.ambience, (v) => ctx.set('ambience', v)),
    check(t('settings.mute'), ctx.soundOff ? ctx.soundOff() : s.muted, (v) => set('muted', v)),
    h('p', { class: 'soft', text: t('settings.silentHint') }));
  box.append(sound);

  box.append(opts(t('settings.motion'), s.motion, [['system', t('settings.motionSystem')], ['normal', t('settings.motionNormal')], ['reduced', t('settings.motionReduced')]], (v) => set('motion', v)));

  const sw = h('div', { class: 'swatches', role: 'group', 'aria-label': t('settings.water') });
  WATER_COLOURS.forEach((w, i) => {
    const b = h('button', { class: 'swatch', type: 'button', 'aria-pressed': String(s.water === i), 'aria-label': t('settings.waterN', { n: i + 1 }), title: w.water }, h('i'));
    (b.firstChild as HTMLElement).style.setProperty('--sw', w.water);
    b.addEventListener('click', () => set('water', i));
    sw.append(b);
  });
  box.append(h('div', { class: 'set' }, h('span', { class: 'lbl', text: t('settings.water') }), sw));

  const look = h('div', { class: 'set' },
    check(t('settings.alwaysDay'), s.alwaysDay, (v) => set('alwaysDay', v)),
    check(t('settings.largeText'), s.largeText, (v) => set('largeText', v)),
    check(t('settings.clearSurfaces'), s.clearSurfaces, (v) => set('clearSurfaces', v)),
    check(t('settings.largeSweetSpot'), s.largeSweetSpot, (v) => set('largeSweetSpot', v)),
    check(t('settings.fewerEffects'), s.fewerEffects, (v) => set('fewerEffects', v)));
  box.append(look);

  box.append(opts(t('settings.numberFormat'), s.numberFormat, [['short', t('settings.numShort')], ['full', t('settings.numFull')]], (v) => set('numberFormat', v)));
  box.append(opts(t('settings.fps'), s.fps, [[30, t('settings.fps30')], [60, t('settings.fps60')]], (v) => set('fps', v)));

  box.append(h('div', { class: 'set' }, check(t('ui.hintsOff'), ctx.hintsOff(), (v) => { ctx.setHintsOff(v); redraw(); })));
  if (ctx.turnHint()) box.append(h('p', { class: 'soft', text: t('ui.turnPhone') }));

  const fm = ctx.foremen();
  if (fm.length || ctx.builder()) {
    const f = h('div', { class: 'set' }, h('span', { class: 'lbl', text: t('ui.helpers') }));
    for (const l of fm) {
      f.append(check(t(`upgrade.foreman${l}.name`), s.foremen[l], (v) => set('foremen', { ...ctx.settings().foremen, [l]: v })));
    }
    if (ctx.builder()) {
      f.append(check(t('settings.builder'), s.builder, (v) => set('builder', v)));
      f.append(h('p', { class: 'soft', text: t('ui.builderSaves') }));
    }
    box.append(f);
  }

  box.append(h('div', { class: 'set' },
    check(t('settings.singleKeys'), s.singleKeys, (v) => set('singleKeys', v)),
    h('p', { class: 'soft', text: t('settings.keysHelp') })));
  return box;
}
