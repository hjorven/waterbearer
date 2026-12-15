// Placement rule (plan v2 e.0): everything the UI lays on the world keeps clear of the cartouche,
// chapter and chronicle line, meter, seal and bell, and of each other. Priority legends > signs >
// banderoles; a piece may move at most 24 px, else it is hidden; 8 px from the plate edge.
export interface Box { x: number; y: number; w: number; h: number }

export interface Item {
  el: HTMLElement;
  /** Wanted top-left in plate px. */
  x: number;
  y: number;
  w: number;
  h: number;
  prio: number; // 0 legends, 1 signs, 2 banderoles
  visible: boolean;
  /** Extra boxes only this item keeps clear of (signs: wells and houses, review 06 H3). */
  avoid?: Box[];
  /** Last say for a free box (signs: no well or house under the tag). */
  fits?: (b: Box) => boolean;
}

export const EDGE = 8;
export const SHIFT = 24;

function hit(a: Box, b: Box) {
  return a.x < b.x + b.w && b.x < a.x + a.w && a.y < b.y + b.h && b.y < a.y + a.h;
}

const OFFSETS: [number, number][] = [[0, 0]];
for (const d of [8, 16, 24]) OFFSETS.push([0, -d], [0, d], [-d, 0], [d, 0], [-d, -d], [d, -d], [-d, d], [d, d]);

/** Places the items in priority order; returns the boxes that ended up visible. */
export function place(items: Item[], blocked: Box[], bounds: { w: number; h: number }): Box[] {
  const taken: Box[] = blocked.map((b) => ({ ...b }));
  const out: Box[] = [];
  for (const it of [...items].sort((a, b) => a.prio - b.prio)) {
    if (!it.visible) { hide(it.el); continue; }
    let ok: Box | null = null;
    for (const [dx, dy] of OFFSETS) {
      const b = { x: it.x + dx, y: it.y + dy, w: it.w, h: it.h };
      if (b.x < EDGE || b.y < EDGE || b.x + b.w > bounds.w - EDGE || b.y + b.h > bounds.h - EDGE) continue;
      if (taken.some((t) => hit(t, b))) continue;
      if (it.avoid && it.avoid.some((t) => hit(t, b))) continue;
      if (it.fits && !it.fits(b)) continue;
      ok = b;
      break;
    }
    if (!ok) { hide(it.el); continue; }
    taken.push(ok);
    out.push(ok);
    show(it.el, ok.x, ok.y);
  }
  return out;
}

function hide(el: HTMLElement) {
  if (!el.classList.contains('off')) el.classList.add('off');
}

function show(el: HTMLElement, x: number, y: number) {
  el.classList.remove('off');
  const tx = `${Math.round(x)}px`;
  const ty = `${Math.round(y)}px`;
  if (el.style.getPropertyValue('--x') !== tx) el.style.setProperty('--x', tx);
  if (el.style.getPropertyValue('--y') !== ty) el.style.setProperty('--y', ty);
}
