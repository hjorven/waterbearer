// Contact sheet (design 8.4): all building forms in all detail levels, channel structures, figures,
// and the hatched-area share per phase (must be <= 45 %).
import { lanes, income } from '../src/core/economy';
import { phaseOf } from '../src/core/phases';
import type { City } from '../src/core/state';
import type { SceneView } from '../src/render/api';
import { colorize, engrave } from '../src/render/engrave';
import { INK, type Scale } from '../src/render/paint';
import { css, stageColors } from '../src/render/palette';
import { drawObj } from '../src/render/sprites/index';
import { drawLine } from '../src/render/sprites/lines';
import { person } from '../src/render/sprites/nature';
import { renderStill } from '../src/render/still';
import { layout, type Kind, type Obj, type World } from '../src/render/world';

const KINDS: [Kind, number, number, number][] = [
  // kind, width m, height m, param
  ['well', 2.6, 3.4, 1], ['wheel', 7, 7, 0], ['spring', 9, 7, 3], ['pump', 14, 12, 0],
  ['house', 6, 5, 0], ['alley', 24, 5.5, 0], ['market', 30, 7, 0], ['bath', 22, 13, 0], ['newtown', 200, 12, 0],
  ['plaza', 14, 1, 0], ['castellum', 7, 9, 0], ['tower', 7, 20, 1], ['tree', 6, 9, 0], ['palm', 5, 10, 0],
  ['filter', 6, 2, 3], ['cistern', 9, 5, 0], ['foreman', 1, 1.8, 0], ['builder', 2, 1.8, 0], ['crew', 6, 6, 0],
  ['pipestack', 4, 1.6, 0], ['planboard', 2, 2, 0], ['square', 22, 1, 0],
];

function view(c: City): SceneView {
  return {
    city: c, flow: lanes(c), phase: phaseOf(c), incomePerSec: income(c), now: 1, gameTime: c.t, night: 0,
    palette: { water: '#0092c4', hue: 196 }, reducedMotion: true, fewerEffects: false, clearSurfaces: false,
    crank: null, holding: null, mobile: false, uiOccludeBottom: 0,
  };
}

