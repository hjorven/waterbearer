// Renders all sprites in all detail levels into out/render/contact-sheet.png and prints the
// hatched-area share per phase (design 3.3: at most 45 %).
import { chromium } from 'playwright';
import { mkdirSync, writeFileSync } from 'node:fs';
import { serve, waitReady, BASE } from './serve.mjs';

const out = new URL('../../out/render/', import.meta.url).pathname;
mkdirSync(out, { recursive: true });
const stop = await serve();
const browser = await chromium.launch();
try {
  const page = await browser.newPage({ viewport: { width: 1200, height: 900 } });
  page.on('pageerror', (e) => console.log(`pageerror ${e.message}`));
  await page.goto(`${BASE}/dev/scene.html?case=contact`);
  await waitReady(page, 60000);
  const stats = await page.evaluate(() => window.__stats);
  const url = await page.evaluate(() => [...document.querySelectorAll('canvas')].pop().toDataURL('image/png'));
  writeFileSync(`${out}contact-sheet.png`, Buffer.from(url.split(',')[1], 'base64'));
  console.log('contact sheet:', `${out}contact-sheet.png`);
  console.log('hatched-area share (limit 45 %):');
  let bad = 0;
  for (const [k, v] of Object.entries(stats)) {
    const pct = (v * 100).toFixed(1);
    if (v > 0.45) bad++;
    console.log(`  ${k.padEnd(18)} ${pct.padStart(5)} %${v > 0.45 ? '  OVER' : ''}`);
  }
  process.exitCode = bad ? 1 : 0;
} finally {
  await browser.close();
  stop();
}
