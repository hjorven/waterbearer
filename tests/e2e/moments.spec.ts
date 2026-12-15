// Big moments: the layout stays in place while one plays (UI steps back to 30 %), the stage is
// visible, the controls stay usable, a reload during a moment plays it again.
import { test, expect, type Page } from '@playwright/test';
import { hideDebug, noErrors, open, watchErrors } from './helpers';

const ONLY = ['pc-1440x900', 'phone-390x844'];

async function rects(page: Page) {
  return page.evaluate(() => {
    const r = (s: string) => {
      const e = document.querySelector(s) as HTMLElement | null;
      if (!e) return null;
      const b = e.getBoundingClientRect();
      return { x: b.left, y: b.top, w: b.width, h: b.height, op: Number(getComputedStyle(e).opacity) };
    };
    return { top: r('.top'), stage: r('.stage'), main: r('.main'), coins: r('.coins'), goal: r('.goal') };
  });
}

/** Debug jump to phase 3 and drop the queued phase moments until the first water plays. */
async function untilFirstWater(page: Page) {
  await page.evaluate(() => (window.__wb as any).jump(3));
  await page.waitForFunction(() => {
    const s = (window.__wb as any).scene;
    const m = s._debug().moment;
    if (m && m !== 'firstWater') s.skipMoment();
    return m === 'firstWater';
  }, null, { timeout: 15_000, polling: 50 });
}

test('first water moment keeps the layout', async ({ page }, info) => {
  test.skip(!ONLY.includes(info.project.name), 'PC and phone only');
  const errors = watchErrors(page);
  await open(page, 'en');
  await hideDebug(page);
  // a carrier first, so the side panel and drawer are there
  await page.evaluate(() => (window.__wb as any).jump(2));
  await page.evaluate(() => { const s = (window.__wb as any).scene; for (let i = 0; i < 5; i++) s.skipMoment(); });
  await page.waitForTimeout(800);
  const before = await rects(page);
  await untilFirstWater(page);
  await page.waitForTimeout(1500);
  await expect(page.locator('#app')).toHaveClass(/is-moment/);
  await expect(page.locator('.stage > .moment')).toBeVisible();
  await page.screenshot({ path: `out/e2e/${info.project.name}-moment-firstwater.png` });
  const during = await rects(page);
  for (const k of ['top', 'stage', 'main', 'coins', 'goal'] as const) {
    expect(during[k], k).not.toBeNull();
    expect(Math.abs(during[k]!.y - before[k]!.y), `${k} y`).toBeLessThan(2);
    expect(Math.abs(during[k]!.h - before[k]!.h), `${k} height`).toBeLessThan(2);
    expect(Math.abs(during[k]!.x - before[k]!.x), `${k} x`).toBeLessThan(2);
  }
  const vp = page.viewportSize()!;
  expect(during.top!.y).toBeGreaterThanOrEqual(0);
  expect(during.stage!.y).toBeGreaterThanOrEqual(during.top!.y + during.top!.h - 1);
  expect(during.stage!.y + 100).toBeLessThan(vp.height);
  expect(during.stage!.h).toBeGreaterThan(150);
  // UI at 30 %, the stage itself at full strength
  expect(during.top!.op).toBeLessThan(0.5);
  expect(during.top!.op).toBeGreaterThan(0.1);
  expect(during.stage!.op).toBe(1);
  // the controls are not blocked: the menu button still reacts
  const hit = await page.evaluate(() => {
    const b = document.querySelector('.menubtn') as HTMLElement;
    const r = b.getBoundingClientRect();
    const e = document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2);
    return !!e && b.contains(e) && getComputedStyle(document.getElementById('app')!).pointerEvents !== 'none';
  });
  expect(hit).toBe(true);
  // first time: not skippable; the moment ends by itself and the UI comes back
  await page.keyboard.press('Escape');
  expect(await page.evaluate(() => (window.__wb as any).scene._debug().moment)).toBe('firstWater');
  await page.waitForFunction(() => !(window.__wb as any).scene.momentPlaying(), null, { timeout: 10_000 });
  await expect(page.locator('#app')).not.toHaveClass(/is-moment/);
  noErrors(errors);
});

test('second time a moment can be skipped with Escape and a tap', async ({ page }, info) => {
  test.skip(info.project.name !== 'pc-1440x900', 'PC only');
  await open(page, 'en');
  await page.evaluate(() => { (window.__wb as any).ctl.game.meta.momentsSeen.push('phase', 'firstWater'); });
  await untilFirstWater(page);
  await page.keyboard.press('Escape');
  await page.waitForFunction(() => !(window.__wb as any).scene.momentPlaying(), null, { timeout: 3_000 });
  await page.evaluate(() => (window.__wb as any).ctl.session.emit([{ type: 'phase', phase: 4 }]));
  await page.waitForFunction(() => (window.__wb as any).scene.momentPlaying(), null, { timeout: 5_000 });
  const box = (await page.locator('.stage').boundingBox())!;
  await page.mouse.click(box.x + box.width / 2, box.y + 40);
  await page.waitForFunction(() => !(window.__wb as any).scene.momentPlaying(), null, { timeout: 3_000 });
});

test('a reload during the first water plays it again', async ({ page }, info) => {
  test.skip(info.project.name !== 'pc-1440x900', 'PC only');
  await open(page, 'en');
  await untilFirstWater(page);
  await page.waitForTimeout(800);
  await page.evaluate(() => (window.__wb as any).save());
  await page.reload();
  await page.waitForFunction(() => !!window.__wb);
  await page.waitForFunction(() => (window.__wb as any).scene._debug().moment === 'firstWater', null, { timeout: 15_000 });
  await page.waitForFunction(() => !(window.__wb as any).scene.momentPlaying(), null, { timeout: 15_000 });
  await page.waitForTimeout(300);
  const meta = await page.evaluate(() => { const m = (window.__wb as any).ctl.game.meta; return { seen: m.momentsSeen, pending: m.momentsPending }; });
  expect(meta.seen).toContain('firstWater');
  expect(meta.pending).toEqual([]);
});
