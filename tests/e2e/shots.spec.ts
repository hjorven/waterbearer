// Screenshots of the work order's list (out/shots/<device>-<lang>-<shot>.png), English and German.
// Each shot starts from a fresh page; states are reached through the debug bar.
import { test, type Page } from '@playwright/test';
import { LANGS, crankAndCarry, entry, open, reach, safeAreas, settle, shot, thirst } from './helpers';

type Shot = (page: Page) => Promise<void>;
const W = (page: Page, ms: number) => page.waitForTimeout(ms);
const ev = (page: Page, fn: string) => page.evaluate(fn);

const SHOTS: Record<string, Shot> = {
  'opening-0s': (p) => W(p, 250),
  'opening-4s': (p) => W(p, 4000),
  'opening-8s-ghost': (p) => W(p, 6600),
  'opening': (p) => W(p, 4000),
  'first-coin': async (p) => { await crankAndCarry(p); await W(p, 400); },
  'first-plate': async (p) => { for (let i = 0; i < 12 && !(await ev(p, 'window.__wb.ctl.city.coins >= 5')); i++) await crankAndCarry(p); await W(p, 600); },
  'minute3-carrier': async (p) => {
    await ev(p, "(() => { const w = window.__wb; w.app.story.firstInput(); w.give(40); const o = w.app.offersNow().find((x) => x.id === 'carrier'); if (o) w.app.shop.buy(o, 'test', null, 1); w.give(30); const o2 = w.app.offersNow().find((x) => x.id === 'carrier'); if (o2) w.app.shop.buy(o2, 'test', null, 1); })()");
    await W(p, 6000);
  },
  'chapter2-card': async (p) => { await ev(p, 'window.__wb.app.story.firstInput()'); await ev(p, 'window.__wb.jump(2)'); await p.locator('.chcard:not([hidden])').waitFor({ timeout: 20_000 }).catch(() => {}); await W(p, 400); },
  'p2-thirsty': async (p) => { await reach(p, 'p2thirst'); await thirst(p); await W(p, 1200); },
  'p2-great-channel-site': async (p) => { await reach(p, 'great3'); await W(p, 800); },
  'p3': async (p) => { await reach(p, 'p3'); await W(p, 800); },
  'p3-events-max': async (p) => { await reach(p, 'p3events'); await W(p, 1200); },
  'buy-stamp': async (p) => {
    await reach(p, 'p3');
    await ev(p, 'window.__wb.give(1e7)');
    await W(p, 300);
    await (await entry(p)).click();
    await W(p, 160);
  },
  'jug-saving-press': async (p) => {
    await reach(p, 'p3');
    await ev(p, 'window.__wb.ctl.city.coins = 1; window.__wb.app.refresh(true)');
    await W(p, 300);
    await p.locator('.jugbtn:visible').first().click();
    await W(p, 250);
  },
  'jug-saving': async (p) => { await reach(p, 'p3'); await ev(p, 'window.__wb.ctl.city.coins = 1; window.__wb.app.refresh(true)'); await W(p, 600); },
  'jug-full': async (p) => { await reach(p, 'p3'); await ev(p, 'window.__wb.give(1e7)'); await W(p, 800); },
  'plate-sheet': async (p) => {
    await reach(p, 'p3');
    const b = (await (await entry(p, false)).boundingBox())!;
    await p.mouse.move(b.x + b.width / 2, b.y + b.height / 2);
    await p.mouse.down(); await W(p, 800); await p.mouse.up();
    await W(p, 400);
  },
  'book-ledger': async (p) => { await reach(p, 'p3'); await p.locator('.seal-btn').click(); await W(p, 600); },
  'firstwater-caption': async (p) => { await ev(p, 'window.__wb.app.story.firstInput()'); await ev(p, 'window.__wb.jump(3)'); for (let i = 0; i < 40; i++) { if (await ev(p, "!!document.querySelector('.capfield:not([hidden]) .cap-line')")) break; await ev(p, 'window.__wb.scene.momentPlaying() && window.__wb.scene.skipMoment()'); await W(p, 250); } await W(p, 700); },
  'p5-close-cycle': async (p) => { await reach(p, 'p5'); await W(p, 800); },
  'town-complete-title': async (p) => {
    await reach(p, 'complete');
    for (let i = 0; i < 60 && !(await p.locator('.title-card').count()); i++) { await ev(p, 'window.__wb.scene.momentPlaying() && window.__wb.scene.skipMoment()'); await W(p, 250); }
    await W(p, 600);
  },
  'league-ending': async (p) => {
    await ev(p, 'window.__wb.app.story.firstInput()');
    await ev(p, "(() => { const w = window.__wb; w.ctl.city.nr = 7; w.ctl.city.land = 'river'; w.ctl.game.meta.towns = 6; })()");
    await reach(p, 'complete');
    for (let i = 0; i < 80 && !(await p.locator('.title-card').count()); i++) { await ev(p, 'window.__wb.scene.momentPlaying() && window.__wb.scene.skipMoment()'); await W(p, 250); }
    await W(p, 600);
  },
};

const LIST: Record<string, string[]> = {
  'iphone12-safari': ['opening-0s', 'opening-4s', 'opening-8s-ghost', 'first-coin', 'first-plate', 'minute3-carrier', 'chapter2-card', 'p2-thirsty', 'p2-great-channel-site', 'p3', 'p3-events-max', 'buy-stamp', 'jug-saving-press', 'jug-full', 'plate-sheet', 'book-ledger', 'firstwater-caption', 'p5-close-cycle', 'town-complete-title', 'league-ending'],
  'iphone12-pwa': ['opening-4s', 'p3', 'book-ledger'],
  'iphonese-safari': ['opening-4s', 'opening-8s-ghost', 'p3', 'buy-stamp', 'book-ledger'],
  'phone-landscape': ['opening', 'p3', 'buy-stamp', 'book-ledger'],
  'android': ['opening-4s', 'p3', 'buy-stamp'],
  'tablet-portrait': ['opening', 'p3', 'buy-stamp', 'book-ledger'],
  'tablet-landscape': ['opening', 'p3', 'buy-stamp'],
  'pc-1440': ['opening', 'p3', 'buy-stamp', 'jug-saving', 'firstwater-caption', 'town-complete-title'],
  'pc-1920': ['opening', 'p3'],
};

test.describe.configure({ mode: 'parallel' });
for (const lang of LANGS) {
  for (const name of new Set(Object.values(LIST).flat())) {
    test(`shot ${name} [${lang}]`, async ({ page }, info) => {
      test.skip(!process.env.SHOTS, 'set SHOTS=1 to take the screenshots');
      test.skip(!(LIST[info.project.name] ?? []).includes(name), 'not in the list for this size');
      await safeAreas(page, info);
      await open(page, lang);
      await SHOTS[name](page);
      await shot(page, info, lang, name);
      if (name === 'p3' && info.project.name === 'phone-landscape') {
        await page.setViewportSize({ width: 844, height: 340 });
        await settle(page, 2000);
        await page.screenshot({ path: `out/shots/phone-landscape-${lang}-p3-844x340.png` });
      }
    });
  }
}
