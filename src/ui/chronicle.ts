// Chronicle (4.5.8): the town's diary, one line on the stage, all of it in the menu.
// Entries keep keys and variables, so the text follows the language.
import { DAY_SECONDS, NIGHT_SECONDS } from '../core/config';
import type { GameEvent } from '../core/events';
import type { Game } from '../core/state';
import { lanes } from '../core/economy';
import { t } from '../i18n';
import { h, text, toggle } from './dom';

export type Entry = Game['meta']['chronicle'][number];

const VARIANTS: Record<string, number> = {
  'chronicle.rain': 2, 'chronicle.thirst': 4, 'chronicle.thirstServed': 3, 'chronicle.thirstMissed': 2,
  'chronicle.leak': 4, 'chronicle.leakFixed': 2, 'chronicle.inaugurated': 2, 'chronicle.day': 4, 'chronicle.night': 2,
};
const FLOWS: [number, string][] = [[1, 'f1'], [20, 'f20'], [150, 'f150'], [400, 'f400'], [1157, 'f1157'], [2500, 'f2500'], [11600, 'f11600']];
const MAX = 400;
/** Everyday lines (day counter, night, small events). They make room first, milestones stay (N3). */
const ROUTINE = /^chronicle\.(day|night|thirst|thirstServed|thirstMissed|leak|leakFixed|leakAuto|rain|welcome)(\.|$)/;
const MAX_ROUTINE = 120;

export function isRoutine(e: Entry): boolean {
  return ROUTINE.test(e.key);
}

/** Cap the diary: drop the oldest everyday lines first, keep milestones. */
export function trimChronicle(list: Entry[]) {
  let routine = list.reduce((n, e) => n + (isRoutine(e) ? 1 : 0), 0);
  while (list.length > MAX || routine > MAX_ROUTINE) {
    const i = list.findIndex(isRoutine);
    if (i < 0) { list.splice(0, list.length - MAX); break; }
    list.splice(i, 1);
    routine--;
  }
}

/** Text of an entry; variables starting with @ are keys themselves. */
export function entryText(e: Entry): string {
  const vars: Record<string, string | number> = {};
  for (const [k, v] of Object.entries(e.vars ?? {})) vars[k] = typeof v === 'string' && v.startsWith('@') ? t(v.slice(1)) : v;
  return t(e.key, vars);
}

export function dayOf(t: number) {
  return Math.floor(t / DAY_SECONDS) + 1;
}

export function isNight(t: number) {
  return t % DAY_SECONDS >= DAY_SECONDS - NIGHT_SECONDS;
}

export class Chronicle {
  onLine: (e: Entry) => void = () => undefined;
  private lastDay = -1;
  private lastNight = false;

  constructor(private game: Game) {
    this.lastDay = dayOf(game.city.t);
    this.lastNight = isNight(game.city.t);
  }

  reset(game: Game) {
    this.game = game;
    this.lastDay = dayOf(game.city.t);
    this.lastNight = isNight(game.city.t);
  }

  add(key: string, vars?: Record<string, string | number>) {
    const m = this.game.meta;
    const variants = VARIANTS[key];
    if (variants) key = `${key}.${(m.chronicle.length % variants) + 1}`;
    const e: Entry = { day: dayOf(this.game.city.t), town: this.game.city.nr, key, ...(vars ? { vars } : {}) };
    m.chronicle.push(e);
    trimChronicle(m.chronicle);
    this.onLine(e);
  }

