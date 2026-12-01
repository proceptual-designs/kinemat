import { describe, expect, it } from 'vitest';
import type { Axes, Calibration, Point } from '../project/schema';
import {
  angleOf,
  defaultCalibration,
  gridStep,
  cleanUnit,
  normaliseAngle,
  pixelsPerUnit,
  pointAt,
  snapAngle,
  stepAngle,
  worldFrame,
} from './calibration';
import { acceleration, velocity } from './kinematics';

const level: Axes = { origin: [100, 400], angleDeg: 0, grid: false };
// A 1 m stick 200 px long: 200 px per metre.
const stick: Calibration = { a: [50, 500], b: [250, 500], length: { value: 1, unit: 'm' } };

describe('scale', () => {
  it('is image pixels per unit of the stick, in whatever unit it is given', () => {
    expect(pixelsPerUnit(stick)).toBeCloseTo(200, 9);
    expect(pixelsPerUnit({ ...stick, length: { value: 50, unit: 'cm' } })).toBeCloseTo(4, 9);
    expect(pixelsPerUnit({ ...stick, length: { value: 250, unit: 'mm' } })).toBeCloseTo(0.8, 9);
    expect(pixelsPerUnit({ ...stick, length: { value: 40, unit: 'in' } })).toBeCloseTo(5, 9);
    expect(pixelsPerUnit({ ...stick, length: { value: 4, unit: 'tiles' } })).toBeCloseTo(50, 9);
    // A tilted stick: a 3-4-5 triangle, 500 px long.
    expect(pixelsPerUnit({ a: [0, 0], b: [300, 400], length: { value: 2, unit: 'ft' } })).toBeCloseTo(250, 9);
  });

  it('gives no scale for a missing, zero-length or unusable stick', () => {
    expect(pixelsPerUnit(undefined)).toBeNull();
    expect(pixelsPerUnit({ ...stick, b: stick.a })).toBeNull();
    expect(pixelsPerUnit({ ...stick, length: { value: 0, unit: 'm' } })).toBeNull();
    expect(pixelsPerUnit({ ...stick, length: { value: -1, unit: 'm' } })).toBeNull();
    expect(pixelsPerUnit({ ...stick, length: { value: Number.NaN, unit: 'm' } })).toBeNull();
    expect(pixelsPerUnit({ ...stick, length: { value: 1, unit: '' } })).toBeNull();
    expect(pixelsPerUnit({ ...stick, length: { value: 1, unit: 'px' } })).toBeNull();
  });
});

describe('cleanUnit', () => {
  it('tidies a typed unit name', () => {
    expect(cleanUnit('  body   lengths ')).toBe('body lengths');
    expect(cleanUnit('tiles')).toBe('tiles');
  });

  it('refuses names that could not be a length unit', () => {
    expect(cleanUnit('   ')).toBeNull();
    expect(cleanUnit('PX')).toBeNull();
    expect(cleanUnit('s')).toBeNull();
    expect(cleanUnit('x'.repeat(17))).toBeNull();
    expect(cleanUnit('a\u0007b')).toBeNull();
    expect(cleanUnit('=1+1')).toBeNull();
    expect(cleanUnit('tiles\u202E')).toBeNull(); // a right-to-left override
    expect(cleanUnit('2 m')).toBeNull();
    expect(cleanUnit('µm')).toBe('µm');
    expect(cleanUnit('m2')).toBeNull();
    expect(cleanUnit('km/h')).toBeNull();
    expect(cleanUnit('m^2')).toBeNull();
    expect(cleanUnit("hand's-widths")).toBe("hand's-widths");
  });

  it('spells a standard unit the standard way, whatever its case', () => {
    expect(cleanUnit('CM')).toBe('cm');
    expect(cleanUnit('M')).toBe('m');
    expect(cleanUnit('Ft')).toBe('ft');
  });
});

