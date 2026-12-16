// The first minute (plan v2 b.1, g.4 Nr. 6-8): cartouche and captions on time, the ghost hand at
// 6 s, the first plate exactly at 5 coins, the first buy in under a minute, a keyboard-only run.
import { test, expect } from '@playwright/test';
import { LANGS, crankAndCarry, entry, keyRound, noErrors, open, watchErrors } from './helpers';

const MAIN = ['iphone12-safari', 'pc-1440', 'phone-landscape', 'tablet-portrait'];

for (const lang of LANGS) {
  test(`opening: cartouche, captions, ghost at 6 s [${lang}]`, async ({ page }, info) => {
    test.skip(!MAIN.includes(info.project.name), 'four sizes');
    const errors = watchErrors(page);
    await page.addInitScript(() => {
      const w = window as any;
      w.__seen = {};
      const loop = () => {
        const now = performance.now();
        const see = (k: string, ok: boolean) => { if (ok && w.__seen[k] === undefined) w.__seen[k] = now; };
        const cart = document.querySelector('.cartouche') as HTMLElement | null;
        see('cart', !!cart && cart.offsetParent !== null && !!cart.textContent?.trim());
        see('cap1', document.querySelectorAll('.capfield:not([hidden]) .cap-line').length >= 1);
        see('cap2', document.querySelectorAll('.capfield:not([hidden]) .cap-line').length >= 2);
        const gh = document.querySelector('.ghost') as HTMLElement | null;
        see('ghost', !!gh && !gh.classList.contains('off') && getComputedStyle(gh).display !== 'none');
        requestAnimationFrame(loop);
      };
      requestAnimationFrame(loop);
    });
    await open(page, lang);
    await page.waitForTimeout(7500);
    const r = await page.evaluate(() => {
      const w = window as any;
      const start = w.__wb.app.coach.lastInput as number;
      const nav = performance.timeOrigin;
      void nav;
      return { seen: w.__seen, start };
    });
    expect(r.seen.cart, 'cartouche line 1').toBeLessThan(r.start + 400);
    expect(r.seen.cap1).toBeLessThan(r.start + 400);
    expect(r.seen.cap2, 'second caption by 4 s').toBeLessThan(r.start + 4000);
    const g = (r.seen.ghost - r.start) / 1000;
    expect(g, 'ghost hand at 6 s').toBeGreaterThan(5.8);
    expect(g).toBeLessThan(6.2 + 0.1);
    expect(await page.locator('.ghost').getAttribute('data-action')).toBe('crank');
    noErrors(errors);
  });
}

test('first plate exactly at 5 coins, first buy under 60 s (pointer)', async ({ page }, info) => {
  test.skip(!MAIN.includes(info.project.name), 'four sizes');
  const errors = watchErrors(page);
  await open(page, 'en');
  const t0 = Date.now();
  const firstPlate = async () => page.evaluate(() => {
    const p = [...document.querySelectorAll<HTMLElement>('.tplate, .lg-row')].filter((e) => e.offsetParent !== null);
    return p.length;
  });
  expect(await firstPlate()).toBe(0);
  let seenAt: number | null = null;
  for (let i = 0; i < 12 && seenAt === null; i++) {
    await crankAndCarry(page);
    const coins = await page.evaluate(() => (window.__wb as any).ctl.city.coins);
    const n = await firstPlate();
    if (n > 0) seenAt = coins;
    else expect(coins).toBeLessThan(5);
  }
  expect(seenAt, 'a plate appears').not.toBeNull();
  expect(seenAt!).toBeGreaterThanOrEqual(5);
  // buy it with a tap
  let plate = await entry(page);
  if (!(await plate.count())) { await page.locator('.seal-btn').click(); await page.waitForTimeout(400); plate = await entry(page); }
  await plate.click();
  await expect.poll(() => page.evaluate(() => Object.values((window.__wb as any).ctl.city.bought).reduce((a: number, b: any) => a + b, 0) + (window.__wb as any).ctl.city.upgrades.length)).toBeGreaterThan(0);
  expect(Date.now() - t0).toBeLessThan(60_000);
  noErrors(errors);
});

test('keyboard only: crank, carry and the first buy', async ({ page }, info) => {
  test.skip(info.project.name !== 'pc-1440', 'PC');
  const errors = watchErrors(page);
  await open(page, 'de');
  for (let i = 0; i < 12; i++) {
    await keyRound(page);
    if (await page.evaluate(() => (window.__wb as any).ctl.city.coins >= 5)) break;
  }
  // first lane with 1, then Enter buys the focused entry
  await page.waitForTimeout(400);
  await page.keyboard.press('Digit1');
  await page.waitForTimeout(200);
  const focused = await page.evaluate(() => document.activeElement?.className ?? '');
  expect(focused).toMatch(/tplate|lg-row/);
  await page.keyboard.press('Enter');
  await expect.poll(() => page.evaluate(() => Object.values((window.__wb as any).ctl.city.bought).reduce((a: number, b: any) => a + b, 0) + (window.__wb as any).ctl.city.upgrades.length)).toBeGreaterThan(0);
  noErrors(errors);
});
