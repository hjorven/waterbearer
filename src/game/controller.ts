// Main loop, events, absence and saving. Wires session, scene, sound and interface together.
import { TYPE, type Lane } from '../core/config';
import { catchCloud, fixLeak } from '../core/actions';
import { newAchievements } from '../core/achievements';
import { income, lanes, raining } from '../core/economy';
import type { GameEvent } from '../core/events';
import { applyAway } from '../core/offline';
import { phaseOf } from '../core/phases';
import { found } from '../core/prestige';
import { savingTarget } from '../core/buy';
import type { AudioApi } from '../audio/api';
import type { HitTarget, SceneApi } from '../render/api';
import { duration, t } from '../i18n';
import { Chronicle } from '../ui/chronicle';
import { showTitle, showWelcome } from '../ui/moments';
import type { App } from './app';
import type { Clock } from './clock';
import type { Persist } from './persist';
import type { Session } from './session';
import { shareTown } from './share';

type MomentKind = 'phase' | 'firstWater' | 'complete';

export function laneOfEvent(e: GameEvent): Lane | undefined {
  if ('id' in e && typeof e.id === 'string' && e.id in TYPE) return TYPE[e.id as keyof typeof TYPE].lane;
  return undefined;
}

export class Controller {
  app!: App;
  chronicle: Chronicle;
  private queue: { kind: MomentKind; data: number }[] = [];
  private cur: { kind: MomentKind; data: number } | null = null;
  private wasPlaying = false;
  private foundPending = false;
  private lastInput = performance.now();
  private lastDraw = 0;
  private lastFrame = performance.now();
  private lastAmb = 0;
  private welcomeOpen = false;
  closedFound = false;

  constructor(public session: Session, public scene: SceneApi, public audio: AudioApi, public clock: Clock, public persist: Persist) {
    this.chronicle = new Chronicle(session.game);
    session.on((evs) => this.onEvents(evs));
  }

  get game() { return this.session.game; }
  get city() { return this.session.city; }

  attach(app: App) {
    this.app = app;
    this.chronicle.onLine = (e) => app.story.chronicle(e);
    // big moments that were queued or playing when the page closed play again (M2)
    const pending = this.game.meta.momentsPending ?? [];
    this.game.meta.momentsPending = [];
    const v = app.view(performance.now() / 1000);
    for (const p of pending) {
      if (p.kind !== 'phase' && p.kind !== 'firstWater' && p.kind !== 'complete') continue;
      if (p.kind === 'complete' && !this.city.complete) continue;
      const before = this.queue.length;
      this.push(p.kind, p.data);
      if (this.queue.length === before) continue;
      this.scene.onEvent(p.kind === 'phase' ? { type: 'phase', phase: p.data } : { type: p.kind }, v);
      if (p.kind === 'complete') this.foundPending = true;
    }
  }

  private onEvents(evs: GameEvent[]) {
    const v = this.app.view(performance.now() / 1000);
    for (const e of evs) {
      this.scene.onEvent(e, v);
      this.audio.event(e, laneOfEvent(e));
      switch (e.type) {
        case 'phase': if (e.phase >= 2) this.push('phase', e.phase); break;
        case 'firstWater': this.push('firstWater', 0); break;
        case 'complete':
          this.push('complete', 0);
          this.foundPending = true;
          if (!this.game.meta.hints.backupTown1) { this.game.meta.hints.backupTown1 = 1; this.game.meta.hints.backupDot = 1; }
          break;
        case 'first':
          if (e.id === 'carrier') this.firstCarrier();
          break;
        default: break;
      }
    }
    this.app.story.events(evs);
    this.chronicle.events(evs);
  }

  private push(kind: MomentKind, data: number) {
    if (this.queue.some((q) => q.kind === kind) || this.cur?.kind === kind) return;
    this.queue.push({ kind, data });
    const pend = this.game.meta.momentsPending;
    if (!pend.some((q) => q.kind === kind)) pend.push({ kind, data });
  }

  /** iOS: the home-screen note waits in the book (About); the seal gets a water dot once. */
  private firstCarrier() {
    const g = this.game;
    const ua = navigator.userAgent;
    const ios = /iP(hone|od|ad)/.test(ua) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
    const standalone = (navigator as Navigator & { standalone?: boolean }).standalone === true || window.matchMedia('(display-mode: standalone)').matches;
    if (ios && !standalone && !g.meta.hints.ios) {
      g.meta.hints.ios = 1;
      g.meta.hints.backupDot = 1;
    }
  }

