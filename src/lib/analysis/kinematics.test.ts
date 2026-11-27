import { describe, expect, it } from 'vitest';
import { acceleration, velocity } from './kinematics';

const g = 9.81;
const t = Array.from({ length: 11 }, (_, i) => i * 0.1);
const y = t.map((ti) => 2 + 3 * ti - 0.5 * g * ti * ti); // y = 2 + 3t - g t^2 / 2

describe('central-difference estimators', () => {
  it('recover v = 3 - g t exactly for a quadratic', () => {
    const v = velocity(t, y);
    for (let i = 1; i < t.length - 1; i++) expect(v[i]).toBeCloseTo(3 - g * t[i]!, 9);
  });

  it('recover a = -g exactly for a quadratic', () => {
    const a = acceleration(t, y);
    for (let i = 1; i < t.length - 1; i++) expect(a[i]).toBeCloseTo(-g, 9);
  });

  it('works for unevenly spaced times', () => {
    const tu = [0, 0.1, 0.25, 0.3, 0.5];
    const yu = tu.map((ti) => 1 + 2 * ti - 4 * ti * ti);
    // For y = c + b t + a t^2 the two-sided difference equals b + a (t[i+1] + t[i-1]);
    // it only equals the slope at t[i] when the neighbours are symmetric.
    expect(velocity(tu, yu)[2]).toBeCloseTo(2 + -4 * (0.3 + 0.1), 9);
    expect(acceleration(tu, yu)[2]).toBeCloseTo(-8, 9);
  });

  it('leaves end points undefined and propagates missing marks', () => {
    const v = velocity([0, 1, 2, 3], [0, NaN, 2, 3]);
    expect(v[0]).toBeNaN();
    expect(v[1]).toBeCloseTo(1, 9);
    expect(v[2]).toBeNaN();
  });

  it('rejects mismatched lengths', () => {
    expect(() => velocity([0, 1], [0])).toThrow();
  });
});
