// Style rules (plan v2 g.4 Nr. 5, work order Q1): fonts, forbidden CSS, colours and shapes on the page.
import { test, expect } from '@playwright/test';
import { readdirSync, readFileSync, statSync } from 'node:fs';
import { open, reach, styleViolations, watchErrors, noErrors } from './helpers';

/** Blocks opened inside a plain rule (CSS nesting); at-rules may contain rules. */
function nested(css: string): string[] {
  const stack: boolean[] = [];
  const out: string[] = [];
  let start = 0;
  for (let i = 0; i < css.length; i++) {
    const ch = css[i];
    if (ch === '{') {
      const prelude = css.slice(start, i).trim();
      if (stack.length && !stack[stack.length - 1]) out.push(prelude);
      stack.push(prelude.startsWith('@'));
      start = i + 1;
    } else if (ch === '}') { stack.pop(); start = i + 1; }
    else if (ch === ';') start = i + 1;
  }
  return out;
}

test('fonts: five files, at most 250 KB together', async ({}, info) => {
  test.skip(info.project.name !== 'pc-1440', 'once');
  const files = readdirSync('public/fonts').filter((f) => f.endsWith('.woff2'));
  const used = ['eb-garamond-400', 'eb-garamond-500', 'eb-garamond-italic-400', 'im-fell-french-canon-400', 'im-fell-dw-pica-sc-400'];
  for (const u of used) expect(files).toContain(`${u}.woff2`);
  const total = used.reduce((s, u) => s + statSync(`public/fonts/${u}.woff2`).size, 0);
  expect(total).toBeLessThanOrEqual(250 * 1024);
});

test('CSS: no forbidden features, no inline styles in the HTML', async ({}, info) => {
  test.skip(info.project.name !== 'pc-1440', 'once');
  for (const f of readdirSync('src/styles')) {
    const css = readFileSync(`src/styles/${f}`, 'utf8').replace(/\/\*[\s\S]*?\*\//g, '');
    expect(css, f).not.toMatch(/@container|:has\(|color-mix\(|subgrid|box-shadow|text-shadow|gradient\(/);
    expect(nested(css), f).toEqual([]);
  }
  const html = readFileSync('index.html', 'utf8');
  expect(html).not.toMatch(/\sstyle=/);
  expect(html).toContain('content="#F6F1E6"');
});

test('page: palette colours only, no shadows, gradients or rounded boxes, text >= 13 px', async ({ page }) => {
  const errors = watchErrors(page);
  await open(page, 'en');
  await reach(page, 'p3');
  expect(await styleViolations(page)).toEqual([]);
  await page.locator('.seal-btn').click();
  await page.waitForTimeout(400);
  expect(await styleViolations(page)).toEqual([]);
  noErrors(errors);
});
