// Screenshots of the style sample. node dev/style/shoot.cjs [filter]
// Uses the preinstalled Chromium of Playwright (never runs "playwright install").
const { chromium } = require('playwright');
const OUT = '/mnt/project-files/spielideen/aquaedukt/ueberarbeitung/mockups/';
const BASE = 'http://localhost:5196/dev/style/';
const shots = [
  ['phone-390x844-en-p1-opening', 390, 844, 3, 'p1', 'en', 1],
  ['phone-390x844-en-p3', 390, 844, 3, 'p3', 'en', 1],
  ['phone-390x844-en-buy', 390, 844, 3, 'buy', 'en', 1],
  ['phone-390x844-de-p3', 390, 844, 3, 'p3', 'de', 1],
  ['phone-375x667-de-p3', 375, 667, 2, 'p3', 'de', 0],
  ['phone-390x844-de-p1-opening', 390, 844, 3, 'p1', 'de', 1],
  ['tablet-820x1180-en-p1-opening', 820, 1180, 2, 'p1', 'en', 0],
  ['tablet-820x1180-en-p3', 820, 1180, 2, 'p3', 'en', 0],
  ['tablet-820x1180-de-buy', 820, 1180, 2, 'buy', 'de', 0],
  ['pc-1440x900-en-p1-opening', 1440, 900, 1, 'p1', 'en', 0],
  ['pc-1440x900-en-p3', 1440, 900, 1, 'p3', 'en', 0],
  ['pc-1440x900-de-buy', 1440, 900, 1, 'buy', 'de', 0],
];
(async () => {
  const filter = process.argv[2] || '';
  const browser = await chromium.launch();
  for (const [name, w, h, dpr, scene, lang, safe] of shots) {
    if (filter && !name.includes(filter)) continue;
    const ctx = await browser.newContext({ viewport: { width: w, height: h }, deviceScaleFactor: dpr, hasTouch: w < 1100, isMobile: w < 600 });
    const page = await ctx.newPage();
    const errs = [];
    page.on('console', (m) => { if (m.type() === 'error' || m.type() === 'warning') errs.push(m.text()); });
    page.on('pageerror', (e) => errs.push(String(e)));
    await page.goto(`${BASE}?scene=${scene}&lang=${lang}${safe ? '&safe=1' : ''}`);
    try { await page.waitForFunction(() => window.__ready === true, null, { timeout: 20000 }); } catch { errs.push('not ready'); }
    await page.waitForTimeout(700);
    if (process.env.CLICK && scene === 'p3') { await page.click('.seal-btn'); await page.waitForTimeout(600); }
    await page.screenshot({ path: `${OUT}${name}${process.env.CLICK ? '-ledger' : ''}.png` });
    const info = await page.evaluate(() => [window.__info, window.__sites && window.__sites()]);
    console.log(name, JSON.stringify(info).slice(0, 300), errs.join(' | '));
    await ctx.close();
  }
  await browser.close();
})();
