/**
 * "Check for updates" on Home. It must never hang, throw, or disturb the app when the network is
 * offline, slow or unreliable: every outcome is a typed result the screen turns into a message,
 * and the whole check gives up after a time limit (a slow check may still finish later, in the
 * background, and then shows the usual "new version is ready" banner).
 */

export type CheckResult =
  /** Nothing newer on the server. */
  | 'current'
  /** A new version is installed and waiting: Home shows Update now. */
  | 'ready'
  /** A new version was found and is still downloading. */
  | 'downloading'
  /** No network. */
  | 'offline'
  /** The server could not be reached in time, or the request failed part way. */
  | 'failed'
  /** This browser window has no service worker (a private window, or one still starting up). */
  | 'unavailable';

/** The parts of a ServiceWorkerRegistration the check uses (a fake in tests). */
export interface Registration {
  update(): Promise<unknown>;
  installing: WorkerLike | null;
  waiting: WorkerLike | null;
}
export interface WorkerLike {
  state: string;
  addEventListener(type: 'statechange', listener: () => void): void;
  removeEventListener(type: 'statechange', listener: () => void): void;
}

/** Give up waiting after this long (the request itself goes on in the background). */
export const CHECK_TIMEOUT_MS = 15_000;

export async function manualCheck(reg: Registration | null, online: boolean, timeoutMs = CHECK_TIMEOUT_MS): Promise<CheckResult> {
  if (!online) return 'offline';
  if (!reg) return 'unavailable';
  if (reg.waiting) return 'ready';
  const started = Date.now();
  const left = () => Math.max(0, timeoutMs - (Date.now() - started));
  const asked = await within(
    reg.update().then(
      () => 'ok' as const,
      () => 'error' as const,
    ),
    left(),
  );
  if (asked === 'error') return navigatorOnline() ? 'failed' : 'offline';
  if (asked === 'timeout') return 'failed';
  if (reg.waiting) return 'ready';
  const installing = reg.installing;
  if (!installing) return 'current';
  const done = await installed(installing, left());
  if (done === 'redundant') return 'failed';
  if (done === 'timeout') return 'downloading';
  // Installed. Only a worker left waiting is a new version: the very first one (Kinemat getting
  // ready offline) activates at once and is not an update.
  return reg.waiting ? 'ready' : 'current';
}

/** Wait (at most `ms`) for the new worker to finish installing, or fail to; always stops listening. */
function installed(w: WorkerLike, ms: number): Promise<'installed' | 'redundant' | 'timeout'> {
  return new Promise((resolve) => {
    const settle = () => {
      if (w.state === 'installed' || w.state === 'activating' || w.state === 'activated') finish('installed');
      else if (w.state === 'redundant') finish('redundant');
    };
    const finish = (r: 'installed' | 'redundant' | 'timeout') => {
      clearTimeout(timer);
      w.removeEventListener('statechange', settle);
      resolve(r);
    };
    const timer = setTimeout(() => finish('timeout'), ms);
    w.addEventListener('statechange', settle);
    settle();
  });
}

async function within<T>(p: Promise<T>, ms: number): Promise<T | 'timeout'> {
  let timer: ReturnType<typeof setTimeout> | undefined;
  const timeout = new Promise<'timeout'>((resolve) => (timer = setTimeout(() => resolve('timeout'), ms)));
  try {
    return await Promise.race([p, timeout]);
  } finally {
    clearTimeout(timer);
  }
}

/** navigator.onLine where there is one (the failure may be because the network just went). */
function navigatorOnline(): boolean {
  return typeof navigator === 'undefined' || navigator.onLine !== false;
}
