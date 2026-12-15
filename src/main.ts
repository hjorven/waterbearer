// Start, loop and wiring (design 8.3).
import './styles/tokens.css';
import './styles/plate.css';
import './styles/parts.css';
import './styles/book.css';
import './styles/moments.css';
import { createScene } from './render/scene';
import { createAudio } from './audio/engine';
import { newGame, type Game, type Settings } from './core/state';
import { detectLang, setFullNumbers, setLang, t, type Lang } from './i18n';
import { keepCorrupt, load, KEY, KEY_DEBUG, KEY_PREV, write, type LoadResult } from './save/storage';
import { exportFile, exportFileName, exportText, importText, preview } from './save/exportimport';
import { applyPalette } from './ui/colors';
import { h, toggle } from './ui/dom';
import { blocker } from './ui/blockers';
import { showLetter } from './ui/moments';
import { markUi2New } from './save/migrate';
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

/** Plan v2 f: Safari/iOS 15.4, Chrome/Edge 108, Firefox 101. OffscreenCanvas is optional (main-thread tiles). */
function supported(): boolean {
  return typeof CSS !== 'undefined' && CSS.supports('height', '1dvh') && typeof structuredClone === 'function';
}

/** Wait for the two preloaded fonts, at most 800 ms, before the plate prints in (plan v2 d.3). */
async function fontsReady() {
  const f = document.fonts;
  if (!f?.load) return;
  await Promise.race([
    Promise.all([f.load('400 17px "EB Garamond"'), f.load('400 21px "IM Fell French Canon"')]).catch(() => undefined),
    new Promise((r) => window.setTimeout(r, 800)),
  ]);
}

function standalone(): boolean {
  return (navigator as Navigator & { standalone?: boolean }).standalone === true || window.matchMedia('(display-mode: standalone)').matches;
}

async function boot() {
  const appEl = document.getElementById('game')!;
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
  if (!loaded && !current) markUi2New(game);
  current = game;
  if (debug) game.debug = true;
  const lang: Lang = detectLang(game.settings.lang, location.search, navigator.languages ?? [navigator.language]);
  setLang(lang);

  const session = new Session(game);
  const canvas = h('canvas', { class: 'world' });
  const scene = createScene(canvas);
  const audio = createAudio();
  const clock = new Clock();
  const ctl = new Controller(session, scene, audio, clock, persist);
  await fontsReady();

  const applySettings = () => {
    const s = game.settings;
    setFullNumbers(s.numberFormat === 'full');
    applyPalette(document.documentElement, s.water);
    toggle(document.documentElement, 'large', s.largeText);
    toggle(document.documentElement, 'no-motion', app ? app.reducedMotion() : s.motion === 'reduced');
    toggle(document.documentElement, 'clear', s.clearSurfaces);
    // review 2 M12 (plan v2 f): no sound before the player chose it with the bell (or the book's switch);
    // a tap on the well or any other button never starts it
    audio.setVolumes(s.sfx, s.ambience, s.muted || !game.meta.hints.soundOn);
    session.rev++;
  };
  const setSetting = <K extends keyof Settings>(k: K, v: Settings[K]) => {
    if (k === 'muted' && v === false) game.meta.hints.soundOn = 1;
    game.settings[k] = v;
    applySettings();
    persist.save();
  };
  // the bell starts struck through; the first tap switches sound on (not over), plan v2 f
  const toggleSound = () => {
    const on = !!game.meta.hints.soundOn && !game.settings.muted;
    setSetting('muted', on);
    if (!on) audio.unlock();
  };

  const app = createApp(appEl, canvas, session, scene, audio, clock, {
    sound: () => toggleSound(),
    stageTap: (tg) => ctl.stageTap(tg),
    activate: (tg) => ctl.activate(tg),
    input: () => ctl.input(),
    title: () => ctl.openFound(),
    letter: (nr) => showLetter(nr, () => app.refresh(true)),
    found: () => ctl.doFound(),
    share: () => ctl.share(true),
    version: VERSION,
    debug,
    settings: () => game.settings,
    soundOff: () => game.settings.muted || !game.meta.hints.soundOn,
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
    hintsOff: () => !!game.meta.hints['ghost.off'],
    setHintsOff: (v) => { if (v) game.meta.hints['ghost.off'] = 1; else delete game.meta.hints['ghost.off']; persist.save(); },
    turnHint: () => window.innerHeight < 360 && window.innerWidth > window.innerHeight,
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
      markUi2New(g);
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
  });
  ctl.attach(app);
  applySettings();
  installKeys(app, ctl, toggleSound);

  if (res.status === 'prev') app.caption.message(t('hint.prevLoaded'), 8);
  if (res.status === 'blocked' || !persist.kv) app.caption.message(t('hint.storageBlocked'), 10);
  persist.onProblem = (k) => app.caption.message(k === 'quota' ? t('hint.quota') : t('hint.storageBlocked'), 10);

  // absence since the page was closed, hidden or discarded (8.6)
  if (loaded) {
    const start = game.hiddenAt ?? game.savedAt;
    game.hiddenAt = null;
    ctl.away((Date.now() - start) / 1000, true);
  }
  app.story.start();
  app.refresh(true);
  appEl.classList.add('printed');

  // audio unlock on a real gesture: pointerdown and pointerup/click (WebKit), keys (plan v2 f)
  for (const ev of ['pointerdown', 'pointerup', 'touchend', 'click', 'keydown']) window.addEventListener(ev, () => audio.unlock(), { passive: true, capture: true });
  window.setInterval(() => app.setSound(audio.running() && !game.settings.muted && !!game.meta.hints.soundOn), 300);
  app.setSound(false);
  window.setInterval(() => app.bookDot(!!game.meta.hints.backupDot), 1000);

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

  registerSW((s, run) => { app.caption.message(s, 12); app.sealBtn.addEventListener('click', run, { once: true }); });
  if (debug) installDebug(ctl, app, () => persist.save());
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
