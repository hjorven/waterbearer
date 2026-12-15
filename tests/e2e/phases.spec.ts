// Every phase in every viewport and language: screenshot, no overlapping controls, no clipped names.
import { test, expect } from '@playwright/test';
import { LANGS, checkLayout, hideDebug, jump, noErrors, open, shot, skipMoments, watchErrors } from './helpers';

for (const lang of LANGS) {
  test(`phases 1-5 [${lang}]`, async ({ page }, info) => {
    const errors = watchErrors(page);
    await open(page, lang);
    await hideDebug(page);
    await page.waitForTimeout(1200);
    await shot(page, info, `${lang}-phase1`);
    await checkLayout(page);
    for (const n of [2, 3, 4, 5]) {
      await jump(page, n);
      expect(await page.evaluate(() => (window.__wb as any).ctl.city && true)).toBe(true);
      await page.waitForTimeout(1200);
      await shot(page, info, `${lang}-phase${n}`);
      await checkLayout(page);
    }
    // Town complete: the found card.
    await page.evaluate(() => (window.__wb as any).complete());
    await skipMoments(page);
    await page.waitForTimeout(600);
    await skipMoments(page);
    const card = page.locator('.card.found');
    await expect(card).toBeVisible();
    await shot(page, info, `${lang}-found`);
    noErrors(errors);
  });
}
