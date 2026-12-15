// Contact sheet of e2e screenshots: node tools/dev/sheet.mjs <prefix> <out.png> [cols]
import { chromium } from 'playwright';
import { readdirSync, readFileSync } from 'node:fs';
const [,, prefix, out, cols = '5'] = process.argv;
const files = readdirSync('out/e2e').filter((f) => f.startsWith(prefix)).sort();
const imgs = files.map((f) => `<figure><img src="data:image/png;base64,${readFileSync('out/e2e/' + f).toString('base64')}"><figcaption>${f}</figcaption></figure>`).join('');
const b = await chromium.launch(); const p = await b.newPage({ viewport: { width: 2400, height: 1000 } });
await p.setContent(`<style>body{margin:0;display:grid;grid-template-columns:repeat(${cols},1fr);gap:6px;background:#888;font:12px sans-serif}img{width:100%;display:block}figure{margin:0}</style>${imgs}`);
await p.waitForTimeout(300);
await p.screenshot({ path: out, fullPage: true });
await b.close();
console.log(files.length);
