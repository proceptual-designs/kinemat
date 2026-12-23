import { describe, expect, it } from 'vitest';
import { polyfit } from '../analysis/fit';
import type { Point } from '../project/schema';
import { centreObject, createTracker, estimateRadius, keepsRoundSize, outlineAt, polygonCentroid, predict, ringDiff, ringProfile, runnerUp, searchRadius, standsOut, type TrackOptions } from './autotrack';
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

describe('ringProfile', () => {
  it('barely changes as a marked ball spins, but does for a ball of another colour', () => {
    const at: Point = [200, 150];
    const still = ringProfile(scene([{ x: 200, y: 150, r: 14, rgb: RED, spin: 0 }], { seed: 1 }), at, 14)!;
    const turned = ringProfile(scene([{ x: 200, y: 150, r: 14, rgb: RED, spin: 1.3 }], { seed: 2 }), at, 14)!;
    const blue = ringProfile(scene([{ x: 200, y: 150, r: 14, rgb: [40, 80, 220], spin: 0 }], { seed: 1 }), at, 14)!;
    expect(still).toHaveLength(12);
    expect(ringDiff(still, turned)).toBeLessThan(5);
    expect(ringDiff(still, blue)).toBeGreaterThan(18);
  });
  it('is null when the rings leave the frame', () => {
    const f = scene([{ x: 5, y: 150, r: 14, rgb: RED }], { seed: 1 });
    expect(ringProfile(f, [5, 150], 14)).toBeNull();
  });
  it('is null for an object too small for steady rings, wherever in a pixel the mark falls above that', () => {
    const f = scene([{ x: 100, y: 100, r: 4, rgb: RED }], { seed: 1 });
    expect(ringProfile(f, [100, 100], 3)).toBeNull();
    expect(ringProfile(f, [100, 100], 4)).not.toBeNull();
    expect(ringProfile(f, [100.5, 100.5], 4)).not.toBeNull();
  });
  it('tells an object from a patch of background of its own colour (standsOut)', () => {
    const plain = (): [number, number, number] => [...RED];
    const onTexture = scene([{ x: 200, y: 150, r: 14, rgb: RED }], { seed: 1 });
    const onRed = scene([{ x: 200, y: 150, r: 14, rgb: RED }], { seed: 1, background: plain });
    expect(standsOut(onTexture, [200, 150], 14)).toBe(true);
    expect(standsOut(onRed, [200, 150], 14)).toBe(false);
  });
});

describe('keepsRoundSize', () => {
  const round = { frame: 5, at: [100, 100] as Point, r: 12 };
  it('keeps the size for the same object: tapped again on its frame, or on another while its mark is there', () => {
    expect(keepsRoundSize(round, 5, [106, 95], [106, 95])).toBe(true);
    expect(keepsRoundSize(round, 9, [300, 40], [100, 100])).toBe(true);
  });
  it('does not for something else: off the object on its frame, or with its mark gone or moved off it', () => {
    expect(keepsRoundSize(round, 5, [130, 100], [130, 100])).toBe(false);
    expect(keepsRoundSize(round, 9, [300, 40], undefined)).toBe(false);
    expect(keepsRoundSize(round, 9, [300, 40], [130, 100])).toBe(false);
    expect(keepsRoundSize(undefined, 9, [300, 40], [100, 100])).toBe(false);
  });
});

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

