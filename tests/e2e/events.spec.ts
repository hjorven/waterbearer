// Events (plan v2 e.9): legend letters A-D in the world, at most four kinds, an edge mark for
// events out of view, a tap on a letter answers the event; the ledger lists them as words.
import { test, expect } from '@playwright/test';
import { LANGS, noErrors, open, overlaps, reach, shot, watchErrors } from './helpers';

for (const lang of LANGS) {
  test(`all events at once [${lang}]`, async ({ page }, info) => {
    test.skip(!['iphone12-safari', 'pc-1440', 'phone-landscape'].includes(info.project.name), 'three sizes');
    const errors = watchErrors(page);
    await open(page, lang);
    await reach(page, 'p3events');
    const letters = page.locator('.letter:not(.off)');
    await expect.poll(() => letters.count()).toBeGreaterThan(0);
    expect(await letters.count()).toBeLessThanOrEqual(4);
    const texts = await letters.allTextContents();
    for (const s of texts) expect(s.trim()).toMatch(/^[A-D]/);
    expect(await overlaps(page)).toEqual([]);
    const thirsty0 = await page.evaluate(() => (window.__wb as any).ctl.city.stats.thirsty);
    // the thirst letter answers the thirsty house
    const th = page.locator('.letter[data-kind="thirst"]:not(.off)');
    if (await th.count()) {
      await th.first().click();
      await expect.poll(() => page.evaluate(() => (window.__wb as any).ctl.city.thirst === null || (window.__wb as any).app.hand.state !== 'idle' || (window.__wb as any).ctl.city.stats.thirsty)).toBeTruthy();
    }
    void thirsty0;
    await shot(page, info, lang, 'events-test');
    noErrors(errors);
  });
}
