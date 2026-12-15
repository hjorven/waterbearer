// Tile worker: paints and engraves world tiles off the main thread (design 3.3 "Wo gerechnet wird").
import { colorize } from './engrave';
import { TILE, renderTile, type TileReq } from './tiles';
import type { World } from './world';

interface TileMsg { t: 'tile'; key: string; sig: string; gen: number; req: TileReq; day: Uint32Array; night: Uint32Array }
interface WorldMsg { t: 'world'; w: World }

let world: World | null = null;
const canvas = new OffscreenCanvas(TILE, TILE);
const g = canvas.getContext('2d', { willReadFrequently: true }) as OffscreenCanvasRenderingContext2D;

const scope = self as unknown as { postMessage(m: unknown, t?: Transferable[]): void; onmessage: ((e: MessageEvent) => void) | null };

scope.onmessage = (e: MessageEvent<TileMsg | WorldMsg>) => {
  const m = e.data;
  if (m.t === 'world') {
    world = m.w;
    return;
  }
  if (m.t !== 'tile' || !world) return;
  const t0 = performance.now();
  const r = renderTile(g, world, m.req);
  if (r.covered === 0) {
    scope.postMessage({ t: 'tile', key: m.key, sig: m.sig, gen: m.gen, day: null, night: null, ms: performance.now() - t0 });
    return;
  }
  const a = new ImageData(TILE, TILE);
  const b = new ImageData(TILE, TILE);
  colorize(r.cls, m.day, new Uint32Array(a.data.buffer));
  colorize(r.cls, m.night, new Uint32Array(b.data.buffer));
  Promise.all([createImageBitmap(a), createImageBitmap(b)]).then(([day, night]) => {
    scope.postMessage({ t: 'tile', key: m.key, sig: m.sig, gen: m.gen, day, night, ms: performance.now() - t0 }, [day, night]);
  });
};
