import { describe, expect, it } from 'vitest';
import { changeClip, clipFrames, frameTime, normaliseClip, recordedFps, stepOfFrame, stepTimes, timeScale, zeroFrame } from './clip';
import type { Clip } from './schema';

/** 30 fps timestamps, as a phone plays back a 240 fps slow-motion recording. */
const pts30 = Array.from({ length: 120 }, (_, i) => Math.round((i * 1e6) / 30));
const clip = (c: Partial<Clip>): Clip => ({ start: 0, end: 119, step: 1, fps: null, t0Step: 0, ...c });

describe('normaliseClip', () => {
  it('keeps start before end, in range, at least 3 frames long', () => {
    expect(normaliseClip(clip({ start: 50, end: 10 }), 120)).toMatchObject({ start: 50, end: 52 });
    expect(normaliseClip(clip({ start: -5, end: 500 }), 120)).toMatchObject({ start: 0, end: 119 });
    expect(normaliseClip(clip({ start: 119, end: 119 }), 120)).toMatchObject({ start: 117, end: 119 });
  });
  it('keeps the step size and t = 0 step sensible', () => {
    expect(normaliseClip(clip({ start: 10, end: 20, step: 0 }), 120).step).toBe(1);
    // Capped at half the span so at least 3 steps remain (10, 15, 20).
    expect(normaliseClip(clip({ start: 10, end: 20, step: 50 }), 120).step).toBe(5);
    expect(normaliseClip(clip({ start: 10, end: 20, step: 5, t0Step: 9 }), 120).t0Step).toBe(2);
  });
  it('drops a meaningless frame-rate override', () => {
    expect(normaliseClip(clip({ fps: 0 }), 120).fps).toBeNull();
    expect(normaliseClip(clip({ fps: 240 }), 120).fps).toBe(240);
  });
  it('copes with very short videos', () => {
    expect(normaliseClip(clip({ start: 0, end: 5 }), 2)).toMatchObject({ start: 0, end: 1 });
  });
});

describe('clip frames and times', () => {
  it('lists every step-th frame from start to end', () => {
    expect(clipFrames(clip({ start: 10, end: 20, step: 3 }))).toEqual([10, 13, 16, 19]);
  });

  it('measures time from the clip start by default', () => {
    expect(stepTimes(pts30, clip({ start: 30, end: 33 }))).toEqual([0, 1 / 30, 2 / 30, 3 / 30].map((v) => expect.closeTo(v, 5)));
  });

  it('can put t = 0 at any step (FR-CLP-05)', () => {
    const c = clip({ start: 30, end: 40, step: 2, t0Step: 2 });
    expect(frameTime(pts30, c, 34)).toBeCloseTo(0, 9);
    expect(frameTime(pts30, c, 30)).toBeCloseTo(-4 / 30, 5);
  });

  it('scales time for a slow-motion override, leaving stored times alone (FR-CLP-04, DM-02)', () => {
    // Timestamps are whole microseconds, so fps is exact only to about 1e-7 relative.
    expect(recordedFps(pts30)).toBeCloseTo(30, 4);
    expect(timeScale(pts30, 240)).toBeCloseTo(0.125, 6);
    const c = clip({ start: 0, end: 119, fps: 240 });
    // 120 recorded frames at 240 real fps last 119/240 s.
    expect(frameTime(pts30, c, 119)).toBeCloseTo(119 / 240, 4);
    expect(pts30[119]).toBe(3_966_667);
    expect(timeScale(pts30, null)).toBe(1);
  });

  it('keeps variable frame rate timing', () => {
    const vfr = [0, 33_000, 70_000, 100_000];
    expect(stepTimes(vfr, clip({ start: 0, end: 3 }))).toEqual([0, 0.033, 0.07, 0.1]);
  });

  it('finds the step a frame belongs to', () => {
    const c = clip({ start: 10, end: 20, step: 3 });
    expect(stepOfFrame(c, 10)).toBe(0);
    expect(stepOfFrame(c, 15)).toBe(1);
    expect(stepOfFrame(c, 9)).toBeNull();
    expect(stepOfFrame(c, 21)).toBeNull();
  });
});

describe('changeClip keeps t = 0 on the same frame', () => {
  const base = clip({ start: 30, end: 90, step: 1, t0Step: 10 }); // t = 0 at frame 40
  it('when the step size changes', () => {
    const c = changeClip(base, { step: 2 }, 120);
    expect(zeroFrame(c)).toBe(40);
    expect(frameTime(pts30, c, 40)).toBeCloseTo(0, 9);
  });
  it('when the start moves', () => {
    expect(zeroFrame(changeClip(base, { start: 35 }, 120))).toBe(40);
  });
  it('to the nearest step when the frame is no longer a step', () => {
    expect(zeroFrame(changeClip(base, { step: 3 }, 120))).toBe(39); // steps 30, 33, 36, 39, 42
  });
  it('to the first step when the frame leaves the clip', () => {
    expect(zeroFrame(changeClip(base, { start: 50 }, 120))).toBe(50);
  });
  it('but follows an explicit t = 0 change', () => {
    expect(zeroFrame(changeClip(base, { t0Step: 0 }, 120))).toBe(30);
  });
});
