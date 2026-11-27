import { describe, expect, it } from 'vitest';
import { FrameCache, frameBytes, windowFrames } from './frameCache';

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
});
