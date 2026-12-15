// Drawing of the cached tile layers for one zoom level, with tile requests, parallax of the far layer,
// fallback to another zoom level while tiles are pending, and growing buildings as sprites.
import { ey } from './paint';
import type { TileCache } from './cache';
import { scaleFor, type Stage } from './camera';
import { elev } from './terrain';
import { TILE, tileSig, type TileReq } from './tiles';
import type { Scale } from './paint';
import type { World } from './world';

export interface LevelArgs {
  z: number;
  cx: number; // world centre (m)
  cxOff?: number; // screen art x of the camera centre (centre of the framed rectangle); default W / 2
  ground: number; // screen art y of the valley floor
  q: number; // extra scale (crossfade, fallback)
  alpha: number;
  mode: number; // 0 day, 1 night
  clipX: number | null; // draw only right of this screen art x (dusk line)
  request: boolean;
  parallax: number;
  /** Drawn after the far layer and before the near layer (things behind the buildings). */
  between?: () => void;
  /** false: only request tiles and count the missing ones, draw nothing (the backdrop is cached). */
  paint?: boolean;
}

const farPrefix = (sc: Scale, st: Stage) => `f:${sc.far}:${sc.farK ?? 1}:${sc.band}:${st.pitch}`;
const nearPrefix = (z: number) => `n:${z}`;

export class Layers {
  private sigs = new Map<string, string>();
  private sigRev = '';
  private tops = new Map<number, number>();
  missing = 0;

  invalidate(rev: string) {
    if (rev !== this.sigRev) {
      this.sigRev = rev;
      this.sigs.clear();
      this.tops.clear();
    }
  }

  private top(w: World, sc: Scale): number {
    let t = this.tops.get(sc.z);
    if (t !== undefined) return t;
    let e = 0;
    for (let x = w.ext[0]; x <= w.ext[1]; x += Math.max(5, (w.ext[1] - w.ext[0]) / 300)) e = Math.max(e, elev(w.land, x));
    t = -ey(e, sc) - 40;
    for (const o of w.objs) t = Math.min(t, -ey(o.e, sc) - Math.round(o.h * sc.S * sc.B * 3) - 40);
    for (const l of w.lines) t = Math.min(t, -ey(Math.max(l.e0, l.e1), sc) - 30);
    this.tops.set(sc.z, t);
    return t;
  }

  draw(g: CanvasRenderingContext2D, st: Stage, cache: TileCache, w: World, skip: Set<number>, flat: boolean, a: LevelArgs): number {
    const sc = scaleFor(a.z, st);
    const q = a.q;
    const k = 1; // the canvas backing store is in art pixels (CSS upscales with image-rendering: pixelated)
    const vw = st.W / q;
    const vh = st.H / q;
    const camL = Math.round(a.cx * sc.S - (a.cxOff ?? st.W / 2) / q);
    const camT = Math.round(-a.ground / q);
    let missing = 0;
    g.save();
    g.globalAlpha = a.alpha;
    if (a.clipX !== null) {
      g.beginPath();
      g.rect(a.clipX * k, 0, (st.W - a.clipX) * k, st.H * k);
      g.clip();
    }
    const centerTx = (camL + vw / 2) / TILE;
    const paint = a.paint !== false;
    // far layer (opaque, parallax 0.3, shared by all zoom levels)
    const fL = Math.round(camL * a.parallax);
    g.setTransform(k * q, 0, 0, k * q, -fL * k * q, -camT * k * q);
    for (let ty = Math.floor(camT / TILE); ty * TILE < Math.min(camT + vh, 1); ty++) {
      for (let tx = Math.floor(fL / TILE); tx * TILE < fL + vw; tx++) {
        const key = `${farPrefix(sc, st)}:${tx}:${ty}`;
        const e = cache.get(key);
        if (a.request) cache.want(key, `${w.land}|${w.league.join('+')}|${flat}`, { layer: 'f', tx, ty, sc, flat }, Math.abs(tx - centerTx) + 1);
        if (e) { if (paint) { const im = a.mode ? cache.nightOf(e) : e.day; if (im) g.drawImage(im, tx * TILE, ty * TILE); } }
        else missing++;
      }
    }
    if (a.between && paint) {
      g.save();
      a.between();
      g.restore();
    }
    // near layer
    g.setTransform(k * q, 0, 0, k * q, -camL * k * q, -camT * k * q);
    const top = this.top(w, sc);
    const skipArr = [...skip];
    for (let ty = Math.floor(camT / TILE); ty * TILE < camT + vh; ty++) {
      if ((ty + 1) * TILE < top) continue;
      for (let tx = Math.floor(camL / TILE) - (a.request ? 1 : 0); tx * TILE < camL + vw + (a.request ? TILE : 0); tx++) {
        const inView = (tx + 1) * TILE > camL && tx * TILE < camL + vw;
        const key = `${nearPrefix(a.z)}:${tx}:${ty}`;
        const sk = `${a.z}:${tx}`;
        let sig = this.sigs.get(sk);
        if (sig === undefined) {
          sig = tileSig(w, sc, tx, skip);
          this.sigs.set(sk, sig);
        }
        if (a.request) {
          const req: TileReq = { layer: 'n', tx, ty, sc, flat, skip: skipArr };
          cache.want(key, sig, req, inView ? Math.abs(tx + 0.5 - centerTx) : 10 + Math.abs(tx - centerTx));
        }
        if (!inView) continue;
        const e = cache.get(key);
        if (e) { if (paint) { const im = a.mode ? cache.nightOf(e) : e.day; if (im) g.drawImage(im, tx * TILE, ty * TILE); } }
        else missing++;
      }
    }
    g.restore();
    if (a.request) this.missing = missing;
    return missing;
  }

