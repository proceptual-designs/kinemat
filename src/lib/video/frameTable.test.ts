import { describe, expect, it } from 'vitest';
import { buildFrameTable, decodeSpan, hasReordering, nominalFps, outputInPresentationOrder, type SampleInfo } from './frameTable';

const TS = 30_000; // timescale; 1001 units per frame at 29.97 fps
const s = (cts: number, dts: number, isSync = false): SampleInfo => ({ cts, dts, timescale: TS, isSync, offset: 0, size: 1 });

describe('buildFrameTable', () => {
  it('numbers frames by presentation time with B-frames reordered', () => {
    // Decode order: I0 P3 B1 B2 P6 B4 B5 (classic IPBB), cts in frame units of 1001.
    const decode = [s(0, 0, true), s(3003, 1001), s(1001, 2002), s(2002, 3003), s(6006, 4004), s(4004, 5005), s(5005, 6006)];
    const t = buildFrameTable(decode);
    expect(t.ptsUs).toEqual([0, 33367, 66733, 100100, 133467, 166833, 200200]);
    // Frame 3 (P3) was the 2nd sample decoded; frame 1 (B1) the 3rd.
    expect(t.frameToDecode).toEqual([0, 2, 3, 1, 5, 6, 4]);
    expect(t.decode.map((d) => d.frame)).toEqual([0, 3, 1, 2, 6, 4, 5]);
  });

  it('starts times at zero even when the first cts is not zero (composition offset)', () => {
    const t = buildFrameTable([s(2002, 0, true), s(3003, 1001)]);
    expect(t.ptsUs).toEqual([0, 33367]);
  });

  it('keeps variable frame rate timing (FR-MED-05)', () => {
    const t = buildFrameTable([s(0, 0, true), s(1000, 1000), s(4000, 4000), s(4500, 4500)]);
    expect(t.ptsUs).toEqual([0, 33333, 133333, 150000]);
  });

  it('refuses empty videos and ones that do not start on a keyframe', () => {
    expect(() => buildFrameTable([])).toThrow();
    expect(() => buildFrameTable([s(0, 0, false)])).toThrow(/keyframe/);
  });
});

describe('decodeSpan', () => {
  // Two GOPs: keyframes at decode 0 and 4.  Decode: I0 P2 B1 P3 | I4 P6 B5 P7
  const t = buildFrameTable([
    s(0, 0, true), s(2002, 1001), s(1001, 2002), s(3003, 3003),
    s(4004, 4004, true), s(6006, 5005), s(5005, 6006), s(7007, 7007),
  ]);

  it('starts at the keyframe before the window and ends at its last needed sample', () => {
    expect(decodeSpan(t, 1, 1)).toEqual({ start: 0, end: 2 }); // B1 needs I0, P2
    expect(decodeSpan(t, 5, 5)).toEqual({ start: 4, end: 6 });
    expect(decodeSpan(t, 2, 5)).toEqual({ start: 0, end: 6 });
  });

  it('clamps to the video and accepts a reversed window', () => {
    expect(decodeSpan(t, 9, 6)).toEqual({ start: 4, end: 7 });
    expect(decodeSpan(t, -3, 0)).toEqual({ start: 0, end: 0 });
  });
});

describe('nominalFps', () => {
  it('uses the median interval', () => {
    expect(nominalFps([0, 33333, 66667, 100000, 300000])).toBeCloseTo(30, 0);
    expect(nominalFps([0])).toBe(0);
  });
});

describe('frame order check (AT-13)', () => {
  it('knows when a video has B-frames', () => {
    expect(hasReordering({ decode: [{ frame: 0 }, { frame: 1 }, { frame: 2 }] as never })).toBe(false);
    expect(hasReordering({ decode: [{ frame: 0 }, { frame: 2 }, { frame: 1 }] as never })).toBe(true);
  });

  it('accepts output in presentation order with known timestamps only', () => {
    const known = new Set([0, 33_333, 66_667, 100_000]);
    expect(outputInPresentationOrder([0, 33_333, 66_667, 100_000], known)).toBe(true);
    // Decode order handed back as if it were presentation order (the Safari report).
    expect(outputInPresentationOrder([0, 100_000, 33_333, 66_667], known)).toBe(false);
    // Reassigned timestamps that are not in the table.
    expect(outputInPresentationOrder([0, 33_334, 66_667], known)).toBe(false);
    expect(outputInPresentationOrder([0, 0, 33_333], known)).toBe(false);
    expect(outputInPresentationOrder([], known)).toBe(false);
  });
});

