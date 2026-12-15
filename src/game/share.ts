// Share an image of the town (design 8.9): navigator.share with a file, else a download.
import type { SceneApi, SceneView } from '../render/api';
import type { Game } from '../core/state';
import { t, townName } from '../i18n';
import { dayOf } from '../ui/chronicle';

export function download(blob: Blob, name: string) {
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = name;
  document.body.append(a);
  a.click();
  a.remove();
  window.setTimeout(() => URL.revokeObjectURL(url), 5000);
}

export async function shareTown(scene: SceneApi, view: SceneView, g: Game, portrait: boolean) {
  const [w, hh] = portrait ? [1080, 1350] : [1600, 900];
  const canvas = scene.snapshot(w, hh, view, {
    title: t('game.title'),
    town: t('share.town', { land: townName(g.city.nr, g.city.land), n: g.city.nr }),
    day: t('ui.day', { n: dayOf(g.city.t) }),
    url: t('share.url'),
  });
  const blob = await new Promise<Blob | null>((res) => canvas.toBlob(res, 'image/png'));
  if (!blob) return;
  const file = new File([blob], 'waterbearer-town.png', { type: 'image/png' });
  const nav = navigator as Navigator & { canShare?: (d: object) => boolean };
  if (nav.canShare?.({ files: [file] }) && nav.share) {
    try {
      await nav.share({ files: [file], title: t('share.title'), text: t('share.text') });
      return;
    } catch {
      // cancelled: fall through to nothing
      return;
    }
  }
  download(blob, 'waterbearer-town.png');
}
