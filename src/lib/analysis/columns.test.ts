import { describe, expect, it } from 'vitest';
import type { Axes, Calibration, Clip, Track } from '../project/schema';
import { asEstimator, axisBounds, coefficientDim, COLUMN_DIMS, niceTicks, trackTable, unitText } from './columns';
import { polyfit } from './fit';

const pts = Array.from({ length: 60 }, (_, i) => Math.round((i * 1e6) / 30));
const clip: Clip = { start: 0, end: 30, step: 1, fps: null, t0Step: 0 };
const axes: Axes = { origin: [100, 900], angleDeg: 0, grid: false };
const cal: Calibration = { a: [0, 1000], b: [500, 1000], length: { value: 1, unit: 'm' } }; // 500 px per metre

/** A ball thrown up and right: x = 0.8 t, y = 3 t - 4.9 t^2 (metres), marked in image pixels. */
function thrown(skip: number[] = []): Track {
  const marks: Record<string, [number, number]> = {};
  for (let f = 0; f <= 30; f++) {
    if (skip.includes(f)) continue;
    const t = pts[f]! / 1e6;
    marks[String(f)] = [100 + 500 * (0.8 * t), 900 - 500 * (3 * t - 4.9 * t * t)];
  }
  return { id: 'b', name: 'ball', colour: '#E69F00', marks, overlays: { trail: true, velocity: false, acceleration: false } };
}

describe('asEstimator', () => {
  it('reads a saved estimator; absent or unknown is 3-point', () => {
    expect(asEstimator('quadratic5')).toBe('quadratic5');
    expect(asEstimator('central3')).toBe('central3');
    expect(asEstimator(undefined)).toBe('central3');
    expect(asEstimator('none')).toBe('central3');
  });
});

describe('trackTable', () => {
  it('gives world positions, velocities and accelerations in metres and seconds (FR-ANL-02)', () => {
    const tab = trackTable(thrown(), clip, pts, axes, cal);
    expect(tab.unit).toBe('m');
    const i = 15;
    const t = tab.cols.t[i]!;
    expect(tab.cols.x[i]).toBeCloseTo(0.8 * t, 9);
    expect(tab.cols.y[i]).toBeCloseTo(3 * t - 4.9 * t * t, 9);
    expect(tab.cols.vx[i]).toBeCloseTo(0.8, 6);
    expect(tab.cols.vy[i]).toBeCloseTo(3 - 9.8 * t, 6);
    expect(tab.cols.ay[i]).toBeCloseTo(-9.8, 4);
    expect(tab.cols.v[i]).toBeCloseTo(Math.hypot(0.8, 3 - 9.8 * t), 6);
    expect(tab.cols.a[i]).toBeCloseTo(9.8, 4);
    expect(tab.cols.d[0]).toBe(0);
    expect(tab.cols.d[2]).toBeGreaterThan(tab.cols.d[1]!);
  });

  it('the 5-point estimator agrees on exact motion', () => {
    const tab = trackTable(thrown(), clip, pts, axes, cal, 'quadratic5');
    expect(tab.cols.ay[10]).toBeCloseTo(-9.8, 4);
    expect(tab.cols.vx[1]).toBeNaN();
  });

  it('leaves gaps empty and stops the distance travelled at a gap', () => {
    const tab = trackTable(thrown([10]), clip, pts, axes, cal);
    expect(tab.cols.x[10]).toBeNaN();
    expect(tab.cols.vy[9]).toBeNaN();
    expect(tab.cols.vy[11]).toBeNaN();
    expect(tab.cols.d[9]).toBeGreaterThan(0);
    expect(tab.cols.d[11]).toBeNaN();
  });

  it('is in pixels on the axes without a stick', () => {
    const tab = trackTable(thrown(), clip, pts, axes, undefined);
    expect(tab.unit).toBe('px');
    expect(tab.cols.ay[15]).toBeCloseTo(-9.8 * 500, 1);
  });
});

