import { describe, expect, it } from 'vitest';
import { FrameCache, cacheBytesFor, frameBytes, missRange, prefetchRange, trimRange, windowFrames } from './frameCache';

class Fake {
  closed = false;
  close() {
    this.closed = true;
  }
}

describe('FrameCache', () => {
  it('stays under its byte cap and closes what it drops', () => {
    const c = new FrameCache<Fake>(300);
    const frames = [new Fake(), new Fake(), new Fake(), new Fake()];
    frames.forEach((f, i) => c.put(i, f, 100));
    expect(c.bytes).toBe(300);
    expect(c.has(0)).toBe(false);
    expect(frames[0]!.closed).toBe(true);
    expect(frames[3]!.closed).toBe(false);
  });

  it('drops the least recently used first', () => {
    const c = new FrameCache<Fake>(200);
    const [a, b, d] = [new Fake(), new Fake(), new Fake()];
    c.put(1, a, 100);
    c.put(2, b, 100);
    c.get(1);
    c.put(3, d, 100);
    expect(c.has(1)).toBe(true);
    expect(c.has(2)).toBe(false);
    expect(b.closed).toBe(true);
  });

  it('with a focus, keeps the frames ahead and drops the ones furthest behind first', () => {
    const c = new FrameCache<Fake>(700);
    c.focus(10, 1);
    // Frames 6..12 arrive; playback reaches 10, then the next window (13, 14) arrives.
    for (const i of [6, 7, 8, 9, 10, 11, 12]) c.put(i, new Fake(), 100);
    for (const i of [6, 7, 8, 9, 10]) c.get(i); // shown: least recently used would drop 11 and 12 first
    c.put(13, new Fake(), 100);
    c.put(14, new Fake(), 100);
    expect([6, 7, 8, 9, 10, 11, 12, 13, 14].filter((i) => c.has(i))).toEqual([8, 9, 10, 11, 12, 13, 14]);
    // Even far ahead beats close behind: a whole prefetched window stays.
    c.put(30, new Fake(), 100);
    expect(c.has(8)).toBe(false);
    expect(c.has(30)).toBe(true);
    // Going backwards, frames ahead (higher) are dropped before those behind the way of travel.
    c.focus(11, -1);
    c.put(7, new Fake(), 100);
    expect(c.has(30)).toBe(false);
    expect(c.has(7)).toBe(true);
  });

  it('never drops the frame just stored, even far from the focus (someone is waiting for it)', () => {
    const c = new FrameCache<Fake>(300);
    c.focus(50, 1);
    for (const i of [50, 51, 52]) c.put(i, new Fake(), 100);
    const far = new Fake();
    c.put(400, far, 100); // a graph thumbnail far away
    expect(far.closed).toBe(false);
    expect(c.has(400)).toBe(true);
    expect(c.bytes).toBe(300);
  });

  it('never closes the pinned frame (the one on screen)', () => {
    const c = new FrameCache<Fake>(100);
    const shown = new Fake();
    c.put(5, shown, 100);
    c.pin(5);
    c.put(6, new Fake(), 100);
    expect(shown.closed).toBe(false);
    expect(c.has(5)).toBe(true);
  });

  it('closes a replaced frame and clears everything', () => {
    const c = new FrameCache<Fake>(1000);
    const first = new Fake();
    c.put(1, first, 10);
    c.put(1, new Fake(), 10);
    expect(first.closed).toBe(true);
    expect(c.bytes).toBe(10);
    c.clear();
    expect(c.size).toBe(0);
    expect(c.bytes).toBe(0);
  });
});

describe('sizing', () => {
  it('estimates RGBA bytes and a window that fits half the cap', () => {
    expect(frameBytes(1920, 1080)).toBe(8_294_400);
    expect(windowFrames(192e6, 1920, 1080)).toBe(11);
    expect(windowFrames(192e6, 640, 360)).toBe(60);
    expect(windowFrames(1e6, 3840, 2160)).toBe(2);
  });

  it('caps the cache by the memory the browser reports (NFR-PERF-03)', () => {
    const MB = 1024 * 1024;
    expect(cacheBytesFor(undefined)).toBe(192 * MB); // Firefox, Safari
    expect(cacheBytesFor(Number.NaN)).toBe(192 * MB);
    expect(cacheBytesFor(0)).toBe(192 * MB);
    expect(cacheBytesFor(0.5)).toBe(96 * MB);
    expect(cacheBytesFor(1)).toBe(96 * MB); // the ZTE P501, an Android Go phone
    expect(cacheBytesFor(2)).toBe(128 * MB);
    expect(cacheBytesFor(4)).toBe(192 * MB);
    expect(cacheBytesFor(8)).toBe(192 * MB);
    // A 1 GB phone still decodes 1080p in windows of several frames, not one at a time.
    expect(windowFrames(cacheBytesFor(1), 1920, 1080)).toBe(6);
    expect(windowFrames(cacheBytesFor(1), 960, 540)).toBe(24);
  });
});

describe('direction-aware decoding (NFR-PERF-01)', () => {
  it('decodes mostly ahead going forwards and mostly behind going backwards', () => {
    expect(missRange(50, 1, 12, 99)).toEqual([47, 58]);
    expect(missRange(50, -1, 12, 99)).toEqual([42, 53]);
    expect(missRange(2, -1, 12, 99)).toEqual([0, 11]); // slides inside, keeps 12 frames
    expect(missRange(97, 1, 12, 99)).toEqual([88, 99]);
    expect(missRange(3, 1, 12, 5)).toEqual([0, 5]); // a short video: all of it
  });

  it('does not decode again the frames at the near end of a miss that are already here', () => {
    const ready = (f: number) => f >= 30 && f <= 35;
    expect(trimRange(28, 60, 40, 1, (f) => f <= 38)).toEqual([39, 60]);
    expect(trimRange(28, 60, 40, 1, ready)).toEqual([28, 60]); // 28 is missing: keep from there
    expect(trimRange(20, 50, 30, -1, (f) => f >= 33)).toEqual([20, 32]);
    expect(trimRange(28, 60, 28, 1, () => true)).toEqual([28, 60]); // never past the frame asked for
  });

  it('prefetches the next frames in the direction of travel, once', () => {
    const cached = new Set([40, 41, 42, 43, 44, 45, 46, 47, 48, 49, 50]);
    const ready = (f: number) => cached.has(f);
    expect(prefetchRange(50, 1, 12, 99, ready)).toEqual([51, 62]);
    expect(prefetchRange(50, -1, 12, 99, ready)).toBeNull(); // 44 is ready: nothing to do yet
    expect(prefetchRange(44, -1, 12, 99, ready)).toEqual([28, 39]);
    expect(prefetchRange(0, -1, 12, 99, () => false)).toBeNull(); // at the start, nothing behind
    expect(prefetchRange(99, 1, 12, 99, () => false)).toBeNull(); // at the end, nothing ahead
  });
});

