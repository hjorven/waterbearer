// mulberry32: small seeded generator, same algorithm in tools/sim (parity).
export function mulberry32Next(state: number): [number, number] {
  let a = (state + 0x6d2b79f5) | 0;
  let t = Math.imul(a ^ (a >>> 15), 1 | a);
  t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
  const r = ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  return [a, r];
}

export interface RngHolder {
  rng: number;
}

export function rand(h: RngHolder): number {
  const [s, r] = mulberry32Next(h.rng);
  h.rng = s;
  return r;
}

export function uniform(h: RngHolder, a: number, b: number): number {
  return a + (b - a) * rand(h);
}

/** Stateless hash for visual variety (houses, trees). */
export function hash01(n: number, seed = 0): number {
  let x = (n * 374761393 + seed * 668265263) | 0;
  x = Math.imul(x ^ (x >>> 13), 1274126177);
  x ^= x >>> 16;
  return (x >>> 0) / 4294967296;
}
