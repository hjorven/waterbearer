// The built page: no inline scripts or styles, meta tags, manifest, service worker file, 404 page.
import { test, expect } from '@playwright/test';

test('static files and meta', async ({ page, request }, info) => {
  test.skip(info.project.name !== 'pc-1440x900', 'once is enough');
  const res = await request.get('/');
  const html = await res.text();
  expect(html).not.toMatch(/<script(?![^>]*\bsrc=)[^>]*>/);
  expect(html).not.toMatch(/<style/);
  expect(html).not.toMatch(/\sstyle=/);
  expect(html).toContain('name="robots" content="noindex');
  expect(html).toContain('rel="canonical"');
  expect((await request.get('/manifest.webmanifest')).ok()).toBe(true);
  for (const f of ['/icons/icon-192.png', '/icons/icon-512.png', '/icons/maskable-512.png', '/og.png']) {
    expect((await request.get(f)).ok(), f).toBe(true);
  }
  const sw = await request.get('/sw.js');
  if (sw.ok() && (sw.headers()['content-type'] ?? '').includes('javascript')) {
    expect(await sw.text()).toContain('waterbearer-');
  }
  await page.goto('/?lang=de');
  await expect(page.locator('html')).toHaveAttribute('lang', 'de');
});

test('runs under the production Content Security Policy', async ({ page }, info) => {
  test.skip(info.project.name !== 'pc-1440x900' && info.project.name !== 'phone-390x844', 'two sizes are enough');
  const { readFileSync } = await import('node:fs');
  const csp = /Content-Security-Policy: (.*)/.exec(readFileSync('public/_headers', 'utf8'))![1].trim();
  await page.route('**/*', async (route) => {
    const res = await route.fetch();
    const ct = res.headers()['content-type'] ?? '';
    const headers = { ...res.headers() };
    if (ct.includes('text/html')) headers['content-security-policy'] = csp;
    await route.fulfill({ response: res, headers });
  });
  await page.addInitScript(() => {
    (window as any).__csp = [];
    document.addEventListener('securitypolicyviolation', (e) => (window as any).__csp.push(`${e.violatedDirective} ${e.blockedURI}`));
  });
  await page.goto('/?debug=1&lang=en');
  await page.waitForFunction(() => !!window.__wb);
  await page.evaluate((n) => (window.__wb as any).jump(n), 3);
  await page.waitForTimeout(2000);
  expect(await page.evaluate(() => (window as any).__csp)).toEqual([]);
});
