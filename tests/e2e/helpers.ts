// Shared helpers for the end-to-end tests: console error capture, debug access, overlap and
// clipping checks, real crank and carry.
import { expect, type Page, type TestInfo } from '@playwright/test';

export const LANGS = ['en', 'de'] as const;
export type Lang = typeof LANGS[number];

export function watchErrors(page: Page): string[] {
  const errors: string[] = [];
  page.on('console', (m) => { if (m.type() === 'error') errors.push(m.text()); });
  page.on('pageerror', (e) => errors.push(e.message));
  return errors;
}

export async function open(page: Page, lang: Lang, debug = true) {
  await page.goto(`/?lang=${lang}${debug ? '&debug=1' : ''}`);
  await page.locator('#app[data-layout]').waitFor();
  if (debug) await page.waitForFunction(() => !!window.__wb);
  await expect(page.locator('html')).toHaveAttribute('lang', lang);
}

export async function layout(page: Page) {
  return page.locator('#app').getAttribute('data-layout');
}

/** Hide the debug bar so it does not count in layout checks and screenshots. */
export async function hideDebug(page: Page) {
  await page.addStyleTag({ content: '.dbg { display: none !important; }' });
}

export async function skipMoments(page: Page) {
  for (let i = 0; i < 12; i++) {
    await page.evaluate(() => (window.__wb as any).skipAll());
    await page.waitForTimeout(150);
  }
}

export async function jump(page: Page, phase: number) {
  await page.evaluate((n) => (window.__wb as any).jump(n), phase);
  await skipMoments(page);
  await page.waitForTimeout(800);
}

export async function shot(page: Page, info: TestInfo, name: string) {
  await page.screenshot({ path: `out/e2e/${info.project.name}-${name}.png` });
}

/**
 * Visible interactive elements must not overlap each other. Each rect is clipped by its scrolling
 * ancestors first, so list entries scrolled under the buy bar do not count.
 */
export async function overlaps(page: Page): Promise<string[]> {
  return page.evaluate(() => {
    const sel = 'button:not(.sr-focus), [role="tab"], a[href], textarea, .gauges .g, .chips .chip';
    const els = [...document.querySelectorAll<HTMLElement>(sel)].filter((e) => !e.closest('.dbg, .veil, .menu, [hidden]'));
    const vis: { e: HTMLElement; r: { l: number; t: number; r: number; b: number } }[] = [];
    for (const e of els) {
      const cs = getComputedStyle(e);
      if (cs.visibility === 'hidden' || cs.display === 'none' || Number(cs.opacity) === 0) continue;
      const b = e.getBoundingClientRect();
      let r = { l: b.left, t: b.top, r: b.right, b: b.bottom };
      for (let p = e.parentElement; p; p = p.parentElement) {
        const ps = getComputedStyle(p);
        if (ps.display === 'none') { r = { l: 0, t: 0, r: 0, b: 0 }; break; }
        if (/(auto|scroll|hidden|clip)/.test(ps.overflow + ps.overflowX + ps.overflowY)) {
          const q = p.getBoundingClientRect();
          r = { l: Math.max(r.l, q.left), t: Math.max(r.t, q.top), r: Math.min(r.r, q.right), b: Math.min(r.b, q.bottom) };
        }
      }
      r = { l: Math.max(r.l, 0), t: Math.max(r.t, 0), r: Math.min(r.r, innerWidth), b: Math.min(r.b, innerHeight) };
      if (r.r - r.l < 2 || r.b - r.t < 2) continue;
      vis.push({ e, r });
    }
    const name = (e: HTMLElement) => `${e.tagName.toLowerCase()}.${[...e.classList].join('.')}[${(e.getAttribute('aria-label') ?? e.textContent ?? '').trim().slice(0, 24)}]`;
    const out: string[] = [];
    if (document.documentElement.scrollWidth > innerWidth + 1) out.push(`page wider than the window: ${document.documentElement.scrollWidth}`);
    // A control covered by a non-interactive panel (the drawer, the buy bar) is simply not visible;
    // a control covered by another control is an overlap.
    const covered = (e: HTMLElement, r: { l: number; t: number; r: number; b: number }) => {
      const top = document.elementFromPoint((r.l + r.r) / 2, (r.t + r.b) / 2) as HTMLElement | null;
      if (!top || e.contains(top) || top.contains(e)) return null;
      return top.closest(sel) as HTMLElement | null ?? 'panel';
    };
    for (let i = vis.length - 1; i >= 0; i--) {
      const c = covered(vis[i].e, vis[i].r);
      if (c === 'panel') vis.splice(i, 1);
      else if (c && !c.closest('.dbg')) out.push(`${name(vis[i].e)} under ${name(c)}`);
    }
    for (let i = 0; i < vis.length; i++) {
      for (let j = i + 1; j < vis.length; j++) {
        const a = vis[i];
        const b = vis[j];
        if (a.e.contains(b.e) || b.e.contains(a.e)) continue;
        const w = Math.min(a.r.r, b.r.r) - Math.max(a.r.l, b.r.l);
        const h = Math.min(a.r.b, b.r.b) - Math.max(a.r.t, b.r.t);
        if (w > 2 && h > 2) out.push(`${name(a.e)} x ${name(b.e)} (${Math.round(w)}x${Math.round(h)})`);
      }
    }
    return out;
  });
}

