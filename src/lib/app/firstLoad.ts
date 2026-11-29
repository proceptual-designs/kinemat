/**
 * Progress of the first download for offline use (NFR-OFF-03). On a first visit the service worker
 * copies the app and the sample clips into its precache; Home's "Getting ready" chip shows how far
 * it has got. The total comes from the precache list in the service worker script; the count so far
 * from the precache in Cache Storage. Counted in files, so a sample clip moves it in a bigger step.
 */

/**
 * Number of files in the precache list of a Workbox service worker script: the entries of the
 * array passed to precacheAndRoute, and nothing else in the script (0 if no list is found).
 */
export function countPrecacheEntries(script: string): number {
  const start = script.indexOf('precacheAndRoute(');
  if (start < 0) return 0;
  const open = script.indexOf('[', start);
  const close = script.indexOf(']', open);
  if (open < 0 || close < 0) return 0;
  return (script.slice(open, close).match(/\{\s*"?url"?\s*:\s*["']/g) ?? []).length;
}

/** Percent done, held at 99 until the worker says it is ready (it has more to do after copying). */
export function percentDone(done: number, total: number): number | null {
  if (!(total > 0)) return null;
  return Math.max(0, Math.min(99, Math.floor((100 * done) / total)));
}

/** Workbox names its precache "workbox-precache-v2-<scope>". */
export const isPrecache = (cacheName: string): boolean => cacheName.startsWith('workbox-precache');
