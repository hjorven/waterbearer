// Tile and sprite cache (design 3.3, 5.5): bitmaps per tile x zoom x palette with day and night variant,
// LRU-evicted at ~64 MB. Tiles come from a module worker; without one they are rendered on the main
// thread, one per frame.
import { colorize, engrave } from './engrave';
import type { Ctx } from './paint';
import { TILE, renderTile, type TileReq } from './tiles';
import type { World } from './world';

export type Img = CanvasImageSource & { width: number; height: number };

export interface TileEntry {
  key: string;
  sig: string;
  day: Img | null; // null: empty tile (nothing to draw)
  night: Img | null;
  used: number;
  bytes: number;
}

const CAP = 64 * 1024 * 1024;

export function makeCanvas(w: number, h: number): HTMLCanvasElement | OffscreenCanvas {
  if (typeof document !== 'undefined') {
    const c = document.createElement('canvas');
    c.width = w;
    c.height = h;
    return c;
  }
  return new OffscreenCanvas(w, h);
}

export function ctx2d(c: HTMLCanvasElement | OffscreenCanvas, read = false): Ctx {
  return c.getContext('2d', read ? { willReadFrequently: true } : undefined) as Ctx;
}

/** Engraved class buffer -> two canvases (day, night). */
export function toImages(cls: Uint8Array, w: number, h: number, day: Uint32Array, night: Uint32Array): [Img, Img] {
  const out: Img[] = [];
  for (const pal of [day, night]) {
    const c = makeCanvas(w, h);
    const g = ctx2d(c);
    const id = g.createImageData(w, h);
    colorize(cls, pal, new Uint32Array(id.data.buffer));
    g.putImageData(id, 0, 0);
    out.push(c as Img);
  }
  return [out[0], out[1]];
}

interface Want { key: string; sig: string; req: TileReq; prio: number }

export class TileCache {
  private map = new Map<string, TileEntry>();
  private pending = new Map<string, string>(); // key -> sig in flight
  private wants: Want[] = [];
  private worker: Worker | null = null;
  private bytes = 0;
  private frameNo = 0;
  private world: World | null = null;
  private scratch: Ctx | null = null;
  gen = 0;
  day: Uint32Array = new Uint32Array(5);
  night: Uint32Array = new Uint32Array(5);
  tileMs = 0;
  rendered = 0;
  lastSent = 0;

  constructor(useWorker = true) {
    if (useWorker && typeof Worker !== 'undefined' && typeof OffscreenCanvas !== 'undefined') {
      try {
        this.worker = new Worker(new URL('./worker.ts', import.meta.url), { type: 'module' });
        this.worker.onmessage = (e) => this.onTile(e.data);
        this.worker.onerror = () => { this.worker = null; this.pending.clear(); };
      } catch {
        this.worker = null;
      }
    }
  }

  get usingWorker() {
    return !!this.worker;
  }

  setWorld(w: World) {
    this.world = w;
    this.worker?.postMessage({ t: 'world', w });
  }

  setPalette(day: Uint32Array, night: Uint32Array) {
    this.day = day;
    this.night = night;
    this.flush();
  }

  flush() {
    this.gen++;
    this.map.clear();
    this.pending.clear();
    this.bytes = 0;
  }

  get(key: string): TileEntry | undefined {
    const e = this.map.get(key);
    if (e) e.used = this.frameNo;
    return e;
  }

  /** Ask for a tile with this signature (called every frame for the tiles in view). */
  want(key: string, sig: string, req: TileReq, prio: number) {
    const e = this.map.get(key);
    if (e && e.sig === sig) return;
    if (this.pending.get(key) === sig) return;
    this.wants.push({ key, sig, req, prio });
  }

  /** Send requests; called once per frame. */
  pump() {
    this.frameNo++;
    if (!this.world) return;
    this.wants.sort((a, b) => a.prio - b.prio);
    const seen = new Set<string>();
    if (this.worker) {
      for (const w of this.wants) {
        if (this.pending.size >= 3) break;
        if (seen.has(w.key) || this.pending.has(w.key)) continue;
        seen.add(w.key);
        this.pending.set(w.key, w.sig);
        this.worker.postMessage({ t: 'tile', key: w.key, sig: w.sig, gen: this.gen, req: w.req, day: this.day, night: this.night });
        this.lastSent = performance.now();
      }
    } else if (this.wants.length) {
      const w = this.wants[0];
      const t0 = performance.now();
      if (!this.scratch) this.scratch = ctx2d(makeCanvas(TILE, TILE), true);
      const r = renderTile(this.scratch, this.world, w.req);
      if (r.covered === 0) this.store(w.key, w.sig, null, null);
      else {
        const [day, night] = toImages(r.cls, TILE, TILE, this.day, this.night);
        this.store(w.key, w.sig, day, night);
      }
      this.tileMs = performance.now() - t0;
    }
    this.wants = [];
  }

