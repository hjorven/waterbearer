// Start, loop and wiring (design 8.3).
import './styles/base.css';
import './styles/layout.css';
import './styles/parts.css';
import './styles/overlays.css';
import { createScene } from './render/scene';
import { createAudio } from './audio/engine';
import { newGame, type Game, type Settings } from './core/state';
import { detectLang, setFullNumbers, setLang, t, type Lang } from './i18n';
import { keepCorrupt, load, KEY, KEY_DEBUG, KEY_PREV, write, type LoadResult } from './save/storage';
import { exportFile, exportFileName, exportText, importText, preview } from './save/exportimport';
import { applyPalette } from './ui/colors';
import { h, toggle } from './ui/dom';
import { blocker } from './ui/blockers';
import { openMenu } from './ui/menu';
import { createApp } from './game/app';
import { Clock } from './game/clock';
import { Controller } from './game/controller';
import { installKeys } from './game/keys';
import { acquireLock, Persist, stealLock } from './game/persist';
import { Session } from './game/session';
import { download } from './game/share';
import { registerSW } from './pwa/register';
import { installDebug } from './debug/bar';

declare const __APP_VERSION__: string;
const VERSION = typeof __APP_VERSION__ === 'string' ? __APP_VERSION__ : 'dev';

function supported(): boolean {
  return 'OffscreenCanvas' in window && typeof CSS !== 'undefined' && CSS.supports('height', '1dvh');
}

function standalone(): boolean {
  return (navigator as Navigator & { standalone?: boolean }).standalone === true || window.matchMedia('(display-mode: standalone)').matches;
}