describe('world coordinates', () => {
  it('put the origin at (0, 0) and +y up the screen (FR-CAL-03)', () => {
    const w = worldFrame(level, stick);
    expect(w.unit).toBe('m');
    expect(w.toWorld([100, 400])).toEqual([0, 0]);
    const right = w.toWorld([300, 400]);
    expect(right[0]).toBeCloseTo(1, 9);
    expect(right[1]).toBeCloseTo(0, 9);
    const up = w.toWorld([100, 200]); // 200 px higher on screen
    expect(up[0]).toBeCloseTo(0, 9);
    expect(up[1]).toBeCloseTo(1, 9);
  });

  it('turn with the axes: +x at 90 degrees points up the screen, +y points left', () => {
    const w = worldFrame({ ...level, angleDeg: 90 }, stick);
    const up = w.toWorld([100, 200]);
    expect(up[0]).toBeCloseTo(1, 9);
    expect(up[1]).toBeCloseTo(0, 9);
    const left = w.toWorld([-100, 400]);
    expect(left[0]).toBeCloseTo(0, 9);
    expect(left[1]).toBeCloseTo(1, 9);
  });

  it('turn by 30 degrees exactly', () => {
    const w = worldFrame({ ...level, angleDeg: 30 }, stick);
    const p = pointAt(level.origin, 30, 200); // 1 m along +x
    const q = pointAt(level.origin, 120, 400); // 2 m along +y
    const pw = w.toWorld(p);
    const qw = w.toWorld(q);
    expect(pw[0]).toBeCloseTo(1, 9);
    expect(pw[1]).toBeCloseTo(0, 9);
    expect(qw[0]).toBeCloseTo(0, 9);
    expect(qw[1]).toBeCloseTo(2, 9);
  });

  it('round-trip back to the same image pixel', () => {
    const w = worldFrame({ origin: [321.5, 77.25], angleDeg: -37.5, grid: false }, { ...stick, length: { value: 37, unit: 'cm' } });
    for (const p of [[0, 0], [1920, 1080], [400.125, 999.875]] as Point[]) {
      const back = w.toImage(w.toWorld(p));
      expect(back[0]).toBeCloseTo(p[0], 9);
      expect(back[1]).toBeCloseTo(p[1], 9);
    }
  });

  it("are in the stick's own unit, not converted to metres", () => {
    const w = worldFrame(level, { ...stick, length: { value: 100, unit: 'cm' } });
    expect(w.unit).toBe('cm');
    const right = w.toWorld([300, 400]);
    expect(right[0]).toBeCloseTo(100, 9);
    const f = worldFrame(level, { ...stick, length: { value: 3.25, unit: 'ft' } });
    expect(f.unit).toBe('ft');
    expect(f.toWorld([300, 400])[0]).toBeCloseTo(3.25, 9);
  });

  it('are in pixels on the axes until the stick gives a scale', () => {
    const w = worldFrame(level);
    expect(w.unit).toBe('px');
    expect(w.toWorld([110, 380])).toEqual([10, 20]);
  });
});

describe('AT-04: changing the calibration length by k', () => {
  it('scales positions, velocities and accelerations by k and leaves marks alone', () => {
    // A thrown ball, marked in image pixels every 1/30 s.
    const t = Array.from({ length: 12 }, (_, i) => i / 30);
    const marks: Point[] = t.map((ti) => [100 + 300 * ti, 400 - (500 * ti - 0.5 * 1962 * ti * ti)]);
    const frozen = JSON.stringify(marks);
    const axes: Axes = { origin: [100, 400], angleDeg: 12, grid: false };

    const series = (cal: Calibration) => {
      const w = worldFrame(axes, cal);
      const xy = marks.map((m) => w.toWorld(m));
      const x = xy.map((p) => p[0]);
      const y = xy.map((p) => p[1]);
      return { x, y, vx: velocity(t, x), vy: velocity(t, y), ax: acceleration(t, x), ay: acceleration(t, y) };
    };
    const base = series(stick);
    for (const k of [2, 0.37, 10]) {
      const scaled = series({ ...stick, length: { ...stick.length, value: stick.length.value * k } });
      for (const key of ['x', 'y', 'vx', 'vy', 'ax', 'ay'] as const) {
        base[key].forEach((v, i) => {
          if (Number.isNaN(v)) expect(scaled[key][i]).toBeNaN();
          else expect(scaled[key][i]).toBeCloseTo(v * k, 9);
        });
      }
    }
    expect(JSON.stringify(marks)).toBe(frozen);
  });

  it('recovers g from a level stick (sanity check on the whole chain)', () => {
    // 1962 px/s^2 down the screen at 200 px per metre is 9.81 m/s^2 down.
    const t = Array.from({ length: 8 }, (_, i) => i / 30);
    const w = worldFrame(level, stick);
    const y = t.map((ti) => w.toWorld([100, 400 + 0.5 * 1962 * ti * ti])[1]);
    const a = acceleration(t, y);
    for (let i = 1; i < t.length - 1; i++) expect(a[i]).toBeCloseTo(-9.81, 9);
  });
});

