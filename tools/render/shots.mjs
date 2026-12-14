// Screenshots of every harness case at PC, tablet and phone, DPR 1 and 2 -> out/render/.
// Usage: node tools/render/shots.mjs [--cases phase1,phase3] [--devices pc,phone] [--dpr 1,2]
import { chromium } from 'playwright';
import { mkdirSync } from 'node:fs';
import { serve, waitReady, BASE } from './serve.mjs';

const arg = (k, d) => { const i = process.argv.indexOf(`--${k}`); return i > 0 ? process.argv[i + 1].split(',') : d; };
const CASES = arg('cases', ['phase1', 'phase2', 'great', 'phase3', 'phase4', 'phase5', 'land-river', 'land-hill', 'land-steppe', 'land-lagoon', 'land-cliff', 'land-oasis', 'night', 'clear', 'firstwater', 'crank']);
const DEV = { pc: [1440, 900], tablet: [1180, 820], phone: [390, 844] };
const DEVICES = arg('devices', Object.keys(DEV));
const DPRS = arg('dpr', ['1', '2']).map(Number);
const out = new URL('../../out/render/', import.meta.url).pathname;
mkdirSync(out, { recursive: true });

const stop = await serve();
const browser = await chromium.launch();
try {
  for (const dpr of DPRS) {
    for (const dev of DEVICES) {
      const [w, h] = DEV[dev];
      const ctx = await browser.newContext({ viewport: { width: w, height: h }, deviceScaleFactor: dpr });
      const page = await ctx.newPage();
      page.on('console', (m) => { if (m.type() === 'error') console.log(`[${dev}] ${m.text()}`); });
      page.on('pageerror', (e) => console.log(`[${dev}] pageerror ${e.message}`));
      for (const c of CASES) {
        await page.goto(`${BASE}/dev/scene.html?case=${c}&w=${w}&h=${h}`);
        const ok = await waitReady(page);
        await page.waitForTimeout(c === 'firstwater' ? 1800 : 400);
        const f = `${out}${c}-${dev}-${dpr}x.png`;
        await page.screenshot({ path: f });
        console.log(ok ? 'ok ' : 'TIMEOUT ', f);
      }
      await ctx.close();
    }
  }
} finally {
  await browser.close();
  stop();
}