async function boot() {
  const appEl = document.getElementById('app')!;
  if (!supported()) {
    document.getElementById('update')!.hidden = false;
    document.getElementById('update')!.classList.add('show');
    appEl.hidden = true;
    return;
  }
  const params = new URLSearchParams(location.search);
  const debug = params.get('debug') === '1';
  setLang(detectLang(null, location.search, navigator.languages ?? [navigator.language]));

  let current: Game | null = null;
  const persist = new Persist(() => current!);
  const lost = () => {
    persist.save();
    persist.stopped = true;
    blocker(t('hint.otherTab'), '', [{ label: t('hint.playHere'), primary: true, run: () => void stealLock().then(() => window.setTimeout(() => location.reload(), 300)) }]);
  };
  if (!(await acquireLock(lost))) {
    persist.stopped = true;
    blocker(t('hint.otherTab'), '', [{ label: t('hint.playHere'), primary: true, run: () => void stealLock().then(() => window.setTimeout(() => location.reload(), 300)) }]);
    return;
  }

  let res: LoadResult = debug ? load(persist.kv, KEY_DEBUG) : load(persist.kv);
  if (debug && res.status === 'none') res = load(persist.kv);
  if (res.status === 'newer') {
    persist.stopped = true;
    blocker(t('hint.newerSave'), '', [{ label: t('hint.newVersion'), primary: true, run: () => location.reload() }]);
    return;
  }
  if (res.status === 'corrupt') {
    // both saves unreadable: keep the raw text first, show it, then start new (M3)
    keepCorrupt(persist.kv, res.raw);
    await corruptStart(res.raw.join('\n'));
  }
  const loaded = res.status === 'ok' || res.status === 'prev';
  if (!loaded && standalone() && !debug) {
    const choice = await standaloneStart();
    if (choice) { current = choice; }
  }
  const game: Game = current ?? (loaded ? (res as { game: Game }).game : newGame());
  current = game;
  if (debug) game.debug = true;
  const lang: Lang = detectLang(game.settings.lang, location.search, navigator.languages ?? [navigator.language]);
  setLang(lang);

  const session = new Session(game);
  const canvas = h('canvas', { id: 'scene' });
  const scene = createScene(canvas);
  const audio = createAudio();
  const clock = new Clock();
  const ctl = new Controller(session, scene, audio, clock, persist);
  let closeMenu: (() => void) | null = null;

  const applySettings = () => {
    const s = game.settings;
    setFullNumbers(s.numberFormat === 'full');
    applyPalette(document.documentElement, s.water);
    toggle(document.documentElement, 'large', s.largeText);
    toggle(document.documentElement, 'no-motion', app ? app.reducedMotion() : s.motion === 'reduced');
    audio.setVolumes(s.sfx, s.ambience, s.muted);
    session.rev++;
  };
  const setSetting = <K extends keyof Settings>(k: K, v: Settings[K]) => {
    game.settings[k] = v;
    applySettings();
    persist.save();
  };
  const toggleSound = () => setSetting('muted', !game.settings.muted);
  const copyCode = async () => {
    try { await navigator.clipboard.writeText(exportText(game)); game.meta.hints.backupDot = 0; app.stage.notice(t('save.copied'), 2000); }
    catch { app.stage.notice(t('save.copyFailed'), 4000); }
  };
  ctl.onCopyCode = () => void copyCode();

  const menu = (start?: 'save') => {
    closeMenu = openMenu({
      game: () => game,
      share: () => ctl.share(true),
      version: VERSION,
      workshop: () => game.meta.towns > 0 || game.city.upgrades.length > 0,
      closed: () => { closeMenu = null; },
      settings: () => game.settings,
      set: setSetting,
      setLang: (l) => {
        game.settings.lang = l;
        persist.save();
        const u = new URL(location.href);
        u.searchParams.delete('lang');
        history.replaceState(null, '', u.toString());
        location.reload();
      },
      foremen: () => (['S', 'C', 'T'] as const).filter((l) => game.city.upgrades.includes(`foreman${l}`)),
      builder: () => game.city.upgrades.includes('masterBuilder'),
      lang: () => lang,
      exportText: () => exportText(game),
      exportFile: () => download(new Blob([exportFile(game)], { type: 'application/json' }), exportFileName()),
      exported: () => { game.meta.hints.backupDot = 0; persist.save(); },
      checkImport: (text) => {
        const r = importText(text);
        if (!r.ok) return { ok: false, msg: r.reason === 'newer' ? t('save.newer') : t('save.bad') };
        const p = preview(r.game);
        return {
          ok: true,
          preview: t('save.preview', { town: p.town, knowledge: p.knowledge }),
          apply: () => {
            r.game.savedAt = Date.now();
            r.game.hiddenAt = null;
            if (game.debug) r.game.debug = true;
            persist.stopped = true;
            write(persist.kv, r.game);
            location.reload();
          },
        };
      },
      protect: async () => !!(await navigator.storage?.persist?.().catch(() => false)),
      newGame: () => {
        const g = newGame();
        g.settings = game.settings;
        g.debug = game.debug;
        persist.stopped = true;
        try { persist.kv?.removeItem(game.debug ? KEY_DEBUG : KEY); persist.kv?.removeItem(game.debug ? KEY_DEBUG + ':prev' : KEY_PREV); } catch { /* blocked */ }
        write(persist.kv, g);
        location.reload();
      },
      backupDot: () => !!game.meta.hints.backupDot,
      lastSaved: () => persist.lastOk,
      saveNow: () => persist.save(),
    }, start);
  };

  const app = createApp(appEl, canvas, session, scene, audio, clock, {
    goal: (g) => {
      const tg = g.target;
      if (!tg) return;
      if (tg.kind === 'found') { ctl.openFound(); return; }
      if (tg.kind === 'well') scene.focus({ kind: 'well' });
      if (tg.kind === 'type' && tg.id) {
        scene.focus({ kind: 'type', id: tg.id as never });
        const lane = app.laneOf(tg.id as never);
        if (app.layout() === 'phone') { if (app.drawer.snap() === 'small') app.drawer.set('medium', false); app.list.setTab(lane, true); app.refresh(true); }
        app.list.flash(tg.id as never);
      }
      if (tg.kind === 'upgrade' && tg.id) scene.focus({ kind: 'upgrade', id: tg.id as never });
    },
    sound: () => { audio.unlock(); toggleSound(); },
    menu: () => menu(),
    found: () => ctl.openFound(),
    stageTap: (tg) => ctl.stageTap(tg),
    chip: (tg) => ctl.chip(tg),
    skipMoment: () => ctl.skipMoment(),
    input: () => ctl.input(),
    bought: () => { ctl.input(); app.refresh(true); },
    drawerChosen: (s) => setSetting('drawer', s),
  });
  ctl.attach(app);
  applySettings();
  installKeys(app, ctl, toggleSound);

  // phone drawer: the player's choice, else small until the first carrier
  app.drawer.set(game.settings.drawer ?? (game.city.count.carrier > 0 || game.meta.towns > 0 ? 'medium' : 'small'), false);

  if (res.status === 'prev') app.stage.notice(t('hint.prevLoaded'), 8000);
  if (res.status === 'blocked' || !persist.kv) app.stage.notice(t('hint.storageBlocked'), 0);
  persist.onProblem = (k) => app.stage.notice(k === 'quota' ? t('hint.quota') : t('hint.storageBlocked'), 0);

  // absence since the page was closed, hidden or discarded (8.6)
  if (loaded) {
    const start = game.hiddenAt ?? game.savedAt;
    game.hiddenAt = null;
    ctl.away((Date.now() - start) / 1000, true);
  }
  app.refresh(true);

  // audio unlock on a real gesture (6.4)
  for (const ev of ['pointerup', 'touchend', 'click', 'keydown']) window.addEventListener(ev, () => audio.unlock(), { passive: true, capture: true });
  window.setInterval(() => app.top.sound(audio.running() && !game.settings.muted), 500);
  app.top.sound(false);
  window.setInterval(() => app.top.menuDot(!!game.meta.hints.backupDot), 1000);

  document.addEventListener('visibilitychange', () => {
    if (document.hidden) {
      game.hiddenAt = Date.now();
      app.hand.cancel(performance.now() / 1000);
      persist.save();
      audio.suspend();
    } else {
      const start = game.hiddenAt;
      game.hiddenAt = null;
      clock.reset();
      if (start !== null) ctl.away((Date.now() - start) / 1000, false);
      audio.resume();
      app.refresh(true);
    }
  });
  window.addEventListener('pagehide', () => {
    if (game.hiddenAt === null) game.hiddenAt = Date.now();
    persist.save();
  });
  persist.start();
  const loop = (ts: number) => {
    requestAnimationFrame(loop);
    if (!document.hidden) ctl.frame(ts);
  };
  requestAnimationFrame(loop);
  window.setInterval(() => { if (!document.hidden) ctl.pump(); }, 1000);

  registerSW((s, run) => app.chron.notice(s, run));
  if (debug) installDebug(ctl, app, () => persist.save());
  void closeMenu;
}

