// Accessibility with axe-core (testplan 10.3): no serious or critical findings on PC and phone,
// in phase 1, in phase 3 and with the menu open.
import { test, expect, type Page } from '@playwright/test';
import AxeBuilder from '@axe-core/playwright';
import { LANGS, hideDebug, jump, open } from './helpers';

const ONLY = ['pc-1440x900', 'phone-390x844'];

async function scan(page: Page, where: string) {
  const r = await new AxeBuilder({ page }).exclude('.dbg').analyze();
  const bad = r.violations
    .filter((v) => v.impact === 'serious' || v.impact === 'critical')
    .map((v) => `${where}: ${v.id} (${v.impact}) ${v.nodes.slice(0, 3).map((n) => n.target.join(' ')).join(' | ')}`);
  expect(bad, `axe findings ${where}`).toEqual([]);
}

for (const lang of LANGS) {
  test(`axe: phase 1, phase 3, menu [${lang}]`, async ({ page }, info) => {
    test.skip(!ONLY.includes(info.project.name), 'PC and phone only');
    await open(page, lang);
    await hideDebug(page);
    await page.waitForTimeout(800);
    await scan(page, 'phase 1 start');
    // phase 1 after the first purchases (side panel or drawer visible)
    await page.evaluate(() => { const w = window.__wb as any; w.ctl.city.stats.buckets = 2; w.give(60); w.ctl.session.buyType('well', 1); w.app.refresh(true); });
    await page.waitForTimeout(500);
    await scan(page, 'phase 1');
    await jump(page, 3);
    await page.waitForTimeout(500);
    await scan(page, 'phase 3');
    await page.locator('.menubtn').click();
    await expect(page.locator('.menu')).toBeVisible();
    await scan(page, 'menu chronicle');
    for (const tab of await page.locator('.menu .mtabs button').all()) {
      await tab.click();
      await page.waitForTimeout(150);
      await scan(page, `menu ${await tab.textContent()}`);
    }
  });
}
