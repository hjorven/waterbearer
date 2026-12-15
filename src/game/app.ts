// Builds the interface around the scene and keeps it in step with the game.
import { TYPE, type Lane } from '../core/config';
import { lanes, income } from '../core/economy';
import { phaseOf } from '../core/phases';
import type { AudioApi } from '../audio/api';
import type { SceneApi, SceneView } from '../render/api';
import { rate, t } from '../i18n';
import { h, toggle } from '../ui/dom';
import { createTopbar } from '../ui/topbar';
import { createGauges } from '../ui/gauges';
import { createBuildList } from '../ui/buildlist';
import { createUpgrades } from '../ui/upgrades';
import { createJug } from '../ui/jug';
import { createStage } from '../ui/stage';
import { createChips } from '../ui/chips';
import { createChronicleLine, isNight } from '../ui/chronicle';
import { createDrawer, createOverview } from '../ui/drawer';
import { waterColour } from '../ui/colors';
import type { Clock } from './clock';
import { Hand } from './hand';
import type { Session } from './session';

export type Layout = 'pc' | 'tabl' | 'tabp' | 'phone' | 'phonel';

export function layoutOf(w: number, hgt: number): Layout {
  if (hgt < 500) return 'phonel';
  if (w >= 1281) return 'pc';
  if (w >= 1000) return 'tabl';
  if (w >= 600) return 'tabp';
  return 'phone';
}

export interface AppHooks {
  goal(g: ReturnType<typeof import('../core/phases').goalOf>): void;
  sound(): void;
  menu(): void;
  found(): void;
  stageTap(target: import('../render/api').HitTarget | null): void;
  chip(target: import('../render/api').HitTarget): void;
  skipMoment(): void;
  input(): void;
  bought(ok: boolean): void;
  drawerChosen(s: 'small' | 'medium' | 'large'): void;
}

