// Dispatch from object kind to its drawing function, and the pixel footprint of each object.
import type { Kind, Obj, World } from '../world';
import { detail, setUnit, type Ctx, type Scale, ey } from '../paint';
import {
  drawAlley, drawBath, drawCastellum, drawHouse, drawMarket, drawNewtown, drawPipestack, drawPlanboard,
  drawPlaza, drawSquare, drawTower, drawTreatment, type DC,
} from './town';
import { drawBanner, drawCistern, drawDam, drawFilter, drawPump, drawSpring, drawStone, drawWell, drawWheel } from './source';
import { drawBridge, drawBuilder, drawCrew, drawForeman, drawPalm, drawRuin, drawScaffold, drawSource, drawStairs, drawTree } from './nature';

type DrawFn = (g: Ctx, o: Obj, X: number, Y: number, s: number, d: number, c: DC) => void;

const DRAW: Record<Kind, DrawFn> = {
  well: drawWell, wheel: drawWheel, spring: drawSpring, pump: drawPump, dam: drawDam,
  house: drawHouse, alley: drawAlley, market: drawMarket, bath: drawBath, newtown: drawNewtown,
  plaza: drawPlaza, castellum: drawCastellum, tower: drawTower, tree: drawTree, palm: drawPalm,
  bridge: drawBridge, stairs: drawStairs, filter: drawFilter, cistern: drawCistern, foreman: drawForeman,
  builder: drawBuilder, crew: drawCrew, pipestack: drawPipestack, banner: drawBanner, stone: drawStone,
  book: () => {}, planboard: drawPlanboard, treatment: drawTreatment, scaffold: drawScaffold, square: drawSquare, source: drawSource, ruin: drawRuin,
};

/** Kinds whose base sits on the valley floor / foreground rather than at o.e. */
const FLOOR: Partial<Record<Kind, boolean>> = { wheel: true, bridge: true, stone: true, treatment: true };

/** Building scale in art px per metre. Figures and signs use the symbol scale too. */
export function objScale(o: Obj, sc: Scale): number {
  if (o.k === 'dam' || o.k === 'bridge') return sc.S * Math.sqrt(sc.B);
  return sc.S * sc.B;
}

export function objBase(o: Obj, sc: Scale): [number, number] {
  const X = Math.round(o.x * sc.S);
  const Y = FLOOR[o.k] ? 0 : -ey(o.e, sc);
  return [X, Y];
}

export function objDetail(o: Obj, sc: Scale): number {
  const s = objScale(o, sc);
  // a building's detail follows its own width; big quarters use the width of one block
  const w = o.k === 'newtown' ? 14 : o.k === 'alley' ? o.w / 4 : o.k === 'market' ? 10 : o.k === 'dam' ? 60 : o.w;
  if (o.k === 'foreman' || o.k === 'builder' || o.k === 'crew') return detail(1.8 * s * 3);
  return detail(w * s);
}

/** Horizontal footprint in art px [x0, x1] including overhangs. */
export function objSpan(o: Obj, sc: Scale): [number, number] {
  const s = objScale(o, sc);
  const X = Math.round(o.x * sc.S);
  switch (o.k) {
    case 'dam': return [Math.round((o.x - 600) * sc.S) - 4, Math.round((o.x + 90) * sc.S) + 4];
    case 'treatment': return [X - Math.round((o.w / 2) * s) - Math.max(30, Math.round(540 * sc.S)) - 4, X + Math.round((o.w / 2) * s) + 4];
    case 'scaffold': return [X - 4, X + Math.round(Math.max(6, 6 * s) * 2.4) + 6];
    case 'ruin': return [Math.round((o.x - o.w / 2) * sc.S) - 6, Math.round((o.x + o.w / 2) * sc.S) + 12];
    case 'bridge': return [X - Math.round((o.w / 2) * s) - 4, X + Math.round((o.w / 2) * s) + 4];
    case 'alley': return [X - Math.round((o.w / 2) * s) - 6, X + Math.round((o.w / 2 + 3) * s) + 6];
    case 'newtown': return [X - Math.round((o.w / 2 + 5) * s) - 6, X + Math.round((o.w / 2 + 5) * s) + 6];
    default: {
      const hw = Math.round((o.w / 2) * s * 1.25) + Math.max(6, Math.round(2.5 * s));
      return [X - hw, X + hw];
    }
  }
}

export function drawObj(g: Ctx, o: Obj, sc: Scale, w: World, dx = 0, dy = 0) {
  setUnit(sc.u ?? 1);
  const [X, Y] = objBase(o, sc);
  DRAW[o.k](g, o, X + dx, Y + dy, objScale(o, sc), objDetail(o, sc), { sc, w });
}
