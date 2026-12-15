// Screenshots and checks of the scene renderer for plan v2 (05-auftrag-render.md, section 6).
//   npx vite --port 5196   (in another shell), then:
//   node dev/scene-shoot.cjs [filter] [--no-shots] [--checks] [--fps]
// Uses the preinstalled Chromium of Playwright (never runs "playwright install").
// Pictures: out/render-shots/<device>-<shot>.png. Checks print one line each and exit code 1 on failure.
const { chromium } = require('playwright');
const fs = require('node:fs');
const path = require('node:path');

const BASE = process.env.BASE ?? 'http://localhost:5291/dev/scene.html';
const OUT = path.join(__dirname, '..', 'out', 'render-shots');
const args = process.argv.slice(2);
const filter = args.find((a) => !a.startsWith('--')) ?? '';
const SHOTS = !args.includes('--no-shots');
const CHECKS = args.includes('--checks') || !SHOTS;
const FPS = args.includes('--fps');

// name, w, h, dpr, device, frame [t, r, b, l]
const DEVICES = [
  ['iphone12-safari', 390, 664, 3, 'phone', [0, 0, 156, 0]],
  ['iphone12-pwa', 390, 844, 3, 'phone', [47, 0, 190, 0]],
  ['iphonese-safari', 375, 548, 2, 'phone', [0, 0, 132, 0]],
  ['phone-landscape', 844, 390, 3, 'phoneLandscape', [0, 172, 0, 47]],
  ['android', 412, 915, 2.625, 'phone', [0, 0, 156, 0]],
  ['tablet-portrait', 820, 1180, 2, 'tablet', [0, 0, 196, 0]],
  ['tablet-landscape', 1180, 820, 2, 'tabletLandscape', [0, 320, 0, 0]],
  ['pc-1440', 1440, 900, 1, 'desktop', [0, 360, 0, 0]],
  ['pc-1920', 1920, 1080, 1, 'desktop', [0, 400, 0, 0]],
];

function groundFor(device, phase) {
  if (device === 'phone') return phase <= 1 ? 0.62 : 0.66;
  if (phase >= 3) return 0.9;
  return phase <= 1 ? 0.62 : 0.78;
}

function clearFor(w, h, fr, device) {
  const [t, r, b, l] = fr;
  const fw = w - l - r;
  const small = w < 380;
  const cw = small ? 260 : 300;
  const ch = device === 'phoneLandscape' ? 64 : small ? 88 : 100;
  return [[Math.round(l + (fw - cw) / 2), t, cw, ch], [l + 10, h - b - 23, 230, 46]];
}

// shot name, query, phase (for groundAt), only on these devices
const SHOTLIST = [
  ['opening', 'case=opening&river=0.12&cast=oldWoman:waiting,child:idle&rings=0', 1],
  ['phase1', 'case=phase1&rings=0&river=0.12', 1],
  ['phase2-great', 'case=great&sites=channel,carrier,house&rings=0&river=0.12', 2],
  ['phase3', 'case=phase3&sites=house,alley,market&rings=0&river=0.12', 3],
  ['phase3-events', 'case=events&rings=0&river=0.12', 3],
  ['phase5', 'case=phase5&rings=0&river=0.12', 5],
  ['complete', 'case=complete&rings=0&river=1', 5],
  ['spring-shot', 'case=phase1&story=spring&secs=6&rings=0&river=0.12', 1, ['iphone12-safari', 'pc-1440'], 2600],
  ['vignettes', 'case=vignettes', 0, ['iphone12-safari', 'android', 'pc-1440']],
  ['ending', 'case=ending&rings=0', 5, ['iphone12-safari', 'pc-1440'], 7000],
];

function url(dev, shot) {
  const [, w, h, , device, fr] = dev;
  const [, q, ph] = shot;
  if (q.startsWith('case=vignettes')) return `${BASE}?${q}`;
  const kc = clearFor(w, h, fr, device).map((r) => r.join(',')).join(';');
  return `${BASE}?${q}&frame=${fr.join(',')}&device=${device}&ground=${groundFor(device, ph)}&clear=${kc}`;
}

