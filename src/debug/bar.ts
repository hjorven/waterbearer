// Debug bar (8.10): ?debug=1. Time x10/x100, jump to a phase by giving coins and buying, give coins,
// trigger events, complete the town, found, show state. A touched save is marked and kept apart.
import { TYPES, UPGRADES } from '../core/config';
import { referenceBuys } from '../core/automation';
import { buyOne, buyUpgrade } from '../core/buy';
import { has, income, nextCost, upgradeCost } from '../core/economy';
import type { GameEvent } from '../core/events';
import { phaseOf } from '../core/phases';
import { defaultZoom } from '../render/camera';
import { t } from '../i18n';
import { h } from '../ui/dom';
import type { App } from '../game/app';
import type { Controller } from '../game/controller';

declare global {
  interface Window { __wb?: Record<string, unknown> }
}

export function installDebug(ctl: Controller, app: App, save: () => void) {
  const c = () => ctl.city;
  const touch = () => { ctl.game.debug = true; };
  const emit = (ev: GameEvent[]) => { ctl.session.emit(ev); app.refresh(true); };

  function give(n: number) {
    c().coins += n;
    c().life += n;
  }

  function jump(target: number) {
    touch();
    const city = c();
    const ev: GameEvent[] = [];
    if (!city.opened) city.opened = true;
    for (let i = 0; i < 6000 && phaseOf(city) < target; i++) {
      const inc = Math.max(income(city), 2);
      give(inc * 30 + 60);
      if (city.stats.buckets === 0) city.stats.buckets = 1;
      referenceBuys(city, ev, false);
      city.t += 30;
    }
    if (ev.length > 4000) ev.splice(0, ev.length - 4000);
    emit(ev);
  }

  function complete() {
    touch();
    const city = c();
    const ev: GameEvent[] = [];
    city.opened = true;
    for (const ty of TYPES) if (city.count[ty.id] === 0) { give(nextCost(city, ty.id) + 1); city.life += 1e12; buyOne(city, ty.id, ev); }
    for (const u of UPGRADES) if (u.kind !== 'final' && !has(city, u.id)) { give(upgradeCost(city, u) + 1); buyUpgrade(city, u.id, ev); }
    give(upgradeCost(city, 'treatment') + 1);
    buyUpgrade(city, 'treatment', ev);
    emit(ev);
    ctl.session.step();
  }

  function skipAll() {
    app.story.firstInput();
    app.caption.closeCaption(false);
    for (let i = 0; i < 10 && ctl.scene.momentPlaying(); i++) ctl.scene.skipMoment();
    const want = Math.min(ctl.scene.maxZoom(), defaultZoom(phaseOf(c()), app.device() === 'phone'));
    for (let i = 0; i < 9 && ctl.scene.zoomLevel() < want; i++) ctl.scene.zoomOut();
    for (let i = 0; i < 9 && ctl.scene.zoomLevel() > want; i++) ctl.scene.zoomIn();
  }

  const pre = h('pre', { hidden: true });
  const speeds = [1, 10, 100].map((s) => {
    const b = h('button', { type: 'button', 'aria-pressed': String(s === 1), text: `x${s}` });
    b.addEventListener('click', () => {
      if (s > 1) touch();
      ctl.clock.speed = s;
      speeds.forEach((x) => x.setAttribute('aria-pressed', String(x === b)));
    });
    return b;
  });
  const btn = (label: string, run: () => void) => {
    const b = h('button', { type: 'button', text: label });
    b.addEventListener('click', () => { run(); save(); });
    return b;
  };
  const title = h('button', { type: 'button', class: 'dbgt', text: `${t('debug.title')} · ${t('debug.marked')}` });
  const bar = h('div', { class: 'dbg', 'data-debug': '1' }, title, h('span', { text: t('debug.speed') }), ...speeds,
    h('span', { text: t('debug.phase') }), ...[1, 2, 3, 4, 5].map((n) => btn(String(n), () => jump(n))),
    btn(t('debug.coins'), () => { touch(); give(Math.max(1000, income(c()) * 600)); app.refresh(true); }),
    btn(t('debug.thirst'), () => { touch(); const city = c(); city.thirst = { id: city.nextId++, house: Math.floor(Math.random() * city.count.house), until: city.t + 60 }; emit([{ type: 'thirst', house: city.thirst.house }]); }),
    btn(t('debug.leak'), () => { touch(); const city = c(); const slot = city.leaks.length; city.leaks.push({ id: city.nextId++, t0: city.t, slot }); emit([{ type: 'leak', slot }]); }),
    btn(t('debug.cloud'), () => { touch(); const city = c(); city.cloud = { id: city.nextId++, until: city.t + 20, x: Math.random() }; emit([{ type: 'cloud' }]); }),
    btn(t('debug.complete'), complete),
    btn(t('debug.found'), () => { if (c().complete) ctl.doFound(); }),
    btn(t('debug.state'), () => {
      pre.hidden = !pre.hidden;
      const city = c();
      pre.textContent = JSON.stringify({ nr: city.nr, land: city.land, t: city.t, coins: Math.round(city.coins), phase: phaseOf(city), cistern: Math.round(city.cistern), count: city.count, upgrades: city.upgrades, knowledge: ctl.game.meta.knowledge }, null, 1);
    }),
    pre);
  title.addEventListener('click', () => bar.classList.toggle('min'));
  document.body.append(bar);
  window.__wb = { ctl, app, jump, complete, skipAll, give: (n: number) => { touch(); give(n); app.refresh(true); }, save, scene: ctl.scene };
}
