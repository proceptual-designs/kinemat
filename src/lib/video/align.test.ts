import { describe, expect, it } from 'vitest';
import { alignToTimes, nearestIndex } from './align';
import type { FrameSource } from './types';

function fake(ptsUs: number[]): FrameSource & { asked: number[] } {
  const asked: number[] = [];
  return {
    asked,
    width: 4,
    height: 2,
    rotation: 0,
    ptsUs,
    approximateTiming: true,
    codecLabel: 'H.264',
    getFrame: async (i) => {
      asked.push(i);
      return {} as ImageBitmap;
    },
    hasFrame: (i) => i % 2 === 0,
    close: () => undefined,
  };
}

describe('nearestIndex', () => {
  it('finds the closest time', () => {
    const t = [0, 33_333, 66_667, 100_000];
    expect(nearestIndex(t, 0)).toBe(0);
    expect(nearestIndex(t, 40_000)).toBe(1);
    expect(nearestIndex(t, 60_000)).toBe(2);
    expect(nearestIndex(t, 1e9)).toBe(3);
    expect(nearestIndex([], 5)).toBe(0);
  });
});

describe('alignToTimes', () => {
  it('keeps the stored frame count and times, and draws the nearest source frame', async () => {
    // Stored: 6 exact frames at 30 fps. Fallback guessed 5 frames 40 ms apart.
    const stored = [0, 33_333, 66_667, 100_000, 133_333, 166_667];
    const src = fake([0, 40_000, 80_000, 120_000, 160_000]);
    const aligned = alignToTimes(src, stored);
    expect(aligned.ptsUs).toBe(stored);
    expect(aligned.approximateTiming).toBe(true);
    for (let i = 0; i < stored.length; i++) await aligned.getFrame(i);
    expect(src.asked).toEqual([0, 1, 2, 2, 3, 4]);
  });

  it('asks the source whether the nearest source frame is ready (playback pacing)', () => {
    const stored = [0, 33_333, 66_667, 100_000, 133_333, 166_667];
    const aligned = alignToTimes(fake([0, 40_000, 80_000, 120_000, 160_000]), stored);
    // Source frames 0, 2 and 4 are ready; stored frames map to 0, 1, 2, 2, 3, 4.
    expect(stored.map((_, i) => aligned.hasFrame(i))).toEqual([true, false, true, true, false, true]);
  });

  it('leaves a source alone when there are no stored times', () => {
    const src = fake([0, 1]);
    expect(alignToTimes(src, [])).toBe(src);
  });
});