  /**
   * The cached backdrop (scene.ts): one layer of level z, at full opacity in one light, drawn into g for
   * the layer's art rectangle [x0, x0 + w) x [y0, y0 + h) (far: parallax coordinates). Same tiles at the
   * same places as draw(); missing tiles stay empty as there. With `only` (tile keys that changed) just
   * those tiles are drawn again, over their own square cleared to what lies under them (paper or nothing).
   */
  compose(g: CanvasRenderingContext2D, st: Stage, cache: TileCache, w: World, z: number, mode: number, layer: 'far' | 'near', x0: number, y0: number, wpx: number, hpx: number, paper: string, only?: Set<string>) {
    const sc = scaleFor(z, st);
    const pre = layer === 'far' ? farPrefix(sc, st) : nearPrefix(z);
    g.save();
    g.globalAlpha = 1;
    g.setTransform(1, 0, 0, 1, -x0, -y0);
    const top = layer === 'near' ? this.top(w, sc) : 0;
    const yEnd = layer === 'far' ? Math.min(y0 + hpx, 1) : y0 + hpx;
    for (let ty = Math.floor(y0 / TILE); ty * TILE < yEnd; ty++) {
      if (layer === 'near' && (ty + 1) * TILE < top) continue;
      for (let tx = Math.floor(x0 / TILE); tx * TILE < x0 + wpx; tx++) {
        const key = `${pre}:${tx}:${ty}`;
        if (only) {
          if (!only.has(key)) continue;
          if (layer === 'far') { g.fillStyle = paper; g.fillRect(tx * TILE, ty * TILE, TILE, TILE); }
          else g.clearRect(tx * TILE, ty * TILE, TILE, TILE);
        }
        const e = cache.get(key);
        if (!e) continue;
        const im = mode ? cache.nightOf(e) : e.day;
        if (im) g.drawImage(im, tx * TILE, ty * TILE);
      }
    }
    g.restore();
  }

  /** Top of the near layer at level z (art px): rows above it hold nothing and are not drawn. */
  nearTop(w: World, z: number, st: Stage): number {
    return this.top(w, scaleFor(z, st));
  }

  /** Is every near tile over [x0, x1] (art px, level z) present with the current signature? */
  ready(cache: TileCache, z: number, x0: number, x1: number, ty0: number, ty1: number): boolean {
    for (let tx = Math.floor(x0 / TILE); tx * TILE <= x1; tx++) {
      const sig = this.sigs.get(`${z}:${tx}`);
      for (let ty = ty0; ty <= ty1; ty++) {
        const e = cache.get(`${nearPrefix(z)}:${tx}:${ty}`);
        if (!e || e.sig !== sig) return false;
      }
    }
    return true;
  }
}