export function createApp(root: HTMLElement, canvas: HTMLCanvasElement, session: Session, scene: SceneApi, audio: AudioApi, clock: Clock, hooks: AppHooks) {
  const game = () => session.game;
  const hand = new Hand(session, scene, audio, () => game().settings.largeSweetSpot);
  let layout: Layout = layoutOf(window.innerWidth, window.innerHeight);
  let foundOpen = false;
  const flags = { rate: false, gauges: false, chips: false, previews: false, start: true };

  const top = createTopbar({ onGoal: (g) => hooks.goal(g), onSound: hooks.sound, onMenu: hooks.menu, onFound: hooks.found });
  const gauges = createGauges();
  const foremanOn = (l: Lane) => game().settings.foremen[l];
  const jug = createJug(session, { pressed: (r) => { audio.ui(r === 'saving' ? 'wobble' : 'click'); hooks.bought(r === 'bought'); }, foremanOn });
  const list = createBuildList(session, {
    qty: () => jug.qty(),
    bought: (ok) => { audio.ui(ok ? 'click' : 'wobble'); hooks.bought(ok); },
    layout: () => layout,
    previews: () => flags.previews,
    gaugesShown: () => flags.gauges,
    foremanLane: (l) => foremanOn(l) && session.city.upgrades.includes(l === 'S' ? 'foremanS' : l === 'C' ? 'foremanC' : 'foremanT'),
  });
  const ups = createUpgrades(session, (ok) => { audio.ui(ok ? 'click' : 'wobble'); hooks.bought(ok); });
  const stage = createStage(scene, hand, canvas, {
    tap: hooks.stageTap,
    carry: (tg) => hand.carry(tg),
    skipMoment: hooks.skipMoment,
    input: hooks.input,
  });
  const chips = createChips(hooks.chip, () => layout === 'phone' || layout === 'phonel');
  const chron = createChronicleLine(() => layout === 'phone');
  stage.el.append(chron.el, chips.el);
  const side = h('aside', { class: 'side', 'aria-label': t('ui.upgrades') });
  let tab: Lane | 'up' = 'S';
  const drawer = createDrawer(root, side, {
    chosen: (s) => hooks.drawerChosen(s),
    tab: (k) => {
      tab = k;
      if (k !== 'up') list.setTab(k, true);
      ups.setAll(k === 'up');
      session.rev++;
    },
  });
  side.append(drawer.grip, gauges.el, drawer.tabs, ups.el, list.el, jug.el);
  const overview = createOverview(scene);
  const main = h('main', { class: 'main' }, stage.el, side);
  root.append(top.el, overview.el, main, chron.live);

  function setLayout() {
    layout = layoutOf(window.innerWidth, window.innerHeight);
    root.dataset.layout = layout;
    drawer.relayout();
  }
  setLayout();

  const ro = new ResizeObserver(() => {
    const r = canvas.getBoundingClientRect();
    scene.resize(Math.max(1, Math.round(r.width)), Math.max(1, Math.round(r.height)), window.devicePixelRatio || 1);
  });
  ro.observe(canvas);
  window.addEventListener('resize', setLayout);

  function reducedMotion() {
    const m = game().settings.motion;
    return m === 'reduced' || (m === 'system' && window.matchMedia('(prefers-reduced-motion: reduce)').matches);
  }

  function view(nowS: number): SceneView {
    const c = session.city;
    const s = game().settings;
    const fill = hand.fill(nowS);
    const w = waterColour(s.water);
    return {
      city: c, flow: lanes(c), phase: phaseOf(c), incomePerSec: income(c), now: nowS,
      gameTime: c.t + clock.frac(),
      night: !s.alwaysDay && !s.fewerEffects && isNight(c.t) ? 1 : 0,
      palette: { water: w.water, hue: w.hue },
      reducedMotion: reducedMotion(), fewerEffects: s.fewerEffects, clearSurfaces: s.clearSurfaces,
      crank: fill === null ? null : { fill, sweetFrom: hand.sweetFrom() },
      holding: hand.state === 'holding' || hand.state === 'carrying' ? hand.held : null,
      mobile: layout === 'phone',
      uiOccludeBottom: layout === 'phone' && !flags.start ? drawer.height() : 0,
    };
  }

  /** Progressive disclosure (4.6). */
  function disclose() {
    const g = game();
    const c = g.city;
    const vet = g.meta.towns > 0;
    const sold = c.stats.buckets > 0 || c.count.carrier > 0 || c.upgrades.length > 0;
    flags.start = !vet && !sold;
    flags.rate = vet || sold;
    flags.gauges = vet || c.count.carrier > 0;
    flags.chips = vet || phaseOf(c) >= 2;
    flags.previews = vet || c.count.carrier > 0;
    toggle(root, 'd-start', flags.start);
    toggle(root, 'd-rate', flags.rate);
    toggle(root, 'd-gauges', flags.gauges);
    toggle(root, 'd-chips', flags.chips);
  }

  let lastRev = -1;
  let lastRefresh = 0;
  let lastNeck: Lane | null = null;
  let lastTitle = '';
  const baseTitle = document.title;

  /** Tab title with the income, so a background tab shows how the town does (+1.14K/s · Waterbearer). */
  function setTitle(inc: number) {
    const s = inc > 0 ? `${t('ui.perSecond', { n: rate(inc) })} · ${t('game.title')}` : baseTitle;
    if (s !== lastTitle) { lastTitle = s; document.title = s; }
  }
  function refresh(force = false) {
    const nowMs = performance.now();
    if (!force && session.rev === lastRev && nowMs - lastRefresh < 1000) return;
    if (!force && nowMs - lastRefresh < 90) return;
    lastRev = session.rev;
    lastRefresh = nowMs;
    const c = session.city;
    const wasStart = flags.start;
    disclose();
    if (wasStart !== flags.start) drawer.relayout();
    const f = lanes(c);
    gauges.update(f);
    ups.update();
    list.update();
    jug.update();
    top.update(c, foundOpen);
    const neck = flags.gauges ? f.bottleneck : null;
    // first change of the bottleneck after the first carrier: say once what it means
    const hints = game().meta.hints;
    if (neck && lastNeck && neck !== lastNeck && !hints.bottleneck) {
      hints.bottleneck = 1;
      gauges.hint(t('hint.bottleneck'));
    }
    lastNeck = neck;
    setTitle(income(c));
    if (tab !== 'up') tab = list.tab();
    drawer.showTab(flags.gauges ? tab : 'S', neck, (l) => list.laneVisible(l));
    toggle(side, 'pre', !flags.gauges);
    const d = scene.describe();
    stage.cv.setAttribute('aria-label', t('aria.stage', { phase: t(`stage.${d.phase}`), houses: d.houses, arches: d.arches }));
  }

  return {
    root, hand, top, list, ups, jug, stage, chips, chron, drawer, overview, canvas,
    layout: () => layout,
    flags,
    view,
    refresh,
    reducedMotion,
    setFoundOpen(v: boolean) { foundOpen = v; session.rev++; },
    /** Every drawn frame. */
    frame(v: SceneView, dt: number, nowMs: number) {
      scene.frame(v, dt);
      const inc = v.incomePerSec;
      top.frame(session.city.coins + inc * clock.frac(), inc);
      if (flags.chips) chips.frame(session.city, v.gameTime);
      if (layout === 'phone') overview.frame(v, nowMs);
      stage.frame(hand.state === 'holding');
      toggle(root, 'is-moment', scene.momentPlaying());
    },
    laneOf: (id: keyof typeof TYPE) => TYPE[id].lane,
  };
}

export type App = ReturnType<typeof createApp>;