  events(evs: GameEvent[]) {
    const c = this.game.city;
    for (const e of evs) {
      switch (e.type) {
        case 'first': if (e.id !== 'well' && e.id !== 'house') this.add(`chronicle.first.${e.id}`); break;
        case 'bought':
          if (e.gift) this.add(`chronicle.gift.${e.id}`);
          else if (e.id === 'well' && c.count.well === 2) this.add('chronicle.first.well');
          else if (e.id === 'house' && c.count.house === 4) this.add('chronicle.first.house');
          break;
        case 'milestone': if (e.n <= 100) this.add(`chronicle.milestone.${e.n}`, { name: `@build.${e.id}.name` }); break;
        case 'upgrade': this.add(`chronicle.upgrade.${e.id}`); break;
        case 'phase': if (e.phase >= 2) this.add(`chronicle.phase.${e.phase}`); break;
        case 'section': if (e.n < 10) this.add('chronicle.section', { n: e.n }); break;
        case 'firstWater': this.add('chronicle.firstWater'); break;
        case 'complete': this.add('chronicle.complete'); break;
        case 'thirst': this.add('chronicle.thirst'); break;
        case 'thirstMissed': this.add('chronicle.thirstMissed'); break;
        case 'bonus': if (e.reason === 'thirst') this.add('chronicle.thirstServed'); break;
        case 'leak': this.add('chronicle.leak'); break;
        case 'leakFixed': this.add(e.auto ? 'chronicle.leakAuto' : 'chronicle.leakFixed'); break;
        case 'rain': this.add('chronicle.rain'); break;
        case 'inaugurated':
          this.add(e.byHand ? 'chronicle.inaugurated' : 'chronicle.inauguratedAuto', { name: `@build.${e.id}.name` });
          break;
        case 'bucket':
          if (c.stats.buckets === 1 && c.nr === 1 && this.game.meta.towns === 0) this.add('chronicle.firstBucket');
          else if (e.perfect && c.stats.perfect === 1 && c.nr === 1) this.add('chronicle.firstPerfect');
          break;
        case 'opened': if (c.nr > 1) this.add('chronicle.opening'); break;
        default: break;
      }
    }
  }

  /** Once per tick: day counter, nightfall, real-world flow references. */
  tick(alwaysDay: boolean) {
    const c = this.game.city;
    const d = dayOf(c.t);
    if (d !== this.lastDay) {
      this.lastDay = d;
      if (d > 1) this.add('chronicle.day', { n: d });
    }
    const n = isNight(c.t);
    if (n !== this.lastNight) {
      this.lastNight = n;
      if (n && !alwaysDay) this.add('chronicle.night');
    }
    const D = lanes(c).D;
    const hints = this.game.meta.hints;
    // flows only once helpers carry (review 06 N2): one bucket by hand is no "litre a second"
    for (const [v, k] of FLOWS) {
      if (c.count.carrier === 0) break;
      if (D >= v && !hints[`flow.${k}`]) {
        hints[`flow.${k}`] = 1;
        this.add(`chronicle.flow.${k}`);
        break;
      }
    }
  }
}

/** The line on the stage with day counter; a new line pushes the old one up. */
export function createChronicleLine(phone: () => boolean) {
  const day = h('b');
  const lines = h('span', { class: 'lines' });
  const el = h('div', { class: 'chron' }, day, lines);
  const live = h('div', { class: 'sr', 'aria-live': 'polite' });
  let fadeTimer = 0;
  let onClick: (() => void) | null = null;
  el.addEventListener('click', () => onClick?.());

  function show(s: string, dayText: string, animate: boolean) {
    text(day, dayText);
    const old = lines.querySelector('.ln:not(.out)');
    const ln = h('span', { class: animate ? 'ln new' : 'ln', text: s });
    if (old && animate) {
      old.classList.add('out');
      window.setTimeout(() => old.remove(), 320);
    } else if (old) old.remove();
    lines.append(ln);
    toggle(el, 'faded', false);
    window.clearTimeout(fadeTimer);
    if (phone()) fadeTimer = window.setTimeout(() => toggle(el, 'faded', true), 6000);
  }

  return {
    el,
    live,
    show(e: Entry, animate = true) {
      onClick = null;
      toggle(el, 'notice', false);
      const s = entryText(e);
      show(s, t('ui.dayShort', { n: e.day }), animate);
      text(live, s);
    },
    /** A notice in the chronicle line, e.g. "New version available, reload". */
    notice(s: string, run: () => void) {
      onClick = run;
      toggle(el, 'notice', true);
      show(s, '', true);
      el.setAttribute('role', 'button');
      el.setAttribute('tabindex', '0');
      el.addEventListener('keydown', (ev) => { if (ev.key === 'Enter') run(); });
    },
    announce(s: string) {
      text(live, s);
    },
  };
}