  busy(): boolean {
    return this.pending.size > 0;
  }

  /** Room for prefetching (neighbour zoom level) without evicting tiles in use. */
  room(): boolean {
    return this.bytes < CAP * 0.45;
  }

  private onTile(m: { key: string; sig: string; gen: number; day: ImageBitmap | null; night: ImageBitmap | null; ms: number }) {
    if (this.pending.get(m.key) === m.sig) this.pending.delete(m.key);
    if (m.gen !== this.gen) {
      m.day?.close();
      m.night?.close();
      return;
    }
    this.tileMs = m.ms;
    this.store(m.key, m.sig, m.day, m.night);
  }

  private store(key: string, sig: string, day: Img | null, night: Img | null) {
    const old = this.map.get(key);
    if (old) this.drop(old);
    const bytes = day ? day.width * day.height * 8 : 0;
    this.map.set(key, { key, sig, day, night, used: this.frameNo, bytes });
    this.bytes += bytes;
    this.rendered++;
    if (this.bytes > CAP) this.evict();
  }

  private drop(e: TileEntry) {
    this.bytes -= e.bytes;
    this.map.delete(e.key);
    for (const im of [e.day, e.night]) if (im && 'close' in im && typeof im.close === 'function') im.close();
  }

  private evict() {
    const all = [...this.map.values()].sort((a, b) => a.used - b.used);
    for (const e of all) {
      if (this.bytes <= CAP * 0.85) break;
      if (e.used >= this.frameNo - 1) continue;
      this.drop(e);
    }
  }

  stats() {
    return { tiles: this.map.size, mb: this.bytes / 1048576, pending: this.pending.size, worker: !!this.worker, tileMs: this.tileMs, rendered: this.rendered };
  }
}

/** Small sprites (figures, growing buildings, clouds) rendered on the main thread and cached. */
export class SpriteCache {
  private map = new Map<string, { img: [Img, Img]; ox: number; oy: number; used: number }>();
  private n = 0;
  private scratch: Ctx | null = null;
  private sw = 0;
  private sh = 0;

  clear() {
    this.map.clear();
  }

  /**
   * Get or build a sprite. paint() draws in global art coordinates into a buffer covering
   * [x0, x0+w) x [y0, y0+h); the raster stays world-aligned so sprites match tiles.
   */
  get(key: string, x0: number, y0: number, w: number, h: number, pitch: number, flat: boolean, day: Uint32Array, night: Uint32Array, paint: (g: Ctx) => void) {
    const e = this.map.get(key);
    if (e) {
      e.used = ++this.n;
      return e;
    }
    w = Math.max(1, Math.min(2048, Math.ceil(w)));
    h = Math.max(1, Math.min(2048, Math.ceil(h)));
    if (!this.scratch || this.sw < w || this.sh < h) {
      this.sw = Math.max(this.sw, w);
      this.sh = Math.max(this.sh, h);
      this.scratch = ctx2d(makeCanvas(this.sw, this.sh), true);
    }
    const g = this.scratch;
    g.setTransform(1, 0, 0, 1, 0, 0);
    g.clearRect(0, 0, w, h);
    g.setTransform(1, 0, 0, 1, -x0, -y0);
    paint(g);
    g.setTransform(1, 0, 0, 1, 0, 0);
    const data = g.getImageData(0, 0, w, h).data;
    const r = engrave(data, w, h, { pitch, ox: x0, oy: y0, transparent: true, flat });
    const img = toImages(r.cls, w, h, day, night);
    const ent = { img, ox: x0, oy: y0, used: ++this.n };
    this.map.set(key, ent);
    if (this.map.size > 600) {
      const all = [...this.map.entries()].sort((a, b) => a[1].used - b[1].used);
      for (let i = 0; i < 200; i++) this.map.delete(all[i][0]);
    }
    return ent;
  }
}
