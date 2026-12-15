// Crank ring around the well (design 4.8): fills with view.crank.fill, bright sweet-spot segment.
import type { FX } from './fx';
import { firstOf, objBox } from './targets';
import type { World } from './world';

export function drawCrank(f: FX, world: World | null) {
  const v = f.view;
  if (!v.crank || !world) return;
  const well = firstOf(world, 'well');
  if (!well) return;
  const [bx, by, bw, bh] = objBox(well, f.sc);
  const cx = bx + bw / 2;
  const cy = by + bh / 2;
  const R = Math.max(Math.round(26 * f.cssPx), Math.round(Math.max(bw, bh) * 0.75));
  const t = Math.max(2, Math.round(4 * f.cssPx));
  const a0 = -Math.PI / 2;
  const gg = f.g;
  gg.save();
  gg.lineCap = 'butt';
  // track
  gg.strokeStyle = f.ink;
  gg.lineWidth = 1;
  gg.beginPath();
  gg.arc(cx, cy, R + t / 2 + 1, 0, Math.PI * 2);
  gg.stroke();
  gg.beginPath();
  gg.arc(cx, cy, R - t / 2 - 1, 0, Math.PI * 2);
  gg.stroke();
  // sweet spot: bright segment with ink edges
  const s0 = a0 + v.crank.sweetFrom * Math.PI * 2;
  gg.strokeStyle = f.ink;
  gg.lineWidth = t + 6;
  gg.beginPath();
  gg.arc(cx, cy, R, s0, a0 + Math.PI * 2);
  gg.stroke();
  gg.strokeStyle = f.paper;
  gg.lineWidth = t + 2;
  gg.beginPath();
  gg.arc(cx, cy, R, s0 + 0.02, a0 + Math.PI * 2 - 0.02);
  gg.stroke();
  // fill
  gg.strokeStyle = f.water;
  gg.lineWidth = t;
  gg.beginPath();
  gg.arc(cx, cy, R, a0, a0 + Math.PI * 2 * Math.max(0.001, Math.min(1, v.crank.fill)));
  gg.stroke();
  gg.restore();
}

