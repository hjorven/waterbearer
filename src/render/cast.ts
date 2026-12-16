// Story figures (plan v2 a.3, b.1): the nameless characters drawn in the same engraving as the master.
// The UI says who is present (SceneView.cast); the renderer places them, plays arrive/leave walks and
// reports head anchors for the speech scrolls.
import type { FigureId, FigureState, SceneView } from './api';
import { drawDonkey, drawPerson, hp } from './figures';
import { px, type FX } from './fx';
import { ey } from './paint';
import type { PersonOpt } from './sprites/nature';
import { houseObj, jugRect } from './targets';
import { elev } from './terrain';
import type { World } from './world';

export interface CastAnchor { id: FigureId; X: number; Y: number; h: number; house?: number; feetY: number }

interface Track { state: FigureState; t0: number }

const WALK = 1; // seconds for arrive and leave

export class Cast {
  private tracks = new Map<FigureId, Track>();
  anchors: CastAnchor[] = [];
  /** doorOpen cue: figure stepping out of a house (house index, start time). */
  door: { house: number; t0: number } | null = null;

  update(cast: SceneView['cast'], now: number) {
    const want = cast ?? {};
    for (const [id, st] of Object.entries(want) as [FigureId, FigureState][]) {
      if (id === 'master' || !st) continue;
      const tr = this.tracks.get(id);
      if (!tr || tr.state !== st) this.tracks.set(id, { state: st, t0: now });
    }
    for (const id of [...this.tracks.keys()]) if (!(id in want)) this.tracks.delete(id);
  }

  /** Standing place of a figure (metres) and the house it belongs to. */
  private place(id: FigureId, w: World, v: SceneView): { x: number; e: number; house?: number; dir: number } | null {
    const at = (x: number, house?: number, dir = 1) => ({ x, e: elev(w.land, x), house, dir });
    const before = (index: number, dx = -0.6) => {
      const o = houseObj(w, index);
      if (!o) return null;
      return { x: o.x - o.w / 2 + dx, e: o.e, house: index, dir: 1 };
    };
    switch (id) {
      case 'oldWoman': return before(0);
      case 'child': return at(w.wellX - 2.6, undefined, 1);
      case 'miller': return at(-38, undefined, 1);
      case 'mason': {
        const sc = w.objs.find((o) => o.k === 'scaffold');
        if (sc) return at(sc.x - 1.5);
        const ch = w.lines.find((l) => l.k === 'channel');
        if (ch) return at(ch.x0 + (ch.x1 - ch.x0) * 0.08);
        const ru = w.objs.find((o) => o.k === 'ruin');
        return ru ? at(ru.x + ru.w / 2 + 2) : at(w.wellX - 12);
      }
      case 'hillFamily': {
        // a house of the upper town: the highest visible house
        let best = -1;
        let be = -1e9;
        for (let i = 0; i < w.houses.length; i++) {
          const k = w.houses[i];
          if (k === undefined) continue;
          const o = w.objs[k];
          if (o.e > be) { be = o.e; best = k; }
        }
        if (best < 0) return null;
        const o = w.objs[best];
        return { x: o.x - o.w / 2 - 0.8, e: o.e, dir: 1 };
      }
      case 'townBuilder': {
        const t = w.objs.find((o) => o.k === 'treatment');
        return at(t ? t.x - 6 : w.plazaX + 7);
      }
      case 'thirstyFamily': {
        const th = v.city.thirst;
        return th ? before(th.house, -0.9) : null;
      }
      default: return null;
    }
  }

