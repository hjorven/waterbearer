// Figures drawn every frame (design 3.5 layer 6): the master with bucket, carriers (chain look from
// 25), donkey carts, people at the plaza, coins, dust puffs. Plus the carry walk (design 4.8).
import { visN } from './world';
import { elev } from './terrain';
import { INK, PAPER, SL, WATER, box, circle, line, mat, poly, type Ctx, ey } from './paint';
import { person, type PersonOpt } from './sprites/nature';
import { px, type FX } from './fx';

export function hp(f: FX, metres = 1.8): number {
  return Math.max(2, Math.round(metres * f.sc.S * f.sc.B));
}

/** Draw a person sprite with feet at (X, Y) in world art px. */
export function drawPerson(f: FX, X: number, Y: number, h: number, pose: number, opt: PersonOpt = {}, flip = false) {
  if (h < 3) {
    px(f, X, Y - 2, 1, 2, f.ink);
    return;
  }
  const key = `p${h}:${pose}:${opt.yoke ?? '-'}:${opt.bucket ?? '-'}:${opt.hat ? 1 : 0}:${opt.plan ? 1 : 0}:${opt.skirt ? 1 : 0}${opt.scarf ? 1 : 0}:${opt.jug ?? '-'}:${opt.hammer ? 1 : 0}:${flip ? 1 : 0}`;
  const pad = Math.ceil(h * 0.6) + 2;
  const e = f.sprites.get(key, -pad, -h - 4, pad * 2, h + 6, f.sc.pitch, f.view.clearSurfaces, f.day, f.nightPal, (g: Ctx) => {
    if (flip) {
      g.save();
      g.scale(-1, 1);
    }
    person(g, 0, 0, h, pose, opt);
    if (flip) g.restore();
  });
  f.g.drawImage(e.img[f.night ? 1 : 0], X + e.ox, Y + e.oy);
}

export function drawDonkey(f: FX, X: number, Y: number, h: number, full: boolean, frame: number, flip: boolean) {
  if (h < 4) {
    px(f, X - 2, Y - 2, 4, 2, f.ink);
    return;
  }
  const key = `d${h}:${full ? 1 : 0}:${frame}:${flip ? 1 : 0}`;
  const w = Math.ceil(h * 3.2);
  const e = f.sprites.get(key, -w / 2 - 2, -h - 2, w + 4, h + 4, f.sc.pitch, f.view.clearSurfaces, f.day, f.nightPal, (g: Ctx) => {
    g.save();
    if (flip) g.scale(-1, 1);
    const u = h / 10;
    // cart with barrel behind the donkey
    box(g, -14 * u, -6.5 * u, 9 * u, 3 * u, mat(SL, 0.55), 1);
    circle(g, -9.5 * u, -2.3 * u, 2.3 * u, PAPER, 1);
    g.beginPath();
    g.ellipse(-9.5 * u, -8.6 * u, 3.6 * u, 2.3 * u, 0, 0, Math.PI * 2);
    g.fillStyle = full ? WATER : PAPER;
    g.fill();
    g.strokeStyle = INK;
    g.lineWidth = 1;
    g.stroke();
    line(g, -5 * u, -5.5 * u, 0, -6 * u, 1);
    // donkey
    g.beginPath();
    g.ellipse(4 * u, -6 * u, 4.5 * u, 2.4 * u, 0, 0, Math.PI * 2);
    g.fillStyle = mat(SL, 0.6);
    g.fill();
    g.stroke();
    poly(g, [7.5 * u, -7 * u, 10.5 * u, -9.5 * u, 12 * u, -8 * u, 9 * u, -5.5 * u], INK);
    line(g, 10 * u, -9.5 * u, 9.6 * u, -11.6 * u, 1);
    const st = frame % 2 ? 1 : -1;
    for (const lx of [1.5, 6.5]) {
      line(g, lx * u, -4 * u, (lx + st * 0.8) * u, 0, Math.max(1, u));
      line(g, (lx + 1) * u, -4 * u, (lx + 1 - st * 0.8) * u, 0, Math.max(1, u));
    }
    g.restore();
  });
  f.g.drawImage(e.img[f.night ? 1 : 0], X + e.ox, Y + e.oy);
}

