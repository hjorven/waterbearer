// Overview strip (design 4.4): the whole panorama as a simple line drawing, not engraved.
// Terrain as a line, water as a coloured line, arches and houses as strokes and blocks, a frame for
// the visible part, small marks for events.
import type { OverviewMark } from './api';
import { elev } from './terrain';
import { lineElev, type World } from './world';

export function drawOverviewStrip(
  g: CanvasRenderingContext2D, w: number, h: number, world: World, frame: [number, number], marks: OverviewMark[],
  col: { ink: string; paper: string; water: string }, fill: number,
) {
  const [a, b] = world.ext;
  const xs = (x: number) => ((x - a) / (b - a)) * w;
  // vertical scale: fit the highest terrain/line into 75 % of the strip
  let top = 10;
  for (let i = 0; i <= 60; i++) top = Math.max(top, elev(world.land, a + ((b - a) * i) / 60));
  for (const l of world.lines) top = Math.max(top, l.e0, l.e1);
  const base = h * 0.78;
  const ys = (e: number) => base - (e / top) * h * 0.62;
  g.save();
  g.fillStyle = col.paper;
  g.fillRect(0, 0, w, h);
  g.lineWidth = 1;
  g.strokeStyle = col.ink;
  // terrain line
  g.beginPath();
  for (let i = 0; i <= w; i += 2) {
    const x = a + ((b - a) * i) / w;
    const y = ys(Math.max(0, elev(world.land, x)));
    if (i === 0) g.moveTo(i, y);
    else g.lineTo(i, y);
  }
  g.stroke();
  // channel lines: arches as strokes, water as a coloured line
  for (const l of world.lines) {
    const x0 = xs(l.x0);
    const x1 = xs(l.x0 + (l.x1 - l.x0) * l.built);
    if (l.k !== 'pipe' && !l.qanat) {
      g.beginPath();
      const step = Math.max(4, (x1 - x0) / 24);
      for (let x = x0; x <= x1; x += step) {
        const wx = a + (x / w) * (b - a);
        g.moveTo(Math.round(x) + 0.5, ys(lineElev(l, wx)));
        g.lineTo(Math.round(x) + 0.5, ys(Math.max(0, elev(world.land, wx))));
      }
      g.stroke();
    }
    if (l.built >= 1 && fill > 0) {
      g.strokeStyle = col.water;
      g.lineWidth = 2;
      g.beginPath();
      if (l.k === 'pipe') {
        for (let x = x0; x <= x1; x += 2) {
          const wx = a + (x / w) * (b - a);
          const y = ys(Math.max(0, elev(world.land, wx)) + 1) - 1;
          if (x === x0) g.moveTo(x, y);
          else g.lineTo(x, y);
        }
      } else {
        g.moveTo(x0, ys(l.e0) - 1);
        g.lineTo(x1, ys(l.e1) - 1);
      }
      g.stroke();
      g.strokeStyle = col.ink;
      g.lineWidth = 1;
    }
  }
  // buildings as blocks
  g.fillStyle = col.ink;
  for (const o of world.objs) {
    if (o.k === 'tree' || o.k === 'palm' || o.k === 'stone' || o.k === 'stairs') continue;
    const x = xs(o.x);
    const bw = Math.max(1, Math.min(8, (o.w / (b - a)) * w));
    const bh = o.k === 'house' ? 3 : o.k === 'dam' ? 6 : o.k === 'newtown' || o.k === 'bath' ? 5 : 3;
    g.fillRect(Math.round(x - bw / 2), Math.round(ys(o.e) - bh), Math.ceil(bw), bh);
  }
  // marks for events
  for (const m of marks) {
    const x = Math.round(m.x * w);
    g.fillStyle = m.kind === 'leak' || m.kind === 'cloud' ? col.water : col.ink;
    g.beginPath();
    g.moveTo(x - 4, 1);
    g.lineTo(x + 4, 1);
    g.lineTo(x, 8);
    g.closePath();
    g.fill();
  }
  // frame of the visible part
  g.strokeStyle = col.ink;
  g.lineWidth = 2;
  const fx0 = Math.max(1, Math.round(frame[0] * w));
  const fx1 = Math.min(w - 1, Math.round(frame[1] * w));
  g.strokeRect(fx0, 1, Math.max(4, fx1 - fx0), h - 2);
  g.restore();
}