describe('angles', () => {
  it('normalise into (-180, 180]', () => {
    expect(normaliseAngle(0)).toBe(0);
    expect(normaliseAngle(180)).toBe(180);
    expect(normaliseAngle(-180)).toBe(180);
    expect(normaliseAngle(270)).toBe(-90);
    expect(normaliseAngle(-450)).toBe(-90);
    expect(Object.is(normaliseAngle(-360), 0)).toBe(true);
  });

  it('snap to 5 degree steps', () => {
    expect(snapAngle(12.4)).toBe(10);
    expect(snapAngle(12.6)).toBe(15);
    expect(snapAngle(-2.4)).toBe(0);
    expect(snapAngle(178)).toBe(180);
    expect(snapAngle(-178)).toBe(180);
    expect(snapAngle(44, 1)).toBe(44);
  });

  it('step to the next multiple in the direction of travel', () => {
    expect(stepAngle(7.3, -1)).toBe(5);
    expect(stepAngle(7.3, 1)).toBe(10);
    expect(stepAngle(2.5, 1)).toBe(5);
    expect(stepAngle(2.5, -1)).toBe(0);
    expect(stepAngle(10, 1)).toBe(15);
    expect(stepAngle(10, -1)).toBe(5);
    expect(stepAngle(180, 1)).toBe(-175);
    expect(stepAngle(-180, -1)).toBe(175);
    expect(stepAngle(20, 1, 15)).toBe(30);
  });

  it('measure direction anticlockwise on screen, and pointAt goes back', () => {
    const o: Point = [10, 10];
    expect(angleOf(o, [20, 10])).toBeCloseTo(0, 9);
    expect(angleOf(o, [10, 0])).toBeCloseTo(90, 9); // up the screen
    expect(angleOf(o, [0, 10])).toBeCloseTo(180, 9);
    expect(angleOf(o, [10, 20])).toBeCloseTo(-90, 9);
    const p = pointAt(o, 37, 50);
    expect(angleOf(o, p)).toBeCloseTo(37, 9);
  });
});

describe('defaults and grid', () => {
  it('starts the stick level across the frame at 1 m', () => {
    const c = defaultCalibration(1920, 1080);
    expect(c.a[1]).toBe(c.b[1]);
    expect(c.b[0] - c.a[0]).toBeCloseTo(768, 9);
    expect(c.length).toEqual({ value: 1, unit: 'm' });
  });

  it('picks a 1-2-5 grid spacing at least 40 screen px apart', () => {
    // 200 px per metre shown at half size: 100 screen px per metre, so 0.5 m is 50 px.
    expect(gridStep(200, 0.5)).toBeCloseTo(0.5, 12);
    expect(gridStep(200, 0.2)).toBeCloseTo(1, 12); // 40 px per metre: 1 m is exactly 40 px
    expect(gridStep(200, 0.15)).toBeCloseTo(2, 12); // 30 px per metre: 1 m is too close, 2 m is 60 px
    expect(gridStep(1, 1)).toBe(50); // uncalibrated: pixels
    expect(gridStep(1000, 1)).toBeCloseTo(0.05, 12);
    expect(gridStep(0, 1)).toBe(1);
  });
});
