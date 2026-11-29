/** Service-worker status for the "Ready offline" badge (FR-SET-04, NFR-OFF-03) and updates (FR-SET-05).
 *  With registerType 'prompt', a new version waits rather than taking over a running page. Kinemat
 *  looks for new versions itself and installs one only at a launch (see `updatePolicy.ts`);
 *  otherwise Home offers "Update now". */
import { registerSW } from 'virtual:pwa-register';
import { parseRoute } from '../ui/route';
import { countPrecacheEntries, isPrecache, percentDone } from './firstLoad';
import { manualCheck, type CheckResult } from './manualCheck';
import { CHECK_INTERVAL_MS, isRelaunch, shouldApplyNow, shouldCheck } from './updatePolicy';

export const pwa = $state<{ offlineReady: boolean; progress: number | null; updateReady: boolean; checking: boolean; checked: CheckResult | null }>({
  offlineReady: false,
  /** First visit: percent of the offline copy downloaded so far (null when not known or done). */
  progress: null,
  updateReady: false,
  /** Home's manual check: kept here so leaving Home and coming back keeps its progress and result. */
  checking: false,
  checked: null,
});

let updateSW: ((reload?: boolean) => Promise<void>) | null = null;
let registration: ServiceWorkerRegistration | null = null;
let lastCheck: number | null = null;
// Wall-clock times (Date.now), because performance.now() stops while a phone or iPad sleeps.
let launchedAt = Date.now();
let hiddenAt: number | null = null;
let interacted = false;
/** This tab asked for the update (Update now, or at a launch), so it reloads at once. */
let installing = false;
/** A new version took over while this tab was busy: reload when it is next on Home. */
let reloadOnHome = false;
const channel = typeof BroadcastChannel === 'function' ? new BroadcastChannel('kinemat-tabs') : null;

/** The version running: release number, build date and commit (set at build time in vite.config.ts). */
export const APP_VERSION = __APP_VERSION__;
/** A testing build: its icons say BETA and About explains (Simon, 2026-11-29). */
export const APP_BETA = __APP_BETA__;

/** Home's "Check for updates": ask now, whatever the automatic schedule. Never throws; one at a time. */
export async function checkNow(): Promise<void> {
  if (pwa.checking) return;
  pwa.checking = true;
  pwa.checked = null;
  lastCheck = Date.now();
  try {
    // Just after loading, registration may still be on its way: ask the browser for it.
    registration ??= (await navigator.serviceWorker?.getRegistration().catch(() => undefined)) ?? null;
    const result = await manualCheck(registration, navigator.onLine).catch((): CheckResult => 'failed');
    if (result === 'ready') pwa.updateReady = true;
    pwa.checked = result;
  } finally {
    pwa.checking = false;
  }
}

/** Install the waiting version now (the page reloads). Home's "Update now" button. */
export function applyUpdate(): void {
  installing = true;
  void updateSW?.(true);
}

export function startServiceWorker(): void {
  if (!('serviceWorker' in navigator)) return;
  if (navigator.serviceWorker.controller) pwa.offlineReady = true;

  // Answer other Kinemat tabs asking whether one is open.
  channel?.addEventListener('message', (e) => {
    if (e.data === 'anyone?') channel.postMessage('here');
  });
  addEventListener('pointerdown', () => (interacted = true), { capture: true });
  addEventListener('keydown', () => (interacted = true), { capture: true });
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'hidden') {
      hiddenAt = Date.now();
      return;
    }
    // Back on screen. A long time away counts as a new launch; a short one (the file picker, a
    // quick look at another app) does not, and does not forget that the student was busy.
    if (hiddenAt !== null && isRelaunch(Date.now() - hiddenAt)) {
      launchedAt = Date.now();
      interacted = false;
    }
    hiddenAt = null;
    check();
    void maybeApply();
  });
  addEventListener('hashchange', () => {
    if (parseRoute(location.hash).name !== 'home') return;
    if (reloadOnHome) location.reload();
    else check(); // arriving on Home: a good moment to look for a new version
  });
  addEventListener('online', check);
  setInterval(check, CHECK_INTERVAL_MS);

  updateSW = registerSW({
    immediate: true,
    onOfflineReady() {
      pwa.offlineReady = true;
      pwa.progress = null;
    },
    onNeedRefresh() {
      pwa.updateReady = true;
      if (!pwa.checking) pwa.checked = null; // an older "up to date" or "downloading" no longer holds
      void maybeApply();
    },
    // A new version has taken over. The tab that asked for it reloads now; any other Kinemat tab
    // reloads only when it is on Home (all work is saved by then), never in the middle of a project.
    onNeedReload() {
      if (installing || parseRoute(location.hash).name === 'home') location.reload();
      else reloadOnHome = true;
    },
    onRegisteredSW(_url, reg) {
      registration = reg ?? null;
      lastCheck = Date.now(); // registering checked already
      // An offline copy already in place but not controlling this page (after a hard reload): ready.
      if (reg?.active && !reg.installing && !reg.waiting) pwa.offlineReady = true;
      if (reg && !pwa.offlineReady) void watchFirstDownload(reg);
    },
  });
}