const fails = [];
const ok = (cond, msg) => { console.log(`${cond ? 'ok  ' : 'FAIL'} ${msg}`); if (!cond) fails.push(msg); };

async function open(browser, dev, u, extra = {}) {
  const [, w, h, dpr] = dev;
  const ctx = await browser.newContext({ viewport: { width: w, height: h }, deviceScaleFactor: dpr, ...extra });
  const page = await ctx.newPage();
  const errs = [];
  page.on('pageerror', (e) => errs.push(String(e)));
  page.on('console', (m) => { if (m.type() === 'error') errs.push(m.text()); });
  await page.goto(u);
  try { await page.waitForFunction(() => window.__ready === true, null, { timeout: 30000 }); } catch { errs.push('not ready'); }
  return { ctx, page, errs };
}

(async () => {
  fs.mkdirSync(OUT, { recursive: true });
  const browser = await chromium.launch();
  for (const dev of DEVICES) {
    for (const shot of SHOTLIST) {
      const name = `${dev[0]}-${shot[0]}`;
      if (filter && !name.includes(filter)) continue;
      if (shot[3] && !shot[3].includes(dev[0])) continue;
      const vig = shot[0] === 'vignettes';
      const { ctx, page, errs } = await open(browser, vig ? ['vig', Math.max(dev[1], 620), 2400, dev[3]] : dev, url(dev, shot));
      await page.waitForTimeout(shot[4] ?? 600);
      if (shot[0] === 'spring-shot') await page.waitForFunction(() => window.__ready === true, null, { timeout: 8000 }).catch(() => {});
      if (SHOTS) await page.screenshot({ path: path.join(OUT, `${name}.png`), fullPage: vig });
      if (CHECKS && !vig) {
        const r = await page.evaluate(() => {
          const s = window.__scene;
          const fr = s.framing();
          const inside = (p) => p && p.x >= fr.world.x && p.x <= fr.world.x + fr.world.w && p.y >= fr.world.y && p.y <= fr.world.y + fr.world.h;
          const houses = [0, 1, 2].map((i) => inside(s.screenPos({ kind: 'house', index: i })));
          const anchors = s.eventAnchors();
          const hitsOk = anchors.filter((a) => a.onScreen).every((a) => { const h = s.hitTest(a.x, a.y); return h && h.kind === a.target.kind && (!('id' in a.target) || h.id === a.target.id); });
          return { sky: fr.skyFrac, zoom: fr.zoom, houses, n: anchors.length, on: anchors.filter((a) => a.onScreen).length, hitsOk, debug: s._debug() };
        });
        if (shot[0] === 'phase3' || shot[0] === 'phase5') ok(r.sky <= 0.2, `${name} skyFrac ${(r.sky * 100).toFixed(1)} % (z${r.zoom})`);
        if (shot[0] === 'opening') {
          const sp = r.debug.spring;
          const fw = await page.evaluate(() => window.__scene.framing().world);
          const spIn = !!sp && sp.x >= fw.x && sp.x <= fw.x + fw.w && sp.y >= fw.y && sp.y <= fw.y + fw.h;
          ok(r.houses.every(Boolean) && spIn, `${name} houses 0..2 ${JSON.stringify(r.houses)} and spring ${spIn} inside frame (z${r.zoom})`);
        }
        if (shot[0] === 'phase3-events') ok(r.n === 6 && r.hitsOk, `${name} eventAnchors ${r.n} (on screen ${r.on}), hitTest at anchors ${r.hitsOk}`);
      }
      if (errs.length) ok(false, `${name} errors: ${errs.join(' | ')}`);
      else if (SHOTS) console.log(`shot ${name}`);
      await ctx.close();
    }
  }
  if (CHECKS && (!filter || filter === 'behaviour')) {
    for (const dev of [DEVICES[0], DEVICES[7]]) {
      // R1-5: holdCamera(1.5) and a purchase: the camera does not move for 1.5 s
      {
        const { ctx, page } = await open(browser, dev, url(dev, [0, 'case=phase3&rings=0&sites=house,alley,market', 3]));
        await page.waitForTimeout(1500);
        const snap = () => page.evaluate(() => { const s = window.__scene; const d = s._debug(); const f = s.framing(); return JSON.stringify({ cx: d.cx.toFixed(4), z: d.z, g: f.groundY, w: f.world, site: s.sites().map((x) => [Math.round(x.x), Math.round(x.y)]) }); });
        await page.evaluate(() => { const s = window.__scene; s.holdCamera(1.5); const c = window.__city; c.count.house += 6; c.bought.house += 6; c.count.well += 3; s.onEvent({ type: 'bought', id: 'house', n: 6 }, window.__view()); });
        const a = await snap();
        await page.waitForTimeout(600);
        const b = await snap();
        await page.waitForTimeout(800);
        const c2 = await snap();
        const camA = JSON.parse(a); const camB = JSON.parse(b); const camC = JSON.parse(c2);
        const same = (x, y) => x.cx === y.cx && x.z === y.z && x.g === y.g;
        ok(same(camA, camB) && same(camA, camC), `${dev[0]} holdCamera(1.5): camera unchanged at 0 / 0.6 / 1.4 s after a purchase`);
        await ctx.close();
      }
      // R1-3: sites keep their world position while the camera pans
      {
        const { ctx, page } = await open(browser, dev, url(dev, [0, 'case=phase3&rings=0&sites=house,alley,market', 3]));
        await page.waitForTimeout(800);
        const r = await page.evaluate(async () => {
          const s = window.__scene;
          const a = s.sites();
          s.pan(80, 0);
          await new Promise((res) => setTimeout(res, 120));
          const b = s.sites();
          return { n: a.length, world: a.every((x, i) => x.world.x === b[i].world.x && x.world.y === b[i].world.y && x.type === b[i].type), moved: a.some((x, i) => Math.abs(b[i].x - x.x - 80) < 2) };
        });
        ok(r.world && r.moved && r.n > 0, `${dev[0]} sites(): ${r.n} sites, world position stable while panning, screen position follows`);
        await ctx.close();
      }
      // R2-2: figureAt at the reported anchors
      {
        const { ctx, page } = await open(browser, dev, url(dev, [0, 'case=opening&cast=oldWoman:waiting,child:idle', 1]));
        await page.waitForTimeout(800);
        const r = await page.evaluate(() => { const s = window.__scene; const f = s.figures(); return { ids: f.map((a) => a.id), hit: f.filter((a) => a.onScreen).every((a) => s.figureAt(a.x, a.y) === a.id) }; });
        ok(r.hit && r.ids.includes('oldWoman') && r.ids.includes('child'), `${dev[0]} figures() ${r.ids.join(',')}; figureAt at each anchor hits it`);
        await ctx.close();
      }
    }
  }
  if (FPS) {
    // main-thread tile mode, phone Safari size, phase 5 (acceptance 7): mean frame time < 33 ms
    for (const [dev, q] of [[DEVICES[0], 'case=phase5&worker=0&rings=0'], [DEVICES[7], 'case=phase5&rings=0']]) {
      const { ctx, page } = await open(browser, dev, url(dev, [0, q, 5]));
      const cdp = await ctx.newCDPSession(page);
      await page.waitForTimeout(1500);
      const free = await page.evaluate(() => window.__fps(3));
      await cdp.send('Emulation.setCPUThrottlingRate', { rate: 4 });
      const thr = await page.evaluate(() => window.__fps(4));
      console.log(`fps ${dev[0]} ${q}: ${free.fps.toFixed(1)} fps, frame ${free.frameMs.toFixed(1)} ms; 4x throttle ${thr.fps.toFixed(1)} fps, frame ${thr.frameMs.toFixed(1)} ms, p95 ${thr.p95.toFixed(0)} ms`);
      await ctx.close();
    }
  }
  await browser.close();
  if (fails.length) { console.log(`${fails.length} check(s) failed`); process.exitCode = 1; }
})();