export function drawCoin(f: FX, X: number, Y: number) {
  const r = Math.max(2, Math.round(3 * f.cssPx));
  const e = f.sprites.get(`c${r}`, -r - 1, -r - 1, 2 * r + 3, 2 * r + 3, f.sc.pitch, false, f.day, f.nightPal, (g: Ctx) => {
    circle(g, 0.5, 0.5, r, PAPER, Math.max(1, Math.round(r / 2.5)));
    if (r >= 3) g.fillStyle = INK, g.fillRect(0, -r + 2, 1, 2 * r - 3);
  });
  f.g.drawImage(e.img[f.night ? 1 : 0], X + e.ox, Y + e.oy);
}

function dust(f: FX, X: number, Y: number, p: number) {
  const r = Math.max(2, Math.round(6 * f.cssPx * (0.5 + p)));
  for (let i = 0; i < 4; i++) {
    const a = i * 1.7 + p * 2;
    const x = X + Math.cos(a) * r;
    const y = Y - r * 0.6 + Math.sin(a) * r * 0.5;
    px(f, x - 1, y - 1, 3, 3, f.ink);
    px(f, x, y, 1, 1, f.paper);
  }
}

interface Carry { x: number; t0: number; onArrive: () => void; poured: boolean; short: boolean }

export class Figures {
  carryState: Carry | null = null;
  /** Master as drawn in the last frame: feet (world art px), height art px, visible. */
  lastMaster: { X: number; Y: number; h: number; vis: boolean } | null = null;
  people0 = 0; // time people stepped out at the plaza (first water)

  carry(x: number, now: number, short: boolean, onArrive: () => void) {
    this.carryState = { x, t0: now, onArrive, poured: false, short };
  }

  busy(): boolean {
    return !!this.carryState;
  }

  /** Master position (world m) and whether visible. */
  master(f: FX, now: number): { x: number; vis: boolean; dir: number; pour: boolean; puff: [number, number] | null } {
    const home = f.w.wellX + 1.9;
    const c = this.carryState;
    if (!c) return { x: home, vis: true, dir: 1, pour: false, puff: null };
    const t = now - c.t0;
    const fire = () => { if (!c.poured) { c.poured = true; c.onArrive(); } };
    if (c.short) {
      // dust puff, appears at the house, pours, puff, back home (~2 s)
      if (t < 0.4) return { x: home, vis: t < 0.15, dir: 1, pour: false, puff: [home, t / 0.4] };
      if (t < 1.6) {
        if (t >= 0.9) fire();
        return { x: c.x - 1.2, vis: true, dir: 1, pour: t >= 0.6 && t < 1.2, puff: t < 0.6 ? [c.x - 1.2, (t - 0.4) / 0.2] : null };
      }
      if (t < 2.0) return { x: c.x - 1.2, vis: false, dir: 1, pour: false, puff: [c.x - 1.2, (t - 1.6) / 0.4] };
      this.carryState = null;
      return { x: home, vis: true, dir: 1, pour: false, puff: null };
    }
    const target = c.x - 1.2;
    if (t < 1.5) return { x: home + (target - home) * (t / 1.5), vis: true, dir: Math.sign(target - home) || 1, pour: false, puff: null };
    if (t < 1.9) {
      fire();
      return { x: target, vis: true, dir: 1, pour: true, puff: null };
    }
    if (t < 3.4) return { x: target + (home - target) * ((t - 1.9) / 1.5), vis: true, dir: Math.sign(home - target) || -1, pour: false, puff: null };
    fire();
    this.carryState = null;
    return { x: home, vis: true, dir: 1, pour: false, puff: null };
  }

