// Review 2 H1 and H3: the letter of a new town is a whole sheet in the picture (not a 44 px box), and
// after it the crank well, the goal of the "Next" line, stands in the frame.
import { test, expect } from '@playwright/test';
import { LANGS, hideDebug, noErrors, open, pastOpening, safeAreas, watchErrors } from './helpers';

for (const lang of LANGS) {
  test(`new town: the letter is visible, then the well is in the frame [${lang}]`, async ({ page }, info) => {
    const errors = watchErrors(page);
    await safeAreas(page, info);
    await open(page, lang);
    await pastOpening(page);
    await page.evaluate(() => (window as any).__wb.complete());
    await page.evaluate(() => (window as any).__wb.ctl.doFound());
    await page.waitForLoadState('load');
    await page.waitForFunction(() => !!(window as any).__wb);
    await hideDebug(page);
    const card = page.locator('.letter-card');
    await expect(card).toBeVisible();
    const r = await card.evaluate((e) => {
      const b = e.getBoundingClientRect();
      const txt = e.querySelector('.l-text') as HTMLElement;
      const tb = txt.getBoundingClientRect();
      const veil = e.closest('.moment-veil')!.getBoundingClientRect();
      return { l: b.left, t: b.top, r: b.right, b: b.bottom, w: b.width, vw: innerWidth, vh: innerHeight, tw: tb.width, th: tb.height, text: txt.textContent, veilW: veil.width };
    });
    expect(r.w, 'letter width').toBeGreaterThanOrEqual(Math.min(280, r.vw - 40));
    expect(r.l).toBeGreaterThanOrEqual(0);
    expect(r.t).toBeGreaterThanOrEqual(0);
    expect(r.r).toBeLessThanOrEqual(r.vw);
    expect(r.b).toBeLessThanOrEqual(r.vh);
    expect(r.tw * r.th, 'letter body').toBeGreaterThan(2000);
    expect(r.text!.length).toBeGreaterThan(10);
    expect(r.veilW).toBeGreaterThan(200);
    await page.locator('.letter-card button').click();
    await expect(card).toHaveCount(0);
    await page.waitForTimeout(1500);
    const well = await page.evaluate(() => {
      const s = (window as any).__wb.scene;
      const p = s.screenPos({ kind: 'well' });
      const f = s.framing();
      return { p, f: f.world };
    });
    expect(well.p).not.toBeNull();
    expect(well.p.x).toBeGreaterThan(well.f.x);
    expect(well.p.x).toBeLessThan(well.f.x + well.f.w);
    expect(well.p.y).toBeGreaterThan(well.f.y);
    expect(well.p.y).toBeLessThan(well.f.y + well.f.h);
    noErrors(errors);
  });
}
