// A still image of the town without UI (share snapshot, design 8.9) rendered synchronously, plus the
// hatched-area share used by the contact sheet (design 3.3 "Ruhige Flächen").
import type { SceneView } from './api';
import { SpriteCache, ctx2d, makeCanvas } from './cache';
import { defaultZoom, groundFrac, scaleFor, type Stage } from './camera';
import { CLS_HATCH_FLAG, CLS_NONE, artPixel, colorize, engrave, rasterPitch } from './engrave';
import { Figures } from './figures';
import type { FX } from './fx';
import { css, stageColors } from './palette';
import { paintFar, paintNear } from './tiles';
import { phaseFront } from './targets';
import { drawWater } from './water';
import { layout, riverStep } from './world';

export interface StillOpts {
  width: number;
  height: number;
  dpr?: number;
  mobile?: boolean;
  occl?: number; // CSS px covered at the bottom (excluded from the statistics)
  z?: number;
  cx?: number;
  caption?: { title: string; town: string; day: string; url: string };
  night?: boolean;
}

export interface Still {
  canvas: HTMLCanvasElement;
  hatched: number; // share of the visible stage inside hatched surfaces
  sky: number; // share of rows above the first non-sky pixel (approx.)
  ms: number;
}

export function renderStill(v: SceneView, o: StillOpts): Still {
  const t0 = performance.now();
  const dpr = o.dpr ?? 1;
  const k = artPixel(dpr);
  const capH = o.caption ? Math.round(o.height * (o.height > o.width ? 0.17 : 0.15)) : 0;
  const cssW = o.width;
  const cssH = o.height - capH;
  const mobile = o.mobile ?? false;
  const W = Math.ceil((cssW * dpr) / k);
  const H = Math.ceil((cssH * dpr) / k);
  const occl = Math.round(((o.occl ?? 0) * dpr) / k);
  const st: Stage = { cssW, cssH, dpr, k, W, H, mobile, occl, pitch: rasterPitch(mobile) };
  const w = layout(v.city, v.phase);
  w.river = riverStep(v.riverLevel);
  const z = o.z ?? defaultZoom(v.phase, mobile);
  const sc = scaleFor(z, st);
  const cx = o.cx ?? phaseFront(w, v.phase);
  const ground = Math.round(groundFrac(st) * H);
  const camL = Math.round(cx * sc.S - W / 2);
  const camT = -ground;
  const flat = v.clearSurfaces;
  const scratch = ctx2d(makeCanvas(W, H), true);
  const par = v.reducedMotion ? 1 : 0.3;
  paintFar(scratch, w.land, sc, Math.round(camL * par), camT, W, H, w.league);
  scratch.setTransform(1, 0, 0, 1, 0, 0);
  const far = engrave(scratch.getImageData(0, 0, W, H).data, W, H, { pitch: st.pitch, ox: Math.round(camL * par), oy: camT, flat, markHatch: true });
  scratch.setTransform(1, 0, 0, 1, 0, 0);
  scratch.clearRect(0, 0, W, H);
  paintNear(scratch, w, sc, camL, camT, W, H);
  scratch.setTransform(1, 0, 0, 1, 0, 0);
  const near = engrave(scratch.getImageData(0, 0, W, H).data, W, H, { pitch: st.pitch, ox: camL, oy: camT, transparent: true, flat, markHatch: true });
  const cls = near.cls;
  let hatched = 0;
  let firstRow = H;
  const visH = H - occl;
  for (let y = 0; y < H; y++) {
    for (let x = 0; x < W; x++) {
      const i = y * W + x;
      if (cls[i] === CLS_NONE) cls[i] = far.cls[i];
      else if (firstRow === H && y < firstRow) firstRow = y;
      if (y < visH && cls[i] & CLS_HATCH_FLAG) hatched++;
    }
  }
  const pal = stageColors(v.palette);
  const art = makeCanvas(W, H) as HTMLCanvasElement;
  const ag = ctx2d(art) as CanvasRenderingContext2D;
  const id = ag.createImageData(W, H);
  colorize(cls, o.night ? pal.night : pal.day, new Uint32Array(id.data.buffer));
  ag.putImageData(id, 0, 0);
  // dynamic layer: water and figures as they are now
  const sprites = new SpriteCache();
  ag.setTransform(1, 0, 0, 1, -camL, -camT);
  const f: FX = {
    g: ag, sc, w, camL, camT, W, H, t: v.now, view: { ...v, reducedMotion: true }, ink: css(o.night ? pal.nInk : pal.ink),
    paper: css(o.night ? pal.nPaper : pal.paper), water: css(pal.water), glint: css(pal.paper), night: !!o.night, sprites,
    day: pal.day, nightPal: pal.night, cssPx: dpr / k, plazaOn: w.firstWater, front: null,
  };
  drawWater(f);
  new Figures().draw(f, v.now);
  // output canvas in device pixels plus caption
  const out = makeCanvas(Math.round(o.width * dpr), Math.round(o.height * dpr)) as HTMLCanvasElement;
  const g = ctx2d(out) as CanvasRenderingContext2D;
  g.imageSmoothingEnabled = false;
  g.fillStyle = css(pal.paper);
  g.fillRect(0, 0, out.width, out.height);
  g.drawImage(art, 0, 0, W * k, H * k);
  if (o.caption) {
    const y0 = Math.round(cssH * dpr);
    const s = dpr;
    // plan v2 d.3: EB Garamond and IM Fell French Canon, colours from the (fixed) palette; the caption
    // stays even when look.labels is false (that switch is for the stage only)
    g.fillStyle = css(pal.ink);
    g.fillRect(0, y0, out.width, Math.max(1, Math.round(2 * s)));
    g.fillRect(0, y0 + Math.round(5 * s), out.width, Math.max(1, Math.round(1 * s)));
    const pad = Math.round(o.width * 0.04 * s);
    const big = Math.round(capH * 0.42 * s);
    g.textBaseline = 'alphabetic';
    g.font = `${big}px "IM Fell French Canon", "EB Garamond", serif`;
    g.fillText(o.caption.title, pad, y0 + Math.round(capH * 0.55 * s));
    g.font = `italic ${Math.round(big * 0.46)}px "EB Garamond", serif`;
    g.fillText(`${o.caption.town}  ·  ${o.caption.day}`, pad, y0 + Math.round(capH * 0.85 * s));
    g.font = `${Math.round(big * 0.4)}px "EB Garamond", serif`;
    g.textAlign = 'right';
    g.fillText(o.caption.url, out.width - pad, y0 + Math.round(capH * 0.85 * s));
    g.textAlign = 'left';
  }
  return { canvas: out, hatched: hatched / Math.max(1, W * visH), sky: firstRow / Math.max(1, visH), ms: performance.now() - t0 };
}
