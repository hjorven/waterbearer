// Regression checks for the review of 15.12.2026 (06-bau-pruefung.md), at every required size, EN and DE:
// H4 nothing in the strip overlaps or leaves its box (amount, jug, plates, prices, names),
// H5 the "Next" line, the manicule and the ghost hand never name a plate that is not there,
// H6 the strip always shows at least one plate (also right after the leather bucket),
// H7 the cartouche never cuts the families line, also with very large numbers.
import { test, expect, type Page } from '@playwright/test';
import { LANGS, noErrors, open, pastOpening, reach, safeAreas, settle, watchErrors } from './helpers';

type W = any;

/** Strip children must not overlap; texts stay inside their plate or jug; nothing leaves the window. */
async function stripProblems(page: Page): Promise<string[]> {
  return page.evaluate(() => {
    const out: string[] = [];
    const strip = document.querySelector<HTMLElement>('.strip');
    if (!strip || strip.hidden) return out;
    const vis = (e: Element) => { const cs = getComputedStyle(e); return cs.display !== 'none' && cs.visibility !== 'hidden' && (e as HTMLElement).offsetParent !== null; };
    const row = strip.querySelector('.plates')!.getBoundingClientRect();
    const parts = [...strip.querySelectorAll<HTMLElement>('.tplate, .lanetag, .qty, .qtycyc, .jugbtn')].filter(vis).map((e) => {
      let r = e.getBoundingClientRect();
      if (e.closest('.plates')) r = new DOMRect(Math.max(r.left, row.left), Math.max(r.top, row.top), Math.min(r.right, row.right) - Math.max(r.left, row.left), Math.min(r.bottom, row.bottom) - Math.max(r.top, row.top));
      return { e, r };
    }).filter((x) => x.r.width > 1 && x.r.height > 1);
    for (let i = 0; i < parts.length; i++) {
      for (let j = i + 1; j < parts.length; j++) {
        const a = parts[i].r;
        const b = parts[j].r;
        const w = Math.min(a.right, b.right) - Math.max(a.left, b.left);
        const h = Math.min(a.bottom, b.bottom) - Math.max(a.top, b.top);
        if (w > 1 && h > 1) out.push(`overlap ${parts[i].e.className} x ${parts[j].e.className}`);
      }
      const r = parts[i].r;
      if (r.right > innerWidth + 0.5 || r.bottom > innerHeight + 0.5 || r.left < -0.5) out.push(`outside window ${parts[i].e.className}`);
    }
    // review 3: at rest no plate is cut by the edge of its row (under the amount column or the jug):
    // a plate is wholly in view or wholly scrolled away
    const rows = strip.querySelector<HTMLElement>('.plates')!;
    if (getComputedStyle(rows).display === 'flex') {
      for (const p of strip.querySelectorAll<HTMLElement>('.tplate')) {
        if (!vis(p)) continue;
        const r = p.getBoundingClientRect();
        const inside = Math.min(r.right, row.right) - Math.max(r.left, row.left);
        if (inside > 1 && inside < r.width - 1.5) out.push(`plate cut by the row: ${p.dataset.key} ${Math.round(inside)} of ${Math.round(r.width)} px sl=${rows.scrollLeft} cw=${rows.clientWidth} pw=${rows.style.getPropertyValue("--pw")} l=${Math.round(r.left-row.left)}`);
      }
    }
    for (const box of strip.querySelectorAll<HTMLElement>('.tplate, .jugbtn')) {
      if (!vis(box)) continue;
      const bb = box.getBoundingClientRect();
      for (const t of box.querySelectorAll<HTMLElement>('.tname, .price, .when, .jl1, .jl2, .jl3')) {
        if (!vis(t) || !t.textContent!.trim()) continue;
        const r = t.getBoundingClientRect();
        if (r.bottom > bb.bottom + 0.5 || r.right > bb.right + 0.5 || r.left < bb.left - 0.5 || r.top < bb.top - 0.5) out.push(`text outside ${box.className}: ${t.className} "${t.textContent!.trim()}"`);
        if (t.scrollWidth > t.clientWidth + 1 && !t.classList.contains('jl2')) out.push(`text cut ${t.className} "${t.textContent!.trim()}"`);
      }
    }
    return out;
  });
}

