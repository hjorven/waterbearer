// Generates the PNG app icons from public/icons/favicon.svg (crisp pixel scaling).
// Usage: node tools/icons.mjs
import { chromium } from 'playwright';
import { readFileSync } from 'node:fs';

const svg = readFileSync(new URL('../public/icons/favicon.svg', import.meta.url), 'utf8');
const src = 'data:image/svg+xml;base64,' + Buffer.from(svg).toString('base64');
const jobs = [
  { file: 'icon-192.png', size: 192, inner: 192 },
  { file: 'icon-512.png', size: 512, inner: 512 },
  // Maskable: keep the bucket inside the 80 % safe zone.
  { file: 'maskable-512.png', size: 512, inner: 384 },
];
const b = await chromium.launch();
const p = await b.newPage();
for (const j of jobs) {
  await p.setViewportSize({ width: j.size, height: j.size });
  const pad = (j.size - j.inner) / 2;
  await p.setContent(`<html><body style="margin:0;background:#e9f3f7"><img src="${src}" style="position:absolute;left:${pad}px;top:${pad}px;width:${j.inner}px;height:${j.inner}px;image-rendering:pixelated"></body></html>`);
  await p.waitForTimeout(100);
  await p.screenshot({ path: new URL(`../public/icons/${j.file}`, import.meta.url).pathname });
}
await b.close();
console.log('icons written');
