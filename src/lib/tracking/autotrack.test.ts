import { describe, expect, it } from 'vitest';
import { polyfit } from '../analysis/fit';
import type { Point } from '../project/schema';
import { createTracker, estimateRadius, predict, searchRadius } from './autotrack';
import { autotrack, MAX_MISSES, type RunOptions } from './run';
import { scene, type Ball } from './testing/scene';

const RED: Ball['rgb'] = [220, 60, 40];

/** Run the tracker over a moving ball; `pos(f)` is its true centre on frame f (null: hidden). */
async function follow(pos: (f: number) => Point | null, n: number, r = 15, extra: Partial<RunOptions> = {}, more: (f: number) => Ball[] = () => []) {
  const frame = async (f: number) => {
    const p = pos(f);
    return scene([...(p ? [{ x: p[0], y: p[1], r, rgb: RED }] : []), ...more(f)], { seed: f + 1 });
  };
  const marks = new Map<number, { x: number; y: number; uncertain: boolean }>();
  const res = await autotrack({
    from: 0,
    at: pos(0)!,
    steps: Array.from({ length: n - 1 }, (_, i) => i + 1),
    stepSize: 1,
    frame,
    existing: () => 'none',
    onmark: (f, m) => marks.set(f, { x: m.x, y: m.y, uncertain: m.uncertain }),
    stopped: () => false,
    ...extra,
  });
  const errs = [...marks].map(([f, m]) => Math.hypot(m.x - pos(f)![0], m.y - pos(f)![1]));
  const rms = Math.sqrt(errs.reduce((s, e) => s + e * e, 0) / Math.max(1, errs.length));
  return { res, marks, rms, max: Math.max(0, ...errs) };
}

describe('estimateRadius', () => {
  it.each([5, 10, 15, 30, 60])('finds the size of a ball of radius %i', (r) => {
    const f = scene([{ x: 300.3, y: 180.7, r, rgb: RED }]);
    expect(Math.abs(estimateRadius(f, [300.3, 180.7]) - r)).toBeLessThan(Math.max(1.5, 0.1 * r));
  });
  it('is not thrown far by a mark a little off centre', () => {
    const f = scene([{ x: 300, y: 180, r: 20, rgb: RED }]);
    expect(Math.abs(estimateRadius(f, [304, 177]) - 20)).toBeLessThan(5);
  });
  it('falls back to 8 px on a featureless frame', () => {
    expect(estimateRadius(scene([], { background: () => [128, 128, 128], noise: 0 }), [100, 100])).toBe(8);
  });
});

describe('predict', () => {
  it('is exact for constant acceleration', () => {
    const at = (t: number) => [t, 3 + 2 * t + 0.5 * t * t, 7 - t - 0.25 * t * t] as const;
    const p = predict([at(0), at(1), at(2), at(3)], 4)!;
    expect(p.x).toBeCloseTo(at(4)[1], 9);
    expect(p.y).toBeCloseTo(at(4)[2], 9);
    expect(p.speed).toBeCloseTo(Math.hypot(2 + 4, -1 - 2), 9);
  });
  it('uses a line through two marks and holds one', () => {
    expect(predict([[0, 0, 0], [1, 2, 4]], 3)).toEqual({ x: 6, y: 12, speed: Math.hypot(2, 4) });
    expect(predict([[5, 1, 2]], 6)).toEqual({ x: 1, y: 2, speed: 0 });
    expect(predict([], 1)).toBeNull();
  });
  it('ignores marks more than 10 steps back and uses only the last four', () => {
    expect(predict([[0, 0, 0]], 11)).toBeNull();
    const p = predict([[0, 99, 99], [10, 10, 0], [11, 11, 0], [12, 12, 0], [13, 13, 0]], 14)!;
    expect(p.x).toBeCloseTo(14, 9);
  });
  it('searches further when the object is fast or was missed', () => {
    expect(searchRadius(10, 0, 0)).toBe(21);
    expect(searchRadius(10, 20, 0)).toBeGreaterThan(searchRadius(10, 0, 0));
    expect(searchRadius(10, 0, 2)).toBe(42);
    expect(searchRadius(100, 500, 5)).toBe(300);
  });
});

