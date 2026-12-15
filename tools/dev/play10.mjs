// Plays the first 10 minutes with real pointer input at normal speed and logs milestones.
import { chromium } from 'playwright';
const base = process.argv[2] ?? 'http://localhost:4173';
const mins = Number(process.argv[3] ?? 10);
const b = await chromium.launch();
const p = await b.newPage({ viewport: { width: 1440, height: 900 } });
const errors = [];
p.on('pageerror', (e) => errors.push(e.message));
p.on('console', (m) => { if (m.type() === 'error') errors.push(m.text()); });
await p.goto(`${base}/?debug=1&lang=en`);
await p.waitForFunction(() => !!window.__wb);
await p.click('.dbgt');
const t0 = Date.now();
const el = () => ((Date.now() - t0) / 1000).toFixed(0) + ' s';
const st = () => p.evaluate(() => { const w = window.__wb; const c = w.ctl.city; return { coins: c.coins, hand: w.app.hand.state, busy: w.scene.busy(), carrier: c.count.carrier, ups: c.upgrades.length, buckets: c.stats.buckets, count: { ...c.count }, rate: 0 }; });
const pos = (t) => p.evaluate((t) => { const s = window.__wb.scene; const r = document.querySelector('.stage canvas').getBoundingClientRect(); const q = s.screenPos(t); return q && { x: r.left + q.x, y: r.top + q.y }; }, t);
const log = [];
let firstBuy = null, firstCarrier = null, lastCount = 0;
while (Date.now() - t0 < mins * 60_000) {
  let s = await st();
  // buy when the best-buy button is ready, or a visible affordable upgrade
  const bought = await p.evaluate(() => {
    const best = document.querySelector('.best.ready:not(:disabled)');
    const up = [...document.querySelectorAll('.up.can')].find((e) => e.offsetParent);
    const item = [...document.querySelectorAll('.item.can .buyb')].find((e) => e.offsetParent);
    const el = (best && best.offsetParent) ? best : up ?? item;
    if (!el) return null;
    const r = el.getBoundingClientRect();
    return { x: r.left + r.width / 2, y: r.top + r.height / 2, what: el.className };
  });
  if (bought) {
    await p.mouse.click(bought.x, bought.y);
    await p.waitForTimeout(200);
    const s2 = await st();
    const n = s2.ups + Object.values(s2.count).reduce((a, x) => a + x, 0);
    if (n > lastCount) { lastCount = n; log.push(`${el()} bought (${bought.what}) coins ${s2.coins.toFixed(1)}`); if (!firstBuy) firstBuy = el(); }
    if (!firstCarrier && s2.carrier > 0) { firstCarrier = el(); log.push(`${el()} FIRST CARRIER`); }
    continue;
  }
  if (s.busy || s.hand === 'carrying') { await p.waitForTimeout(200); continue; }
  if (s.hand === 'idle') {
    const w = await pos({ kind: 'well' });
    if (w) { await p.mouse.move(w.x, w.y); await p.mouse.down(); await p.waitForTimeout(950); await p.mouse.up(); }
    await p.waitForTimeout(150);
  }
  s = await st();
  if (s.hand === 'holding') {
    const h = await pos({ kind: 'house', index: 0 });
    if (h) await p.mouse.click(h.x, h.y + 14);
    await p.waitForTimeout(300);
  }
}
const s = await st();
console.log(log.join('\n'));
console.log('first purchase', firstBuy, 'first carrier', firstCarrier, 'end', JSON.stringify({ coins: Math.round(s.coins), buckets: s.buckets, count: s.count, ups: s.ups }));
await p.screenshot({ path: 'out/play10.png' });
console.log('errors', errors);
await b.close();
