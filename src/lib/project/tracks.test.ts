import { describe, expect, it } from 'vitest';
import type { Clip, Track } from './schema';
import {
  dropCheck,
  mergeChecks,
  runChecks,
  withChecks,
  MAX_TRACKS,
  TRACK_STYLES,
  TRACK_COLOURS,
  MARKER_SHAPES,
  fillGaps,
  gapFrames,
  getMark,
  imageSeries,
  lastStep,
  markedSteps,
  marksOutsideClip,
  nearestStep,
  newTrack,
  removeMark,
  setMark,
  trackStyle,
} from './tracks';

const clip: Clip = { start: 10, end: 30, step: 2, fps: null, t0Step: 0 };
const pts = Array.from({ length: 40 }, (_, i) => i * 40_000); // exactly 25 fps, so steps are evenly spaced

function track(marks: Record<string, [number, number]> = {}): Track {
  return { id: 't', name: 'ball', colour: '#E69F00', marks, overlays: { trail: true, velocity: false, acceleration: false } };
}

function luminance(hex: string): number {
  const c = [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16) / 255).map((v) => (v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4));
  return 0.2126 * c[0]! + 0.7152 * c[1]! + 0.0722 * c[2]!;
}

describe('track styles', () => {
  it('has 8 distinct colours and shapes (FR-TRK-01, NFR-A11Y-04)', () => {
    expect(MAX_TRACKS).toBe(8);
    expect(new Set(TRACK_STYLES.map((s) => s.colour)).size).toBe(8);
    expect(new Set(TRACK_STYLES.map((s) => s.shape)).size).toBe(8);
  });

  it('icon inks reach 3:1 on a white panel (WCAG 1.4.11)', () => {
    for (const s of TRACK_STYLES) expect((1.05 / (luminance(s.ink) + 0.05))).toBeGreaterThanOrEqual(3);
  });

  it('new tracks take the first unused style, up to 8', () => {
    const tracks: Track[] = [];
    for (let i = 0; i < 8; i++) tracks.push(newTrack(tracks, `t${i}`, `Object ${i + 1}`)!);
    expect(tracks.map((t) => trackStyle(t).shape)).toEqual(TRACK_STYLES.map((s) => s.shape));
    expect(newTrack(tracks, 'x', 'too many')).toBeNull();
    // A deleted track's style is reused.
    const fewer = tracks.filter((t) => t.id !== 't2');
    expect(newTrack(fewer, 'y', 'again')!.colour).toBe(TRACK_STYLES[2]!.colour);
  });
});

describe('marks', () => {
  it('are set and removed without changing the original (sub-pixel floats kept)', () => {
    const a = track();
    const b = setMark(a, 12, [100.25, 50.125]);
    expect(getMark(a, 12)).toBeUndefined();
    expect(getMark(b, 12)).toEqual([100.25, 50.125]);
    expect(getMark(removeMark(b, 12), 12)).toBeUndefined();
    expect(getMark(b, 12)).toEqual([100.25, 50.125]);
  });

  it('a mark keyed "constructor" or similar is not invented', () => {
    expect(getMark(track(), Number('NaN'))).toBeUndefined();
  });

  it('counts marked steps and finds gaps only between the first and last mark', () => {
    // Steps: 10 12 14 16 18 20 ... 30. Marked 12, 14, 18, 22; 11 is off-step; 40 is outside.
    const tr = track({ '11': [0, 0], '12': [1, 1], '14': [2, 2], '18': [4, 4], '22': [6, 6], '40': [9, 9] });
    expect(markedSteps(tr, clip)).toEqual([12, 14, 18, 22]);
    expect(gapFrames(tr, clip)).toEqual([16, 20]);
    expect(marksOutsideClip(tr, clip)).toEqual([11, 40]);
    expect(gapFrames(track(), clip)).toEqual([]);
  });

  it('fills gaps by linear interpolation in time', () => {
    const tr = track({ '12': [0, 100], '18': [30, 70], '20': [40, 60] });
    const { track: filled, added } = fillGaps(tr, clip, pts);
    expect(added).toBe(2);
    expect(getMark(filled, 14)![0]).toBeCloseTo(10, 6);
    expect(getMark(filled, 14)![1]).toBeCloseTo(90, 6);
    expect(getMark(filled, 16)![0]).toBeCloseTo(20, 6);
    expect(getMark(filled, 10)).toBeUndefined(); // nothing before the first mark
    expect(gapFrames(filled, clip)).toEqual([]);
  });

  it('finds the nearest step and the last step', () => {
    expect(nearestStep(clip, 0)).toBe(10);
    expect(nearestStep(clip, 15)).toBe(14);
    expect(nearestStep(clip, 99)).toBe(30);
    expect(lastStep({ ...clip, end: 29 })).toBe(28);
  });
});

