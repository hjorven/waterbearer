// Buying (plan v2 c, g.4 Nr. 9-12): every path spends through the session, so a filled cistern
// drops on each; the jug never buys by itself; the purchase lock keeps the entry under the finger.
import { test, expect, type Page } from '@playwright/test';
import { entry, noErrors, open, reach, watchErrors } from './helpers';

const PHONE = ['iphone12-safari', 'iphonese-safari', 'android'];
const total = (page: Page) => page.evaluate(() => {
  const c = (window.__wb as any).ctl.city;
  return Object.values(c.bought as Record<string, number>).reduce((a, b) => a + b, 0) + c.upgrades.length;
});
const cistern = (page: Page) => page.evaluate(() => (window.__wb as any).ctl.city.cistern as number);
const refill = (page: Page) => page.evaluate(() => { const w = window.__wb as any; w.ctl.city.cistern = 5000; w.give(1e7); w.app.refresh(true); });
// The foremen buy on their own once a second: they spent the test's coins between its steps, moved the
// strip to the new bottleneck lane (strip.ts autoScroll) and the camera to the new front, so the entry
// or sign the test had picked moved away before the tap. The player can switch them off in the book.
const foremenOff = (page: Page) => page.evaluate(() => { const s = (window.__wb as any).ctl.game.settings; s.foremen = { S: false, C: false, T: false }; s.builder = false; });
const unlock = (page: Page) => page.waitForTimeout(1700);

test('phone: strip tap, plate sheet Build 10, site tag: each drops the cistern', async ({ page }, info) => {
  test.skip(!PHONE.includes(info.project.name), 'phones');
  const errors = watchErrors(page);
  await open(page, 'en');
  await reach(page, 'cistern');
  await foremenOff(page);
  await refill(page);
  // 1. tap on a plate
  let n = await total(page);
  let cs = await cistern(page);
  await (await entry(page)).click();
  await expect.poll(() => total(page)).toBeGreaterThan(n);
  expect(await cistern(page)).toBeLessThan(cs);
  await unlock(page);
  // 2. hold a plate: the sheet, Build 10
  await refill(page);
  n = await total(page);
  cs = await cistern(page);
  const p = await entry(page, false);
  const b = (await p.boundingBox())!;
  await page.mouse.move(b.x + b.width / 2, b.y + b.height / 2);
  await page.mouse.down();
  await page.waitForTimeout(800);
  await page.mouse.up();
  const sheet = page.locator('.sheet-veil');
  await expect(sheet).toBeVisible();
  const ten = sheet.getByRole('button', { name: /Build 10|Max/ }).first();
  await ten.click();
  await expect.poll(() => total(page)).toBeGreaterThan(n);
  expect(await cistern(page)).toBeLessThan(cs);
  await page.keyboard.press('Escape');
  await unlock(page);
  // 3. a site tag in the world (when one is shown)
  await refill(page);
  // after the buys above the camera eases to the new front; the signs move with it and hide where they
  // would stand on a building: pick one once the picture has come to rest
  await page.waitForFunction(() => {
    const w = window as any;
    const snap = [...document.querySelectorAll<HTMLElement>('.over > .site')].map((e) => `${e.dataset.type}:${e.className}:${e.style.getPropertyValue('--x')},${e.style.getPropertyValue('--y')}`).join(' ');
    const same = snap === w.__siteSnap;
    w.__siteSnap = snap;
    return same;
  }, null, { polling: 300, timeout: 30_000 });
  const site = page.locator('.site:not(.off)').first();
  if (await site.count() && await site.isVisible()) {
    n = await total(page);
    cs = await cistern(page);
    await site.click();
    await expect.poll(() => total(page)).toBeGreaterThan(n);
    expect(await cistern(page)).toBeLessThan(cs);
  }
  noErrors(errors);
});