/** Both saves are damaged: show the raw text with copy and download, then start a new game. */
function corruptStart(raw: string): Promise<void> {
  return new Promise((resolve) => {
    const ta = h('textarea', { readonly: true, 'aria-label': t('hint.corruptCode'), rows: '4' }) as HTMLTextAreaElement;
    ta.value = raw;
    const msg = h('p', { class: 'msg', role: 'status' });
    const box = h('div', { class: 'corrupt' }, ta, msg);
    const el = blocker(t('hint.corruptTitle'), t('hint.corruptText'), [
      { label: t('hint.corruptCopy'), run: () => {
        navigator.clipboard.writeText(raw).then(() => { msg.textContent = t('save.copied'); }, () => { ta.select(); msg.textContent = t('save.copyFailed'); });
      } },
      { label: t('hint.corruptFile'), run: () => download(new Blob([raw], { type: 'text/plain' }), `waterbearer-damaged-save-${new Date().toISOString().slice(0, 10)}.txt`) },
      { label: t('hint.corruptNew'), primary: true, run: () => { el.remove(); resolve(); } },
    ], box);
  });
}

/** Home-screen app started without a save: new game or paste the code from Safari (8.5). */
function standaloneStart(): Promise<Game | null> {
  return new Promise((resolve) => {
    const ta = h('textarea', { 'aria-label': t('save.importLabel'), placeholder: t('save.importLabel'), rows: '3' }) as HTMLTextAreaElement;
    const msg = h('p', { class: 'msg', role: 'status' });
    const box = h('div', {}, ta, msg);
    const el = blocker(t('hint.standaloneTitle'), t('hint.standaloneText'), [
      { label: t('save.newGame'), primary: true, run: () => { el.remove(); resolve(null); } },
      { label: t('hint.continueSafari'), run: () => {
        const r = importText(ta.value);
        if (!r.ok) { msg.textContent = t('save.bad'); ta.focus(); return; }
        r.game.savedAt = Date.now();
        r.game.hiddenAt = null;
        el.remove();
        resolve(r.game);
      } },
    ], box);
  });
}

void boot();