  onCopyCode: (() => void) | null = null;

  /** Economy steps from real time. */
  pump() {
    const r = this.clock.advance(Date.now());
    if (r.away > 0) this.away(r.away, false);
    for (let i = 0; i < r.ticks; i++) this.afterTick();
    if (r.ticks > 0) {
      const c = this.city;
      this.audio.income(income(c), lanes(c).bottleneck);
      const now = performance.now();
      if (now - this.lastAmb > 1000) {
        this.lastAmb = now;
        this.audio.ambience({ delivered: lanes(c).D, phase: phaseOf(c), night: this.app.view(now / 1000).night === 1, raining: raining(c), townSize: c.count.house + c.count.alley * 4 + c.count.market * 12 });
      }
      this.app.refresh();
    }
  }

  private afterTick() {
    this.session.step();
    this.app.story.tick();
    this.chronicle.tick(this.game.settings.alwaysDay || this.game.settings.fewerEffects);
    for (const id of newAchievements(this.game)) this.chronicle.add('chronicle.achievement', { name: `@achievement.${id}.name` });
  }

  /** Hidden tab, closed page, sleep: first 10 min full, then bands; no purchases (8.6). */
  away(seconds: number, closed: boolean) {
    if (!(seconds > 0)) return;
    const g = this.game;
    const c = g.city;
    const hasForemen = c.upgrades.some((u) => u === 'foremanS' || u === 'foremanC' || u === 'foremanT' || u === 'masterBuilder');
    const r = applyAway(c, seconds);
    this.clock.reset();
    this.session.emit([]);
    if (seconds > 3 * 86400) g.meta.hints.backupDot = 1;
    if (seconds < 600 || r.total <= 0) return;
    const hidden = !closed && seconds >= 1800 && hasForemen && (g.meta.hints.foremenHidden ?? 0) < 3;
    if (hidden) g.meta.hints.foremenHidden = (g.meta.hints.foremenHidden ?? 0) + 1;
    this.chronicle.add('chronicle.welcome', { time: duration(seconds) });
    this.app.story.away();
    if (this.welcomeOpen) return;
    this.welcomeOpen = true;
    const target = savingTarget(c);
    showWelcome(r, {
      foremenHidden: hidden,
      target: target ? { name: t(`upgrade.${target}.name`), run: () => this.goToSaving() } : undefined,
    }, () => { this.welcomeOpen = false; });
  }

  /** Welcome letter: to the saving target, the jug buys it when the coins suffice (on a press). */
  private goToSaving() {
    const id = savingTarget(this.city);
    if (!id) return;
    this.scene.focus({ kind: 'upgrade', id });
    this.app.refresh(true);
    const j = this.app.root.querySelector<HTMLElement>('.jugbtn:not([hidden])');
    j?.focus();
  }

  /** requestAnimationFrame loop with frame cap (30/60 fps) and idle mode (5.5). */
  frame(ts: number) {
    const g = this.game;
    const idle = ts - this.lastInput;
    let fps: number = g.settings.fps;
    if (idle > 120_000) fps = 15;
    else if (idle > 30_000 && this.app.device() === 'desktop') fps = Math.min(fps, 30);
    if (ts - this.lastDraw < 1000 / fps - 3) return;
    this.lastDraw = ts;
    this.pump();
    const dt = Math.min(0.1, (ts - this.lastFrame) / 1000);
    this.lastFrame = ts;
    const v = this.app.view(ts / 1000);
    this.app.frame(v, dt);
    this.moments();
    this.app.refresh();
  }

  input() {
    this.lastInput = performance.now();
  }

  /** Renderer moments (camera rides): bookkeeping for replay after a reload (M2). Texts: story.ts. */
  private moments() {
    const playing = this.scene.momentPlaying();
    const seen = this.game.meta.momentsSeen;
    if (playing && !this.wasPlaying) this.cur = this.queue.shift() ?? null;
    if (!playing && this.wasPlaying) {
      if (this.cur && !seen.includes(this.cur.kind)) seen.push(this.cur.kind);
      const k = this.cur;
      if (k) {
        const pend = this.game.meta.momentsPending;
        const i = pend.findIndex((q) => q.kind === k.kind);
        if (i >= 0) pend.splice(i, 1);
      }
      this.cur = null;
      this.persist.save();
    }
    this.wasPlaying = playing;
    if (!playing && this.foundPending && this.city.complete && !this.queue.length && !this.app.story.busy()) {
      this.foundPending = false;
      if (!this.titleShown) this.openFound();
    }
  }

