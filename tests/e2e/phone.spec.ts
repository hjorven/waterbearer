// Phone only: drawer snap points and tapping an event chip in phase 5.
import { test, expect } from '@playwright/test';
import { LANGS, hideDebug, jump, noErrors, open, shot, watchErrors } from './helpers';

const drawerFrac = (page: import('@playwright/test').Page) => page.evaluate(() =>
  parseFloat(getComputedStyle(document.getElementById('app')!).getPropertyValue('--drawer-h')) / innerHeight);

for (const lang of LANGS) {
  test(`drawer snap points [${lang}]`, async ({ page }, info) => {
    test.skip(!/^phone-/.test(info.project.name), 'phone portrait only');
    const errors = watchErrors(page);
    await open(page, lang);
    await hideDebug(page);
    await jump(page, 3);
    const grip = page.locator('.grip');
    const want = page.viewportSize()!.height < 800 ? 0.48 : 0.44;
    const seen = new Set<string>();
    for (let i = 0; i < 3; i++) {
      const f = await drawerFrac(page);
      if (Math.abs(f - 0.22) < 0.02) seen.add('small');
      else if (Math.abs(f - want) < 0.02) seen.add('medium');
      else if (f > 0.6) seen.add('large');
      await shot(page, info, `${lang}-drawer-${i}`);
      await grip.click();
      await page.waitForTimeout(500);
    }
    expect([...seen].sort()).toEqual(['large', 'medium', 'small']);
    // At medium on 390x844, three entries are visible.
    if (page.viewportSize()!.height >= 800) {
      for (let i = 0; i < 3 && Math.abs(await drawerFrac(page) - want) > 0.02; i++) { await grip.click(); await page.waitForTimeout(400); }
      const n = await page.evaluate(() => {
        const box = document.querySelector('.side .list')!.getBoundingClientRect();
        return [...document.querySelectorAll('.side .item')].filter((e) => {
          const r = e.getBoundingClientRect();
          return r.height > 0 && r.top >= box.top - 1 && r.bottom <= box.bottom + 1 && document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2)?.closest('.item') === e;
        }).length;
      });
      expect(n).toBeGreaterThanOrEqual(3);
    }
    noErrors(errors);
  });

  test(`event chip tap in phase 5 [${lang}]`, async ({ page }, info) => {
    test.skip(!/^phone/.test(info.project.name), 'phones only');
    const errors = watchErrors(page);
    await open(page, lang);
    await jump(page, 5);
    await page.evaluate(() => {
      const w = window.__wb as any;
      const c = w.ctl.city;
      c.leaks.push({ id: c.nextId++, t0: c.t, slot: c.leaks.length });
      w.ctl.session.emit([{ type: 'leak', slot: c.leaks.length - 1 }]);
    });
    await hideDebug(page);
    // the phone folds several chips into one and a "+n" (M8)
    const more = page.locator('.chips .chip.more');
    if (await page.locator('.chips .chip[data-chip="leak"]').count() === 0) await more.tap();
    const chip = page.locator('.chips .chip[data-chip="leak"]').first();
    await expect(chip).toBeVisible();
    await shot(page, info, `${lang}-chip`);
    const n = await page.evaluate(() => (window.__wb as any).ctl.city.leaks.length);
    await chip.tap();
    await expect.poll(() => page.evaluate(() => (window.__wb as any).ctl.city.leaks.length), { timeout: 15_000 }).toBeLessThan(n);
    noErrors(errors);
  });
}
