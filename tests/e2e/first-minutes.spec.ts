// The first minutes with real input: crank and carry by pointer, buy the leather bucket,
// then (time sped up in the debug bar) reach and buy the first water carrier.
import { test, expect } from '@playwright/test';
import { LANGS, crankAndCarry, hideDebug, layout, noErrors, open, shot, waitHandFree, watchErrors } from './helpers';

for (const lang of LANGS) {
  test(`first minutes [${lang}]`, async ({ page }, info) => {
    const errors = watchErrors(page);
    await open(page, lang);
    await page.locator('.dbgt').click();
    await hideDebug(page);
    await crankAndCarry(page);
    await crankAndCarry(page);
    const coins = await page.evaluate(() => (window.__wb as any).ctl.city.coins);
    expect(coins).toBeGreaterThan(1);
    // Earn the 5 coins for the leather bucket by hand.
    for (let i = 0; i < 6 && await page.evaluate(() => (window.__wb as any).ctl.city.coins < 5); i++) await crankAndCarry(page);
    const up = page.locator('.up[data-up="bucket"]:visible').first();
    await expect(up).toBeVisible();
    await up.click();
    await expect.poll(() => page.evaluate(() => (window.__wb as any).ctl.city.upgrades.includes('bucket'))).toBe(true);
    await shot(page, info, `${lang}-bucket`);
    // Speed up and buy wells and the first carrier by clicking entries.
    await page.evaluate(() => { (window.__wb as any).ctl.clock.speed = 100; });
    await waitHandFree(page);
    const lay = await layout(page);
    await expect.poll(() => page.evaluate(() => (window.__wb as any).ctl.city.coins >= 13), { timeout: 60_000 }).toBe(true);
    if (lay === 'phone') {
      const tab = page.locator('.tabs [data-tab="C"]');
      if (await tab.isVisible()) await tab.click();
    }
    const carrier = page.locator('.item[data-id="carrier"] .buyb:visible').first();
    await expect(carrier).toBeVisible({ timeout: 60_000 });
    await carrier.click();
    await expect.poll(() => page.evaluate(() => (window.__wb as any).ctl.city.count.carrier)).toBeGreaterThan(0);
    await page.evaluate(() => { (window.__wb as any).ctl.clock.speed = 1; });
    await page.waitForTimeout(1500);
    await shot(page, info, `${lang}-carrier`);
    if (lay === 'phone') {
      // After the first carrier the drawer opens to medium once.
      const h = await page.evaluate(() => parseFloat(getComputedStyle(document.getElementById('app')!).getPropertyValue('--drawer-h')));
      expect(h / page.viewportSize()!.height).toBeGreaterThan(0.4);
    }
    noErrors(errors);
  });
}

test('keyboard only first purchases', async ({ page }, info) => {
  test.skip(info.project.name.startsWith('phone'), 'keyboard play is for larger screens');
  const errors = watchErrors(page);
  await open(page, 'en');
  await hideDebug(page);
  await page.locator('body').click({ position: { x: 1, y: 1 } }).catch(() => undefined);
  await page.evaluate(() => (document.activeElement as HTMLElement | null)?.blur());
  for (let i = 0; i < 8 && await page.evaluate(() => (window.__wb as any).ctl.city.coins < 5); i++) {
    await waitHandFree(page);
    await page.keyboard.down(' ');
    await page.waitForTimeout(950);
    await page.keyboard.up(' ');
    await page.waitForFunction(() => (window.__wb as any).app.hand.state === 'holding');
    await page.keyboard.press('Enter');
    await page.waitForFunction(() => (window.__wb as any).scene.busy() || (window.__wb as any).app.hand.state !== 'holding');
  }
  // Tab to the leather bucket and buy it with Enter.
  let found = false;
  for (let i = 0; i < 60 && !found; i++) {
    await page.keyboard.press('Tab');
    found = await page.evaluate(() => document.activeElement?.getAttribute('data-up') === 'bucket');
  }
  expect(found).toBe(true);
  // The focus ring is visible on the focused control.
  const outline = await page.evaluate(() => getComputedStyle(document.activeElement!).outlineStyle);
  expect(outline).not.toBe('none');
  await page.keyboard.press('Enter');
  await expect.poll(() => page.evaluate(() => (window.__wb as any).ctl.city.upgrades.includes('bucket'))).toBe(true);
  noErrors(errors);
});
