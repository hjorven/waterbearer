// Shared helpers for the end-to-end tests of the UI rework (plan v2): debug access, the save states
// of the work order (reached through the debug bar, which plays the reference buys), overlap,
// target size and style checks, real crank and carry.
import { expect, type Page, type TestInfo } from '@playwright/test';
import { mkdirSync } from 'node:fs';

export const LANGS = ['en', 'de'] as const;
export type Lang = typeof LANGS[number];
type W = any; // window.__wb (debug bar)

export function watchErrors(page: Page): string[] {
  const errors: string[] = [];
  page.on('console', (m) => { if (m.type() === 'error') errors.push(m.text()); });
  page.on('pageerror', (e) => errors.push(e.message));
  return errors;
}

export function noErrors(errors: string[]) {
  expect(errors.filter((e) => !/favicon|ResizeObserver loop/.test(e))).toEqual([]);
}

/** Simulated safe areas of the home-screen iPhone (iphone12-pwa). */
export async function safeAreas(page: Page, info: TestInfo) {
  if (info.project.name !== 'iphone12-pwa') return;
  await page.addInitScript(() => {
    document.addEventListener('DOMContentLoaded', () => {
      document.documentElement.style.setProperty('--sat', '47px');
      document.documentElement.style.setProperty('--sab', '34px');
    });
  });
}

export async function open(page: Page, lang: Lang, debug = true) {
  await page.goto(`/?lang=${lang}${debug ? '&debug=1' : ''}`);
  await page.locator('#game[data-device]').waitFor();
  if (debug) await page.waitForFunction(() => !!window.__wb);
  await expect(page.locator('html')).toHaveAttribute('lang', lang);
  if (debug) await hideDebug(page);
}

export async function device(page: Page) {
  return page.locator('#game').getAttribute('data-device');
}

/** Hide the debug bar so it does not count in layout checks and screenshots. */
export async function hideDebug(page: Page) {
  await page.addStyleTag({ content: '.dbg { display: none !important; }' });
}

export async function skipMoments(page: Page) {
  for (let i = 0; i < 12; i++) {
    await page.evaluate(() => (window.__wb as W).skipAll());
    await page.waitForTimeout(120);
  }
}

/** Ends the opening (first input) without buying anything. */
export async function pastOpening(page: Page) {
  await page.evaluate(() => { const w = window.__wb as W; w.app.story.firstInput(); w.app.caption.closeCaption(false); });
}

/** Let the story queue run dry: captions, cards and banners end; moments are skipped. */
export async function settle(page: Page, maxMs = 12_000) {
  const t0 = Date.now();
  while (Date.now() - t0 < maxMs) {
    await skipMoments(page);
    const busy = await page.evaluate(() => { const w = window.__wb as W; return w.app.story.busy() || w.app.caption.captionOpen(); });
    if (!busy) break;
    await page.evaluate(() => { const w = window.__wb as W; w.app.caption.closeCaption(false); w.app.caption.skipCard(); });
    await page.waitForTimeout(400);
  }
  await page.waitForTimeout(300);
}

// ---------------------------------------------------------------- save states (Q1)
export type State = 'p1' | 'p2thirst' | 'great3' | 'p3' | 'p3events' | 'p5' | 'complete' | 'cistern';

export async function reach(page: Page, s: State) {
  await pastOpening(page);
  const ev = (fn: (w: W) => void) => page.evaluate(`(${fn.toString()})(window.__wb)`);
  switch (s) {
    case 'p1': break;
    case 'p2thirst':
      await page.evaluate(() => (window.__wb as W).jump(2));
      await thirst(page);
      break;
    case 'great3':
      await page.evaluate(() => (window.__wb as W).jump(2));
      await ev((w) => { const c = w.ctl.city; for (let i = 0; i < 400 && c.sections < 3; i++) { w.give(1e9); const o = w.app.offersNow().find((x: any) => x.section != null); if (!o) break; w.app.shop.buy(o, 'test', null, 1); } });
      break;
    case 'p3': await page.evaluate(() => (window.__wb as W).jump(3)); break;
    case 'p3events':
      await page.evaluate(() => (window.__wb as W).jump(3));
      await thirst(page);
      await ev((w) => {
        const c = w.ctl.city;
        for (let i = 0; i < 2; i++) { const slot = c.leaks.length; c.leaks.push({ id: c.nextId++, t0: c.t, slot }); w.ctl.session.emit([{ type: 'leak', slot }]); }
        c.cloud = { id: c.nextId++, until: c.t + 60, x: 0.6 };
        w.ctl.session.emit([{ type: 'cloud' }]);
        w.app.refresh(true);
      });
      break;
    case 'p5': await page.evaluate(() => (window.__wb as W).jump(5)); break;
    case 'complete': await page.evaluate(() => (window.__wb as W).complete()); break;
    case 'cistern':
      await page.evaluate(() => (window.__wb as W).jump(3));
      await ev((w) => { w.ctl.city.cistern = 5000; w.app.refresh(true); });
      break;
  }
  await settle(page);
}

