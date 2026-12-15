// Screenshots of the real game build: opening, phase 1 play, phases 2, 3, 5, the letter of a new town and
// the town's ending (title card), with the composition check of review 3.
//   npm run build && npx vite preview --port 5320 --strictPort   (in another shell), then:
//   node dev/scene-game-shoot.cjs [filter] [--fps] [--out dir] [--phases o,1,2,3,5] [--lang en|de|both] [--full] [--check]
// --fps: frame rate over 4 s in phases 3 and 5 (PC: 4x CPU throttle through CDP, phones unthrottled).
// --full: also the letter and the ending. --check: exit code 1 when a composition check fails.
// Composition (review 3): in phases 2-5 the subject (buildings, wells, channel and aqueduct with their
// arches, pipe, fountains) covers at least 35 % of the framed picture, the open terraced hill body (the
// repeated filler) at most 25 %. Fresh state each device (new context), ?debug=1 only for the later
// phases; the debug bar is hidden for the pictures. Uses the preinstalled Chromium of Playwright.
const { chromium } = require('playwright');
const fs = require('node:fs');
const path = require('node:path');

const BASE = process.env.BASE ?? 'http://localhost:5320/';
const args = process.argv.slice(2);
const opt = (k) => { const i = args.indexOf(k); return i >= 0 ? args[i + 1] : null; };
const OUT = opt('--out') ?? path.join(__dirname, '..', 'out', 'game-shots');
const filter = args.find((a, i) => !a.startsWith('--') && !['--out', '--lang', '--phases'].includes(args[i - 1])) ?? '';
const FPS = args.includes('--fps');
const FULL = args.includes('--full');
const CHECK = args.includes('--check');
// --phases o,1,2,3,5: only these shots (o = opening), for quick iteration
const PH = (opt('--phases') ?? 'o,1,2,3,5').split(',');
const LANGS = (opt('--lang') ?? 'en') === 'both' ? ['en', 'de'] : [opt('--lang') ?? 'en'];
const SUBJECT_MIN = 0.35;
const FILLER_MAX = 0.25;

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

const hideBar = () => { for (const e of document.querySelectorAll('[data-debug], .dbg')) e.style.display = 'none'; };
const settle = async (page, ms) => {
  await page.waitForTimeout(ms);
  await page.waitForFunction(() => { const s = window.__wb?.scene; if (!s) return true; const d = s._debug?.(); return !d || (d.cache.pending === 0 && d.missing === 0); }, null, { timeout: 15000 }).catch(() => {});
};
// review 3: no plate of the strip is cut by the edge of its row (under the amount column or the jug)
const stripCut = () => {
  const out = [];
  const rows = document.querySelector('.strip:not([hidden]) .plates');
  if (!rows || getComputedStyle(rows).display !== 'flex') return out;
  const row = rows.getBoundingClientRect();
  for (const p of rows.querySelectorAll('.tplate')) {
    if (p.offsetParent === null) continue;
    const r = p.getBoundingClientRect();
    const inside = Math.min(r.right, row.right) - Math.max(r.left, row.left);
    if (inside > 1 && inside < r.width - 1.5) out.push(`${p.dataset.key} ${Math.round(inside)}/${Math.round(r.width)}`);
  }
  return out;
};
const skip = (page) => page.evaluate(() => { const s = window.__wb.scene; for (let i = 0; i < 10 && s.momentPlaying(); i++) s.skipMoment(); });
const quiet = async (page) => {
  for (let i = 0; i < 30; i++) {
    const busy = await page.evaluate(() => { const w = window.__wb; const s = w.scene; for (let k = 0; k < 10 && s.momentPlaying(); k++) s.skipMoment(); w.app.caption?.closeCaption?.(false); w.app.caption?.skipCard?.(); return w.app.story.busy() || w.app.caption.captionOpen() || s.momentPlaying(); });
    if (!busy) break;
    await page.waitForTimeout(300);
  }
};

