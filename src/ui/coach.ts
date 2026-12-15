// Introduction (plan v2 b): the interface grows in fixed stages tied to the save (b.5), a ghost hand
// after 6 s of no input (12 s after the first 3 minutes) for the one action that makes sense now,
// at most 3 times per action in the whole save, never from town 2 on, "Hints off" in the book.
// Screen readers get one aria-live sentence per action instead of the hand, naming the buttons.
import type { Game } from '../core/state';
import { phaseOf } from '../core/phases';
import { typeThreshold } from '../core/economy';
import { TYPE } from '../core/config';
import { t } from '../i18n';
import { h, toggle } from './dom';

export const HINT_DELAY_EARLY = 6;
export const HINT_DELAY_LATE = 12;
export const GHOST_MAX = 3;
/** One showing: the hand shows the action twice. */
export const GHOST_SHOW_S = 3;

export type StageName = 'meter' | 'strip' | 'chapter' | 'sites' | 'income' | 'jug' | 'tags' | 'workshop' | 'legends' | 'zoom' | 'qty';
export type GhostAction = 'crank' | 'house' | 'buy' | 'thirst';

/** Stage conditions on the save (b.5). Once reached, a stage stays (meta.hints["stage.*"]). */
export function stageReached(g: Game, s: StageName, plates: number): boolean {
  const c = g.city;
  if (g.meta.towns > 0 || c.nr > 1) return true;
  switch (s) {
    case 'meter': return c.life > 0 || c.stats.buckets > 0;
    case 'strip': return c.life >= 5 - 1e-9;
    case 'chapter': return c.upgrades.length > 0 || Object.values(c.bought).some((n) => n > 0);
    case 'sites': return c.life >= Math.min(TYPE.well.cost, TYPE.house.cost) * c.factor && c.life >= 20;
    case 'income': case 'jug': return c.count.carrier > 0;
    case 'tags': return plates > 4;
    case 'workshop': return c.upgrades.some((u) => u !== 'bucket' && u !== 'yoke') || c.life >= 0.3 * 1000 * c.factor;
    case 'legends': return !!(c.thirst || c.cloud || c.leaks.length || c.inaug.length) || c.stats.thirsty > 0 || c.stats.leaksFixed > 0;
    case 'zoom': return phaseOf(c) >= 2;
    case 'qty': return Object.values(c.count).some((n) => n >= 25);
    default: return false;
  }
}

export class Coach {
  private lastInput = performance.now();
  private showing: { action: GhostAction; until: number } | null = null;
  private said = new Set<GhostAction>();
  readonly el: HTMLElement;

  constructor(private game: () => Game, private announce: (s: string) => void) {
    this.el = h('div', { class: 'ghost off', 'aria-hidden': 'true' }, h('span', { class: 'hand', text: '☞' }));
  }

  /** Stage check with memory in the save. */
  stage(s: StageName, plates = 0): boolean {
    const hints = this.game().meta.hints;
    const k = `stage.${s}`;
    if (hints[k]) return true;
    if (stageReached(this.game(), s, plates)) { hints[k] = 1; return true; }
    return false;
  }

  input() {
    this.lastInput = performance.now();
    if (this.showing) { this.showing = null; toggle(this.el, 'off', true); }
  }

  idleSeconds() {
    return (performance.now() - this.lastInput) / 1000;
  }

  /** Funnel for the stranger test (plan v2 g.6): game second of the first crank, coin, buy, carrier. */
  funnel(step: 'crank' | 'coin' | 'buy' | 'carrier') {
    const g = this.game();
    const k = `funnel.${step}`;
    if (g.meta.hints[k] === undefined && g.meta.towns === 0) g.meta.hints[k] = Math.round(g.meta.totalSeconds);
  }

  /** Has the player done this action already (then no hand for it again). */
  private done(a: GhostAction): boolean {
    const g = this.game();
    const c = g.city;
    if (a === 'crank') return g.meta.hints['funnel.crank'] !== undefined || c.stats.buckets > 0;
    if (a === 'house') return c.stats.buckets > 0;
    if (a === 'buy') return c.upgrades.length > 0 || Object.values(c.bought).some((n) => n > 0);
    return c.stats.thirsty > 0;
  }

  allowed(a: GhostAction): boolean {
    const g = this.game();
    if (g.meta.towns > 0 || g.city.nr > 1) return false;
    if (g.meta.hints['ghost.off']) return false;
    if ((g.meta.hints[`ghost.${a}`] ?? 0) >= GHOST_MAX) return false;
    return !this.done(a);
  }

  /**
   * Every frame. `action` is the one action that makes sense now (or null); `pos` its place in
   * #game px. Returns the action whose hand is visible.
   */
  frame(action: GhostAction | null, pos: { x: number; y: number } | null, reduced: boolean): GhostAction | null {
    const now = performance.now();
    if (this.showing) {
      if (now > this.showing.until || this.showing.action !== action || !pos) {
        this.showing = null;
        toggle(this.el, 'off', true);
      } else {
        this.el.style.setProperty('--x', `${Math.round(pos.x)}px`);
        this.el.style.setProperty('--y', `${Math.round(pos.y)}px`);
        return this.showing.action;
      }
    }
    if (!action || !pos || !this.allowed(action)) return null;
    if (!this.said.has(action)) {
      this.said.add(action);
      const key = action === 'crank' ? 'ui.liveCrank' : action === 'house' ? 'ui.liveCarry' : action === 'buy' ? 'ui.liveBuy' : 'ui.liveThirst';
      this.announce(t(key));
    }
    const g = this.game();
    const delay = g.meta.totalSeconds < 180 ? HINT_DELAY_EARLY : HINT_DELAY_LATE;
    if (this.idleSeconds() < delay) return null;
    // show once per idle period
    if (this.lastShownAt > this.lastInput) return null;
    this.lastShownAt = now;
    g.meta.hints[`ghost.${action}`] = (g.meta.hints[`ghost.${action}`] ?? 0) + 1;
    this.showing = { action, until: now + GHOST_SHOW_S * 1000 };
    this.el.style.setProperty('--x', `${Math.round(pos.x)}px`);
    this.el.style.setProperty('--y', `${Math.round(pos.y)}px`);
    this.el.dataset.action = action;
    toggle(this.el, 'still', reduced);
    toggle(this.el, 'off', false);
    return action;
  }

  private lastShownAt = 0;

  /** Thresholds for tests. */
  static carrierVisible(g: Game) { return g.city.life >= typeThreshold(g.city, TYPE.carrier); }
}
