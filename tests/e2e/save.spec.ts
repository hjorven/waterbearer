// Saving: reload after a long absence shows the welcome card; export code and import it back.
import { test, expect } from '@playwright/test';
import { LANGS, noErrors, open, reach, shot, watchErrors } from './helpers';

for (const lang of LANGS) {
  test(`save, reload, welcome card [${lang}]`, async ({ page }, info) => {
    const errors = watchErrors(page);
    await open(page, lang);
    await reach(page, 'p3');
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
    const card = page.locator('.letter-card.welcome');
    await expect(card).toBeVisible();
    await shot(page, info, lang, 'welcome-letter');
    const after = await page.evaluate(() => (window.__wb as any).ctl.city.coins);
    expect(after).toBeGreaterThan(before);
    await card.locator('button.primary').click();
    await expect(card).toBeHidden();
    noErrors(errors);
  });
}

test('export and import', async ({ page }, info) => {
  test.skip(info.project.name !== 'pc-1440' && info.project.name !== 'iphone12-safari', 'two sizes are enough');
  const errors = watchErrors(page);
  await open(page, 'en');
  await reach(page, 'p3');
  const count = await page.evaluate(() => (window.__wb as any).ctl.city.count.well);
  await page.locator('.seal-btn').click();
  await page.locator('.ribbon', { hasText: /^Save$/ }).click();
  const text = (await page.locator('.book textarea[readonly]').first().inputValue()).trim();
  expect(text.startsWith('WB1.')).toBe(true);
  await shot(page, info, 'en', 'savetab');
  // New game, then import the code again.
  await page.evaluate(() => { const w = window.__wb as any; w.ctl.city.count.well = 0; });
  await page.locator('textarea.imp').fill(text);
  await page.locator('.book button', { hasText: /^Check$/ }).click();
  const replace = page.locator('.book button.primary', { hasText: /Replace/ });
  await expect(replace).toBeVisible();
  await replace.click();
  await page.waitForFunction(() => !!window.__wb);
  await expect.poll(() => page.evaluate(() => (window.__wb as any).ctl.city.count.well)).toBe(count);
  noErrors(errors);
});

test('both saves broken: the text is kept and shown, then a new game starts', async ({ page }, info) => {
  test.skip(info.project.name !== 'pc-1440' && info.project.name !== 'iphone12-safari', 'two sizes are enough');
  // a page of the same origin that does not run the game (the game saves on pagehide)
  await page.goto('/404.html');
  await page.evaluate(() => {
    localStorage.setItem('waterbearer:save', '{"v":2,"city":{"coins":12345 BROKEN');
    localStorage.setItem('waterbearer:save:prev', 'also broken');
  });
  await page.goto('/?lang=en');
  const card = page.locator('.block .letter-card');
  await expect(card).toBeVisible();
  await expect(page.locator('.block textarea')).toHaveValue(/12345 BROKEN/);
  await shot(page, info, 'en', 'corrupt');
  const kept = await page.evaluate(() => Object.keys(localStorage).filter((k) => k.startsWith('waterbearer:save:corrupt-')).map((k) => localStorage.getItem(k)));
  expect(kept.length).toBe(1);
  expect(kept[0]).toContain('12345 BROKEN');
  await page.locator('.block button.primary').click();
  await expect(card).toBeHidden();
  await page.locator('#game[data-device]').waitFor();
  // the new game saves over the broken one, the kept copy stays
  await page.waitForTimeout(500);
  await page.evaluate(() => window.dispatchEvent(new Event('pagehide')));
  const still = await page.evaluate(() => Object.keys(localStorage).filter((k) => k.startsWith('waterbearer:save:corrupt-')).length);
  expect(still).toBe(1);
});

test('save tab shows the last save and saves on demand', async ({ page }, info) => {
  test.skip(info.project.name !== 'pc-1440', 'PC only');
  await open(page, 'en');
  await page.locator('.seal-btn').click();
  await page.locator('.ribbon', { hasText: /^Save$/ }).click();
  await page.locator('.book button', { hasText: /^Save now$/ }).click();
  await expect(page.locator('.book .saved')).toHaveText(/Saved just now/);
  await expect(page.locator('.book .saved')).toHaveText(/Saved \d+ s ago/, { timeout: 6000 });
});

test('a v1 save in phase 3 opens in the new UI without the opening', async ({ page }, info) => {
  test.skip(info.project.name !== 'iphone12-safari', 'once');
  const errors = watchErrors(page);
  await open(page, 'en');
  await reach(page, 'p3');
  // make it look like a save of the old UI: no ui2 marks, an old water colour name
  await page.evaluate(() => {
    const w = window.__wb as any;
    const g = w.ctl.game;
    for (const k of Object.keys(g.meta.hints)) if (/^(stage\.|ghost\.|funnel\.)/.test(k)) delete g.meta.hints[k];
    g.meta.momentsSeen = (g.meta.momentsSeen ?? []).filter((m: string) => !m.startsWith('beat:') && m !== 'ui2');
    w.save();
    w.ctl.persist.stopped = true;
  });
  await page.reload();
  await page.waitForFunction(() => !!window.__wb);
  const st = await page.evaluate(() => { const w = window.__wb as any; return { opening: w.app.story.opening, ui2: w.ctl.game.meta.momentsSeen.includes('ui2'), cap: w.app.caption.captionOpen() }; });
  expect(st.opening).toBe(false);
  expect(st.ui2).toBeTruthy();
  expect(st.cap).toBe(false);
  noErrors(errors);
});
