// Starts `npx vite --port 5179` (or reuses a running one) and returns a stop function.
import { spawn } from 'node:child_process';

export const BASE = 'http://localhost:5179';

async function up() {
  try {
    const r = await fetch(`${BASE}/dev/scene.html`);
    return r.ok;
  } catch {
    return false;
  }
}

export async function serve() {
  if (await up()) return () => {};
  const p = spawn('npx', ['vite', '--port', '5179', '--strictPort'], { cwd: new URL('../../', import.meta.url).pathname, stdio: 'ignore', detached: true });
  for (let i = 0; i < 100; i++) {
    if (await up()) break;
    await new Promise((r) => setTimeout(r, 200));
  }
  return () => { try { process.kill(-p.pid); } catch { /* gone */ } };
}

export async function waitReady(page, ms = 20000) {
  const t0 = Date.now();
  while (Date.now() - t0 < ms) {
    if (await page.evaluate(() => window.__ready === true)) return true;
    await page.waitForTimeout(150);
  }
  return false;
}