  draw(f: FX, now: number) {
    this.anchors = [];
    const w = f.w;
    const v = f.view;
    const sc = f.sc;
    const h = hp(f);
    const reduced = v.reducedMotion;
    const list: [FigureId, Track][] = [...this.tracks.entries()];
    if (this.door && now - this.door.t0 < 6 && !list.some(([id]) => id === 'oldWoman' || id === 'thirstyFamily')) {
      list.push(['oldWoman', { state: 'arrive', t0: this.door.t0 + 0.25 }]);
    }
    for (const [id, tr] of list) {
      const p = this.place(id, w, v);
      if (!p) continue;
      const t = now - tr.t0;
      let off = 0; // metres
      let walking = false;
      if (tr.state === 'arrive' && !reduced && t < WALK) {
        off = -(1 - t / WALK) * (id === 'child' ? 1.6 : 3);
        walking = true;
      }
      if (tr.state === 'leave') {
        if (reduced || t >= WALK) continue;
        off = (t / WALK) * -4;
        walking = true;
      }
      if (id === 'child' && tr.state === 'idle') off = -0.8; // stands back at the edge until it arrives
      const x = p.x + off;
      const X = Math.round(x * sc.S);
      const Y = -ey(p.e === elev(w.land, p.x) ? elev(w.land, x) : p.e, sc);
      if (X < f.camL - 60 || X > f.camL + f.W + 60) {
        this.anchors.push({ id, X, Y: Y - h, h, house: p.house, feetY: Y });
        continue;
      }
      const pose = walking ? Math.floor(now * 7) % 4 : 4;
      const flip = tr.state === 'leave';
      const opt: PersonOpt = {};
      let hh = h;
      switch (id) {
        case 'oldWoman': Object.assign(opt, { skirt: true, scarf: true }); if (tr.state === 'waiting') opt.jug = 0; break;
        case 'child': hh = Math.max(2, Math.round(h * 0.64)); break;
        case 'miller': opt.hat = true; break;
        case 'mason': opt.hammer = true; break;
        case 'townBuilder': Object.assign(opt, { hat: true, plan: true }); break;
        case 'thirstyFamily': if (tr.state === 'waiting') opt.jug = 0; break;
        default: break;
      }
      drawPerson(f, X, Y, hh, pose, opt, flip);
      if (id === 'miller') drawDonkey(f, X - Math.round(2.4 * sc.S), Y, Math.max(3, Math.round(1.6 * sc.S * sc.B)), false, walking ? Math.floor(now * 4) : 0, flip);
      if (id === 'hillFamily' || id === 'thirstyFamily') {
        // the rest of the family: a second adult and a child
        drawPerson(f, X - Math.max(2, Math.round(0.9 * sc.S * sc.B)), Y, h, pose, { skirt: true }, flip);
        drawPerson(f, X + Math.max(2, Math.round(0.8 * sc.S * sc.B)), Y, Math.max(2, Math.round(h * 0.6)), pose, {}, flip);
      }
      this.anchors.push({ id, X, Y: Y - hh, h: hh, house: p.house, feetY: Y });
    }
  }
}

/** jugWobble cue: the jug at a house door wobbles twice (8 frames at 12 fps). */
export function drawJugWobble(f: FX, w: World, house: number, t: number) {
  const o = houseObj(w, house);
  if (!o) return;
  const [jx, jy, jw, jh] = jugRect(o, f.sc);
  const fr = Math.floor(t * 12);
  if (fr >= 8) return;
  const dx = [1, 0, -1, 0, 1, 0, -1, 0][fr];
  px(f, jx - 1, jy - 1, jw + 2, jh + 1, f.paper);
  px(f, jx + dx, jy + 1, jw, jh - 1, f.ink);
  px(f, jx + dx + 1, jy, jw - 2, 1, f.ink);
  if (jw >= 4) px(f, jx + dx + 1, jy + 2, jw - 2, jh - 3, f.water);
}

/** Figure under a point (CSS px): hit box at least 44 x 44 around the figure body, nearest wins. */
export function figureAtList(list: { id: FigureId; x: number; y: number; height: number }[], x: number, y: number): FigureId | null {
  let best: FigureId | null = null;
  let bd = Infinity;
  for (const a of list) {
    const w = Math.max(44, a.height * 0.6);
    const h = Math.max(44, a.height);
    const cy = a.y + a.height / 2;
    if (Math.abs(x - a.x) > w / 2 || Math.abs(y - cy) > h / 2) continue;
    const d = Math.hypot(x - a.x, y - cy) + (a.id === 'master' ? 5 : 0);
    if (d < bd) { bd = d; best = a.id; }
  }
  return best;
}
