// Sky and small feedback: drifting clouds, the storm cloud with its ring, coin hops (max 5 per second),
// sparks after a repaired leak.
import { INK, PAPER, SL, H as HD, mat, type Ctx } from './paint';
import { dottedRing, px, type FX } from './fx';
import { drawCoin } from './figures';

function cloudShape(g: Ctx, w: number, h: number, storm: boolean) {
  const bumps = [[0.22, 0.62, 0.22], [0.42, 0.42, 0.28], [0.64, 0.5, 0.24], [0.82, 0.66, 0.17]];
  g.beginPath();
  for (const [bx, by, r] of bumps) {
    g.moveTo(bx * w + r * w, by * h);
    g.arc(bx * w, by * h, r * w, 0, Math.PI * 2);
  }
  g.rect(0.08 * w, 0.62 * h, 0.84 * w, 0.24 * h);
  g.fillStyle = storm ? mat(SL, 0.55) : mat(HD, 0.1);
  g.fill();
  // ink edge only on the upper outline
  g.strokeStyle = INK;
  g.lineWidth = storm ? 2 : 1;
  for (const [bx, by, r] of bumps) {
    g.beginPath();
    g.arc(bx * w, by * h, r * w, Math.PI * 1.08, Math.PI * 1.92);
    g.stroke();
  }
  g.fillStyle = INK;
  g.fillRect(Math.round(0.08 * w), Math.round(0.86 * h), Math.round(0.84 * w), storm ? 2 : 1);
  void PAPER;
}

function drawCloud(f: FX, X: number, Y: number, w: number, storm: boolean) {
  const h = Math.round(w * 0.5);
  const e = f.sprites.get(`cl${w}:${storm ? 1 : 0}`, 0, 0, w + 2, h + 2, f.sc.pitch, f.view.clearSurfaces, f.day, f.nightPal, (g) => cloudShape(g, w, h, storm));
  f.g.drawImage(e.img[f.night ? 1 : 0], Math.round(X), Math.round(Y));
  return h;
}

interface Coin { X: number; Y: number; t0: number }
interface Spark { X: number; Y: number; t0: number }

export class Sky {
  coins: Coin[] = [];
  sparks: Spark[] = [];
  private lastSpawn = 0;
  private spawnAcc = 0;

  addCoin(X: number, Y: number, now: number) {
    if (this.coins.filter((c) => now - c.t0 < 1).length >= 5) return;
    this.coins.push({ X, Y, t0: now });
  }

  addSparks(X: number, Y: number, now: number) {
    this.sparks.push({ X, Y, t0: now });
  }

  /** Income coins over random visible houses: up to 5 per second. */
  spawn(now: number, dt: number, income: number, pick: () => [number, number] | null) {
    if (income <= 0) return;
    const rate = Math.min(5, 0.4 + Math.log10(1 + income) * 0.8);
    this.spawnAcc += dt * rate;
    if (this.spawnAcc < 1 || now - this.lastSpawn < 0.2) return;
    this.spawnAcc = Math.min(this.spawnAcc - 1, 2);
    const p = pick();
    if (!p) return;
    this.lastSpawn = now;
    this.addCoin(p[0], p[1], now);
  }

  /** Decorative clouds drift in screen space (slow); drawn behind the near layer (review H3). */
  drawDecor(f: FX) {
    const v = f.view;
    const base = f.camT + (f.skyTop ?? 0) + Math.round(f.H * 0.06);
    const n = 3;
    for (let i = 0; i < n; i++) {
      const w = Math.round(Math.min(70 + i * 26, (f.W / f.cssPx) * (0.14 + i * 0.04)) * f.cssPx);
      const speed = v.reducedMotion ? 0 : 2 + i;
      const span = f.W + w * 2;
      const x = f.camL + ((((i * 0.37 + 0.15) * span + f.t * speed - f.camL * 0.15) % span) + span) % span - w;
      drawCloud(f, x, base + i * Math.round(f.H * 0.05), w, false);
    }
  }

  /** The storm cloud sits over the panorama (an event: on top, tappable). */
  drawStorm(f: FX, hit: (x: number, y: number, r: number) => void, anchor: (X: number, Y: number) => void = () => {}) {
    const v = f.view;
    const cl = v.city.cloud;
    if (cl) {
      const [a, b] = f.w.ext;
      const wx = a + (b - a) * (0.25 + 0.5 * cl.x);
      const X = Math.round(wx * f.sc.S);
      const w = Math.round(Math.min(120, (f.W / f.cssPx) * 0.24) * f.cssPx);
      const Y = f.camT + (f.skyTop ?? 0) + Math.round(f.H * 0.1);
      const h = drawCloud(f, X - w / 2, Y, w, true);
      const r = dottedRing(f, X, Y + h / 2, Math.round(w * 0.62));
      hit(X, Y + h / 2, r);
      anchor(X, Math.round(Y + h / 2));
    }
  }

  drawFeedback(f: FX, now: number) {
    const hop = Math.round(18 * f.cssPx);
    this.coins = this.coins.filter((c) => now - c.t0 < 0.7);
    if (!f.view.reducedMotion && !f.view.fewerEffects) {
      for (const c of this.coins) {
        const t = Math.min(1, (now - c.t0) / 0.35);
        const y = c.Y - Math.round(hop * 4 * t * (1 - t)) - Math.round(hop * 0.4 * t);
        if (now - c.t0 < 0.55) drawCoin(f, c.X, y);
      }
    }
    this.sparks = this.sparks.filter((s) => now - s.t0 < 0.3);
    for (const s of this.sparks) {
      const t = (now - s.t0) / 0.3;
      for (let i = 0; i < 3; i++) {
        const a = -Math.PI / 2 + (i - 1) * 0.8;
        const r = 4 + t * 10 * f.cssPx;
        px(f, s.X + Math.cos(a) * r, s.Y + Math.sin(a) * r, 2, 2, f.ink);
      }
    }
  }
}