test('PC: ledger row, keyboard, jug: each drops the cistern', async ({ page }, info) => {
  test.skip(info.project.name !== 'pc-1440' && info.project.name !== 'tablet-landscape', 'fixed book');
  const errors = watchErrors(page);
  await open(page, 'de');
  await reach(page, 'cistern');
  await foremenOff(page);
  await refill(page);
  let n = await total(page);
  let cs = await cistern(page);
  await (await entry(page)).click();
  await expect.poll(() => total(page)).toBeGreaterThan(n);
  expect(await cistern(page)).toBeLessThan(cs);
  await unlock(page);
  // keyboard: lane 1, Enter
  await refill(page);
  n = await total(page);
  cs = await cistern(page);
  await page.locator('body').click({ position: { x: 5, y: 5 } }).catch(() => {});
  await page.keyboard.press('Digit1');
  await page.keyboard.press('Enter');
  await expect.poll(() => total(page)).toBeGreaterThan(n);
  expect(await cistern(page)).toBeLessThan(cs);
  await unlock(page);
  // the jug, when it is full: B
  await refill(page);
  await page.waitForTimeout(300);
  n = await total(page);
  cs = await cistern(page);
  await page.keyboard.press('KeyB');
  await expect.poll(() => total(page)).toBeGreaterThan(n);
  expect(await cistern(page)).toBeLessThan(cs);
  noErrors(errors);
});

test('the jug never buys by itself (120 game seconds)', async ({ page }, info) => {
  test.skip(info.project.name !== 'iphone12-safari' && info.project.name !== 'pc-1440', 'two sizes');
  await open(page, 'en');
  await reach(page, 'p3');
  // count every purchase that goes through the UI (the jug included); the foreman's own buys
  // (core automation, a talent) do not go through the shop
  await page.evaluate(() => {
    const w = window.__wb as any;
    w.__uiBuys = 0;
    const buy = w.app.shop.buy.bind(w.app.shop);
    w.app.shop.buy = (...a: unknown[]) => { w.__uiBuys++; return buy(...a); };
    const jug = w.app.shop.jug.bind(w.app.shop);
    w.app.shop.jug = (...a: unknown[]) => { w.__uiBuys++; return jug(...a); };
    w.ctl.clock.speed = 10;
  });
  await page.waitForTimeout(12_500);
  await page.evaluate(() => { (window.__wb as any).ctl.clock.speed = 1; });
  expect(await page.evaluate(() => (window.__wb as any).__uiBuys)).toBe(0);
  // a full jug waits for the player
  await page.evaluate(() => (window.__wb as any).give(1e9));
  await expect.poll(() => page.locator('.jugbtn.full').count()).toBeGreaterThan(0);
  await page.waitForTimeout(3000);
  expect(await page.evaluate(() => (window.__wb as any).__uiBuys)).toBe(0);
});

test('purchase lock: the entry under the finger stays at 600 ms and 1500 ms', async ({ page }, info) => {
  test.skip(!PHONE.includes(info.project.name) && info.project.name !== 'pc-1440', 'phones and PC');
  await open(page, 'en');
  await reach(page, 'p3');
  await foremenOff(page);
  await refill(page);
  const row = await entry(page);
  const b = (await row.boundingBox())!;
  const x = b.x + b.width / 2;
  const y = b.y + b.height / 2;
  const keyAt = () => page.evaluate(([px, py]) => (document.elementFromPoint(px, py)?.closest('[data-key]') as HTMLElement | null)?.dataset.key ?? null, [x, y]);
  const k0 = await keyAt();
  expect(k0).not.toBeNull();
  await page.mouse.click(x, y);
  await page.waitForTimeout(600);
  expect(await keyAt()).toBe(k0);
  await page.waitForTimeout(900);
  expect(await keyAt()).toBe(k0);
});

test('great channel: one section per tap, "Section n of 10"', async ({ page }, info) => {
  test.skip(info.project.name !== 'iphone12-safari' && info.project.name !== 'pc-1440', 'two sizes');
  await open(page, 'en');
  await reach(page, 'great3');
  const s0 = await page.evaluate(() => (window.__wb as any).ctl.city.sections);
  test.skip(s0 >= 10 || s0 === 0, 'great channel not in this run');
  await page.evaluate(() => (window.__wb as any).give(1e9));
  const plate = page.locator('[data-key]:visible', { hasText: 'of 10' }).first();
  await expect(plate).toContainText(`${s0 + 1} of 10`);
  await plate.click();
  await expect.poll(() => page.evaluate(() => (window.__wb as any).ctl.city.sections)).toBe(s0 + 1);
});
