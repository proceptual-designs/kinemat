import { describe, expect, it } from 'vitest';
import { acceleration, localQuadratic5, velocity } from './kinematics';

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

  it('leaves end points undefined and never estimates at or across a gap', () => {
    // A missing mark at step 1 gives no value at step 1 (unmarked) or step 2 (would span the gap).
    const tg = [0, 1, 2, 3, 4];
    const xg = [0, NaN, 2, 3, 4];
    const v = velocity(tg, xg);
    const a = acceleration(tg, xg);
    expect(v[0]).toBeNaN();
    expect(v[1]).toBeNaN();
    expect(v[2]).toBeNaN();
    expect(v[3]).toBeCloseTo(1, 9);
    expect(v[4]).toBeNaN();
    expect(a[1]).toBeNaN();
    expect(a[2]).toBeNaN();
    expect(a[3]).toBeCloseTo(0, 9);
  });

  it('approximate a pendulum to second order in the step size', () => {
    // x = A cos(w t). Central differences have error of order (w h)^2 relative to the true value.
    const A = 0.3;
    const w = (2 * Math.PI) / 1.5; // period 1.5 s
    const h = 1 / 240;
    const tp = Array.from({ length: 361 }, (_, i) => i * h);
    const xp = tp.map((ti) => A * Math.cos(w * ti));
    const v = velocity(tp, xp);
    const acc = acceleration(tp, xp);
    const tol = A * w * (w * h) ** 2; // comfortably above the leading error term A w^3 h^2 / 6
    for (let i = 1; i < tp.length - 1; i++) {
      expect(Math.abs(v[i]! - -A * w * Math.sin(w * tp[i]!))).toBeLessThan(tol);
      expect(Math.abs(acc[i]! - -A * w * w * Math.cos(w * tp[i]!))).toBeLessThan(tol * w);
    }
  });

  it('rejects mismatched lengths', () => {
    expect(() => velocity([0, 1], [0])).toThrow();
  });
});

describe('5-point local quadratic (FR-ANL-03)', () => {
  it('recovers v and a exactly for a quadratic, even with uneven times', () => {
    const tu = [0, 0.03, 0.07, 0.1, 0.14, 0.2, 0.23, 0.27];
    const yu = tu.map((ti) => 2 + 3 * ti - 0.5 * g * ti * ti);
    const { v, a } = localQuadratic5(tu, yu);
    for (let i = 2; i < tu.length - 2; i++) {
      expect(v[i]).toBeCloseTo(3 - g * tu[i]!, 9);
      expect(a[i]).toBeCloseTo(-g, 9);
    }
    expect(v[1]).toBeNaN();
    expect(a[tu.length - 1]).toBeNaN();
  });

  it('smooths noise better than the 3-point difference', () => {
    const tn = Array.from({ length: 40 }, (_, i) => i / 30);
    const yn = tn.map((ti, i) => 0.5 * ti + 0.002 * Math.sin(i * 2.1)); // 2 mm marking jitter
    const spread = (arr: number[]) => {
      const f = arr.filter((v) => !Number.isNaN(v));
      return Math.max(...f.map((v) => Math.abs(v - 0.5)));
    };
    expect(spread(localQuadratic5(tn, yn).v)).toBeLessThan(0.7 * spread(velocity(tn, yn)));
  });

  it('never estimates across a gap', () => {
    const tg = [0, 1, 2, 3, 4, 5, 6];
    const xg = [0, 1, 2, NaN, 4, 5, 6];
    const { v } = localQuadratic5(tg, xg);
    expect(v.every(Number.isNaN)).toBe(true); // every 5-step window touches the gap
  });
});
