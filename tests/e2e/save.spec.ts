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
