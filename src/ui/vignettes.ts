// Vignettes for plates and ledger entries (plan v2 d.5): from SceneApi.vignette() when the renderer
// has it, else the fallback drawing of vigfallback.ts. Every call returns its own canvas element.
import type { SceneApi, VignetteSubject } from '../render/api';
import { fallbackVignette } from './vigfallback';

const cache = new Map<string, HTMLCanvasElement>();

function copy(src: HTMLCanvasElement | ImageBitmap, dst: HTMLCanvasElement) {
  dst.width = src.width;
  dst.height = src.height;
  dst.getContext('2d')?.drawImage(src as CanvasImageSource, 0, 0);
}

export function vignetteEl(scene: SceneApi, subject: VignetteSubject, cssW: number, cssH: number, water: string): HTMLCanvasElement {
  const dpr = window.devicePixelRatio || 1;
  const c = document.createElement('canvas');
  c.className = 'vig';
  c.setAttribute('aria-hidden', 'true');
  c.width = Math.max(1, Math.round(cssW * dpr));
  c.height = Math.max(1, Math.round(cssH * dpr));
  if (typeof scene.vignette === 'function') {
    try {
      // when the palette changed while this one was drawn, ask again (never leave the plate blank)
      let tries = 0;
      const ready = () => {
        const again = scene.vignette!(subject, cssW, cssH, dpr, ++tries < 3 ? ready : undefined);
        if (again) copy(again, c);
      };
      const v = scene.vignette(subject, cssW, cssH, dpr, ready);
      if (v) copy(v, c);
      return c;
    } catch {
      // fall through to the fallback drawing
    }
  }
  const key = `${subject.kind}:${subject.id}:${cssW}x${cssH}@${dpr}:${water}`;
  let src = cache.get(key);
  if (!src) {
    try {
      src = fallbackVignette(subject.id, cssW, cssH, dpr, water);
      cache.set(key, src);
    } catch {
      return c;
    }
  }
  copy(src, c);
  return c;
}

export function clearVignettes() {
  cache.clear();
}