/** Names of buildings, lanes, upgrades, tabs and chips are never cut off. */
export async function clipped(page: Page): Promise<string[]> {
  return page.evaluate(() => {
    const sel = '.g .num, .item .nm, .item .s, .up .un, .g .name .nm, .lane h3 .exp > span, .up .unm, .tabs [role="tab"] span, .chip span, .goal .row > span, .best .l2, .best .l3 > span, .g .num > span';
    const out: string[] = [];
    for (const e of document.querySelectorAll<HTMLElement>(sel)) {
      if (e.closest('.dbg, [hidden], .sr') || !e.offsetParent || !e.textContent?.trim()) continue;
      if (e.scrollWidth > e.clientWidth + 1) out.push(`${e.className}: "${e.textContent.trim()}" ${e.scrollWidth}>${e.clientWidth}`);
    }
    return out;
  });
}

export async function checkLayout(page: Page) {
  expect(await overlaps(page), 'overlapping controls').toEqual([]);
  expect(await clipped(page), 'clipped names').toEqual([]);
}

/** Screen position of a scene target (well, house, ...) in page coordinates. */
export async function targetPos(page: Page, target: object) {
  return page.evaluate((tg) => {
    const s = (window.__wb as any).scene;
    const r = (document.querySelector('.stage canvas') as HTMLElement).getBoundingClientRect();
    const q = s.screenPos(tg);
    return q ? { x: r.left + q.x, y: r.top + q.y } : null;
  }, target);
}

export async function waitHandFree(page: Page) {
  await page.waitForFunction(() => {
    const w = window.__wb as any;
    return !w.scene.busy() && w.app.hand.state === 'idle';
  }, null, { timeout: 15_000 });
}

/** Position of a target once the camera has settled (two equal readings). */
export async function stablePos(page: Page, target: object) {
  let a = await targetPos(page, target);
  for (let i = 0; i < 20; i++) {
    await page.waitForTimeout(150);
    const b = await targetPos(page, target);
    if (a && b && Math.abs(a.x - b.x) < 1 && Math.abs(a.y - b.y) < 1) return b;
    a = b;
  }
  return a;
}

/** One real crank (pointer held on the well) and one real carry (tap on the first house). */
export async function crankAndCarry(page: Page) {
  await waitHandFree(page);
  for (let i = 0; i < 3 && await page.evaluate(() => (window.__wb as any).app.hand.state !== 'holding'); i++) {
    const well = await stablePos(page, { kind: 'well' });
    expect(well).not.toBeNull();
    await page.mouse.move(well!.x, well!.y);
    await page.mouse.down();
    await page.waitForTimeout(950);
    await page.mouse.up();
    await page.waitForTimeout(150);
  }
  expect(await page.evaluate(() => (window.__wb as any).app.hand.state)).toBe('holding');
  const before = await page.evaluate(() => (window.__wb as any).ctl.city.stats.buckets);
  for (let i = 0; i < 3 && await page.evaluate(() => (window.__wb as any).app.hand.state === 'holding'); i++) {
    const house = await stablePos(page, { kind: 'house', index: 0 });
    expect(house).not.toBeNull();
    await page.mouse.click(house!.x, house!.y + 14);
    await page.waitForTimeout(300);
  }
  await page.waitForFunction((b) => (window.__wb as any).ctl.city.stats.buckets > b, before, { timeout: 10_000 });
}

export function noErrors(errors: string[]) {
  expect(errors.filter((e) => !/favicon|ResizeObserver loop/.test(e))).toEqual([]);
}
