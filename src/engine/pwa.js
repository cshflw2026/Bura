/**
 * Service Worker lifecycle, update toast, and PWA install prompt controller.
 */
import { t } from '../sim/i18n.js';

export function initPWA({ getLang, onUpdateReady, onInstallChange }) {
  let deferredPrompt = null;
  let waitingWorker = null;

  const isStandalone =
    window.matchMedia('(display-mode: standalone)').matches ||
    window.matchMedia('(display-mode: fullscreen)').matches ||
    window.navigator.standalone === true;

  const isIOS = /iphone|ipad|ipod/i.test(window.navigator.userAgent);

  window.addEventListener('beforeinstallprompt', (e) => {
    e.preventDefault();
    deferredPrompt = e;
    onInstallChange?.({ canPrompt: true, isStandalone, isIOS });
  });

  window.addEventListener('appinstalled', () => {
    deferredPrompt = null;
    onInstallChange?.({ canPrompt: false, isStandalone: true, isIOS });
  });

  if ('serviceWorker' in navigator) {
    navigator.serviceWorker
      .register('./sw.js', { scope: './' })
      .then((reg) => {
        if (reg.waiting) {
          waitingWorker = reg.waiting;
          onUpdateReady?.(() => {
            waitingWorker?.postMessage({ type: 'SKIP_WAITING' });
          });
        }
        reg.addEventListener('updatefound', () => {
          const nw = reg.installing;
          if (!nw) return;
          nw.addEventListener('statechange', () => {
            if (nw.state === 'installed' && navigator.serviceWorker.controller) {
              waitingWorker = nw;
              onUpdateReady?.(() => {
                waitingWorker?.postMessage({ type: 'SKIP_WAITING' });
              });
            }
          });
        });
      })
      .catch(() => {
        // Silent in unsupported contexts
      });

    navigator.serviceWorker.addEventListener('controllerchange', () => {
      window.location.reload();
    });
  }

  onInstallChange?.({ canPrompt: false, isStandalone, isIOS });

  return {
    isStandalone,
    isIOS,
    canInstallPrompt: () => Boolean(deferredPrompt),
    async promptInstall() {
      if (!deferredPrompt) return false;
      await deferredPrompt.prompt();
      const choice = await deferredPrompt.userChoice;
      deferredPrompt = null;
      onInstallChange?.({ canPrompt: false, isStandalone: choice.outcome === 'accepted', isIOS });
      return choice.outcome === 'accepted';
    },
    getUpdateText: () => t(getLang(), 'sw_update_ready'),
  };
}