/**
 * First visit (NFR-OFF-03): follow the offline copy as the installing worker fills its precache,
 * for the percentage on Home's chip. Reads the worker script for the file count (from the HTTP cache
 * if there, else one same-origin request: part of the first load, never made once Kinemat is ready
 * offline) and polls Cache Storage twice a second while the worker installs. Anything missing or failing just leaves the chip
 * without a percentage.
 */
async function watchFirstDownload(reg: ServiceWorkerRegistration): Promise<void> {
  const worker = reg.installing;
  if (!worker || typeof caches === 'undefined') return;
  let total = 0;
  try {
    const res = await fetch(worker.scriptURL, { cache: 'force-cache' });
    total = res.ok ? countPrecacheEntries(await res.text()) : 0;
  } catch {
    return;
  }
  if (!total) return;
  // Copying ends when the worker leaves 'installing' (installed, or failed and redundant).
  const over = () => pwa.offlineReady || worker.state !== 'installing';
  const tick = async () => {
    if (over()) {
      pwa.progress = null;
      return;
    }
    try {
      let done = 0;
      for (const name of (await caches.keys()).filter(isPrecache)) done += (await (await caches.open(name)).keys()).length;
      pwa.progress = over() ? null : percentDone(done, total);
    } catch {
      pwa.progress = null;
      return;
    }
    setTimeout(() => void tick(), 500);
  };
  void tick();
}

/** Ask the server for a newer service worker (one small request; NFR-OFF-02 allows it), only on
 *  Home. (The browser also checks by itself whenever a page is first loaded.) */
function check(): void {
  const onHome = parseRoute(location.hash).name === 'home';
  if (!registration || !shouldCheck(Date.now(), lastCheck, navigator.onLine, onHome)) return;
  lastCheck = Date.now();
  registration.update().catch(() => undefined); // offline or a flaky network: try again later
}

async function maybeApply(): Promise<void> {
  if (!pwa.updateReady || !updateSW) return;
  const state = () => {
    const name = parseRoute(location.hash).name;
    return { sinceLaunchMs: Date.now() - launchedAt, interacted, route: name, otherTabs: false };
  };
  if (!shouldApplyNow(state())) return;
  const otherTabs = await anotherTabOpen();
  // Look again: the student may have started something while we asked.
  if (shouldApplyNow({ ...state(), otherTabs })) {
    installing = true;
    await updateSW(true);
  }
}

/** Whether another Kinemat tab answers within a moment (it would still run the old version).
 *  A tab that cannot answer (frozen in the background, or an older build without this listener)
 *  is missed; such a tab keeps running and reloads on Home (or, if older, as before). */
function anotherTabOpen(): Promise<boolean> {
  const ch = channel;
  if (!ch) return Promise.resolve(false);
  return new Promise((resolve) => {
    const listen = (e: MessageEvent) => {
      if (e.data !== 'here') return;
      ch.removeEventListener('message', listen);
      resolve(true);
    };
    ch.addEventListener('message', listen);
    ch.postMessage('anyone?');
    setTimeout(() => {
      ch.removeEventListener('message', listen);
      resolve(false);
    }, 250);
  });
}
