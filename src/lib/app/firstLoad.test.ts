import { existsSync, readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { countPrecacheEntries, isPrecache, percentDone } from './firstLoad';

describe('first download progress (NFR-OFF-03)', () => {
  it('counts the precache list in a minified or formatted service worker', () => {
    const min = 'e.precacheAndRoute([{url:"index.html",revision:"a"},{url:"assets/x.js",revision:null},{url:"sample-clips/a.mp4",revision:"b"}],{})';
    expect(countPrecacheEntries(min)).toBe(3);
    expect(countPrecacheEntries('precacheAndRoute([\n  { "url": "a.js", "revision": "1" },\n  { url: \'b.css\' }\n])')).toBe(2);
    expect(countPrecacheEntries('self.addEventListener("fetch", f)')).toBe(0);
    // Only the list counts, not other object literals in the script.
    expect(countPrecacheEntries('x({url:"elsewhere"});e.precacheAndRoute([{url:"a.js",revision:"1"}],{})')).toBe(1);
  });
  it.skipIf(!existsSync('dist/sw.js'))('finds every file in the real built service worker (after npm run build)', () => {
    const n = countPrecacheEntries(readFileSync('dist/sw.js', 'utf8'));
    expect(n).toBeGreaterThan(10); // the app shell plus the sample clips
    expect(n).toBe((readFileSync('dist/sw.js', 'utf8').match(/revision:/g) ?? []).length);
  });
  it('gives a percentage held below 100 until ready, or nothing without a total', () => {
    expect(percentDone(0, 31)).toBe(0);
    expect(percentDone(15, 31)).toBe(48);
    expect(percentDone(31, 31)).toBe(99);
    expect(percentDone(40, 31)).toBe(99);
    expect(percentDone(3, 0)).toBeNull();
  });
  it('recognises the Workbox precache by name', () => {
    expect(isPrecache('workbox-precache-v2-https://kinemat.pages.dev/')).toBe(true);
    expect(isPrecache('kinemat-other')).toBe(false);
  });
});
