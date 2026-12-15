// Screenshots of the real game build (renderer review fixes): opening, phase 1 play, phases 2, 3, 5.
//   npm run build && npx vite preview --port 5320 --strictPort   (in another shell), then:
//   node dev/scene-game-shoot.cjs [filter] [--fps] [--out dir]
// --fps: frame rate over 4 s in phases 3 and 5 (PC: 4x CPU throttle through CDP, phones unthrottled).
// Fresh state each device (new context), English, ?debug=1 only for the later phases; the debug bar is
// hidden for the pictures. Uses the preinstalled Chromium of Playwright.
const { chromium } = require('playwright');
const fs = require('node:fs');
const path = require('node:path');

const BASE = process.env.BASE ?? 'http://localhost:5320/';
const args = process.argv.slice(2);
const oi = args.indexOf('--out');
const OUT = oi >= 0 ? args[oi + 1] : path.join(__dirname, '..', 'out', 'game-shots');
const filter = args.find((a, i) => !a.startsWith('--') && args[i - 1] !== '--out') ?? '';
const FPS = args.includes('--fps');

const DEVICES = [
  ['iphone12-safari', 390, 664, 3, true],
  ['iphonese-safari', 375, 548, 2, true],
  ['phone-landscape', 844, 390, 3, true],
  ['android', 412, 915, 2.625, true],
  ['tablet-portrait', 820, 1180, 2, true],
  ['tablet-landscape', 1180, 820, 2, true],
  ['pc-1440', 1440, 900, 1, false],
  ['pc-1920', 1920, 1080, 1, false],
];

const hideBar = () => { for (const e of document.querySelectorAll('[data-debug]')) e.style.display = 'none'; };
const settle = async (page, ms) => {
  await page.waitForTimeout(ms);
  await page.waitForFunction(() => { const s = window.__wb?.scene; if (!s) return true; const d = s._debug?.(); return !d || (d.cache.pending === 0 && d.missing === 0); }, null, { timeout: 15000 }).catch(() => {});
};

(async () => {
  fs.mkdirSync(OUT, { recursive: true });
  const browser = await chromium.launch();
  for (const [name, w, h, dpr, touch] of DEVICES) {
    if (filter && !name.includes(filter)) continue;
    const errs = [];
    const mk = async () => {
      const ctx = await browser.newContext({ viewport: { width: w, height: h }, deviceScaleFactor: dpr, hasTouch: touch, isMobile: touch && w < 900, locale: 'en-US' });
      const page = await ctx.newPage();
      page.on('pageerror', (e) => errs.push(String(e)));
      page.on('console', (m) => { if (m.type() === 'error') errs.push(m.text()); });
      return { ctx, page };
    };
    // opening (fresh, no debug)
    {
      const { ctx, page } = await mk();
      await page.goto(BASE);
      await page.waitForTimeout(4500);
      await page.screenshot({ path: path.join(OUT, `${name}-opening-4s.png`) });
      await ctx.close();
    }
    // play: phase 1 after the first input, then the later phases
    const { ctx, page } = await mk();
    await page.goto(BASE + '?debug=1');
    await page.waitForFunction(() => !!window.__wb, null, { timeout: 15000 });
    await page.waitForTimeout(1200);
    await page.evaluate(() => { const a = window.__wb.app; a.story.firstInput(); });
    await page.evaluate(hideBar);
    await settle(page, 1500);
    await page.screenshot({ path: path.join(OUT, `${name}-p1.png`) });
    for (const ph of [2, 3, 5]) {
      await page.evaluate((p) => { window.__wb.jump(p); const s = window.__wb.scene; for (let i = 0; i < 10 && s.momentPlaying(); i++) s.skipMoment(); }, ph);
      await page.evaluate(hideBar);
      await settle(page, 3500);
      await page.evaluate(() => { const s = window.__wb.scene; for (let i = 0; i < 10 && s.momentPlaying(); i++) s.skipMoment(); window.__wb.app.caption?.closeCaption?.(false); });
      await settle(page, 2500);
      await page.screenshot({ path: path.join(OUT, `${name}-p${ph}.png`) });
      if (FPS && (ph === 3 || ph === 5)) {
        const cdp = await ctx.newCDPSession(page);
        await cdp.send('Emulation.setCPUThrottlingRate', { rate: dpr === 1 ? 4 : 1 });
        const r = await page.evaluate(() => new Promise((res) => {
          const ts = []; let last = performance.now(); const t0 = last;
          const f = (t) => { ts.push(t - last); last = t; if (t - t0 < 4000) requestAnimationFrame(f); else { ts.sort((a, b) => a - b); res({ fps: ts.length / ((t - t0) / 1000), p95: ts[Math.floor(ts.length * 0.95)] }); } };
          requestAnimationFrame(f);
        }));
        console.log(`fps ${name} p${ph} ${dpr === 1 ? '4x throttle' : 'no throttle'}: ${r.fps.toFixed(1)} fps, p95 ${r.p95.toFixed(1)} ms`);
        await cdp.send('Emulation.setCPUThrottlingRate', { rate: 1 });
      }
      const fr = await page.evaluate(() => { const f = window.__wb.scene.framing?.(); return f ? { sky: +(f.skyFrac * 100).toFixed(1), z: f.zoom } : null; });
      console.log(`${name} p${ph} framing ${JSON.stringify(fr)}`);
    }
    if (errs.length) console.log(`ERRORS ${name}: ${errs.slice(0, 3).join(' | ')}`);
    else console.log(`shot ${name}`);
    await ctx.close();
  }
  await browser.close();
})();
