// Frame rate with 4x CPU throttling (Chrome DevTools Protocol), phase 5 full town, PC and phone.
// Usage: node tools/render/fps.mjs [--case phase5] [--rate 4] [--seconds 6]
import { chromium } from 'playwright';
import { serve, waitReady, BASE } from './serve.mjs';

const arg = (k, d) => { const i = process.argv.indexOf(`--${k}`); return i > 0 ? process.argv[i + 1] : d; };
const CASE = arg('case', 'phase5');
const RATE = Number(arg('rate', '4'));
const SEC = Number(arg('seconds', '6'));
const stop = await serve();
const browser = await chromium.launch({ args: ['--disable-gpu-vsync', '--disable-frame-rate-limit'] });
try {
  for (const [name, w, h, dpr] of [['pc', 1440, 900, 1], ['pc', 1440, 900, 2], ['phone', 390, 844, 2], ['phone', 390, 844, 3]]) {
    const ctx = await browser.newContext({ viewport: { width: w, height: h }, deviceScaleFactor: dpr });
    const page = await ctx.newPage();
    await page.goto(`${BASE}/dev/scene.html?case=${CASE}`);
    await waitReady(page, 30000);
    const cdp = await ctx.newCDPSession(page);
    await cdp.send('Emulation.setCPUThrottlingRate', { rate: RATE });
    await page.waitForTimeout(1500);
    const r = await page.evaluate((s) => window.__fps(s), SEC);
    // also while panning (tiles being rebuilt)
    const pan = page.evaluate((s) => window.__fps(s), 4);
    for (let i = 0; i < 40; i++) { await page.evaluate(() => window.__scene.pan(-12, 0)); await page.waitForTimeout(100); }
    const rp = await pan;
    console.log(`${name} ${w}x${h} dpr${dpr} cpu/${RATE}: ${r.fps.toFixed(1)} fps (p95 ${r.p95.toFixed(1)} ms, worst ${r.worst.toFixed(1)} ms); panning: ${rp.fps.toFixed(1)} fps (p95 ${rp.p95.toFixed(1)} ms, worst ${rp.worst.toFixed(1)} ms)`);
    await ctx.close();
  }
} finally {
  await browser.close();
  stop();
}