export async function thirst(page: Page) {
  await page.evaluate(() => {
    const w = window.__wb as W;
    const c = w.ctl.city;
    c.thirst = { id: c.nextId++, house: 0, until: c.t + 120 };
    w.ctl.session.emit([{ type: 'thirst', house: 0 }]);
    w.app.refresh(true);
  });
}

export async function shot(page: Page, info: TestInfo, lang: string, name: string) {
  mkdirSync('out/shots', { recursive: true });
  await page.screenshot({ path: `out/shots/${info.project.name}-${lang}-${name}.png` });
}

// ---------------------------------------------------------------- checks
type R = { l: number; t: number; r: number; b: number };

/** Visible controls must not overlap each other (clipped by their scrolling ancestors). */
export async function overlaps(page: Page): Promise<string[]> {
  return page.evaluate(() => {
    const sel = 'button:not(.sr-focus), [role="radio"], a[href], textarea, .meter, .cartouche, .chapter, .chronicle.show, .nowline';
    const els = [...document.querySelectorAll<HTMLElement>(sel)].filter((e) => !e.closest('.dbg, [hidden], .sr'));
    const vis: { e: HTMLElement; r: R }[] = [];
    for (const e of els) {
      const cs = getComputedStyle(e);
      if (cs.visibility === 'hidden' || cs.display === 'none' || Number(cs.opacity) === 0) continue;
      const b = e.getBoundingClientRect();
      let r = { l: b.left, t: b.top, r: b.right, b: b.bottom };
      for (let p = e.parentElement; p; p = p.parentElement) {
        const ps = getComputedStyle(p);
        if (ps.display === 'none' || ps.visibility === 'hidden') { r = { l: 0, t: 0, r: 0, b: 0 }; break; }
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
    for (let i = 0; i < vis.length; i++) {
      for (let j = i + 1; j < vis.length; j++) {
        const a = vis[i];
        const b = vis[j];
        if (a.e.contains(b.e) || b.e.contains(a.e)) continue;
        // a modal layer covers what is under it on purpose
        const layer = (e: HTMLElement) => e.closest('.book.modal.open, .sheet-veil, .moment-veil, .block') ? 1 : 0;
        if (layer(a.e) !== layer(b.e)) continue;
        // the sticky foot of the ledger covers rows scrolled under it
        if (!!a.e.closest('.lg-foot') !== !!b.e.closest('.lg-foot')) continue;
        const w = Math.min(a.r.r, b.r.r) - Math.max(a.r.l, b.r.l);
        const h = Math.min(a.r.b, b.r.b) - Math.max(a.r.t, b.r.t);
        if (w > 2 && h > 2) out.push(`${name(a.e)} x ${name(b.e)} (${Math.round(w)}x${Math.round(h)})`);
      }
    }
    return out;
  });
}

/** Every visible control is at least 44 x 44 px (g.4 Nr. 4). */
export async function smallTargets(page: Page): Promise<string[]> {
  return page.evaluate(() => {
    const out: string[] = [];
    for (const e of document.querySelectorAll<HTMLElement>('button, [role="radio"], a[href], label.btn')) {
      if (e.closest('.dbg, [hidden], .sr') || e.classList.contains('sr-focus')) continue;
      const cs = getComputedStyle(e);
      if (cs.display === 'none' || cs.visibility === 'hidden') continue;
      const b = e.getBoundingClientRect();
      if (b.width < 1 || b.height < 1) continue;
      if (b.width < 43.5 || b.height < 43.5) out.push(`${e.className || e.tagName}[${(e.textContent ?? '').trim().slice(0, 20)}] ${Math.round(b.width)}x${Math.round(b.height)}`);
    }
    return out;
  });
}

/** Style rules (g.4 Nr. 5): no shadows, no gradients, round corners only on circles, font >= 13 px, palette colours. */
export async function styleViolations(page: Page): Promise<string[]> {
  return page.evaluate(() => {
    const out: string[] = [];
    const root = getComputedStyle(document.documentElement);
    const water = getComputedStyle(document.querySelector('#game')!).getPropertyValue('--water').trim();
    const allowed = new Set<string>();
    const norm = (c: string) => { const d = document.createElement('i'); d.style.color = c; document.body.append(d); const v = getComputedStyle(d).color; d.remove(); return v; };
    for (const v of ['--paper', '--ink', '--ink-soft', '--water', '--water-text']) {
      const c = (getComputedStyle(document.querySelector('#game')!).getPropertyValue(v) || root.getPropertyValue(v)).trim();
      if (c) allowed.add(norm(c));
    }
    if (water) allowed.add(norm(water));
    allowed.add('rgba(0, 0, 0, 0)');
    for (const e of document.querySelectorAll<HTMLElement>('#game *, .book *, .sheet-veil *, .moment-veil *')) {
      if (e.closest('.dbg, svg, canvas, [hidden]')) continue;
      const cs = getComputedStyle(e);
      if (cs.display === 'none') continue;
      const n = `${e.tagName.toLowerCase()}.${[...e.classList].join('.')}`;
      if (cs.boxShadow !== 'none') out.push(`${n} box-shadow`);
      if (cs.textShadow !== 'none') out.push(`${n} text-shadow`);
      if (cs.backgroundImage !== 'none' && /gradient/.test(cs.backgroundImage)) out.push(`${n} gradient`);
      const rad = parseFloat(cs.borderTopLeftRadius);
      if (rad > 0 && cs.borderTopLeftRadius !== '50%' && Math.abs(rad - e.offsetWidth / 2) > 1) out.push(`${n} radius ${cs.borderTopLeftRadius}`);
      const hasText = [...e.childNodes].some((x) => x.nodeType === 3 && x.textContent!.trim());
      if (hasText && !e.closest('.sr') && parseFloat(cs.fontSize) < 12.9) out.push(`${n} font ${cs.fontSize}`);
      for (const p of ['color', 'backgroundColor', 'borderTopColor'] as const) {
        const v = cs[p];
        if (p === 'borderTopColor' && (cs.borderTopStyle === 'none' || parseFloat(cs.borderTopWidth) === 0)) continue;
        if (p === 'color' && !hasText) continue;
        if (!allowed.has(v)) out.push(`${n} ${p} ${v}`);
      }
    }
    return [...new Set(out)].slice(0, 30);
  });
}

/** Share of the window the world (plate view) covers, and the sky share inside the plate (framing()). */
export async function worldShare(page: Page) {
  return page.evaluate(() => {
    const v = document.querySelector('.plate')!.getBoundingClientRect();
    const fr = (window.__wb as W).scene.framing?.();
    // the window without the safe areas (notch, home bar) that nothing may use
    const cs = getComputedStyle(document.documentElement);
    const px = (n: string) => parseFloat(cs.getPropertyValue(n)) || 0;
    const usable = (innerWidth - px('--sal') - px('--sar')) * (innerHeight - px('--sat') - px('--sab'));
    return { share: (v.width * v.height) / usable, sky: fr ? fr.skyFrac : null };
  });
}

/** Screen position of a scene target in page coordinates. */
export async function targetPos(page: Page, target: object) {
  return page.evaluate((tg) => {
    const s = (window.__wb as W).scene;
    const r = (document.querySelector('.view canvas') as HTMLElement).getBoundingClientRect();
    const q = s.screenPos(tg);
    return q ? { x: r.left + q.x, y: r.top + q.y } : null;
  }, target);
}

export async function waitHandFree(page: Page) {
  await page.waitForFunction(() => {
    const w = window.__wb as W;
    return !w.scene.busy() && w.app.hand.state === 'idle';
  }, null, { timeout: 15_000 });
}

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
  for (let i = 0; i < 3 && await page.evaluate(() => (window.__wb as W).app.hand.state !== 'holding'); i++) {
    const well = await stablePos(page, { kind: 'well' });
    expect(well).not.toBeNull();
    await page.mouse.move(well!.x, well!.y);
    await page.mouse.down();
    await page.waitForTimeout(950);
    await page.mouse.up();
    await page.waitForTimeout(150);
  }
  expect(await page.evaluate(() => (window.__wb as W).app.hand.state)).toBe('holding');
  const before = await page.evaluate(() => (window.__wb as W).ctl.city.stats.buckets);
  for (let i = 0; i < 3 && await page.evaluate(() => (window.__wb as W).app.hand.state === 'holding'); i++) {
    const house = await stablePos(page, { kind: 'house', index: 0 });
    expect(house).not.toBeNull();
    await page.mouse.click(house!.x, house!.y + 10);
    await page.waitForTimeout(300);
  }
  await page.waitForFunction((b) => (window.__wb as W).ctl.city.stats.buckets > b, before, { timeout: 10_000 });
}

/** Crank and carry with the keyboard only (Space held, Enter). */
export async function keyRound(page: Page) {
  await waitHandFree(page);
  const before = await page.evaluate(() => (window.__wb as W).ctl.city.stats.buckets);
  await page.keyboard.down('Space');
  await page.waitForTimeout(950);
  await page.keyboard.up('Space');
  await page.waitForFunction(() => (window.__wb as W).app.hand.state === 'holding', null, { timeout: 5000 });
  await page.keyboard.press('Enter');
  await page.waitForFunction((b) => (window.__wb as W).ctl.city.stats.buckets > b, before, { timeout: 10_000 });
}

/** The first entry (plate or ledger row) that is really on screen and not covered, optionally affordable. */
export async function entry(page: Page, ok = true) {
  await page.evaluate((needOk) => {
    document.querySelectorAll('[data-pick]').forEach((e) => e.removeAttribute('data-pick'));
    const all = [...document.querySelectorAll<HTMLElement>('.tplate, .lg-row')].filter((e) => !needOk || e.classList.contains('ok'));
    for (const e of all) {
      if (e.classList.contains('preview')) continue;
      const r = e.getBoundingClientRect();
      if (r.width < 10) continue;
      const top = document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2);
      if (top && e.contains(top)) { e.setAttribute('data-pick', '1'); return; }
    }
  }, ok);
  return page.locator('[data-pick]');
}
