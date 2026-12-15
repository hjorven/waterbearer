// Tile worker: paints and engraves world tiles off the main thread (design 3.3 "Wo gerechnet wird").
import { colorize } from './engrave';
import { TILE, renderTile, type TileReq } from './tiles';
import type { World } from './world';

interface TileMsg { t: 'tile'; key: string; sig: string; gen: number; req: TileReq; day: Uint32Array }
interface WorldMsg { t: 'world'; w: World }

let world: World | null = null;
const canvas = new OffscreenCanvas(TILE, TILE);
const g = canvas.getContext('2d', { willReadFrequently: true }) as OffscreenCanvasRenderingContext2D;

const scope = self as unknown as { postMessage(m: unknown, t?: Transferable[]): void; onmessage: ((e: MessageEvent) => void) | null };

scope.onmessage = (e: MessageEvent<TileMsg | WorldMsg | { t: 'ping' }>) => {
  const m = e.data as TileMsg | WorldMsg | { t: 'ping' };
  if (m.t === 'ping') {
    scope.postMessage({ t: 'pong' });
    return;
  }
  if (m.t === 'world') {
    world = m.w;
    return;
  }
  if (m.t !== 'tile' || !world) return;
  const t0 = performance.now();
  const r = renderTile(g, world, m.req);
  if (r.covered === 0) {
    scope.postMessage({ t: 'tile', key: m.key, sig: m.sig, gen: m.gen, day: null, cls: null, ms: performance.now() - t0 });
    return;
  }
  // day image now; the classes travel along so the main thread can make the night image when needed
  const a = new ImageData(TILE, TILE);
  colorize(r.cls, m.day, new Uint32Array(a.data.buffer));
  createImageBitmap(a).then((day) => {
    scope.postMessage({ t: 'tile', key: m.key, sig: m.sig, gen: m.gen, day, cls: r.cls, ms: performance.now() - t0 }, [day, r.cls.buffer]);
  });
};
