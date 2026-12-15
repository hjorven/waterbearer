// Targets and accessibility (plan v2 g.4 Nr. 4, e.10): 44 x 44 px everywhere, axe without serious findings.
import { test, expect } from '@playwright/test';
import AxeBuilder from '@axe-core/playwright';
import { noErrors, open, reach, smallTargets, watchErrors } from './helpers';

test('every control is at least 44 x 44 px (play, book, sheet)', async ({ page }) => {
  const errors = watchErrors(page);
  await open(page, 'de');
  await reach(page, 'p3');
  expect(await smallTargets(page), 'play').toEqual([]);
  await page.locator('.seal-btn').click();
  await page.waitForTimeout(400);
  expect(await smallTargets(page), 'book').toEqual([]);
  for (const r of ['Chronik', 'Einstellungen', 'Speichern']) {
    const rib = page.locator('.ribbon', { hasText: r });
    if (await rib.count()) { await rib.first().click(); await page.waitForTimeout(200); expect(await smallTargets(page), r).toEqual([]); }
  }
  noErrors(errors);
});

test('axe: no serious or critical findings', async ({ page }, info) => {
  test.skip(!['iphone12-safari', 'pc-1440'].includes(info.project.name), 'two sizes');
  await open(page, 'en');
  await reach(page, 'p3');
  const res = await new AxeBuilder({ page }).exclude('.dbg').disableRules(['region']).analyze();
  const bad = res.violations.filter((v) => v.impact === 'serious' || v.impact === 'critical').map((v) => `${v.id}: ${v.nodes.slice(0, 3).map((n) => n.target.join(' ')).join(', ')}`);
  expect(bad).toEqual([]);
});
