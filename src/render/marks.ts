// Event marks in the picture (design 4.5.7): leaks, thirsty house with empty jug, open inaugurations,
// each with a dotted ring (hit area at least 44 CSS px).
import type { HitTarget } from './api';
import { dottedRing, px, type FX } from './fx';
import type { Sky } from './sky';
import { houseObj, jugRect, objBox, typeX } from './targets';
import { drawLeaks, leakPos } from './water';
import { TYPE_KIND, type Obj, type World } from './world';
import { ey } from './paint';

export function drawEvents(f: FX, now: number, world: World | null, sky: Sky, prev: { leaks: { id: number; slot: number }[] }, addHit: (x: number, y: number, r: number, t: HitTarget) => void, anchor: (t: HitTarget, X: number, Y: number) => void = () => {}) {
  const v = f.view;
  const c = v.city;
  const sc = f.sc;
  // leaks: falling water with a dotted ring; sparks where one was repaired
  drawLeaks(f, (x, y, r, id) => addHit(x, y, r, { kind: 'leak', id }), (id, X, Y) => anchor({ kind: 'leak', id }, X, Y));
  for (const pl of prev.leaks) {
    if (!c.leaks.some((l) => l.id === pl.id)) {
      const p = leakPos(f, pl.slot);
      if (p) sky.addSparks(p[0], p[1], now);
    }
  }
  prev.leaks = c.leaks.map((l) => ({ id: l.id, slot: l.slot }));
  // thirsty house: empty jug and a dotted ring
  if (c.thirst && world) {
    const o = houseObj(world, c.thirst.house);
    if (o) {
      const [jx, jy, jw, jh] = jugRect(o, sc);
      if (jw >= 4) px(f, jx + 1, jy + 2, jw - 2, jh - 3, f.paper);
      const [bx, by, bw, bh] = objBox(o, sc);
      const r = dottedRing(f, bx + bw / 2, by + bh * 0.55, Math.round(Math.max(bw, bh) * 0.7));
      addHit(bx + bw / 2, by + bh * 0.55, r, { kind: 'thirst', id: c.thirst.id });
      anchor({ kind: 'thirst', id: c.thirst.id }, Math.round(bx + bw / 2), Math.round(by - 16 * f.cssPx));
    }
  }
  // open inaugurations
  for (const iv of c.inaug) {
    const k = world ? TYPE_KIND[iv.type] : undefined;
    let o: Obj | null = null;
    if (k && world) o = [...world.objs].reverse().find((x) => x.k === k) ?? null;
    let X: number;
    let Y: number;
    let rr = 0;
    if (o) {
      const [bx, by, bw, bh] = objBox(o, sc);
      X = bx + bw / 2;
      Y = by + bh / 2;
      rr = Math.round(Math.max(bw, bh) * 0.6);
    } else {
      const x = typeX(world!, iv.type) ?? world!.plazaX;
      X = Math.round(x * sc.S);
      Y = -ey(20, sc);
    }
    const r = dottedRing(f, X, Y, rr);
    addHit(X, Y, r, { kind: 'inaug', id: iv.id });
    anchor({ kind: 'inaug', id: iv.id }, Math.round(X), Math.round(o ? objBox(o, sc)[1] - 16 * f.cssPx : Y));
  }
}

