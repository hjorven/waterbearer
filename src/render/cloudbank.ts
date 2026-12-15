// Cloud banks behind the UI's sky-side text (review H9): the cartouche, the chapter and chronicle lines
// and the corner seals sit on an engraved cloud instead of punching a paper rectangle into the hills.
// Drawn behind the near layer, in world art coordinates of the dynamic layer.
import type { Rect } from './api';
import type { FX } from './fx';
import { H, INK, PAPER, mat, type Ctx } from './paint';

function hsh(n: number): number {
  return (Math.imul(n | 0, 2654435761) >>> 0) / 4294967296;
}

function bankShape(g: Ctx, w: number, h: number, lw: number) {
  const n = Math.max(3, Math.round(w / (h * 0.85)));
  const circles: [number, number, number][] = [];
  for (let i = 0; i < n; i++) {
    const t = (i + 0.5) / n;
    // (the puffs stay inside the sprite: a puff cut by its top edge lost the whole bank, review 3b)
    const r = Math.min(h * (0.34 + 0.12 * hsh(i * 17 + n) + 0.08 * Math.sin(t * Math.PI)), (h * 0.62 - 3 * lw - 2) / 1.55);
    circles.push([w * (0.06 + 0.88 * t), h * 0.62 - r * 0.55, r]);
  }
  const base = (fill: boolean | 'clip') => {
    g.beginPath();
    for (const [x, y, r] of circles) {
      g.moveTo(x + r, y);
      g.arc(x, y, r, 0, Math.PI * 2);
    }
    const r0 = h * 0.2;
    g.moveTo(r0, h * 0.86);
    g.arc(r0, h * 0.66, r0, Math.PI / 2, Math.PI * 1.5);
    g.lineTo(w - r0, h * 0.46);
    g.arc(w - r0, h * 0.66, r0, -Math.PI / 2, Math.PI / 2);
    g.closePath();
    if (fill === 'clip') g.clip();
    else if (fill) g.fill();
    else g.stroke();
  };
  // outline: stroke every part, then fill them all with paper, so only the outer contour stays
  g.strokeStyle = INK;
  g.lineWidth = lw * 2;
  base(false);
  g.fillStyle = PAPER;
  base(true);
  // a few light lines in the lower part, the flat base inked
  // (review 3b: clipped to the bank's own shape, not its box, so no ruled band sticks out at the sides)
  g.save();
  base('clip');
  g.fillStyle = mat(H, 0.12);
  g.fillRect(0, h * 0.7, w, h * 0.2);
  g.restore();
}

/** Cloud banks behind the keep-clear rectangles (CSS px) whose bottom lies above maxY (art px). */
export function drawCloudBanks(f: FX, rects: readonly Rect[], maxY: number) {
  const c = f.cssPx;
  // (review 3b: the outline keeps at least about half a CSS px after the engraving on dense screens)
  const lw = Math.max(1, Math.round((f.sc.u ?? 1) * 0.8), Math.round(c * 0.8));
  // review 3b: lines stacked under each other (cartouche, chapter, chronicle) share one bank: their
  // boxes merge when they overlap side by side and lie less than 14 CSS px apart, so no notches or loose
  // end caps of one bank show between the lines
  const boxes = rects.filter((r) => !((r.y + r.h) * c > maxY || r.w < 8 || r.h < 8)).map((r) => ({ x: r.x, y: r.y, w: r.w, h: r.h }));
  for (let again = true; again; ) {
    again = false;
    for (let i = 0; i < boxes.length && !again; i++) {
      for (let j = i + 1; j < boxes.length && !again; j++) {
        const a = boxes[i];
        const b = boxes[j];
        const ox = Math.min(a.x + a.w, b.x + b.w) - Math.max(a.x, b.x);
        const gy = Math.max(a.y, b.y) - Math.min(a.y + a.h, b.y + b.h);
        if (ox > 0 && gy < 14) {
          const x = Math.min(a.x, b.x);
          const y = Math.min(a.y, b.y);
          boxes[i] = { x, y, w: Math.max(a.x + a.w, b.x + b.w) - x, h: Math.max(a.y + a.h, b.y + b.h) - y };
          boxes.splice(j, 1);
          again = true;
        }
      }
    }
  }
  for (const r of boxes) {
    if ((r.y + r.h) * c > maxY || r.w < 8 || r.h < 8) continue;
    const q = Math.max(4, Math.round(4 * c));
    const padX = Math.round(Math.min(26, r.w * 0.12) * c);
    const padY = Math.round(Math.min(12, r.h * 0.25) * c);
    const w = Math.ceil((r.w * c + 2 * padX) / q) * q;
    const h = Math.ceil((r.h * c + 2 * padY) / q) * q;
    const e = f.sprites.get(`bank:${w}x${h}:${lw}`, 0, 0, w + 2, h + 2, f.sc.pitch, f.view.clearSurfaces, f.day, f.nightPal, (g) => bankShape(g, w, h, lw));
    const X = f.camL + Math.round(r.x * c) - padX;
    const Y = f.camT + Math.round(r.y * c) - padY;
    f.g.drawImage(e.img[f.night ? 1 : 0], X, Y);
  }
}