export async function contactSheet(build: (n: string) => City, host: HTMLElement) {
  await document.fonts.ready;
  const c5 = build('phase5');
  const w5: World = layout(c5, 5);
  const pal = stageColors({ water: '#0092c4', hue: 196 });
  const cellW = 240;
  const cellH = 150;
  const widths = [72, 36, 18, 9]; // on-screen widths that select D0..D3
  const rows = KINDS.length + 4;
  const Wd = 160 + cellW * 4;
  const Ht = 40 + rows * cellH;
  const cv = document.createElement('canvas');
  cv.width = Wd;
  cv.height = Ht;
  host.appendChild(cv);
  const g = cv.getContext('2d', { willReadFrequently: true })!;
  g.fillStyle = '#000';
  g.fillRect(0, 0, Wd, Ht);
  const label = (t: string, x: number, y: number) => labels.push([t, x, y]);
  const labels: [string, number, number][] = [];
  KINDS.forEach(([k, wm, hm, p], r) => {
    label(k, 10, 40 + r * cellH + cellH / 2);
    widths.forEach((wpx, d) => {
      const s = wpx / Math.min(wm, k === 'newtown' ? 14 : k === 'alley' ? 6 : k === 'market' ? 10 : wm);
      const sc: Scale = { z: 0, S: s, E: 1, B: 1, fg: 40, pitch: 5, far: 100, band: 40 };
      const o: Obj = { id: 1, k, x: 0, e: 0, w: wm, h: hm, row: 0, v: 0.4, p };
      const ox = 160 + d * cellW + cellW / 2;
      const oy = 40 + r * cellH + cellH - 50;
      g.save();
      g.beginPath();
      g.rect(160 + d * cellW, 40 + r * cellH, cellW, cellH);
      g.clip();
      g.setTransform(1, 0, 0, 1, ox, oy);
      g.fillStyle = INK;
      g.fillRect(-cellW / 2 + 6, 0, cellW - 12, 1);
      drawObj(g, o, sc, w5);
      g.restore();
    });
  });
  // channel structures, figures
  const lines: [string, World['lines'][number]][] = [
    ['channel 1', { k: 'channel', x0: 0, x1: 60, e0: 14, e1: 13, storeys: 1, built: 1, size: 1.3, n: 1, qanat: false }],
    ['channel 2', { k: 'channel', x0: 0, x1: 60, e0: 20, e1: 19, storeys: 2, built: 1, size: 1.5, n: 1, qanat: false }],
    ['aqueduct', { k: 'aqueduct', x0: 0, x1: 80, e0: 40, e1: 39, storeys: 3, built: 1, size: 1.5, n: 2, qanat: false }],
  ];
  const flatW: World = { ...w5, land: 'steppe', up: 0, objs: [], lines: [] };
  lines.forEach(([name, l], i) => {
    const r = KINDS.length + i;
    label(name, 10, 40 + r * cellH + cellH / 2);
    [3.2, 1.6, 0.8, 0.4].forEach((s, d) => {
      const sc: Scale = { z: 0, S: s * (i === 2 ? 0.6 : 1), E: 1, B: 1, fg: 30, pitch: 5, far: 100, band: 40 };
      g.save();
      g.beginPath();
      g.rect(160 + d * cellW, 40 + r * cellH, cellW, cellH);
      g.clip();
      g.setTransform(1, 0, 0, 1, 160 + d * cellW + 10, 40 + r * cellH + cellH - 10);
      drawLine(g, flatW, l, sc, -10, cellW);
      g.restore();
    });
  });
  {
    const r = KINDS.length + 3;
    label('figures', 10, 40 + r * cellH + cellH / 2);
    [48, 24, 12, 5].forEach((h, d) => {
      g.save();
      g.setTransform(1, 0, 0, 1, 160 + d * cellW + 30, 40 + r * cellH + cellH - 30);
      person(g, 0, 0, h, 0, { yoke: 1 });
      person(g, h * 1.2, 0, h, 4, { bucket: 1, hat: true });
      person(g, h * 2.4, 0, h, 2, { plan: true, hat: true });
      g.restore();
    });
  }
  const data = g.getImageData(0, 0, Wd, Ht).data;
  const r = engrave(data, Wd, Ht, { pitch: 5, ox: 0, oy: 0 });
  const id = g.createImageData(Wd, Ht);
  colorize(r.cls, pal.day, new Uint32Array(id.data.buffer));
  g.putImageData(id, 0, 0);
  g.fillStyle = css(pal.ink);
  g.font = '14px "Inter Tight"';
  for (const [t, x, y] of labels) g.fillText(t, x, y);
  ['D0 (>=48 px)', 'D1 (>=24)', 'D2 (>=12)', 'D3 (<12)'].forEach((t, d) => g.fillText(t, 160 + d * cellW + 10, 24));
  // hatched-area share per phase at PC 1060x820 and phone 390x724 (drawer 44 %)
  const stats: Record<string, number> = {};
  for (const ph of ['phase1', 'phase2', 'phase3', 'phase4', 'phase5']) {
    const c = build(ph);
    stats[`${ph} pc`] = renderStill(view(c), { width: 1060, height: 820 }).hatched;
    stats[`${ph} phone`] = renderStill({ ...view(c), mobile: true }, { width: 390, height: 744, mobile: true, occl: 371 }).hatched;
  }
  for (const land of ['river', 'hill', 'steppe', 'lagoon', 'cliff', 'oasis']) {
    stats[`land-${land} pc`] = renderStill(view(build(`land-${land}`)), { width: 1060, height: 820 }).hatched;
  }
  return stats;
}
