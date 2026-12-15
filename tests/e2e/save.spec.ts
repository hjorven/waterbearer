// Saving: reload after a long absence shows the welcome card; export code and import it back.
import { test, expect } from '@playwright/test';
import { LANGS, jump, noErrors, open, shot, watchErrors } from './helpers';

for (const lang of LANGS) {
  test(`save, reload, welcome card [${lang}]`, async ({ page }, info) => {
    const errors = watchErrors(page);
    await open(page, lang);
    await jump(page, 2);
    const before = await page.evaluate(() => (window.__wb as any).ctl.city.coins);
    // Pretend the tab was closed two hours ago.
    await page.evaluate(() => {
      const w = window.__wb as any;
      w.ctl.game.hiddenAt = Date.now() - 2 * 3600_000;
      w.save();
      // Closing the page saves again with hiddenAt = now; keep the edited save.
      w.ctl.persist.stopped = true;
    });
    await page.reload();
    await page.waitForFunction(() => !!window.__wb);
    const card = page.locator('.card.welcome');
    await expect(card).toBeVisible();
    await shot(page, info, `${lang}-welcome`);
    const after = await page.evaluate(() => (window.__wb as any).ctl.city.coins);
    expect(after).toBeGreaterThan(before);
    await card.click();
    await expect(card).toBeHidden();
    noErrors(errors);
  });
}

test('export and import', async ({ page }, info) => {
  test.skip(info.project.name !== 'pc-1440x900' && info.project.name !== 'phone-390x844', 'two sizes are enough');
  const errors = watchErrors(page);
  await open(page, 'en');
  await jump(page, 2);
  const count = await page.evaluate(() => (window.__wb as any).ctl.city.count.well);
  await page.locator('.menubtn').click();
  await page.locator('.menu [role="tab"]', { hasText: /Save/ }).click();
  const text = (await page.locator('.menu textarea[readonly]').first().inputValue()).trim();
  expect(text.startsWith('WB1.')).toBe(true);
  await shot(page, info, 'en-savetab');
  // New game, then import the code again.
  await page.evaluate(() => { const w = window.__wb as any; w.ctl.city.count.well = 0; });
  await page.locator('textarea.imp').fill(text);
  await page.locator('.menu button', { hasText: /^Check$/ }).click();
  const replace = page.locator('.menu button.primary', { hasText: /Replace/ });
  await expect(replace).toBeVisible();
  await replace.click();
  await page.waitForFunction(() => !!window.__wb);
  await expect.poll(() => page.evaluate(() => (window.__wb as any).ctl.city.count.well)).toBe(count);
  noErrors(errors);
});

test('both saves broken: the text is kept and shown, then a new game starts', async ({ page }, info) => {
  test.skip(info.project.name !== 'pc-1440x900' && info.project.name !== 'phone-390x844', 'two sizes are enough');
  // a page of the same origin that does not run the game (the game saves on pagehide)
  await page.goto('/404.html');
  await page.evaluate(() => {
    localStorage.setItem('waterbearer:save', '{"v":2,"city":{"coins":12345 BROKEN');
    localStorage.setItem('waterbearer:save:prev', 'also broken');
  });
  await page.goto('/?lang=en');
  const card = page.locator('.block .card');
  await expect(card).toBeVisible();
  await expect(page.locator('.block textarea')).toHaveValue(/12345 BROKEN/);
  await shot(page, info, 'en-corrupt');
  const kept = await page.evaluate(() => Object.keys(localStorage).filter((k) => k.startsWith('waterbearer:save:corrupt-')).map((k) => localStorage.getItem(k)));
  expect(kept.length).toBe(1);
  expect(kept[0]).toContain('12345 BROKEN');
  await page.locator('.block button.primary').click();
  await expect(card).toBeHidden();
  await page.locator('#app[data-layout]').waitFor();
  // the new game saves over the broken one, the kept copy stays
  await page.waitForTimeout(500);
  await page.evaluate(() => window.dispatchEvent(new Event('pagehide')));
  const still = await page.evaluate(() => Object.keys(localStorage).filter((k) => k.startsWith('waterbearer:save:corrupt-')).length);
  expect(still).toBe(1);
});

test('save tab shows the last save and saves on demand', async ({ page }, info) => {
  test.skip(info.project.name !== 'pc-1440x900', 'PC only');
  await open(page, 'en');
  await page.locator('.menubtn').click();
  await page.locator('.menu [role="tab"]', { hasText: /Save/ }).click();
  await page.locator('.menu button', { hasText: /^Save now$/ }).click();
  await expect(page.locator('.menu .saved')).toHaveText(/Saved just now/);
  await expect(page.locator('.menu .saved')).toHaveText(/Saved \d+ s ago/, { timeout: 6000 });
});
