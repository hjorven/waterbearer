// The running game: holds the state, performs player commands and fans out game events (design 8.3).
import { TYPE, type TypeId, type UpgradeId } from '../core/config';
import {
  buyN, buySection, buyUpgrade, maxAffordable, pressBestBuy, savingTarget, spentByPlayer,
} from '../core/buy';
import { channelProject } from '../core/economy';
import type { GameEvent } from '../core/events';
import type { Game } from '../core/state';
import { tick, type TickOptions } from '../core/tick';

export type Qty = 1 | 10 | 'max';
export type Listener = (events: GameEvent[]) => void;

export class Session {
  game: Game;
  private listeners: Listener[] = [];
  /** Incremented on every change that the lists must show. */
  rev = 0;

  constructor(game: Game) {
    this.game = game;
  }

  get city() {
    return this.game.city;
  }

  on(l: Listener) {
    this.listeners.push(l);
  }

  emit(events: GameEvent[]) {
    this.rev++;
    if (!events.length) return;
    for (const l of this.listeners) l(events);
  }

  private spend(run: (ev: GameEvent[]) => boolean | number): boolean {
    const c = this.city;
    const before = c.coins;
    const ev: GameEvent[] = [];
    const r = run(ev);
    spentByPlayer(c, before - c.coins);
    this.emit(ev);
    return !!r;
  }

  /** Click on a building: 1, 10 or max. Before the first channel the channel entry buys a section. */
  buyType(id: TypeId, qty: Qty): boolean {
    const c = this.city;
    if (id === 'channel' && channelProject(c)) return this.spend((ev) => buySection(c, ev));
    const n = qty === 'max' ? maxAffordable(c, id) : qty;
    if (n <= 0) return false;
    return this.spend((ev) => buyN(c, id, n, ev));
  }

  buyUpgrade(id: UpgradeId): boolean {
    return this.spend((ev) => buyUpgrade(this.city, id, ev));
  }

  /** The jug: while saving and not affordable it buys nothing. */
  pressJug(): 'bought' | 'saving' | 'none' {
    let r: 'bought' | 'saving' | 'none' = 'none';
    this.spend((ev) => {
      r = pressBestBuy(this.city, ev);
      return r === 'bought';
    });
    return r;
  }

  dismissSaving() {
    const s = savingTarget(this.city);
    if (s && !this.city.saveDismissed.includes(s)) this.city.saveDismissed.push(s);
    this.rev++;
  }

  tickOptions(): TickOptions {
    const s = this.game.settings;
    return { foremen: { enabled: { ...s.foremen }, builder: s.builder, builderSaves: true } };
  }

  /** One economy second while visible. */
  step() {
    const ev: GameEvent[] = [];
    tick(this.city, ev, this.tickOptions());
    this.game.meta.totalSeconds += 1;
    this.emit(ev);
  }

  laneOf(id: TypeId) {
    return TYPE[id].lane;
  }
}
