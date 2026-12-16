// Builds "Das Blatt" around the scene (plan v2 d, e) and keeps it in step with the game:
// plate, cartouche, chapter and chronicle line, caption field, meter, seal and bell, strip, book,
// sites, legend letters, banderoles, ghost hand. All purchases go through ui/shop.ts -> Session.
import { lanes, income } from '../core/economy';
import { goalsOf, phaseOf, type Goals } from '../core/phases';
import type { Game, Settings } from '../core/state';
import type { AudioApi } from '../audio/api';
import type { FigureId, HitTarget, SceneApi, SceneView } from '../render/api';
import { layout as worldLayout } from '../render/world';
import { rate, t } from '../i18n';
import { attr, h, text, toggle } from '../ui/dom';
import { bell as bellSvg, seal as sealSvg } from '../ui/ornament';
import { createPlate } from '../ui/plate';
import { createCartouche } from '../ui/cartouche';
import { createCaption } from '../ui/caption';
import { createMeter } from '../ui/meter';
import { BuyLock } from '../ui/lock';
import { Shop } from '../ui/shop';
import { createStrip, offerName } from '../ui/strip';
import { createJug, jugName } from '../ui/jug';
import { jugSheet, plateSheet, sheetOpen } from '../ui/platesheet';
import { createBook, type BookCtx, type Page } from '../ui/book';
import { createSites } from '../ui/sites';
import { createBanners, createLegend, eventLabel, openEvents } from '../ui/legend';
import { place } from '../ui/place';
import { Coach, type GhostAction } from '../ui/coach';
import { installInput, stageButtons } from '../ui/input';
import { bestKey, jugState, offers, type Offer, type OfferLane } from '../ui/offers';
import { chapterKey, nextStep, type Step } from '../ui/nextstep';
import { waterColour } from '../ui/colors';
import { isNight } from '../ui/chronicle';
import { setWorld } from '../ui/vigfallback';
import type { Clock } from './clock';
import { Hand } from './hand';
import type { Session } from './session';
import { Story } from './story';

export interface AppHooks extends Omit<BookCtx, 'game' | 'scene' | 'shop' | 'water' | 'crank' | 'carry' | 'carryLabel' | 'canCarry' | 'canCrank' | 'zoom' | 'events' | 'activate' | 'openSheet' | 'jugEl' | 'showWorkshop' | 'showQty' | 'closed' | 'pointKey'> {
  sound(): void;
  stageTap(target: HitTarget | null): void;
  activate(target: HitTarget): void;
  input(): void;
  title(): void;
  letter(nr: number): void;
  found(): void;
}

