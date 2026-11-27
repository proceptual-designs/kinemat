/** Service-worker status for the "Ready offline" badge (FR-SET-04, NFR-OFF-03) and updates (FR-SET-05).
 *  With registerType 'prompt', a new version waits until every Kinemat tab is closed, so it is
 *  applied on the next launch and never in the middle of a lesson. */
import { registerSW } from 'virtual:pwa-register';

export const pwa = $state({ offlineReady: false, updateReady: false });

export function startServiceWorker(): void {
  if (!('serviceWorker' in navigator)) return;
  if (navigator.serviceWorker.controller) pwa.offlineReady = true;
  registerSW({
    immediate: true,
    onOfflineReady() {
      pwa.offlineReady = true;
    },
    onNeedRefresh() {
      pwa.updateReady = true;
    },
  });
}