  draw(f: FX, now: number) {
    const v = f.view;
    const c = v.city;
    const sc = f.sc;
    const land = f.w.land;
    const gY = (x: number) => -ey(elev(land, x), sc);
    const h = hp(f);
    const anim = v.reducedMotion ? 0 : now;
    // the path runs along the ground between the wells and the houses, just in front of the ground line (M10)
    const pathOff = Math.max(1, Math.round(sc.fg * 0.06));
    const pathY = (x: number) => gY(x) + pathOff;
    // carriers on the path
    const nC = visN(c.count.carrier, 20, 40);
    if (nC > 0) {
      const xa = Math.max(-60, Math.min(f.w.wellX - 3, ...f.w.objs.filter((o) => o.k === 'well').map((o) => o.x)));
      const xb = f.w.plazaX - 3;
      const len = xb - xa;
      if (c.count.carrier >= 25) {
        // bucket chain: carriers stand in a line and pass buckets hand to hand
        const n = Math.min(nC, Math.max(2, Math.round(len / 1.4)));
        const ph = (anim * 1.2) % 1;
        for (let i = 0; i < n; i++) {
          const x = xa + (len * (i + 0.5)) / n;
          const X = Math.round(x * sc.S);
          if (X < f.camL - 20 || X > f.camL + f.W + 20) continue;
          drawPerson(f, X, pathY(x), h, 4, { bucket: (i + Math.floor(anim * 1.2)) % 2 }, false);
          const nxm = xa + (len * (i + 0.5 + ph)) / n;
          const nx = Math.round(nxm * sc.S);
          if (h >= 7 && i < n - 1) px(f, nx, pathY(nxm) - Math.round(h * 0.5), Math.max(2, Math.round(h * 0.18)), Math.max(2, Math.round(h * 0.16)), f.water);
        }
      } else {
        const speed = 1.3;
        const T = (2 * len) / speed;
        for (let i = 0; i < nC; i++) {
          const u = ((anim / T + i / nC + (i * 0.618) % 0.07) % 1 + 1) % 1;
          const going = u < 0.5;
          const x = going ? xa + len * (u * 2) : xb - len * ((u - 0.5) * 2);
          const X = Math.round(x * sc.S);
          if (X < f.camL - 20 || X > f.camL + f.W + 20) continue;
          const frame = Math.floor(anim * 6 + i) % 4;
          drawPerson(f, X, pathY(x) + (i % 3), h, frame, { yoke: going ? 1 : 0 }, !going);
        }
      }
    }
    // donkey carts
    const nD = visN(c.count.cart, 6, 14);
    if (nD > 0) {
      const xa = -120;
      const xb = f.w.plazaX + 8;
      const len = xb - xa;
      const T = (2 * len) / 1.8;
      const dh = Math.max(3, Math.round(1.6 * sc.S * sc.B));
      for (let i = 0; i < nD; i++) {
        const u = ((anim / T + i / nD) % 1 + 1) % 1;
        const going = u < 0.5;
        const x = going ? xa + len * u * 2 : xb - len * (u - 0.5) * 2;
        const X = Math.round(x * sc.S);
        if (X < f.camL - 40 || X > f.camL + f.W + 40) continue;
        drawDonkey(f, X, pathY(x) + pathOff + 1, dh, going, Math.floor(anim * 4 + i), !going);
      }
    }
    // people at the plaza
    if (f.w.firstWater || f.plazaOn) {
      const n = Math.min(10, 3 + Math.floor(Math.log2(1 + f.w.houseCount)));
      for (let i = 0; i < n; i++) {
        if (this.people0 > 0 && now - this.people0 < i * 0.25) continue;
        const x = f.w.plazaX + (i % 2 ? 1 : -1) * (4 + (i >> 1) * 1.6);
        const X = Math.round(x * sc.S);
        const bob = v.reducedMotion ? 0 : Math.floor((now * 0.7 + i * 0.3) % 2);
        drawPerson(f, X, gY(x), h, 4 + 0 * bob, { bucket: v.flow.bottleneck === 'T' ? 1 : i % 3 === 0 ? 0 : undefined }, i % 2 === 0);
      }
    }
    // master with bucket
    const m = this.master(f, now);
    const mx = Math.round(m.x * sc.S);
    const my = gY(m.x);
    if (m.puff) dust(f, Math.round(m.puff[0] * sc.S), gY(m.puff[0]), m.puff[1]);
    this.lastMaster = { X: mx, Y: my, h, vis: m.vis };
    if (m.vis) {
      const walking = this.carryState && !m.pour && !this.carryState.short;
      const frame = walking ? Math.floor(now * 7) % 4 : 4;
      const full = v.holding ? 1 : this.carryState && !this.carryState.poured ? 1 : 0;
      const yoke = c.upgrades.includes('yoke');
      drawPerson(f, mx, my, h, frame, yoke ? { yoke: full } : { bucket: full }, m.dir < 0);
      if (v.holding?.perfect && !v.reducedMotion) {
        for (let i = 0; i < 3; i++) {
          const p = (now * 2 + i / 3) % 1;
          px(f, mx + Math.round(h * 0.25) + i * 2, my - Math.round(h * 0.6) - Math.round(p * h * 0.3), 1, 1, f.water);
        }
      }
      if (m.pour) {
        const jx = mx + Math.round(h * 0.5);
        const p = Math.min(1, (now % 0.4) / 0.4);
        px(f, jx, my - Math.round(h * 0.45), Math.max(1, Math.round(h * 0.08)), Math.round(h * 0.45 * (0.5 + p * 0.5)), f.water);
      }
    }
  }
}