export function createApp(root: HTMLElement, canvas: HTMLCanvasElement, session: Session, scene: SceneApi, audio: AudioApi, clock: Clock, hooks: AppHooks) {
  const game = (): Game => session.game;
  const hand = new Hand(session, scene, audio, () => game().settings.largeSweetSpot);
  hand.help = () => game().meta.towns === 0 && session.city.nr === 1 && session.city.stats.buckets < 2;
  const plate = createPlate(root, scene, canvas);
  const lock = new BuyLock(scene);
  const shop = new Shop(session, audio, lock);
  const water = () => waterColour(game().settings.water).water;
  try { setWorld(worldLayout(session.city, Math.max(3, phaseOf(session.city)))); } catch { /* fallback vignettes without buildings */ }

  // ---- corners: seal (book) and bell (sound)
  const sealBtn = h('button', { type: 'button', class: 'corner seal-btn', 'aria-label': t('aria.book') }, sealSvg(), h('span', { class: 'corner-l', 'aria-hidden': 'true', text: t('ui.book') }));
  const bellEl = bellSvg();
  const bellBtn = h('button', { type: 'button', class: 'corner bell-btn muted', 'aria-label': t('aria.bell'), 'aria-pressed': 'false' }, bellEl);
  bellBtn.addEventListener('click', () => hooks.sound());

  // ---- cartouche, lines, caption, meter
  const cart = createCartouche();
  const folded = () => plate.compact() || plate.device() === 'phoneLandscape';
  const caption = createCaption(plate.live, cart, folded);
  const nowline = h('p', { class: 'nowline', hidden: true });
  const meter = createMeter();
  cart.chapter.addEventListener('click', () => { if (session.city.complete) hooks.title(); });
  const sb = stageButtons(t('ui.crankWell'));
  plate.plate.prepend(sb.el);
  plate.plate.append(cart.el, cart.chapter, caption.chron, nowline, sealBtn, bellBtn, meter.el, caption.field, caption.card);
  plate.keepClearOf(cart.el, cart.chapter, caption.chron, nowline, meter.el, sealBtn, bellBtn);

  // ---- jug (two: strip and ledger foot), strip, book
  const pressJug = (el: HTMLElement) => {
    hooks.input();
    const s = jugState(game());
    const r = shop.jug();
    lock.bought();
    if (r === 'saving') {
      for (const j of jugs) j.wobble();
      audio.ui('wobble');
      caption.message(t('ui.savingLeft', { name: jugName(s, false), s: Number.isFinite(s.wait) ? s.wait : 0 }), 3);
    } else if (r === 'bought') {
      shop.after(true, s.upgrade ? `up:${s.id}` : `type:${s.id}`, 'jug', strip.plateOf(s.upgrade ? `up:${s.id}` : `type:${s.id}`) ?? el);
    } else shop.nope(el);
    refresh(true);
  };
  const holdJug = (el: HTMLElement) => {
    const s = jugState(game());
    jugSheet(s.id ? jugName(s, false) : null, s.kind === 'saving', () => dismissSaving(), el);
  };
  const coach = new Coach(game, caption.announce);
  // ---- the one next step (review 06 H5): line, manicule and ghost hand read the same answer
  let step: Step = { goal: null, key: null };
  let stepOk = false;
  /** Offers that are on screen as plates or ledger rows (same filter as strip and ledger). */
  const shownOffers = () => offers(game()).filter((o) => o.lane !== 'W' || coach.stage('workshop') || o.id === 'bucket' || o.id === 'yoke');
  function pointKey(): string | null {
    if (step.key) return step.key;
    return coach.stage('tags', offers(game()).length) ? bestKey(game()) : null;
  }

  const jugs = [
    createJug({ game, press: (el) => pressJug(el), hold: () => holdJug(jugs[0].el) }, 'instrip'),
    createJug({ game, press: (el) => pressJug(el), hold: () => holdJug(jugs[1].el) }, 'inledger'),
  ];
  const openSheet = (o: Offer, from: HTMLElement) => plateSheet(game(), o, shop, from);
  const plateSize = (): [number, number] => {
    const d = plate.device();
    if (d === 'tablet') return game().settings.largeText ? [104, 62] : [104, 62];
    if (d === 'phoneLandscape') return [62, 37];
    return plate.compact() ? [66, 40] : [78, 47];
  };
  const strip = createStrip({
    game, scene, shop, water,
    showTags: () => coach.stage('tags', offers(game()).length),
    showWorkshop: () => coach.stage('workshop'),
    reducedMotion: () => reducedMotion(),
    openSheet, plateSize,
    pointKey: () => pointKey(),
  }, jugs[0].el);
  root.append(strip.el);

  const evList = () => openEvents(session.city).map((e) => ({ target: e.target, label: eventLabel(e.kind, session.city, e.target) }));
  const book = createBook({
    ...hooks,
    game, scene, shop, water,
    crank: () => crankAll(),
    carry: () => carryDefault(),
    carryLabel: () => carryLabel(),
    canCarry: () => canCarry(),
    canCrank: () => hand.canCrank(),
    zoom: (d) => { hooks.input(); if (d > 0) scene.zoomIn(); else scene.zoomOut(); },
    events: evList,
    activate: (tg) => hooks.activate(tg),
    openSheet,
    jugEl: jugs[1].el,
    showWorkshop: () => coach.stage('workshop'),
    showQty: () => coach.stage('qty'),
    closed: () => { audio.ui('close'); },
    pointKey: () => pointKey(),
  });
  root.append(book.el);
  plate.sidePanels(book.el, strip.el);
  sealBtn.addEventListener('click', () => {
    hooks.input();
    audio.ui('open');
    if (book.el.classList.contains('modal')) book.open('ledger', sealBtn);
    else book.open('ledger');
  });

  // ---- world overlays
  const input = installInput(plate.canvas, scene, hand, {
    tap: (tg) => hooks.stageTap(tg),
    carry: (tg) => { if (hand.carry(tg)) coach.input(); },
    crankStart: () => crankStarted(),
    // review 2 M2: while a bucket is ready, a tap at the old woman (she stands at house 1) carries it
    // there; her line comes again only when nothing is being carried, and never twice in a row
    figure: (id: FigureId) => {
      if (hand.holding()) { if (id === 'oldWoman') hooks.stageTap({ kind: 'house', index: 0 }); return; }
      if (banners.active()) return;
      story.figureTapped(id);
    },
    input: () => { hooks.input(); coach.input(); },
    zoomAllowed: () => coach.stage('zoom'),
    skipCard: () => story.skipCard(),
  });
  const sites = createSites({ game, scene, shop, offers: () => offers(game()), gesture: input.gesture, plateSize: () => plate.worldBox() }, plate.over);
  const legend = createLegend({ scene, city: () => session.city, activate: (tg) => hooks.activate(tg), announce: caption.announce, plateSize: () => plate.worldBox() }, plate.over);
  const banners = createBanners({ scene, city: () => session.city }, plate.over);
  root.append(coach.el);

  const story = new Story(game, scene, {
    caption,
    say: (fig, s) => banners.say(fig, s),
    title: () => hooks.title(),
    letter: (nr) => hooks.letter(nr),
    reducedMotion: () => reducedMotion(),
  });

  // ---- actions
  function crankStarted() {
    coach.input();
    coach.funnel('crank');
    story.firstInput();
  }
  function crankAll() {
    hooks.input();
    if (hand.crankAll(performance.now() / 1000)) crankStarted();
  }
  function carryTarget(): HitTarget | null {
    const c = session.city;
    if (c.thirst) return { kind: 'thirst', id: c.thirst.id };
    if (c.inaug.length) return { kind: 'inaug', id: c.inaug[0].id };
    if (hand.holding()) return { kind: 'house', index: 0 };
    return null;
  }
  function carryLabel() {
    const tg = carryTarget();
    if (tg?.kind === 'thirst') return t('ui.carryThirsty');
    if (tg?.kind === 'inaug') { const i = session.city.inaug[0]; return t('ui.carryTo', { name: t(`build.${i.type}.short`) }); }
    return t('ui.carryHouse');
  }
  function canCarry() {
    return !!carryTarget() && !scene.busy() && hand.state !== 'carrying';
  }
  function carryDefault() {
    hooks.input();
    coach.input();
    const tg = carryTarget();
    if (!tg) return;
    hand.carry(tg, tg.kind !== 'house');
  }
  function dismissSaving() {
    const s = jugState(game());
    if (s.kind !== 'saving') return;
    session.dismissSaving();
    caption.message(t('ui.dismissed', { name: jugName(s, false) }), 3);
    refresh(true);
  }
  sb.crank.addEventListener('click', () => crankAll());
  sb.carry.addEventListener('click', () => carryDefault());

  // ---- device classes
  const modalBook = () => { const d = plate.device(); return d === 'phone' || d === 'tablet' || d === 'phoneLandscape'; };
  plate.onDevice(() => { book.setModal(modalBook()); refresh(true); });
  book.setModal(modalBook());

  function reducedMotion() {
    const m = game().settings.motion;
    return m === 'reduced' || (m === 'system' && window.matchMedia('(prefers-reduced-motion: reduce)').matches);
  }

  function view(nowS: number): SceneView {
    const c = session.city;
    const s: Settings = game().settings;
    const fill = hand.fill(nowS);
    const w = waterColour(s.water);
    return {
      city: c, flow: lanes(c), phase: phaseOf(c), incomePerSec: income(c), now: nowS,
      gameTime: c.t + clock.frac(),
      night: !s.alwaysDay && !s.fewerEffects && isNight(c.t) ? 1 : 0,
      palette: { water: w.water, hue: 38, paper: '#F6F1E6', ink: '#1E1A15' },
      reducedMotion: reducedMotion(), fewerEffects: s.fewerEffects, clearSurfaces: s.clearSurfaces,
      crank: fill === null ? null : { fill, sweetFrom: hand.sweetFrom() },
      holding: hand.state === 'holding' || hand.state === 'carrying' ? hand.held : null,
      ...plate.viewFields(),
      riverLevel: story.riverLevel(),
      look: { eventRings: false, siteMarks: true, labels: false, crankRing: true },
      sites: sites.types(),
      cast: { ...story.cast },
    };
  }

  // ---- refresh (lists, goals, stages): at most ~10 per second
  let lastRev = -1;
  let lastRefresh = 0;
  let goals: Goals | null = null;
  let lastBuyAt = performance.now();
  shop.onBought((key) => {
    lastBuyAt = performance.now();
    coach.funnel('buy');
    if (key === 'type:carrier') coach.funnel('carrier');
  });
  lock.onRelease(() => refresh(true));
  const baseTitle = document.title;
  let lastTitle = '';

  function refresh(force = false) {
    const nowMs = performance.now();
    if (!force && session.rev === lastRev && nowMs - lastRefresh < 1000) return;
    if (!force && nowMs - lastRefresh < 100) return;
    lastRev = session.rev;
    lastRefresh = nowMs;
    const g = game();
    const c = g.city;
    plate.setPhase(phaseOf(c));
    const st = (n: Parameters<Coach['stage']>[0]) => coach.stage(n);
    if (c.life > 0 || c.stats.buckets > 0) coach.funnel('coin');
    if (c.count.carrier > 0) coach.funnel('carrier');
    const hasStrip = st('strip');
    toggle(root, 'has-strip', hasStrip);
    strip.show(hasStrip && modalBook());
    toggle(root, 'has-book', hasStrip && !modalBook());
    meter.show(st('meter'));
    const chapterOn = st('chapter');
    cart.chapter.hidden = !chapterOn;
    const idle = (nowMs - lastBuyAt) / 1000;
    goals = goalsOf(c, idle);
    const shown = shownOffers();
    step = nextStep(g, shown, hand.holding(), idle);
    stepOk = !!step.key && shown.some((o) => o.key === step.key && o.ok);
    cart.update(goals, chapterKey(step, goals.chapter));
    toggle(cart.chapter, 'can-found', c.complete);
    {
      // the chronicle line never runs under the seal or the bell (fix 2: SE, phase 5)
      const chap = cart.chapter.hidden ? 0 : cart.chapter.offsetTop + cart.chapter.offsetHeight;
      const below = `${Math.round(Math.max(chap, sealBtn.offsetTop + sealBtn.offsetHeight) + 4)}px`;
      if (plate.plate.style.getPropertyValue('--below-chap') !== below) plate.plate.style.setProperty('--below-chap', below);
    }
    attr(cart.chapter, 'role', c.complete ? 'button' : null);
    attr(cart.chapter, 'tabindex', c.complete ? '0' : null);
    // the "Next" line: manicule, upright, under the chapter line while no chronicle line shows
    const nw = step.goal;
    let nowText = '';
    if (nw && chapterOn && !folded()) {
      if (nw.key === 'goal.now.saving') {
        const s = jugState(g);
        nowText = `${t('goal.now.saving1')} ${t('goal.now.saving2', { name: jugName(s, false), s: Number(nw.vars?.s ?? 0) })}`;
      } else if (nw.key === 'goal.now.next') {
        const id = String(nw.vars?.id);
        nowText = t('goal.now.next', { name: nw.vars?.kind === 'upgrade' ? t(`upgrade.${id}.name`) : t(`build.${id}.name`) });
      } else nowText = t(nw.key);
    }
    text(nowline, nowText ? `☞ ${nowText}` : '');
    nowline.hidden = !nowText;
    const locked = lock.active();
    if (hasStrip) {
      strip.update(locked);
      toggle(strip.qty, 'off', !st('qty'));
      toggle(strip.cyc, 'off', !st('qty'));
      toggle(strip.el, 'withqty', st('qty'));
      for (const j of jugs) j.update();
      toggle(root, 'has-jug', st('jug'));
    }
    book.update(locked);
    for (const k of ['sites', 'income', 'legends', 'zoom', 'workshop'] as const) st(k);
    text(sb.carry, carryLabel());
    sb.carry.disabled = !canCarry();
    sb.crank.disabled = !hand.canCrank();
    const inc = income(c);
    const title = inc > 0 ? `${t('ui.perSecond', { n: rate(inc) })} · ${t('game.title')}` : baseTitle;
    if (title !== lastTitle) { lastTitle = title; document.title = title; }
    const d = scene.describe();
    plate.canvas.setAttribute('role', 'img');
    plate.canvas.setAttribute('aria-label', t('aria.stage', { phase: t(`stage.${d.phase}`), houses: d.houses, arches: d.arches }));
  }

  // ---- ghost hand target
  function ghostAction(): { a: GhostAction; x: number; y: number } | null {
    const c = session.city;
    if (story.opening && performance.now() - startedAt < 400) return null;
    const rr = root.getBoundingClientRect();
    const at = (tg: HitTarget) => {
      const p = scene.screenPos(tg);
      if (!p) return null;
      const cr = plate.canvas.getBoundingClientRect();
      return { x: cr.left - rr.left + p.x, y: cr.top - rr.top + p.y };
    };
    const atEl = (el: HTMLElement | null) => {
      if (!el || !el.isConnected || el.offsetParent === null) return null;
      const b = el.getBoundingClientRect();
      return { x: b.left - rr.left + b.width / 2, y: b.top - rr.top + b.height / 2 };
    };
    let a: GhostAction | null = null;
    let p: { x: number; y: number } | null = null;
    if (c.thirst && coach.allowed('thirst')) { a = 'thirst'; p = at({ kind: 'thirst', id: c.thirst.id }); }
    else if (hand.holding()) {
      a = 'house';
      p = at({ kind: 'house', index: 0 });
      // review 2 N2: the fingertip on the door, not in the air over the roof
      const top = scene.screenPos({ kind: 'house', index: 0 });
      const box = top && (scene as { solids?: () => { x: number; y: number; w: number; h: number }[] }).solids?.().find((b) => b.x <= top.x && top.x <= b.x + b.w && Math.abs(b.y - top.y) < 6);
      if (p && box && top) p = { x: p.x, y: p.y + box.h * 0.72 };
    }
    else if (hand.state === 'idle' && c.stats.buckets === 0) { a = 'crank'; p = at({ kind: 'well' }); }
    else if (step.key && stepOk && c.count.carrier === 0) {
      // the hand shows the same plate as the line and the manicule
      a = 'buy';
      p = atEl(strip.plateOf(step.key)) ?? atEl(book.rowOf(step.key));
    }
    return a && p ? { a, ...p } : null;
  }

  const startedAt = performance.now();
  let sound = false;

  return {
    root, hand, shop, plate, book, strip, story, coach, caption, cart, meter, sites, legend,
    offersNow: () => offers(game()),
    canvas: plate.canvas,
    stagebtns: sb,
    sealBtn,
    bellBtn,
    device: () => plate.device(),
    view,
    refresh,
    reducedMotion,
    crankStarted,
    carryDefault,
    pressJug: () => pressJug(strip.el.hidden ? jugs[1].el : jugs[0].el),
    dismissSaving,
    goals: () => goals,
    openBook(p: Page) { book.open(p, sealBtn); },
    focusLane(l: OfferLane) {
      // the lane asked for, else the first lane that has an entry
      const all: OfferLane[] = [l, 'S', 'C', 'T', 'W'];
      const pick = (f: (x: OfferLane) => HTMLElement | null) => {
        for (const x of all) { const e = f(x); if (e && e.offsetParent !== null) return e; }
        return null;
      };
      if (!modalBook() && root.classList.contains('has-book')) {
        book.show('ledger');
        const e = pick((x) => book.firstOf(x));
        if (e) { e.focus(); return; }
      }
      const el = strip.el.hidden ? null : pick((x) => strip.firstOf(x));
      if (el) { el.focus(); el.scrollIntoView?.({ block: 'nearest', inline: 'start' }); return; }
      if (!root.classList.contains('has-strip') && !root.classList.contains('has-book')) return;
      book.open('ledger', sealBtn);
      window.setTimeout(() => pick((x) => book.firstOf(x))?.focus(), 50);
    },
    setSound(on: boolean) {
      if (on === sound) return;
      sound = on;
      toggle(bellBtn, 'muted', !on);
      attr(bellBtn, 'aria-pressed', String(on));
    },
    bookDot(on: boolean) { toggle(sealBtn, 'dot', on); },
    /** Every drawn frame. */
    frame(v: SceneView, dt: number) {
      scene.frame(v, dt);
      const c = session.city;
      meter.frame(c.coins + v.incomePerSec * clock.frac(), v.incomePerSec, coach.stage('income'));
      story.frame();
      // overlays: legends > signs > banderoles, clear of cartouche, lines, meter, corners
      const items = [
        ...legend.items(coach.stage('legends')),
        ...sites.items(coach.stage('sites') && !story.opening),
        ...banners.items(),
      ];
      const pr = plate.plate.getBoundingClientRect();
      const blocked = [cart.el, cart.chapter, caption.chron, nowline, meter.el, sealBtn, bellBtn, caption.field, caption.card]
        .filter((e) => !e.hidden && e.offsetParent !== null && !(e === caption.chron && !caption.lineShown()))
        .map((e) => { const b = e.getBoundingClientRect(); return { x: b.left - pr.left, y: b.top - pr.top, w: b.width, h: b.height }; });
      place(items, blocked, { w: pr.width, h: pr.height });
      const ga = sheetOpen() || book.el.classList.contains('open') ? null : ghostAction();
      coach.frame(ga?.a ?? null, ga ? { x: ga.x, y: ga.y } : null, reducedMotion());
      toggle(root, 'is-moment', scene.momentPlaying());
      toggle(root, 'opening', story.opening);
      toggle(root, 'cap-open', !caption.field.hidden);
    },
    offerName,
  };
}

export type App = ReturnType<typeof createApp>;
