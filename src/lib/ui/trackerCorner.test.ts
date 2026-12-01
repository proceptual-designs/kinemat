import { describe, expect, it } from 'vitest';
import { keepCorner, trackerCorner } from './trackerCorner';

describe('trackerCorner', () => {
  it('is bottom-right when there is room', () => {
    expect(trackerCorner([100, 100], 30, 640, 480, 10)).toEqual([1, 1]);
  });

  it('flips only the side that is short of room', () => {
    expect(trackerCorner([620, 100], 30, 640, 480, 10)).toEqual([-1, 1]); // near the right edge
    expect(trackerCorner([100, 460], 30, 640, 480, 10)).toEqual([1, -1]); // near the bottom
    expect(trackerCorner([620, 460], 30, 640, 480, 10)).toEqual([-1, -1]); // bottom-right corner
  });

  it('counts the margin as part of the room needed', () => {
    expect(trackerCorner([600, 100], 30, 640, 480, 0)).toEqual([1, 1]);
    expect(trackerCorner([600, 100], 30, 640, 480, 15)).toEqual([-1, 1]);
  });

  it('picks the roomier side when neither fits (a box wider than the frame)', () => {
    expect(trackerCorner([20, 20], 100, 120, 120, 0)).toEqual([1, 1]);
    expect(trackerCorner([100, 100], 100, 120, 120, 0)).toEqual([-1, -1]);
  });
});

describe('keepCorner', () => {
  it('keeps the corner in use while it fits, even where a fresh choice would differ', () => {
    // 50 px from the right edge: top-left was chosen when the box was big; at half 37 the
    // bottom-right would fit again, but the handle stays put so the arrow keys keep their sense.
    expect(keepCorner([-1, 1], [590, 100], 37.5, 640, 480, 10)).toEqual([-1, 1]);
    expect(trackerCorner([590, 100], 37.5, 640, 480, 10)).toEqual([1, 1]);
  });

  it('chooses afresh when the corner in use no longer fits, or for a new box', () => {
    expect(keepCorner([1, 1], [590, 100], 47.5, 640, 480, 10)).toEqual([-1, 1]);
    expect(keepCorner(null, [100, 100], 30, 640, 480, 10)).toEqual([1, 1]);
  });
});
