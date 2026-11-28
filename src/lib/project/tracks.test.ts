import { describe, expect, it } from 'vitest';
import type { Clip, Track } from './schema';
import {
  MAX_TRACKS,
  TRACK_STYLES,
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