let fails = 0;
(async () => {
  fs.mkdirSync(OUT, { recursive: true });
  const browser = await chromium.launch();
  for (const lang of LANGS) {
    for (const [name, w, h, dpr, touch] of DEVICES) {
      if (filter && !name.includes(filter)) continue;
      const errs = [];
      const tag = LANGS.length > 1 || lang !== 'en' ? `${name}-${lang}` : name;
      const mk = async () => {
        const ctx = await browser.newContext({ viewport: { width: w, height: h }, deviceScaleFactor: dpr, hasTouch: touch, isMobile: touch && w < 900, locale: lang === 'de' ? 'de-DE' : 'en-US' });
        const page = await ctx.newPage();
        page.on('pageerror', (e) => errs.push(String(e)));
        page.on('console', (m) => { if (m.type() === 'error') errs.push(m.text()); });
        return { ctx, page };
      };
      // opening (fresh, no debug)
      if (PH.includes('o')) {
        const { ctx, page } = await mk();
        await page.goto(`${BASE}?lang=${lang}`);
        await page.waitForTimeout(4500);
        await page.screenshot({ path: path.join(OUT, `${tag}-opening.png`) });
        await ctx.close();
      }
      // play: phase 1 after the first input, then the later phases
      const { ctx, page } = await mk();
      await page.goto(`${BASE}?debug=1&lang=${lang}`);
      await page.waitForFunction(() => !!window.__wb, null, { timeout: 15000 });
      await page.waitForTimeout(1200);
      await page.evaluate(() => { const a = window.__wb.app; a.story.firstInput(); a.caption?.closeCaption?.(false); });
      await page.evaluate(hideBar);
      await settle(page, 1500);
      if (PH.includes('1')) await page.screenshot({ path: path.join(OUT, `${tag}-p1.png`) });
      for (const ph of [2, 3, 5]) {
        if (!PH.includes(String(ph))) continue;
        await page.evaluate((p) => window.__wb.jump(p), ph);
        await skip(page);
        await page.evaluate(hideBar);
        await settle(page, 3000);
        await quiet(page);
        await settle(page, 2500);
        await page.screenshot({ path: path.join(OUT, `${tag}-p${ph}.png`) });
        if (FPS && (ph === 3 || ph === 5)) {
          const cdp = await ctx.newCDPSession(page);
          await cdp.send('Emulation.setCPUThrottlingRate', { rate: dpr === 1 ? 4 : 1 });
          const r = await page.evaluate(() => new Promise((res) => {
            const ts = []; let last = performance.now(); const t0 = last;
            const f = (t) => { ts.push(t - last); last = t; if (t - t0 < 4000) requestAnimationFrame(f); else { ts.sort((a, b) => a - b); res({ fps: ts.length / ((t - t0) / 1000), p95: ts[Math.floor(ts.length * 0.95)] }); } };
            requestAnimationFrame(f);
          }));
          console.log(`fps ${tag} p${ph} ${dpr === 1 ? '4x throttle' : 'no throttle'}: ${r.fps.toFixed(1)} fps, p95 ${r.p95.toFixed(1)} ms`);
          await cdp.send('Emulation.setCPUThrottlingRate', { rate: 1 });
        }
        const m = await page.evaluate(() => {
          const s = window.__wb.scene;
          const f = s.framing?.();
          const c = s._composition?.();
          return { sky: f ? +(f.skyFrac * 100).toFixed(1) : null, z: f?.zoom, subject: c ? +(c.subject * 100).toFixed(1) : null, filler: c ? +(c.filler * 100).toFixed(1) : null, fore: c ? +(c.fore * 100).toFixed(1) : null, town: c ? +(c.town * 100).toFixed(1) : null };
        });
        const cut = await page.evaluate(stripCut);
        const ok = m.subject !== null && m.subject >= SUBJECT_MIN * 100 && m.filler <= FILLER_MAX * 100 && !cut.length;
        if (!ok) fails++;
        console.log(`${tag} p${ph} z${m.z} sky ${m.sky}% subject ${m.subject}% filler ${m.filler}% fore ${m.fore}% town ${m.town}%${cut.length ? ` strip cut: ${cut.join(', ')}` : ''} ${ok ? 'ok' : 'FAIL'}`);
      }
      if (FULL) {
        // the town's ending: title card of a complete town
        await page.evaluate(() => window.__wb.complete());
        for (let i = 0; i < 60 && !(await page.locator('.title-card').count()); i++) { await skip(page); await page.waitForTimeout(250); }
        await settle(page, 800);
        await page.screenshot({ path: path.join(OUT, `${tag}-ending.png`) });
        // the letter of the next town
        await page.evaluate(() => window.__wb.ctl.doFound());
        await page.waitForLoadState('load');
        await page.waitForFunction(() => !!window.__wb, null, { timeout: 15000 });
        await page.evaluate(hideBar);
        await page.locator('.letter-card').waitFor({ timeout: 15000 }).catch(() => {});
        await settle(page, 1500);
        await page.screenshot({ path: path.join(OUT, `${tag}-letter.png`) });
      }
      if (errs.length) console.log(`ERRORS ${tag}: ${errs.slice(0, 3).join(' | ')}`);
      else console.log(`shot ${tag}`);
      await ctx.close();
    }
  }
  await browser.close();
  if (CHECK && fails) { console.log(`composition: ${fails} FAIL`); process.exit(1); }
})();