  private titleShown = false;

  skipMoment() {
    if (this.cur && this.game.meta.momentsSeen.includes(this.cur.kind)) this.scene.skipMoment();
  }

  /** Title sheet with the wax seal (town complete). After the first league town: "Finis". */
  openFound() {
    this.foundPending = false;
    if (!this.city.complete || this.titleShown) return;
    this.titleShown = true;
    const finis = this.city.nr === 7 && !this.game.meta.momentsSeen.includes('beat:ending');
    const show = () => showTitle(this.game, {
      found: () => this.doFound(),
      keep: () => { this.titleShown = false; if (finis) this.scene.setCamera?.({ kind: 'play' }); },
      share: () => this.share(false),
    }, finis);
    if (finis) {
      this.game.meta.momentsSeen.push('beat:ending');
      if (this.scene.playEnding) this.playEnding(show);
      else show();
    } else show();
  }

  /** The end (plan v2 a.7, review 2 M6): a clean plate over the ride through the seven landscapes, the
   *  name of each landscape as it passes, the caption and, one by one, the three closing lines. */
  private playEnding(show: () => void) {
    const root = this.app.root;
    const cap = this.app.caption;
    const label = document.createElement('p');
    label.className = 'end-land';
    label.setAttribute('aria-hidden', 'true');
    this.app.plate.plate.append(label);
    root.classList.add('ending');
    cap.hideLine();
    cap.caption(t('story.ending.caption'), { initial: true });
    const timers = ['story.ending.l1', 'story.ending.l2', 'story.ending.l3'].map((k, i) => window.setTimeout(() => cap.caption(t(k), { append: true, small: true }), 3500 + i * 2500));
    const scene = this.scene as SceneApi & { endingLand?: () => string | null };
    let last = '';
    const tick = window.setInterval(() => {
      const l = scene.endingLand?.() ?? null;
      const s = l ? t(`land.${l}.name`) : '';
      if (s !== last) { last = s; label.textContent = s; }
    }, 120);
    this.scene.playEnding!(this.app.view(performance.now() / 1000), () => {
      window.clearInterval(tick);
      for (const tm of timers) window.clearTimeout(tm);
      label.remove();
      root.classList.remove('ending');
      cap.closeCaption(false);
      show();
    });
  }

  doFound() {
    const g = this.game;
    const before = g.city.nr;
    found(g);
    this.chronicle.reset(g);
    this.chronicle.add(before >= 6 ? 'chronicle.found.league' : `chronicle.found.${g.city.land}`);
    this.persist.save();
    // the scene and lists start over with the new town
    window.location.reload();
  }

  share(portrait: boolean) {
    const v = this.app.view(performance.now() / 1000);
    void shareTown(this.scene, v, this.game, portrait || this.app.device() === 'phone');
  }

  /** Tap on the stage that is not crank or drag. */
  stageTap(tg: HitTarget | null) {
    if (this.scene.momentPlaying()) { this.skipMoment(); return; }
    if (!tg) return;
    const hand = this.app.hand;
    switch (tg.kind) {
      case 'house':
        if (hand.holding()) hand.carry(tg);
        break;
      case 'thirst': case 'inaug': hand.carry(tg, true); break;
      case 'leak': this.event((ev) => fixLeak(this.city, tg.id, ev)); break;
      case 'cloud': this.event((ev) => catchCloud(this.city, ev)); break;
      default: break;
    }
  }

  /** Legend letter, edge mark or "Now in town": camera there (0.3 s) and handle it (e.9). */
  activate(tg: HitTarget) {
    this.input();
    this.scene.focus(tg);
    if (tg.kind === 'thirst' || tg.kind === 'inaug') this.app.hand.carry(tg, true);
    else this.stageTap(tg);
    this.app.refresh(true);
  }

  private event(run: (ev: GameEvent[]) => boolean) {
    const ev: GameEvent[] = [];
    run(ev);
    this.session.emit(ev);
  }
}
