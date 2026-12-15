import { chromium } from 'playwright';
const [,, w, h, lang, phase] = process.argv;
const b = await chromium.launch(); const p = await b.newPage({ viewport: { width: +w, height: +h } });
await p.goto(`http://localhost:4173/?debug=1&lang=${lang}`); await p.waitForFunction(() => !!window.__wb);
await p.evaluate((n) => window.__wb.jump(n), +phase);
for (let i = 0; i < 10; i++) { await p.evaluate(() => window.__wb.skipAll()); await p.waitForTimeout(150); }
await p.waitForTimeout(1000);
console.log(await p.evaluate(() => {
  const out = [document.documentElement.scrollWidth, innerWidth];
  for (const e of document.querySelectorAll('#app *')) {
    const r = e.getBoundingClientRect();
    if (r.right > innerWidth + 1 && r.width > 0) out.push(e.tagName + '.' + e.className + ' ' + Math.round(r.width) + ' ' + (e.textContent || '').slice(0, 40));
  }
  return out.slice(0, 25).join('\n');
}));
await b.close();