describe('runnerUp', () => {
  const map = (W: number, H: number, v: (x: number, y: number) => number) => {
    const out = new Float32Array(W * H);
    for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) out[y * W + x] = v(x, y);
    return { out, W, H };
  };
  const cone = (x: number, y: number) => 1 - 0.1 * Math.hypot(x - 5, y - 5);
  it('finds a second peak inside the map', () => {
    const m = map(11, 11, (x, y) => Math.max(cone(x, y), 0.8 - 0.2 * Math.hypot(x - 8, y - 2)));
    expect(runnerUp(m, 100, 200, 105, 205, 2)).toEqual({ x: 108, y: 202, score: expect.closeTo(0.8, 6) });
  });
  it('does not take a slope running out of the map for a peak', () => {
    // Rising towards the left edge (something outside the map), and the best peak's own slope.
    const m = map(11, 11, (x, y) => Math.max(cone(x, y), 0.75 - 0.05 * x));
    expect(runnerUp(m, 0, 0, 5, 5, 2)).toBeNull();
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

  it('leaves a gap, not the look-alike, when the object goes behind something and an identical one is in view', async () => {
    // The ball rolls behind a post (x 300 to 360) and comes out; an identical ball sits still on a
    // shelf further on. The run must not jump to the shelf ball while the ball is hidden (FR-TRK-06).
    const post = (x: number, y: number): [number, number, number] => (x > 300 && x < 360 ? [70, 60, 50] : [200 + 10 * Math.sin(y / 7), 205, 190]);
    const shelf: Point = [520, 120];
    const pos = (f: number): Point => [180 + 9 * f, 250];
    const hidden = (f: number) => pos(f)[0] > 290 && pos(f)[0] < 370;
    const frame = async (f: number) => {
      const balls: Ball[] = [{ x: shelf[0], y: shelf[1], r: 12, rgb: RED }];
      if (!hidden(f)) balls.push({ x: pos(f)[0], y: pos(f)[1], r: 12, rgb: RED });
      return scene(balls, { background: post, seed: f + 1 });
    };
    const marks = new Map<number, Point>();
    const res = await autotrack({ from: 0, at: pos(0), steps: Array.from({ length: 39 }, (_, i) => i + 1), stepSize: 1, frame, existing: () => 'none', onmark: (f, m) => marks.set(f, [m.x, m.y]), stopped: () => false });
    for (const [f, m] of marks) expect(Math.hypot(m[0] - pos(f)[0], m[1] - pos(f)[1])).toBeLessThan(2);
    // Every step up to the post is marked, none after it: the run stops at the first hidden step.
    const firstHidden = 13;
    expect(hidden(firstHidden) && !hidden(firstHidden - 1)).toBe(true);
    expect([...marks.keys()].sort((a, b) => a - b)).toEqual(Array.from({ length: firstHidden - 1 }, (_, i) => i + 1));
    expect(res.end).toBe('lost');
    expect(res.frame).toBe(firstHidden);
  });

  it('after a miss, does not take a look-alike beyond 8 radii of the prediction', async () => {
    // A fast ball (30 px a step) is hidden for 4 steps, and an identical ball comes into view 110 px
    // from where it is expected. The search grows with each miss, past 8 radii (96 px), but the
    // other ball is not taken for it.
    const pos = (f: number): Point => [100 + 30 * f, 200];
    const hidden = (f: number) => f >= 6 && f < 10;
    const frame = async (f: number) => scene([...(f >= 8 ? [{ x: 370, y: 310, r: 12, rgb: RED }] : []), ...(hidden(f) ? [] : [{ x: pos(f)[0], y: pos(f)[1], r: 12, rgb: RED }])], { seed: f + 1 });
    const marks = new Map<number, { p: Point; uncertain: boolean }>();
    await autotrack({ from: 0, at: pos(0), steps: Array.from({ length: 13 }, (_, i) => i + 1), stepSize: 1, frame, existing: () => 'none', onmark: (f, m) => marks.set(f, { p: [m.x, m.y], uncertain: m.uncertain }), stopped: () => false });
    for (const [f, m] of marks) {
      expect(hidden(f)).toBe(false);
      expect(Math.hypot(m.p[0] - pos(f)[0], m.p[1] - pos(f)[1])).toBeLessThan(2);
    }
    expect(marks.has(10)).toBe(true);
  });

  it('takes a clearly better far match over clutter at the prediction, and flags it', async () => {
    // The ball jumps 90 px; a smaller, marked ball of the same colour appears where it was,
    // matching well enough to pass, but much worse than the ball itself.
    const pos = (f: number): Point => (f < 5 ? [150, 200] : [150 + 90, 200 + 30]);
    const clutter = (f: number): Ball[] => (f < 5 ? [] : [{ x: 150, y: 200, r: 12, rgb: RED, spin: 1 }]);
    const { marks, max } = await follow(pos, 10, 15, {}, clutter);
    expect(marks.size).toBe(9);
    expect(max).toBeLessThan(0.5);
    expect(marks.get(5)!.uncertain).toBe(true);
  });

  it('finds a jump to an object whose colour has changed slowly since the first mark', async () => {
    // The light changes: a still ball turns from red to grey-green over 20 steps (far more than the
    // jump colour limit from its first colour), then jumps 90 px. Red lines on the background keep
    // its colour from standing out, so only the jump's colour check looks at it.
    const rgb = (f: number): Ball['rgb'] => {
      const k = Math.min(1, f / 20);
      return [220 - 100 * k, 60 + 110 * k, 50 + 100 * k];
    };
    const pos = (f: number): Point => (f < 24 ? [150, 200] : [150 + 90, 200 + 30]);
    const bg = (x: number): [number, number, number] => (x % 12 < 2 ? [220, 60, 50] : [20, 20, 20]);
    const frame = async (f: number) => scene([{ x: pos(f)[0], y: pos(f)[1], r: 12, rgb: rgb(f) }], { seed: f + 1, background: bg });
    const marks = new Map<number, { p: Point; uncertain: boolean }>();
    const res = await autotrack({ from: 0, at: pos(0), steps: Array.from({ length: 27 }, (_, i) => i + 1), stepSize: 1, frame, existing: () => 'none', onmark: (f, m) => marks.set(f, { p: [m.x, m.y], uncertain: m.uncertain }), stopped: () => false });
    expect(res.end).toBe('end');
    expect(marks.get(24)!.uncertain).toBe(true);
    for (const [f, m] of marks) expect(Math.hypot(m.p[0] - pos(f)[0], m.p[1] - pos(f)[1])).toBeLessThan(2);
  });

  it('keeps to its own ball when an identical one rolls up and touches it', async () => {
    // Ball A rolls right and stops against B, which then rolls on (a head-on collision of equal
    // balls). The run on A must not carry on with B: A stays where it stopped.
    const r = 12;
    const hit = 12;
    const ax = (f: number) => 100 + 10 * Math.min(f, hit);
    const bx = (f: number) => 100 + 10 * hit + 2 * r + 10 * Math.max(0, f - hit);
    const frame = async (f: number) => scene([{ x: ax(f), y: 200, r, rgb: RED }, { x: bx(f), y: 200, r, rgb: RED }], { seed: f + 1 });
    const marks = new Map<number, { p: Point; uncertain: boolean }>();
    await autotrack({ from: 0, at: [ax(0), 200], steps: Array.from({ length: 29 }, (_, i) => i + 1), stepSize: 1, frame, existing: () => 'none', onmark: (f, m) => marks.set(f, { p: [m.x, m.y], uncertain: m.uncertain }), stopped: () => false });
    // Every mark is on A, or flagged for checking: never on B unflagged.
    for (const [f, m] of marks) if (!m.uncertain) expect(Math.abs(m.p[0] - ax(f))).toBeLessThan(2);
    expect(marks.size).toBeGreaterThanOrEqual(hit);
  });

  it('follows a ball struck from rest away from an identical ball resting beside it', async () => {
    // A rests against B for 5 frames, then leaps 2.2 radii away from B in one frame: A's new place
    // and B are about as far from the prediction (A's old place). B has not moved, so it is not A.
    const r = 12;
    const ax = (f: number) => (f < 5 ? 200 : 200 - 2.2 * r - 12 * (f - 5));
    const frame = async (f: number) => scene([{ x: ax(f), y: 200, r, rgb: RED }, { x: 200 + 2 * r + 2, y: 200, r, rgb: RED }], { seed: f + 1 });
    const marks = new Map<number, { p: Point; uncertain: boolean }>();
    await autotrack({ from: 0, at: [200, 200], steps: Array.from({ length: 11 }, (_, i) => i + 1), stepSize: 1, frame, existing: () => 'none', onmark: (f, m) => marks.set(f, { p: [m.x, m.y], uncertain: m.uncertain }), stopped: () => false });
    expect(marks.size).toBe(11);
    for (const [f, m] of marks) expect(Math.abs(m.p[0] - ax(f))).toBeLessThan(1);
  });

  it('knows a ball resting against it when it is struck, even after sure matches', async () => {
    // As above, but A leaps 2.4 radii and its markings show once it moves, so B, still where it
    // was, matches better and is about as near the prediction. B was beside A on every step (2
    // radii away, outside the small search of a sure match), so it is known not to be A.
    const r = 12;
    const ax = (f: number) => (f < 5 ? 200 : 200 - 2.4 * r - 12 * (f - 5));
    const frame = async (f: number) => scene([{ x: ax(f), y: 200, r, rgb: RED, spin: f < 5 ? undefined : 1 }, { x: 200 + 2 * r + 2, y: 200, r, rgb: RED }], { seed: f + 1 });
    const marks = new Map<number, Point>();
    await autotrack({ from: 0, at: [200, 200], steps: Array.from({ length: 11 }, (_, i) => i + 1), stepSize: 1, frame, existing: () => 'none', onmark: (f, m) => marks.set(f, [m.x, m.y]), stopped: () => false });
    expect(marks.size).toBe(11);
    for (const [f, m] of marks) expect(Math.abs(m[0] - ax(f))).toBeLessThan(1);
  });

  it('never keeps a ball resting against it unflagged, even when that ball is nearer the prediction', async () => {
    // As above, but A leaps 3 radii, so B (still, 2 radii from A's old place) is nearer the
    // prediction than A and matches better. B stood there on the last step, so it is not A: the
    // run either follows A or flags the mark, never B unflagged.
    const r = 12;
    const ax = (f: number) => (f < 5 ? 200 : 200 - 3 * r - 12 * (f - 5));
    const bx = 200 + 2 * r + 2;
    const frame = async (f: number) => scene([{ x: ax(f), y: 200, r, rgb: RED, spin: f < 5 ? undefined : 1 }, { x: bx, y: 200, r, rgb: RED }], { seed: f + 1 });
    const marks = new Map<number, { p: Point; uncertain: boolean }>();
    await autotrack({ from: 0, at: [200, 200], steps: Array.from({ length: 11 }, (_, i) => i + 1), stepSize: 1, frame, existing: () => 'none', onmark: (f, m) => marks.set(f, { p: [m.x, m.y], uncertain: m.uncertain }), stopped: () => false });
    expect(marks.size).toBeGreaterThanOrEqual(5);
    for (const [, m] of marks) if (Math.abs(m.p[0] - bx) < r) expect(m.uncertain).toBe(true);
  });

  it('does not jump to a ball of another colour when its own is hidden', async () => {
    // A magenta ball vanishes; a cyan one sits 90 px away. A template matches the shading of either
    // (ZNCC ignores each channel's level), so a far jump must also match the colour.
    const pos = (f: number): Point => [150 + 4 * f, 200];
    const frame = async (f: number) => scene([...(f < 6 ? [{ x: pos(f)[0], y: pos(f)[1], r: 12, rgb: [200, 40, 140] as Ball['rgb'] }] : []), { x: 260, y: 260, r: 12, rgb: [40, 170, 190] }], { seed: f + 1 });
    const marks = new Map<number, Point>();
    const res = await autotrack({ from: 0, at: pos(0), steps: Array.from({ length: 14 }, (_, i) => i + 1), stepSize: 1, frame, existing: () => 'none', onmark: (f, m) => marks.set(f, [m.x, m.y]), stopped: () => false });
    expect([...marks.keys()].every((f) => f < 6)).toBe(true);
    expect(res.end).toBe('lost');
  });

  it('does not let a weak match of another colour open a jump to a ball of that colour', async () => {
    // A magenta ball; on frame 6 only a smaller blue-grey blob is where the motion expects it (a weak
    // match on something else, like a pendulum's arm), then nothing. A cyan ball sits 70 px away:
    // its colour is near the blob's but far from the ball's, so it must not be taken for the ball.
    // Magenta lines on the background keep the ball's colour from standing out, as a small dot's does.
    const pos = (f: number): Point => [150 + 4 * f, 200];
    const frame = async (f: number) => {
      const balls: Ball[] = [{ x: 225, y: 250, r: 12, rgb: [40, 170, 190] }];
      if (f < 6) balls.push({ x: pos(f)[0], y: pos(f)[1], r: 12, rgb: [200, 40, 140] });
      else if (f === 6) balls.push({ x: pos(f)[0], y: pos(f)[1], r: 9, rgb: [60, 140, 170] });
      return scene(balls, { seed: f + 1, background: (_x, y) => (y % 12 < 2 ? [200, 40, 140] : [20, 20, 20]) });
    };
    const marks = new Map<number, Point>();
    const res = await autotrack({ from: 0, at: pos(0), steps: Array.from({ length: 14 }, (_, i) => i + 1), stepSize: 1, frame, existing: () => 'none', onmark: (f, m) => marks.set(f, [m.x, m.y]), stopped: () => false });
    expect(marks.size).toBeGreaterThanOrEqual(5);
    for (const [, m] of marks) expect(Math.hypot(m[0] - 225, m[1] - 250)).toBeGreaterThan(24);
    expect(res.end).toBe('lost');
  });

  it('flags a weak match more than 3 radii from the prediction, even within the search', async () => {
    // A fast object is searched for well beyond 3 radii, and the search can reach something else
    // beside it (the background beside a whipping pendulum). A match that far off and not sure is
    // a jump: flagged, like one found by a wider search.
    const bg = (_x: number, y: number): [number, number, number] => (y % 12 < 2 ? [200, 40, 140] : [20, 20, 20]);
    const tr = createTracker(scene([{ x: 200, y: 200, r: 9, rgb: [200, 40, 140], spin: 0 }], { seed: 1, background: bg }), [200, 200], 9)!;
    const m = tr.step(scene([{ x: 220, y: 165, r: 9, rgb: [200, 40, 140], spin: 0.9 }], { seed: 2, background: bg }), [220, 200], 40, 0);
    expect(m.found).toBe(true);
    expect(m.score).toBeLessThan(0.8);
    expect(m.uncertain).toBe(true);
  });

  it('finds a small fast ball again after a missed frame and a bounce', async () => {
    // A ball of radius 5 at 40 px a step is hidden on frame 6 and has bounced by frame 7, 50 px from
    // the prediction: beyond 8 radii, but within twice the search at its speed.
    const pos = (f: number): Point | null => (f < 6 ? [60 + 40 * f, 300] : f === 6 ? null : [60 + 40 * f, 250 - 20 * (f - 7)]);
    const marks = new Map<number, { p: Point; uncertain: boolean }>();
    const res = await autotrack({ from: 0, at: pos(0)!, steps: Array.from({ length: 10 }, (_, i) => i + 1), stepSize: 1, frame: async (f) => scene(pos(f) ? [{ x: pos(f)![0], y: pos(f)![1], r: 5, rgb: RED }] : [], { seed: f + 1 }), existing: () => 'none', onmark: (f, m) => marks.set(f, { p: [m.x, m.y], uncertain: m.uncertain }), stopped: () => false });
    expect(res.end).toBe('end');
    expect(marks.get(7)!.uncertain).toBe(true);
    for (const [f, m] of marks) expect(Math.hypot(m.p[0] - pos(f)![0], m.p[1] - pos(f)![1])).toBeLessThan(2);
  });

  it('flags every mark after a jump until a sure match', async () => {
    // A ball vanishes after frame 5; a smaller ball of the same colour, 60 px away, rolls on. The
    // run may jump to it (flagged), but it matches only weakly, so none of its marks is trusted.
    const pos = (f: number): Point => [150 + 4 * f, 200];
    const other = (f: number): Point => [200 + 3 * f, 250];
    const frame = async (f: number) => scene(f < 6 ? [{ x: pos(f)[0], y: pos(f)[1], r: 12, rgb: RED }] : [{ x: other(f)[0], y: other(f)[1], r: 8, rgb: RED }], { seed: f + 1, background: (_x, y) => (y % 12 < 2 ? RED : [20, 20, 20]) });
    const marks = new Map<number, { p: Point; uncertain: boolean; score: number }>();
    await autotrack({ from: 0, at: pos(0), steps: Array.from({ length: 16 }, (_, i) => i + 1), stepSize: 1, frame, existing: () => 'none', onmark: (f, m) => marks.set(f, { p: [m.x, m.y], uncertain: m.uncertain, score: m.score }), stopped: () => false });
    const onOther = [...marks].filter(([f]) => f >= 6);
    expect(onOther.length).toBeGreaterThan(0); // it did jump: the case this test is about
    for (const [, m] of onOther) expect(m.uncertain).toBe(true);
  });

  it('stops rather than guess when two identical balls are equally likely', async () => {
    // One ball, still; then two identical balls, one each side of it and equally far from the
    // prediction: neither is nearer, and they match equally well.
    const r = 12;
    const frame = async (f: number) => {
      const balls: Ball[] = f < 6 ? [{ x: 200, y: 200, r, rgb: RED }] : [{ x: 200 - 20, y: 200, r, rgb: RED }, { x: 200 + 20, y: 200, r, rgb: RED }];
      return scene(balls, { seed: f + 1 });
    };
    const marks = new Map<number, Point>();
    const res = await autotrack({ from: 0, at: [200, 200], steps: Array.from({ length: 11 }, (_, i) => i + 1), stepSize: 1, frame, existing: () => 'none', onmark: (f, m) => marks.set(f, [m.x, m.y]), stopped: () => false });
    expect(res.end).toBe('ambiguous');
    expect(res.frame).toBe(6);
    expect([...marks.keys()].every((f) => f < 6)).toBe(true);
  });

  it("leaves a gap rather than take another track's object where two identical balls cross", async () => {
    // A and B cross at frame 10. Without B's marks the run swaps to B after the crossing; with
    // them it leaves gaps while the two overlap, then carries on with A (the first mark after the
    // overlap flagged: which ball came out is worth a look), never with B.
    const A = (f: number): Point => [100 + 8 * f, 140 + 6 * f];
    const B = (f: number): Point => [100 + 8 * f, 260 - 6 * f];
    const marks = new Map<number, { p: Point; uncertain: boolean }>();
    const res = await autotrack({ from: 0, at: A(0), steps: Array.from({ length: 22 }, (_, i) => i + 1), stepSize: 1, frame: async (f) => scene([{ x: A(f)[0], y: A(f)[1], r: 12, rgb: RED }, { x: B(f)[0], y: B(f)[1], r: 12, rgb: RED }], { seed: f + 1 }), existing: () => 'none', onmark: (f, m) => marks.set(f, { p: [m.x, m.y], uncertain: m.uncertain }), stopped: () => false, others: (f) => [B(f)] });
    expect(res.end).toBe('end');
    expect(marks.has(10)).toBe(false);
    expect(marks.has(20)).toBe(true);
    const after = Math.min(...[...marks.keys()].filter((f) => f > 10));
    expect(marks.get(after)!.uncertain).toBe(true);
    for (const [f, m] of marks) expect(Math.hypot(m.p[0] - A(f)[0], m.p[1] - A(f)[1])).toBeLessThan(3);
  });

  it("stops as two objects together, not lost, where another track's ball overlaps it for long", async () => {
    // A shallow crossing: the balls overlap for 5 steps or more, so the run stops where the
    // overlap starts, and says two objects were too close rather than that it lost the ball.
    const A = (f: number): Point => [100 + 8 * f, 180 + 2 * f];
    const B = (f: number): Point => [100 + 8 * f, 220 - 2 * f];
    const marks = new Map<number, Point>();
    const res = await autotrack({ from: 0, at: A(0), steps: Array.from({ length: 22 }, (_, i) => i + 1), stepSize: 1, frame: async (f) => scene([{ x: A(f)[0], y: A(f)[1], r: 12, rgb: RED }, { x: B(f)[0], y: B(f)[1], r: 12, rgb: RED }], { seed: f + 1 }), existing: () => 'none', onmark: (f, m) => marks.set(f, [m.x, m.y]), stopped: () => false, others: (f) => [B(f)] });
    expect(res.end).toBe('ambiguous');
    expect([...marks.keys()].every((f) => f < res.frame)).toBe(true);
    for (const [f, m] of marks) expect(Math.hypot(m[0] - A(f)[0], m[1] - A(f)[1])).toBeLessThan(3);
  });

  it('is not blocked by another track on its own object (two tracks to compare)', async () => {
    const A = (f: number): Point => [100 + 8 * f, 200];
    const marks = new Map<number, Point>();
    const res = await autotrack({ from: 0, at: A(0), steps: Array.from({ length: 10 }, (_, i) => i + 1), stepSize: 1, frame: async (f) => scene([{ x: A(f)[0], y: A(f)[1], r: 12, rgb: RED }], { seed: f + 1 }), existing: () => 'none', onmark: (f, m) => marks.set(f, [m.x, m.y]), stopped: () => false, others: (f) => [A(f)] });
    expect(res.end).toBe('end');
    expect(marks.size).toBe(10);
  });

  it('knows another track is on its own object from earlier marks, not only the start frame', async () => {
    // The other track has marks on odd frames only, so none on the run's start frame (4); on the
    // frames behind the run where both have marks, the two agree: it is the same object.
    const A = (f: number): Point => [100 + 8 * f, 200];
    const marks = new Map<number, Point>();
    const res = await autotrack({ from: 4, at: A(4), steps: Array.from({ length: 10 }, (_, i) => i + 5), stepSize: 1, history: [1, 3].map((f) => [f, ...A(f)] as [number, number, number]), frame: async (f) => scene([{ x: A(f)[0], y: A(f)[1], r: 12, rgb: RED }], { seed: f + 1 }), existing: () => 'none', onmark: (f, m) => marks.set(f, [m.x, m.y]), stopped: () => false, others: (f) => [f % 2 ? A(f) : undefined] });
    expect(res.end).toBe('end');
    expect(marks.size).toBe(10);
  });

  it('follows a spinning ball dropped from rest, whose markings turn away from the template', async () => {
    // At rest for 5 frames, then falling (0.9 px/frame^2) and spinning 0.35 rad a frame: the
    // template scores under FOUND, and the ring test keeps the run going (21 of 24 without it).
    const at = (f: number): Point => [200, 60 + (f > 5 ? 0.45 * (f - 5) ** 2 : 0)];
    const spin = (f: number) => (f > 5 ? 0.35 * (f - 5) : 0);
    const marks = new Map<number, Point>();
    const ringed: { f: number; unsure: boolean }[] = [];
    await autotrack({
      from: 0,
      at: at(0),
      steps: Array.from({ length: 24 }, (_, i) => i + 1),
      stepSize: 1,
      frame: async (f) => scene([{ x: at(f)[0], y: at(f)[1], r: 12, rgb: RED, spin: spin(f) }], { seed: f + 1, width: 400, height: 520 }),
      existing: () => 'none',
      onmark: (f, m) => {
        marks.set(f, [m.x, m.y]);
        if (m.ringed) ringed.push({ f, unsure: m.uncertain });
      },
      stopped: () => false,
    });
    for (const [f, p] of marks) expect(Math.hypot(p[0] - at(f)[0], p[1] - at(f)[1])).toBeLessThan(6);
    expect(marks.size).toBe(24);
    // The first ring match (a sudden fall in score) is flagged; not every later one is.
    expect(ringed.length).toBeGreaterThan(1);
    expect(ringed[0]!.unsure).toBe(true);
    expect(ringed.some((m) => !m.unsure)).toBe(true);
  });

  it('leaves gaps, not ring matches, while a spinning ball is hidden', async () => {
    // A ball rolling at 6 px a frame, spinning 0.35 rad a frame, is hidden for frames 12 to 15.
    const at = (f: number): Point => [80 + 6 * f, 200];
    const hidden = (f: number) => f >= 12 && f <= 15;
    const marks = new Map<number, Point>();
    await autotrack({
      from: 0,
      at: at(0),
      steps: Array.from({ length: 24 }, (_, i) => i + 1),
      stepSize: 1,
      frame: async (f) => scene(hidden(f) ? [] : [{ x: at(f)[0], y: at(f)[1], r: 12, rgb: RED, spin: 0.35 * f }], { seed: f + 1 }),
      existing: () => 'none',
      onmark: (f, m) => marks.set(f, [m.x, m.y]),
      stopped: () => false,
    });
    for (let f = 12; f <= 15; f++) expect(marks.has(f)).toBe(false);
    for (const [f, p] of marks) expect(Math.hypot(p[0] - at(f)[0], p[1] - at(f)[1])).toBeLessThan(6);
    expect(marks.has(11)).toBe(true);
  });

  it('stops when the object leaves the view', async () => {
    const pos = (f: number): Point => [500 + 20 * f, 200];
    const { res } = await follow(pos, 40);
    expect(res.end).toBe('left'); // not 'lost': it went out at the edge
    expect(res.frame).toBeLessThan(10);
  });

  it.each([16, 20])('stops at the edge, not on an identical ball on a shelf, with a tracker of radius %i', async (radius) => {
    // A ball of radius 16 rolls out of the right edge (x 640) at 9 px a frame; an identical ball sits
    // still on a shelf above its path. As the ball went out, its partly hidden match slid back from
    // the edge and the wide search jumped to the shelf ball, which it then marked unflagged.
    const pos = (f: number): Point => [430 + 9 * f, 300];
    const shelf: Point = [530, 160];
    const { res, marks } = await follow(pos, 40, 16, { radius }, () => [{ x: shelf[0], y: shelf[1], r: 16, rgb: RED }]);
    expect(res.end).toBe('left');
    // In view (centre inside x 640) until frame 23, gone by 25: marked to near there, nothing after.
    expect(marks.size).toBeGreaterThanOrEqual(18);
    expect(res.frame).toBeGreaterThanOrEqual(18);
    expect(res.frame).toBeLessThanOrEqual(30);
    for (const [f, m] of marks) {
      expect(Math.hypot(m.x - shelf[0], m.y - shelf[1])).toBeGreaterThan(40);
      expect(Math.hypot(m.x - pos(f)[0], m.y - pos(f)[1])).toBeLessThan(12);
    }
  });

  it('stops at the side edge, not on an identical ball, when the bottom edge is nearer all the way', async () => {
    // Rolling right at 9 px a frame with its centre 12 px above the bottom edge (within 1.5 radii
    // throughout), and out of the right edge: the edge it is leaving by is not the nearest one.
    const pos = (f: number): Point => [430 + 9 * f, 348];
    const shelf: Point = [530, 230];
    const { res, marks } = await follow(pos, 40, 16, { radius: 16 }, () => [{ x: shelf[0], y: shelf[1], r: 16, rgb: RED }]);
    expect(res.end).toBe('left');
    expect(marks.size).toBeGreaterThanOrEqual(15);
    for (const [, m] of marks) expect(Math.hypot(m.x - shelf[0], m.y - shelf[1])).toBeGreaterThan(40);
  });

  it('finds an object near the edge by its colour before taking it as gone, when a look-alike is out of reach', () => {
    // The object's surroundings have changed, so its template match is weak; an identical ball it
    // could not have reached matches surely, within the wide search of a fast object.
    const r = 15;
    const ball = (x: number): Ball => ({ x, y: 200, r, rgb: RED });
    const tracker = createTracker(scene([ball(580)], { seed: 1 }), [580, 200], r)!;
    const stripes = (x: number, y: number): [number, number, number] => (x > 550 ? (Math.floor(y / 6) % 2 ? [20, 20, 25] : [235, 235, 230]) : [120 + 30 * Math.sin(x / 23) * Math.cos(y / 17), 130, 110]);
    const fr = scene([ball(600), ball(490)], { seed: 2, background: stripes });
    const m = tracker.step(fr, [600, 200], 130, 0, 130, [], { from: [590, 200], max: 60 });
    expect(m.left).toBeFalsy();
    expect(m.found).toBe(true);
    expect(m.uncertain).toBe(true);
    expect(Math.hypot(m.x - 600, m.y - 200)).toBeLessThan(4);
    expect(m.score).toBeLessThan(0.6); // not the look-alike's score, which would end the run's doubt
    // The same when the look-alike is another track's object: out of reach, so not an overlap.
    const again = createTracker(scene([ball(580)], { seed: 1 }), [580, 200], r)!;
    const q = again.step(fr, [600, 200], 130, 0, 130, [[490, 200]], { from: [590, 200], max: 60 });
    expect(q.taken).toBeFalsy();
    expect(q.found).toBe(true);
    expect(Math.hypot(q.x - 600, q.y - 200)).toBeLessThan(4);
  });

  it.each([
    ['gone', []],
    ['all but a sliver out', [{ x: 646, y: 200, r: 15, rgb: RED }]],
  ] as [string, Ball[]][])('ends as left the view with the object %s, not as an overlap with an identical object out of reach', (_, left) => {
    const r = 15;
    const shelf: Ball = { x: 560, y: 200, r, rgb: RED };
    for (const others of [[], [[560, 200]]] as Point[][]) {
      const tracker = createTracker(scene([{ x: 500, y: 200, r, rgb: RED }], { seed: 1 }), [500, 200], r)!;
      const m = tracker.step(scene([...left, shelf], { seed: 2 }), [632, 200], 130, 0, 130, others, { from: [625, 200], max: 50 });
      expect(m.found).toBe(false);
      expect(m.left).toBe(true);
      expect(m.taken).toBeFalsy();
    }
  });

  it('looks further for an object that bounced by the edge when the nearest match is a look-alike out of reach', () => {
    const r = 15;
    const ball = (x: number, y: number): Ball => ({ x, y, r, rgb: RED });
    const tracker = createTracker(scene([ball(500, 200)], { seed: 1 }), [500, 200], r)!;
    // Predicted at (610, 200); it is at (610, 270), beyond the first search, and the look-alike is inside it.
    const m = tracker.step(scene([ball(610, 270), ball(560, 200)], { seed: 2 }), [610, 200], 52, 0, 52, [], { from: [630, 240], max: 65 });
    expect(m.found).toBe(true);
    expect(m.uncertain).toBe(true);
    expect(Math.hypot(m.x - 610, m.y - 270)).toBeLessThan(3);
  });

  it('takes an object hidden for a moment by the edge as missed, not gone, when a weak look-alike is out of reach', () => {
    const r = 15;
    const tracker = createTracker(scene([{ x: 580, y: 200, r, rgb: RED }], { seed: 1 }), [580, 200], r)!;
    for (const size of [10, 11, 12, 13]) {
      const m = tracker.step(scene([{ x: 490, y: 200, r: size, rgb: RED }], { seed: 2 }), [600, 200], 130, 0, 130, [], { from: [590, 200], max: 60 });
      expect(m.found).toBe(false);
      if (m.score < 0.8) expect(m.left).toBeFalsy();
    }
  });

  it('keeps a spinning ball by the edge, not a slightly better weak match out of reach', () => {
    const r = 14;
    const spinning = (x: number, y: number, spin: number): Ball => ({ x, y, r, rgb: RED, spin });
    let kept = 0;
    for (let k = 0; k < 12; k++) {
      const tracker = createTracker(scene([spinning(560, 200, 0)], { seed: 1 }), [560, 200], r)!;
      const spin = 0.6 + 0.4 * k;
      const alone = tracker.step(scene([spinning(600, 200, spin)], { seed: 2 + k, noise: 12 }), [600, 200], 130, 0, 130, [], { from: [590, 200], max: 60 });
      const again = createTracker(scene([spinning(560, 200, 0)], { seed: 1 }), [560, 200], r)!;
      const m = again.step(scene([spinning(600, 200, spin), spinning(500, 215, spin + 0.2)], { seed: 2 + k, noise: 12 }), [600, 200], 130, 0, 130, [], { from: [590, 200], max: 60 });
      if (!alone.found) continue;
      kept++;
      expect(m.found).toBe(true);
      expect(Math.hypot(m.x - 600, m.y - 200)).toBeLessThan(6);
    }
    expect(kept).toBeGreaterThan(6);
  });

  it('is an overlap, not gone, when another track has the object at the prediction and a look-alike is out of reach', () => {
    // Small red patches all over the background: the object's colour does not find it.
    const r = 15;
    const patchy = (x: number, y: number): [number, number, number] => ((Math.floor(x / 10) + Math.floor(y / 10)) % 2 ? [205, 70, 50] : [120, 130, 110]);
    const ball = (x: number): Ball => ({ x, y: 200, r, rgb: RED });
    const tracker = createTracker(scene([ball(580)], { seed: 1, background: patchy }), [580, 200], r)!;
    const m = tracker.step(scene([ball(600), ball(500)], { seed: 2, background: patchy }), [600, 200], 130, 0, 130, [[600, 200]], { from: [590, 200], max: 60 });
    expect(m.found).toBe(false);
    expect(m.left).toBeFalsy();
    expect(m.taken).toBe(true);
  });

  it('takes the ball at the prediction, not an identical one touching it, with a third out of reach', () => {
    const r = 15;
    const ball = (x: number, y: number): Ball => ({ x, y, r, rgb: RED });
    for (let seed = 2; seed < 12; seed++) {
      const tracker = createTracker(scene([ball(500, 200)], { seed: 1 }), [500, 200], r)!;
      const m = tracker.step(scene([ball(600, 200), ball(600, 231), ball(490, 200)], { seed }), [600, 200], 130, 0, 130, [], { from: [590, 200], max: 62 });
      expect(m.found).toBe(true);
      expect(Math.hypot(m.x - 600, m.y - 200)).toBeLessThan(4);
    }
  });

  it('stops as ambiguous between two identical balls about as near the prediction, with a third out of reach', () => {
    const r = 15;
    const ball = (x: number, y: number): Ball => ({ x, y, r, rgb: RED });
    for (let seed = 2; seed < 12; seed++) {
      const tracker = createTracker(scene([ball(500, 200)], { seed: 1 }), [500, 200], r)!;
      const m = tracker.step(scene([ball(600, 184), ball(600, 216), ball(490, 200)], { seed }), [600, 200], 130, 0, 130, [], { from: [590, 200], max: 62 });
      expect(m.found).toBe(false);
      expect(m.ambiguous).toBe(true);
    }
  });

  it('keeps the object by the edge over a better match beside it of the wrong colour, with a look-alike out of reach', () => {
    const r = 15;
    let kept = 0;
    for (const size of [10, 11, 12])
      for (const rgb of [[180, 95, 80], [175, 100, 85]] as Ball['rgb'][])
        for (const dy of [15, 16, 17]) {
          // The object (small: a weak match) and the other are about as far from the prediction.
          const object: Ball = { x: 600, y: 200 - dy, r: size, rgb: RED };
          const shelf: Ball = { x: 490, y: 200, r, rgb: RED };
          const step = (balls: Ball[]) => createTracker(scene([{ x: 500, y: 200, r, rgb: RED }], { seed: 1 }), [500, 200], r)!.step(scene(balls, { seed: 2 }), [600, 200], 130, 0, 130, [], { from: [590, 200], max: 60 });
          const alone = step([object, shelf]);
          if (!alone.found || alone.score < 0.6) continue;
          kept++;
          const m = step([object, { x: 600, y: 200 + dy, r: size + 1, rgb }, shelf]);
          expect(m.left).toBeFalsy();
          expect(m.found).toBe(true);
          expect(Math.hypot(m.x - object.x, m.y - object.y)).toBeLessThan(6);
        }
    expect(kept).toBeGreaterThan(3);
  });

  it('stops rather than switch, on score alone, to an identical ball a little further off as the object leaves the view', () => {
    const r = 12;
    const ball = (x: number, y: number, size: number): Ball => ({ x, y, r: size, rgb: RED });
    for (let seed = 2; seed < 12; seed++) {
      const tracker = createTracker(scene([ball(500, 200, r)], { seed: 1 }), [500, 200], r)!;
      // The object is partly hidden or turned (10 px, a weaker match); the other is whole.
      const m = tracker.step(scene([ball(590, 198, 10), ball(615, 195, 12), ball(480, 200, r)], { seed }), [600, 200], 130, 0, 130, [], { from: [590, 200], max: 60 });
      expect(m.found).toBe(false);
      expect(m.ambiguous).toBe(true);
    }
  });

  it('finds a blurred object by its colour by the edge, though a look-alike of another colour beside it is refused', () => {
    const r = 15;
    const rgb: Ball['rgb'] = [200, 40, 40];
    const shelf: Ball = { x: 490, y: 200, r, rgb };
    const beside: Ball = { x: 598, y: 228, r: 13, rgb: [180, 95, 80] };
    // Smeared along x, by balls drawn over each other.
    for (const long of [17, 18, 19]) {
      const smear: Ball[] = [-1, -0.5, 0, 0.5, 1].map((k) => ({ x: 604 + k * long, y: 190, r: 8, rgb }));
      const tracker = createTracker(scene([{ x: 500, y: 200, r, rgb }], { seed: 1 }), [500, 200], r)!;
      const m = tracker.step(scene([beside, ...smear, shelf], { seed: 2 }), [600, 200], 130, 0, 130, [], { from: [590, 200], max: 60 });
      expect(m.left).toBeFalsy();
      expect(m.found).toBe(true);
      expect(m.uncertain).toBe(true);
      expect(Math.hypot(m.x - 604, m.y - 190)).toBeLessThan(4);
    }
  });

  it.each([
    ['nearer than the object', [598, 208], [604, 178], undefined],
    ['with the object on another track’s mark', [598, 228], [604, 190], [604, 190]],
  ] as [string, Point, Point, Point | undefined][])('looks past a refused look-alike %s for a blurred object by the edge', (_, by, at, other) => {
    const r = 15;
    const rgb: Ball['rgb'] = [200, 40, 40];
    const smear: Ball[] = [-1, -0.5, 0, 0.5, 1].map((k) => ({ x: at[0] + k * 18, y: at[1], r: 8, rgb }));
    const tracker = createTracker(scene([{ x: 500, y: 200, r, rgb }], { seed: 1 }), [500, 200], r)!;
    const m = tracker.step(scene([{ x: by[0], y: by[1], r: 13, rgb: [180, 95, 80] }, ...smear, { x: 490, y: 200, r, rgb }], { seed: 2 }), [600, 200], 130, 0, 130, other ? [other] : [], { from: [590, 200], max: 60 });
    expect(m.left).toBeFalsy();
    expect(m.found).toBe(!other);
    if (other) expect(m.taken).toBe(true); // an overlap
    else expect(Math.hypot(m.x - at[0], m.y - at[1])).toBeLessThan(4);
  });

  it('takes the object a little further off over a look-alike of another colour at the prediction, by the edge', () => {
    const r = 15;
    const tracker = createTracker(scene([{ x: 500, y: 200, r, rgb: RED }], { seed: 1 }), [500, 200], r)!;
    const m = tracker.step(scene([{ x: 602, y: 205, r: 12, rgb: [180, 95, 80] }, { x: 604, y: 150, r: 12, rgb: RED }, { x: 490, y: 200, r, rgb: RED }], { seed: 2 }), [600, 200], 130, 0, 130, [], { from: [590, 200], max: 60 });
    expect(m.found).toBe(true);
    expect(m.uncertain).toBe(true);
    expect(Math.hypot(m.x - 604, m.y - 150)).toBeLessThan(4);
  });

  it('keeps a spinning ball the ring test takes by the edge over a better score a little further off, with a look-alike out of reach', () => {
    const r = 14;
    const ball = (x: number, y: number, spin: number, size = r): Ball => ({ x, y, r: size, rgb: RED, spin });
    let kept = 0;
    for (let k = 0; k < 12; k++) {
      const step = (balls: Ball[]) => createTracker(scene([ball(500, 200, 0)], { seed: 1 }), [500, 200], r)!.step(scene(balls, { seed: 2 + k }), [600, 200], 130, 0, 130, [], { from: [590, 200], max: 60 });
      const object = ball(600, 189, 0.6 + 0.4 * k);
      const shelf = ball(490, 200, 0);
      const alone = step([object, shelf]);
      if (!alone.found || !alone.ringed) continue;
      kept++;
      const m = step([object, ball(600, 217, 0.15, 13), shelf]);
      expect(m.found).toBe(true);
      expect(Math.hypot(m.x - object.x, m.y - object.y)).toBeLessThan(6);
    }
    expect(kept).toBeGreaterThan(2);
  });

  it('takes an object hidden by the edge as missed, not gone, with weak look-alikes both near and out of reach', () => {
    // The near one matches (ZNCC ignores each channel's level) but its colour is too far off to be the object.
    const r = 15;
    let refused = 0;
    for (const rgb of [[180, 95, 80], [185, 90, 75], [175, 100, 85], [190, 95, 80]] as Ball['rgb'][])
      for (const size of [11, 12, 13]) {
        const tracker = createTracker(scene([{ x: 580, y: 200, r, rgb: RED }], { seed: 1 }), [580, 200], r)!;
        const m = tracker.step(scene([{ x: 602, y: 200, r: size - 1, rgb }, { x: 490, y: 200, r: size, rgb: RED }], { seed: 2 }), [600, 200], 130, 0, 130, [], { from: [590, 200], max: 60 });
        if (m.found || m.score < 0.6 || m.score >= 0.8 || Math.hypot(m.x - 602, m.y - 200) > 10) continue;
        refused++;
        expect(m.left).toBeFalsy();
      }
    expect(refused).toBeGreaterThan(0);
  });

  it('keeps to a match at the prediction over a slightly better one far from it, with a look-alike out of reach', () => {
    const r = 15;
    const ball = (x: number, y: number, size: number): Ball => ({ x, y, r: size, rgb: RED });
    const tracker = createTracker(scene([ball(500, 200, r)], { seed: 1 }), [500, 200], r)!;
    // The object at the prediction matches less well than the ball 70 px below; the look-alike is exact.
    const m = tracker.step(scene([ball(600, 200, 12), ball(600, 270, 13), ball(520, 200, r)], { seed: 2 }), [600, 200], 130, 0, 130, [], { from: [610, 230], max: 60 });
    expect(m.found).toBe(true);
    expect(m.uncertain).toBe(true);
    expect(Math.hypot(m.x - 600, m.y - 200)).toBeLessThan(4);
  });

  it('follows an object struck from rest beside the edge of the view, which is not leaving it', async () => {
    // Its centre 16 px from the left edge (within 1.5 radii) at rest for 4 frames, then struck away
    // from the edge at 30 px a frame.
    const pos = (f: number): Point => [16 + (f > 4 ? 30 * (f - 4) : 0), 200];
    const { res, marks } = await follow(pos, 16, 12);
    expect(res.end).toBe('end');
    expect(marks.size).toBe(15);
    for (const [f, m] of marks) expect(Math.hypot(m.x - pos(f)[0], m.y - pos(f)[1])).toBeLessThan(4);
  });

  it('follows an object struck along the edge of the view, which is not leaving it', async () => {
    // Radius 8, its centre 10 px above the bottom edge (within 1.5 radii), at 2 px a frame for 6
    // frames, then struck along the edge at 40: the jump is far beyond where it was going.
    const pos = (f: number): Point => [60 + (f <= 6 ? 2 * f : 12 + 40 * (f - 6)), 350];
    const { res, marks } = await follow(pos, 14, 8);
    expect(res.end).toBe('end');
    expect(marks.size).toBe(13);
    for (const [f, m] of marks) expect(Math.hypot(m.x - pos(f)[0], m.y - pos(f)[1])).toBeLessThan(4);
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

/**
 * A disc rolling to the right along y = 200 with markings that turn with it (a can's lid seen end
 * on: a dark hole off the centre and a bright bar). spin = distance / r, so one turn every 2πr.
 */
const LID: Ball['rgb'] = [175, 175, 180];
function rolling(r: number, speed: number, x0 = 60) {
  const pos = (f: number): Point => [x0 + speed * f, 200];
  const ball = (f: number): Ball => ({ x: pos(f)[0], y: pos(f)[1], r, rgb: LID, spin: (pos(f)[0] - x0) / r });
  return { pos, ball, frame: async (f: number) => scene([ball(f)], { seed: f + 1 }) };
}

/** Run over frames 1 to n - 1 from a mark at `at` on frame 0; marks less the true centre. */
async function rollRun(rc: ReturnType<typeof rolling>, n: number, at: Point, track: TrackOptions = { centre: true }) {
  const marks = new Map<number, Point>();
  const res = await autotrack({
    from: 0,
    at,
    steps: Array.from({ length: n - 1 }, (_, i) => i + 1),
    stepSize: 1,
    track,
    frame: rc.frame,
    existing: () => 'none',
    onmark: (f, m) => marks.set(f, [m.x - rc.pos(f)[0], m.y - rc.pos(f)[1]]),
    stopped: () => false,
  });
  return { res, marks };
}

/** Amplitude of the part of the errors that goes once round with the object's turn. */
function oncePerTurn(marks: Map<number, Point>, spin: (f: number) => number, axis: 0 | 1): number {
  let c = 0;
  let s = 0;
  for (const [f, e] of marks) {
    c += e[axis] * Math.cos(spin(f));
    s += e[axis] * Math.sin(spin(f));
  }
  return (2 * Math.hypot(c, s)) / marks.size;
}

describe('outline', () => {
  it('finds the centre and size of a ball from a point off its centre', () => {
    const f = scene([{ x: 300.4, y: 180.7, r: 20, rgb: RED }]);
    const o = outlineAt(f, [305, 177], 20)!;
    expect(Math.hypot(o.x - 300.4, o.y - 180.7)).toBeLessThan(0.3);
    const mean = o.radii.reduce((a, b) => a + b, 0) / o.radii.length;
    expect(Math.abs(mean - 20)).toBeLessThan(1);
    expect(o.contrast).toBeGreaterThan(2);
  });
  it('is not pulled by markings inside the object, whichever way they have turned', () => {
    for (const spin of [0, 1, 2, 3, 4, 5]) {
      const f = scene([{ x: 300, y: 180, r: 30, rgb: LID, spin }]);
      const o = outlineAt(f, [300, 180], 30)!;
      expect(Math.hypot(o.x - 300, o.y - 180)).toBeLessThan(0.4);
    }
  });
  it('bridges the part of the outline outside the frame', () => {
    const f = scene([{ x: 30, y: 180, r: 25, rgb: RED }]);
    const o = outlineAt(f, [30, 180], 25)!;
    expect(Math.hypot(o.x - 30, o.y - 180)).toBeLessThan(1);
  });
  it('the centroid of a circle drawn round a point off its centre is the circle’s centre', () => {
    // A circle of radius 10 centred at (3, -2), as distances along 48 rays from the origin.
    const radii = Array.from({ length: 48 }, (_, k) => {
      const t = (2 * Math.PI * k) / 48;
      const b = 3 * Math.cos(t) - 2 * Math.sin(t);
      return b + Math.sqrt(b * b - (9 + 4 - 100));
    });
    const c = polygonCentroid(radii)!;
    expect(c[0]).toBeCloseTo(3, 1);
    expect(c[1]).toBeCloseTo(-2, 1);
  });
});

describe('centreObject', () => {
  it.each([6, 11, 20, 40])('moves a tap off the centre of a ball of radius %i to its centre', (r) => {
    for (const noise of [3, 25]) {
      const f = scene([{ x: 300.3, y: 180.6, r, rgb: RED }], { noise });
      for (const [u, v] of [[0, 0], [0.6, -0.3], [-0.4, 0.4], [0, 0.6]]) {
        const c = centreObject(f, [300.3 + u! * r, 180.6 + v! * r])!;
        expect(Math.hypot(c.at[0] - 300.3, c.at[1] - 180.6)).toBeLessThan(0.3);
        expect(Math.abs(c.r - r)).toBeLessThan(Math.max(1.5, 0.1 * r));
      }
    }
  });
  it('leaves a tap on something that is not round', () => {
    const box = (w: number, h: number) => scene([], { background: (x, y) => (Math.abs(x - 300) < w && Math.abs(y - 180) < h ? [40, 60, 200] : [130, 130, 120]) });
    for (const [w, h] of [[12, 12], [20, 20], [30, 10], [40, 6]]) for (const at of [[300, 180], [304, 178]] as Point[]) expect(centreObject(box(w!, h!), at)).toBeNull();
  });
  it('leaves a tap on the background', () => {
    for (const at of [[300, 180], [100, 100], [500, 250]] as Point[]) expect(centreObject(scene([]), at)).toBeNull();
    // Beside a ball, not on it.
    expect(centreObject(scene([{ x: 300, y: 180, r: 12, rgb: RED }]), [318, 180])).toBeNull();
  });
  it('leaves a tap on a ball partly out of view', () => {
    for (const x of [5, 10, 630]) expect(centreObject(scene([{ x, y: 180, r: 12, rgb: RED }]), [x < 320 ? x + 3 : x - 3, 182])).toBeNull();
    // Whole, just inside the edge: centred.
    expect(centreObject(scene([{ x: 14, y: 180, r: 12, rgb: RED }]), [17, 182])).not.toBeNull();
  });
  it('finds the ball tapped, not one touching it', () => {
    const c = centreObject(scene([{ x: 300, y: 180, r: 12, rgb: RED }, { x: 324, y: 180, r: 12, rgb: RED }]), [303, 182])!;
    expect(Math.hypot(c.at[0] - 300, c.at[1] - 180)).toBeLessThan(0.5);
  });
  it('finds a small round marker on a large object, not the object', () => {
    const c = centreObject(scene([{ x: 300, y: 180, r: 60, rgb: [200, 200, 60] }, { x: 340, y: 180, r: 6, rgb: [30, 30, 160] }]), [342, 182])!;
    expect(Math.hypot(c.at[0] - 340, c.at[1] - 180)).toBeLessThan(0.5);
    expect(c.r).toBe(6);
  });
});

describe('autotrack on turning objects, following the centre of the outline', { timeout: 60_000 }, () => {
  it('follows the centre of a rolling disc, with no wobble as its markings turn', async () => {
    const rc = rolling(25, 5);
    const spin = (f: number) => (rc.pos(f)[0] - 60) / 25;
    expect(createTracker(await rc.frame(0), rc.pos(0), undefined, { centre: true })?.centred).toBe(true);
    const { res, marks } = await rollRun(rc, 80, rc.pos(0)); // 400 px: over two and a half turns
    expect(res.end).toBe('end');
    expect(marks.size).toBe(79);
    const err = [...marks.values()].map((e) => Math.hypot(e[0], e[1]));
    expect(Math.sqrt(err.reduce((s, e) => s + e * e, 0) / err.length)).toBeLessThan(0.5);
    expect(Math.max(...err)).toBeLessThan(1.2);
    expect(oncePerTurn(marks, spin, 0)).toBeLessThan(0.25);
    expect(oncePerTurn(marks, spin, 1)).toBeLessThan(0.25);
  });

  it('keeps the offset of a mark placed off the centre of a rolling disc', async () => {
    const rc = rolling(25, 5);
    const off: Point = [3.5, -2.5];
    const { marks } = await rollRun(rc, 60, [rc.pos(0)[0] + off[0], rc.pos(0)[1] + off[1]]);
    expect(marks.size).toBe(59);
    for (const e of marks.values()) expect(Math.hypot(e[0] - off[0], e[1] - off[1])).toBeLessThan(1.2);
  });

  it('stays on the axle of a wheel spinning in place', async () => {
    const frame = async (f: number) => scene([{ x: 320, y: 180, r: 30, rgb: LID, spin: 0.35 * f }], { seed: f + 1 });
    const marks: Point[] = [];
    await autotrack({ from: 0, at: [320, 180], steps: Array.from({ length: 40 }, (_, i) => i + 1), stepSize: 1, track: { centre: true }, frame, existing: () => 'none', onmark: (_, m) => marks.push([m.x, m.y]), stopped: () => false });
    expect(marks).toHaveLength(40);
    for (const m of marks) expect(Math.hypot(m[0] - 320, m[1] - 180)).toBeLessThan(0.8);
  });

  it('does not follow the outline when the object has none (a mark on the background)', () => {
    for (const at of [[300, 180], [100, 100], [500, 250], [200, 300]] as Point[]) expect(createTracker(scene([]), at, 20, { centre: true })?.centred).toBe(false);
  });

  it('is off unless asked for', async () => {
    const rc = rolling(25, 5);
    expect(createTracker(await rc.frame(0), rc.pos(0))?.centred).toBe(false);
  });
});

describe('a weak match', () => {
  it('that is not sure is a miss when it is not the object’s colour', () => {
    // A brownish ball where the red one is expected scores about 0.78: good enough for a match, not
    // sure, and about 80 from the object's colour (a blurred pendulum tip over its still dark pivot).
    const f0 = scene([{ x: 150, y: 200, r: 15, rgb: RED }], { seed: 1 });
    const brown = createTracker(f0, [150, 200], 15)!.step(scene([{ x: 156, y: 200, r: 15, rgb: [140, 70, 50] }], { seed: 2 }), [156, 200], 30);
    expect(brown.score).toBeGreaterThan(0.6);
    expect(brown.score).toBeLessThan(0.8);
    expect(brown.found).toBe(false);
    // A little darker, as in shade, is still the object.
    const shaded = createTracker(f0, [150, 200], 15)!.step(scene([{ x: 156, y: 200, r: 15, rgb: [190, 55, 40] }], { seed: 2 }), [156, 200], 30);
    expect(shaded.found).toBe(true);
  });

  it('on another track’s object of another colour still gives way to this object nearby', () => {
    // The best match is a brown ball on another track's mark; the red ball, smaller now, is the
    // runner-up: it is taken (flagged), not a gap.
    const f0 = scene([{ x: 150, y: 200, r: 15, rgb: RED }], { seed: 1 });
    const fr = scene([{ x: 150, y: 230, r: 11, rgb: RED }, { x: 190, y: 230, r: 15, rgb: [140, 70, 50] }], { seed: 2 });
    const m = createTracker(f0, [150, 200], 15)!.step(fr, [187, 230], 30, 0, 0, [[190, 230]]);
    expect(m.found).toBe(true);
    expect(Math.hypot(m.x - 150, m.y - 230)).toBeLessThan(4);
  });

  it('near the prediction that the ring test takes is not pushed aside by a weak far one', () => {
    // A noisy spinning ball, turned half a turn, scores about 0.51 where it is expected; a look-alike
    // 80 px away scores about 0.56, a little better but not a match by itself. The ball is kept,
    // flagged since a better peak was seen.
    const f0 = scene([{ x: 150, y: 200, r: 14, rgb: RED, spin: 0 }], { seed: 1 });
    const fr = scene([{ x: 150, y: 230, r: 14, rgb: RED, spin: 3 }, { x: 225, y: 240, r: 14, rgb: RED, spin: 1.8 }], { seed: 2, noise: 55 });
    const m = createTracker(f0, [150, 200], 14)!.step(fr, [150, 230], 30);
    expect(m.found).toBe(true);
    expect(m.uncertain).toBe(true);
    expect(Math.hypot(m.x - 150, m.y - 230)).toBeLessThan(2);
  });
});
