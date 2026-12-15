// Layout (plan v2 g.4 Nr. 1-3): the world's share of the window, sky share, no overlaps, in English
// and German at every required size, in four states.
import { test, expect } from '@playwright/test';
import { LANGS, device, noErrors, open, overlaps, reach, safeAreas, watchErrors, worldShare, type State } from './helpers';

const STATES: State[] = ['p1', 'p2thirst', 'p3', 'p5'];

for (const lang of LANGS) {
  test(`world share and overlaps [${lang}]`, async ({ page }, info) => {
    const errors = watchErrors(page);
    await safeAreas(page, info);
    await open(page, lang);
    const dev = await device(page);
    for (const s of STATES) {
      await reach(page, s);
      const w = await worldShare(page);
      const min = dev === 'tablet' ? 0.78 : 0.70;
      expect(w.share, `${s} world share`).toBeGreaterThanOrEqual(min);
      if (w.sky !== null && s !== 'p1') expect(w.sky, `${s} sky`).toBeLessThanOrEqual(0.2);
      expect(await overlaps(page), `${s} overlaps`).toEqual([]);
    }
    noErrors(errors);
  });
}

test('phone landscape with a browser bar: 844 x 340', async ({ page }, info) => {
  test.skip(info.project.name !== 'phone-landscape', 'landscape');
  await page.setViewportSize({ width: 844, height: 340 });
  await open(page, 'de');
  await reach(page, 'p3');
  expect(await overlaps(page)).toEqual([]);
});