describe('AT-03: quadratic fit recovers a known acceleration', () => {
  it('to 0.1 % from exactly placed marks', () => {
    const tab = trackTable(thrown(), clip, pts, axes, cal);
    const fit = polyfit(tab.cols.t, tab.cols.y, 2);
    const a = 2 * fit.coefficients[2]!;
    expect(Math.abs(a / -9.8 - 1)).toBeLessThan(0.001);
  });

  it('within its uncertainty from marks with half-pixel rounding', () => {
    const tr = thrown();
    for (const k of Object.keys(tr.marks)) tr.marks[k] = tr.marks[k]!.map((v) => Math.round(v * 2) / 2) as [number, number];
    const tab = trackTable(tr, clip, pts, axes, cal);
    const fit = polyfit(tab.cols.t, tab.cols.y, 2);
    const a = 2 * fit.coefficients[2]!;
    expect(Math.abs(a + 9.8)).toBeLessThan(3 * 2 * fit.uncertainties[2]!);
    expect(Math.abs(a / -9.8 - 1)).toBeLessThan(0.01);
  });
});

describe('units', () => {
  it('formats dimensions', () => {
    expect(unitText(COLUMN_DIMS.ay, 'm')).toBe('m/s²');
    expect(unitText(COLUMN_DIMS.t, 'm')).toBe('s');
    expect(unitText(COLUMN_DIMS.vx, 'px')).toBe('px/s');
    expect(unitText({ L: 0, T: -1 }, 'm')).toBe('1/s');
    expect(unitText({ L: -1, T: 1 }, 'm')).toBe('s/m');
    expect(unitText({ L: 0, T: 0 }, 'm')).toBe('');
  });

  it('uses the stick unit as given, bracketing a unit of several words', () => {
    expect(unitText(COLUMN_DIMS.ay, 'ft')).toBe('ft/s²');
    expect(unitText(COLUMN_DIMS.v, 'tiles')).toBe('tiles/s');
    expect(unitText(COLUMN_DIMS.v, 'body lengths')).toBe('body lengths/s');
    expect(unitText({ L: 2, T: 0 }, 'body lengths')).toBe('(body lengths)²');
    expect(unitText({ L: -1, T: 1 }, 'body lengths')).toBe('s/(body lengths)');
  });

  it('gives fit coefficient units', () => {
    // y = A + B t + C t^2: A in m, B in m/s, C in m/s^2.
    expect(unitText(coefficientDim(COLUMN_DIMS.y, COLUMN_DIMS.t, 2), 'm')).toBe('m/s²');
    // vy = A + B t: B in m/s^2.
    expect(unitText(coefficientDim(COLUMN_DIMS.vy, COLUMN_DIMS.t, 1), 'm')).toBe('m/s²');
    // y against x: slope has no unit.
    expect(unitText(coefficientDim(COLUMN_DIMS.y, COLUMN_DIMS.x, 1), 'm')).toBe('');
    expect(unitText(coefficientDim(COLUMN_DIMS.y, COLUMN_DIMS.x, 2), 'm')).toBe('1/m');
  });
});

describe('niceTicks', () => {
  it('picks round steps covering the range', () => {
    expect(niceTicks(0, 1)).toEqual({ ticks: [0, 0.2, 0.4, 0.6, 0.8, 1], step: 0.2, decimals: 1 });
    const r = niceTicks(-12, 47); // 59 / 5 = 11.8, so the step is 20
    expect(r.step).toBe(20);
    expect(r.ticks).toEqual([0, 20, 40]);
    expect(niceTicks(-12, 47, 10).ticks).toEqual([-10, 0, 10, 20, 30, 40]);
    expect(niceTicks(5, 5).ticks.length).toBeGreaterThan(1);
    expect(niceTicks(NaN, 1).ticks).toEqual([]);
  });
});

describe('axisBounds', () => {
  it('keeps data that ends at zero or below inside the plot', () => {
    expect(axisBounds([-1.2, -0.6, 0], 0.5)).toEqual([-1.5, 0]); // a drop from the origin
    expect(axisBounds([-3.1, -0.2], 1)).toEqual([-4, 0]); // free-fall vy, all negative
    expect(axisBounds([0.1, 0.9], 0.2)).toEqual([0, 1]);
  });
  it('gives a flat series a step either side', () => {
    expect(axisBounds([2, 2, 2], 0.5)).toEqual([1.5, 2.5]);
    expect(axisBounds([0, 0], 1)).toEqual([-1, 1]);
  });
});