describe('image series', () => {
  it('recovers velocity and acceleration of uniformly accelerated motion in pixels', () => {
    // x = 5 + 120 t, y = 200 + 300 t^2 (down the image), marked on every step.
    const marks: Record<string, [number, number]> = {};
    for (let f = 10; f <= 30; f += 2) {
      const t = (pts[f]! - pts[10]!) / 1e6;
      marks[String(f)] = [5 + 120 * t, 200 + 300 * t * t];
    }
    const s = imageSeries(track(marks), clip, pts);
    expect(s.frames.length).toBe(11);
    for (let i = 1; i < 10; i++) {
      expect(s.vx[i]).toBeCloseTo(120, 3);
      expect(s.ay[i]).toBeCloseTo(600, 1);
    }
    expect(s.vx[0]).toBeNaN();
  });
});

describe('track colours and markers chosen by the student', () => {
  it('keeps the default pair for a track with no shape, and the chosen shape otherwise', () => {
    expect(trackStyle({ colour: TRACK_STYLES[1]!.colour })).toEqual(TRACK_STYLES[1]);
    expect(trackStyle({ colour: TRACK_STYLES[1]!.colour, shape: 'cross' }).shape).toBe('cross');
    expect(trackStyle({ colour: TRACK_STYLES[1]!.colour, shape: 'blob' }).shape).toBe(TRACK_STYLES[1]!.shape);
  });
  it('draws an added colour (red) in its own ink, as a circle unless a shape is chosen', () => {
    const red = TRACK_COLOURS.find((c) => c.name === 'red')!;
    expect(trackStyle({ colour: red.colour })).toEqual({ colour: red.colour, ink: red.ink, shape: 'circle' });
    expect(trackStyle({ colour: red.colour, shape: 'square' }).shape).toBe('square');
  });
  it('offers distinct named colours, inks readable on white (3:1), and every shape', () => {
    expect(new Set(TRACK_COLOURS.map((c) => c.colour.toLowerCase())).size).toBe(TRACK_COLOURS.length);
    expect(new Set(TRACK_COLOURS.map((c) => c.name)).size).toBe(TRACK_COLOURS.length);
    for (const c of TRACK_COLOURS) expect(1.05 / (luminance(c.ink) + 0.05)).toBeGreaterThanOrEqual(3);
    for (const s of TRACK_STYLES) expect(TRACK_COLOURS.some((c) => c.colour === s.colour)).toBe(true);
    expect(new Set(MARKER_SHAPES).size).toBe(8);
  });
  it('gives a new track a colour and marker no other track has, even after recolouring', () => {
    const one = newTrack([], 'a', 'A')!; // orange circle
    const red = { ...one, colour: TRACK_COLOURS.find((c) => c.name === 'red')!.colour }; // red, still a circle
    const two = newTrack([red], 'b', 'B')!;
    expect(trackStyle(two).shape).not.toBe(trackStyle(red).shape);
    expect(trackStyle(two).colour).not.toBe(trackStyle(red).colour);
    // Eight tracks with all the markers taken in a scrambled way: each new one still differs.
    const tracks = [red];
    for (let i = 0; i < 7; i++) tracks.push(newTrack(tracks, `t${i}`, `T${i}`)!);
    expect(new Set(tracks.map((t) => trackStyle(t).shape)).size).toBe(8);
    expect(newTrack(tracks, 'z', 'too many')).toBeNull();
  });
});

describe('marks to check (FR-TRK-09)', () => {
  const tr = { id: 't', name: 'ball', colour: '#000', marks: { '1': [0, 0], '2': [1, 1] }, overlays: { trail: true, velocity: false, acceleration: false } } as Track;
  it('sets and drops flags, leaving the field out when empty', () => {
    const a = withChecks(tr, [1, 2]);
    expect(a.check).toEqual([1, 2]);
    expect(dropCheck(a, 1).check).toEqual([2]);
    expect('check' in dropCheck(dropCheck(a, 1), 2)).toBe(false);
    expect(dropCheck(tr, 1)).toBe(tr);
  });
  it('undo takes the flags of changed marks from the restored state, others as they are now', () => {
    // Now: 3 checked off, 5 flagged; restored: 3, 7 flagged; marks 3 and 5 unchanged, 7 changed.
    expect(mergeChecks([5], [3, 7], (f) => f !== 7)).toEqual([5, 7]);
    expect(mergeChecks([5, 7], [3], (f) => f !== 7)).toEqual([5]);
  });
  it("a run keeps earlier flags it did not search and flags only its own unsure marks", () => {
    // Saved flags 10, 20 and 50; the run searched 50 to 53, marked 50 to 52 (unsure on 52), and
    // the student's mark on 53 stopped it.
    const searched = new Set([50, 51, 52, 53]);
    expect(runChecks([10, 20, 50], searched, new Set([52]), (f) => f <= 52)).toEqual([10, 20, 52]);
    // An undo during the run took its marks back (none are the run's now): the flags as they are.
    expect(runChecks([10, 20, 50], searched, new Set([52]), () => false)).toEqual([10, 20, 50]);
  });
});