// These decode-free runs take 1 to 8 s each; on a busy machine (the build or the e2e suite running
// alongside) they passed the default 5 s limit and failed for no fault of the tracker.
describe('autotrack on synthetic video', { timeout: 30_000 }, () => {
  it('follows a projectile to well under a pixel and recovers its acceleration', async () => {
    // a = 0.4 px per frame squared downward.
    const pos = (f: number): Point => [80.4 + 9 * f, 330.2 - 10 * f + 0.2 * f * f];
    const { res, marks, rms } = await follow(pos, 50);
    expect(res.end).toBe('end');
    expect(marks.size).toBe(49);
    expect(rms).toBeLessThan(0.25);
    const fs = [...marks.keys()];
    const fit = polyfit(fs, fs.map((f) => marks.get(f)!.y), 2);
    expect(fit.coefficients[2]).toBeCloseTo(0.2, 2);
  });

  it.each([4, 8, 30, 60])('stays sub-pixel for radius %i', async (r) => {
    const pos = (f: number): Point => [150.5 + 3.3 * f, 180 + 40 * Math.sin(f / 6)];
    const { res, rms } = await follow(pos, 40, r);
    expect(res.end).toBe('end');
    expect(rms).toBeLessThan(r >= 30 ? 0.5 : 0.3);
  });

  it('finds an object that rests and then leaps away', async () => {
    // Still for 10 frames, then 40 px per frame: beyond the prediction, within 3 radii.
    const pos = (f: number): Point => [100 + Math.max(0, f - 10) * 40, 200];
    const { res, marks, max } = await follow(pos, 22);
    expect(res.end).toBe('end');
    expect(marks.size).toBe(21);
    expect(max).toBeLessThan(0.5);
  });

  it('finds a sudden jump by a wider search, and marks it for checking', async () => {
    const pos = (f: number): Point => (f < 5 ? [150, 200] : [150 + 90, 200 + 30]);
    const { marks, max } = await follow(pos, 10);
    expect(marks.size).toBe(9);
    expect(max).toBeLessThan(0.5);
    expect(marks.get(5)!.uncertain).toBe(true);
    expect(marks.get(6)!.uncertain).toBe(false);
  });

  it('leaves gaps rather than guesses when the object is hidden, and gives up after a while', async () => {
    const pos = (f: number): Point | null => (f >= 8 ? null : [100 + 5 * f, 200]);
    const { res, marks } = await follow(pos, 30);
    expect(res.end).toBe('lost');
    expect(res.frame).toBe(8);
    expect([...marks.keys()].every((f) => f < 8)).toBe(true);
    expect(MAX_MISSES).toBe(5);
  });

  it('bridges a short occlusion with a gap', async () => {
    const pos = (f: number): Point | null => (f >= 8 && f < 10 ? null : [100 + 5 * f, 200]);
    const { res, marks, max } = await follow(pos, 20, 15, {}, () => []);
    expect(res.end).toBe('end');
    expect(marks.has(8) || marks.has(9)).toBe(false);
    expect(marks.has(10)).toBe(true);
    expect(max).toBeLessThan(0.5);
  });

  it('stops when the object leaves the view', async () => {
    const pos = (f: number): Point => [500 + 20 * f, 200];
    const { res } = await follow(pos, 40);
    expect(res.end).toBe('left'); // not 'lost': it went out at the edge
    expect(res.frame).toBeLessThan(10);
  });

  it('keeps to the right ball when another of a different colour passes close by', async () => {
    const pos = (f: number): Point => [100 + 8 * f, 200];
    const other = (f: number): Ball[] => [{ x: 400 - 8 * f, y: 238, r: 15, rgb: [40, 90, 220] }];
    const { res, rms } = await follow(pos, 35, 15, {}, other);
    expect(res.end).toBe('end');
    expect(rms).toBeLessThan(0.4);
  });

  it('follows the ball across a change of background, finding it again by colour', async () => {
    // A dark band from x = 300 to 360: the template's surroundings change completely.
    const bg = (x: number, y: number): [number, number, number] => (x > 300 && x < 360 ? [30, 30, 35] : [200 + 10 * Math.sin(y / 7), 205, 190]);
    const pos = (f: number): Point => [200 + 9 * f, 180];
    const frame = async (f: number) => scene([{ x: pos(f)[0], y: pos(f)[1], r: 10, rgb: RED }], { background: bg, seed: f });
    const found: number[] = [];
    let worst = 0;
    const res = await autotrack({
      from: 0,
      at: pos(0),
      steps: Array.from({ length: 29 }, (_, i) => i + 1),
      stepSize: 1,
      frame,
      existing: () => 'none',
      onmark: (f, m) => {
        found.push(f);
        worst = Math.max(worst, Math.hypot(m.x - pos(f)[0], m.y - pos(f)[1]));
      },
      stopped: () => false,
    });
    expect(res.end).toBe('end');
    expect(found.length).toBeGreaterThanOrEqual(26);
    expect(worst).toBeLessThan(2);
  });

  it('keeps the offset of a mark placed off the centre', async () => {
    const pos = (f: number): Point => [100 + 6 * f, 150 + 2 * f];
    const off: Point = [4.3, -2.6];
    const marks = new Map<number, Point>();
    await autotrack({
      from: 0,
      at: [pos(0)[0] + off[0], pos(0)[1] + off[1]],
      steps: [1, 2, 3, 4, 5, 6],
      stepSize: 1,
      radius: 15,
      frame: async (f) => scene([{ x: pos(f)[0], y: pos(f)[1], r: 15, rgb: RED }], { seed: f }),
      existing: () => 'none',
      onmark: (f, m) => marks.set(f, [m.x, m.y]),
      stopped: () => false,
    });
    for (const [f, m] of marks) expect(Math.hypot(m[0] - pos(f)[0] - off[0], m[1] - pos(f)[1] - off[1])).toBeLessThan(0.3);
  });

  it('uses the step size as its time base', async () => {
    const pos = (f: number): Point => [100 + 3 * f, 300 - 6 * f + 0.05 * f * f];
    const steps = Array.from({ length: 15 }, (_, i) => 4 * (i + 1));
    const marks = new Map<number, Point>();
    const res = await autotrack({
      from: 0,
      at: pos(0),
      steps,
      stepSize: 4,
      frame: async (f) => scene([{ x: pos(f)[0], y: pos(f)[1], r: 12, rgb: RED }], { seed: f }),
      existing: () => 'none',
      onmark: (f, m) => marks.set(f, [m.x, m.y]),
      stopped: () => false,
    });
    expect(res.end).toBe('end');
    expect([...marks.keys()]).toEqual(steps);
  });

  it("stops at the student's own mark, replaces a run's marks, and stops when asked", async () => {
    const pos = (f: number): Point => [100 + 5 * f, 200];
    const base = { at: pos(0), from: 0, stepSize: 1, frame: async (f: number) => scene([{ x: pos(f)[0], y: pos(f)[1], r: 15, rgb: RED }], { seed: f }), stopped: () => false };
    const steps = Array.from({ length: 19 }, (_, i) => i + 1);
    const got: number[] = [];
    const a = await autotrack({ ...base, steps, existing: (f) => (f === 12 ? 'hand' : f < 6 ? 'auto' : 'none'), onmark: (f) => got.push(f) });
    expect(a.end).toBe('mark');
    expect(a.frame).toBe(12);
    expect(got).toEqual(steps.slice(0, 11));
    let n = 0;
    const b = await autotrack({ ...base, steps, existing: () => 'none', onmark: () => n++, stopped: () => n >= 3 });
    expect(b.end).toBe('stopped');
    expect(b.marked).toBe(3);
  });

  it('tracks backward in time from a mark in the middle, as well as forward', async () => {
    // A thrown ball marked at frame 25: backward to frame 0 and forward to 49.
    const pos = (f: number): Point => [80.4 + 9 * f, 330.2 - 10 * f + 0.2 * f * f];
    const frame = async (f: number) => scene([{ x: pos(f)[0], y: pos(f)[1], r: 15, rgb: RED }], { seed: f + 1 });
    const marks = new Map<number, Point>();
    const base = { from: 25, at: pos(25), stepSize: 1, frame, existing: () => 'none' as const, stopped: () => false, onmark: (f: number, m: { x: number; y: number }) => marks.set(f, [m.x, m.y]) };
    const fwd = await autotrack({ ...base, steps: Array.from({ length: 24 }, (_, i) => 26 + i) });
    const bwd = await autotrack({ ...base, steps: Array.from({ length: 25 }, (_, i) => 24 - i), backward: true });
    expect([fwd.end, bwd.end]).toEqual(['end', 'end']);
    expect(marks.size).toBe(49);
    const errs = [...marks].map(([f, m]) => Math.hypot(m[0] - pos(f)[0], m[1] - pos(f)[1]));
    expect(Math.max(...errs)).toBeLessThan(0.5);
  });

  it('going backward, predicts from the marks after the start, not before', async () => {
    // Fast motion (45 px per frame, beyond 3 radii): without the later marks the first backward step
    // needs the wider search (and is flagged); with them it is found where expected.
    const pos = (f: number): Point => [60 + 45 * f, 200];
    const frame = async (f: number) => scene([{ x: pos(f)[0], y: pos(f)[1], r: 10, rgb: RED }], { seed: f });
    const got: { f: number; uncertain: boolean }[] = [];
    const res = await autotrack({
      from: 8,
      at: pos(8),
      steps: [7, 6, 5, 4, 3],
      backward: true,
      history: [9, 10, 11].map((f) => [f, ...pos(f)] as [number, number, number]),
      stepSize: 1,
      frame,
      existing: () => 'none',
      stopped: () => false,
      onmark: (f, m) => got.push({ f, uncertain: m.uncertain }),
    });
    expect(res.end).toBe('end');
    expect(got.map((g) => g.f)).toEqual([7, 6, 5, 4, 3]);
    expect(got.every((g) => !g.uncertain)).toBe(true);
    const alone: boolean[] = [];
    await autotrack({ from: 8, at: pos(8), steps: [7], backward: true, stepSize: 1, frame, existing: () => 'none', stopped: () => false, onmark: (_, m) => alone.push(m.uncertain) });
    expect(alone).toEqual([true]);
  });

  it('refuses a mark too close to the edge for a template', async () => {
    expect(createTracker(scene([{ x: 3, y: 3, r: 15, rgb: RED }]), [3, 3])).toBeNull();
  });
});
