// Service worker registration (8.7). A new version shows "New version available, reload".
import { t } from '../i18n';

export function registerSW(notice: (text: string, run: () => void) => void) {
  if (!import.meta.env.PROD || !('serviceWorker' in navigator)) return;
  window.addEventListener('load', () => {
    navigator.serviceWorker.register('/sw.js').then((reg) => {
      reg.addEventListener('updatefound', () => {
        const w = reg.installing;
        if (!w) return;
        w.addEventListener('statechange', () => {
          if (w.state === 'installed' && navigator.serviceWorker.controller) {
            notice(t('hint.newVersion'), () => {
              w.postMessage('skipWaiting');
              window.location.reload();
            });
          }
        });
      });
    }).catch(() => undefined);
  });
}
