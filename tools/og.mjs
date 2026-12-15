// Renders public/og.png (1200x630, the stage in phase 5) and docs/screenshot.png (1440x900, phase 3)
// from a running dev server. Usage: npx vite --port 5180 & node tools/og.mjs [http://localhost:5180]
import { chromium } from 'playwright';

const base = process.argv[2] ?? 'http://localhost:5180';
const b = await chromium.launch();

async function open(w, h, phase) {
  const ctx = await b.newContext({ viewport: { width: w, height: h } });
  const p = await ctx.newPage();
  await p.goto(`${base}/?debug=1&lang=en`);
  await p.waitForFunction(() => !!window.__wb);
  await p.evaluate((n) => window.__wb.jump(n), phase);
  for (let i = 0; i < 20; i++) { await p.evaluate(() => window.__wb.skipAll()); await p.waitForTimeout(200); }
  await p.addStyleTag({ content: '.dbg, .chips, .zoom, .chron, .nhint { display: none !important; }' });
  await p.waitForTimeout(2500);
  return p;
}

// PC layout: sidebar 380, so a 1580 wide window leaves a 1200 wide stage.
let p = await open(1580, 720, 5);
const box = await p.locator('.stage canvas').boundingBox();
await p.screenshot({ path: 'public/og.png', clip: { x: box.x, y: box.y, width: 1200, height: 630 } });
p = await open(1440, 900, 3);
await p.screenshot({ path: 'docs/screenshot.png' });
await b.close();
console.log('og.png and screenshot.png written');