async function plateCount(page: Page) {
  return page.locator('.strip:not([hidden]) .tplate, .book.fixed .lg-row').count();
}

/** The families line is whole. */
async function cartoucheCut(page: Page) {
  return page.evaluate(() => {
    const l2 = document.querySelector<HTMLElement>('.cart-l2')!;
    return l2.scrollWidth > l2.clientWidth + 0.5 ? `${l2.textContent} ${l2.scrollWidth}>${l2.clientWidth}` : '';
  });
}

/** The plate the line names (if any) is a real plate on screen, and the manicule sits on that one. */
async function stepCoherent(page: Page) {
  return page.evaluate(() => {
    const w = window.__wb as W;
    const now = document.querySelector<HTMLElement>('.nowline');
    const best = [...document.querySelectorAll<HTMLElement>('.tplate.best, .lg-row.best')].map((e) => e.dataset.key ?? e.getAttribute('data-key'));
    const keys = new Set([...document.querySelectorAll<HTMLElement>('.tplate:not(.preview):not(.upcoming), .lg-row:not(.preview)')].map((e) => e.dataset.key ?? e.getAttribute('data-key')));
    const g = w.app.goals();
    return { now: now && !now.hidden ? now.textContent : '', best, keys: [...keys], chapter: g?.chapter?.key };
  });
}

for (const lang of LANGS) {
  test(`strip never empty, never overlapping; one next step [${lang}]`, async ({ page }, info) => {
    const errors = watchErrors(page);
    await safeAreas(page, info);
    await open(page, lang);
    await pastOpening(page);
    // 5 coins: the strip comes with the leather bucket (and the next plate as a dashed preview)
    await page.evaluate(() => { const w = window.__wb as W; const c = w.ctl.city; c.stats.buckets = 2; c.coins += 6; c.life += 6; w.app.refresh(true); });
    await settle(page);
    expect(await plateCount(page), 'plates with 5 coins').toBeGreaterThanOrEqual(1);
    // H6: right after the leather bucket the strip is not empty
    await page.evaluate(() => { const w = window.__wb as W; const o = w.app.offersNow().find((x: any) => x.id === 'bucket'); w.app.shop.buy(o, 'test', null, 1); });
    await page.waitForTimeout(1700);
    await page.evaluate(() => (window.__wb as W).app.refresh(true));
    expect(await plateCount(page), 'plates after the bucket').toBeGreaterThanOrEqual(1);
    const s1 = await stepCoherent(page);
    // H5: the yoke is not named while its plate is not there
    if (!s1.keys.includes('up:yoke')) expect(s1.now).not.toMatch(/yoke|Joch/i);
    // a little later: yoke and carrier come; line and manicule agree
    await page.evaluate(() => { const w = window.__wb as W; const c = w.ctl.city; c.coins += 16; c.life += 34; w.app.refresh(true); });
    await page.waitForTimeout(1700);
    await page.evaluate(() => (window.__wb as W).app.refresh(true));
    const s2 = await stepCoherent(page);
    expect(s2.best.length, 'one manicule').toBeLessThanOrEqual(2); // strip and ledger may both carry it
    for (const k of s2.best) expect(s2.keys, 'manicule on a real plate').toContain(k);
    if (s2.best.includes('type:carrier')) expect(s2.now === '' || /carrier|Träger/i.test(s2.now!)).toBe(true);
    expect(await stripProblems(page), 'phase 1').toEqual([]);
    for (const st of ['p2thirst', 'p3', 'p5'] as const) {
      await reach(page, st);
      expect(await plateCount(page), `${st} plates`).toBeGreaterThanOrEqual(1);
      expect(await stripProblems(page), st).toEqual([]);
      expect(await cartoucheCut(page), `${st} cartouche`).toBe('');
    }
    noErrors(errors);
  });

  test(`cartouche keeps very large family numbers whole [${lang}]`, async ({ page }, info) => {
    await safeAreas(page, info);
    await open(page, lang);
    await reach(page, 'p5');
    for (const add of [0, 900, 9000, 90000]) {
      await page.evaluate((n) => { const w = window.__wb as W; w.ctl.city.count.newtown += n; w.app.refresh(true); }, add);
      await page.waitForTimeout(150);
      expect(await cartoucheCut(page), `+${add} new towns`).toBe('');
    }
  });
}
