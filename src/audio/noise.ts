// Shared noise buffers: one seamless loop per colour and context, reused by every voice.

export type NoiseColor = 'white' | 'pink' | 'brown';

const SECONDS: Record<NoiseColor, number> = { white: 1, pink: 3, brown: 4 };
const cache = new WeakMap<BaseAudioContext, Partial<Record<NoiseColor, AudioBuffer>>>();

/** Small deterministic PRNG so buffers are identical across sessions (mulberry32). */
function rng(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** Fill raw samples of a colour (length n). */
export function fillNoise(color: NoiseColor, n: number, seed = 7): Float32Array<ArrayBuffer> {
  const r = rng(seed);
  const out = new Float32Array(n);
  if (color === 'white') {
    for (let i = 0; i < n; i++) out[i] = r() * 2 - 1;
  } else if (color === 'pink') {
    // Paul Kellet's refined pink filter.
    let b0 = 0, b1 = 0, b2 = 0, b3 = 0, b4 = 0, b5 = 0, b6 = 0;
    for (let i = 0; i < n; i++) {
      const w = r() * 2 - 1;
      b0 = 0.99886 * b0 + w * 0.0555179;
      b1 = 0.99332 * b1 + w * 0.0750759;
      b2 = 0.969 * b2 + w * 0.153852;
      b3 = 0.8665 * b3 + w * 0.3104856;
      b4 = 0.55 * b4 + w * 0.5329522;
      b5 = -0.7616 * b5 - w * 0.016898;
      out[i] = b0 + b1 + b2 + b3 + b4 + b5 + b6 + w * 0.5362;
      b6 = w * 0.115926;
    }
  } else {
    // Leaky integrator: brown noise without DC drift.
    let last = 0;
    for (let i = 0; i < n; i++) {
      last = (last + 0.02 * (r() * 2 - 1)) * 0.998;
      out[i] = last;
    }
  }
  // Remove DC, then normalise to a peak of 0.9.
  let mean = 0;
  for (let i = 0; i < n; i++) mean += out[i];
  mean /= n;
  let peak = 0;
  for (let i = 0; i < n; i++) {
    out[i] -= mean;
    peak = Math.max(peak, Math.abs(out[i]));
  }
  const k = peak > 0 ? 0.9 / peak : 0;
  for (let i = 0; i < n; i++) out[i] *= k;
  return out;
}

/** Crossfade the tail into the head so the buffer loops without a click. */
function seamless(raw: Float32Array<ArrayBuffer>, n: number, fade: number): Float32Array<ArrayBuffer> {
  const out = raw.slice(0, n);
  for (let i = 0; i < fade; i++) {
    const a = i / fade;
    out[i] = raw[n + i] * (1 - a) + raw[i] * a;
  }
  return out;
}

export function noiseBuffer(ctx: BaseAudioContext, color: NoiseColor): AudioBuffer {
  let c = cache.get(ctx);
  if (!c) {
    c = {};
    cache.set(ctx, c);
  }
  const hit = c[color];
  if (hit) return hit;
  const sr = ctx.sampleRate;
  const n = Math.floor(SECONDS[color] * sr);
  const fade = Math.floor(0.05 * sr);
  const seed = color === 'white' ? 11 : color === 'pink' ? 23 : 37;
  const data = seamless(fillNoise(color, n + fade, seed), n, fade);
  const buf = ctx.createBuffer(1, n, sr);
  buf.copyToChannel(data, 0);
  c[color] = buf;
  return buf;
}
