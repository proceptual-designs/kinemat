import { describe, expect, it } from 'vitest';
import { evaluatePoly, formatPM, polyfit, residualPattern } from './fit';

const t = Array.from({ length: 21 }, (_, i) => 0.2 + i * 0.05);

describe('polyfit', () => {
  it('recovers a quadratic exactly', () => {
    const y = t.map((v) => 2 + 3 * v - 4.9 * v * v);
    const fit = polyfit(t, y, 2);
    expect(fit.coefficients[0]).toBeCloseTo(2, 8);
    expect(fit.coefficients[1]).toBeCloseTo(3, 8);
    expect(fit.coefficients[2]).toBeCloseTo(-4.9, 8);
    expect(fit.rSquared).toBeCloseTo(1, 12);
  });

  it('fits a line through noisy data with R squared below 1', () => {
    const noise = [0.02, -0.03, 0.01, -0.02, 0.03];
    const x = [0, 1, 2, 3, 4];
    const y = x.map((v, i) => 1 + 2 * v + noise[i]!);
    const fit = polyfit(x, y, 1);
    expect(fit.coefficients[1]).toBeCloseTo(2, 1);
    expect(fit.rSquared).toBeLessThan(1);
    expect(fit.rSquared).toBeGreaterThan(0.99);
  });

  it('refuses x values that differ only by rounding', () => {
    const x = [0.8, 0.8000000000000002, 0.7999999999999998, 0.8, 0.8000000000000003];
    expect(() => polyfit(x, [1, 2, 3, 4, 5], 1)).toThrow(/not distinct/);
    expect(polyfit(x, [1, 2, 3, 4, 5], 0).coefficients[0]).toBeCloseTo(3, 12); // a constant is fine
  });

  it('rejects too few points', () => {
    expect(() => polyfit([0, 1], [0, 1], 2)).toThrow();
  });
});

describe('polyfit uncertainties (FR-ANL-05)', () => {
  // Deterministic "noise" with zero mean and a known spread.
  const noise = (i: number) => 0.01 * Math.sin(i * 12.9898) * 1.7;

  it('are zero (to rounding) for exact data and NaN with no degrees of freedom', () => {
    const y = t.map((v) => 2 + 3 * v - 4.9 * v * v);
    const fit = polyfit(t, y, 2);
    for (const se of fit.uncertainties) expect(se).toBeLessThan(1e-9);
    expect(fit.dof).toBe(18);
    const three = polyfit([0, 1, 2], [1, 2, 5], 2);
    expect(three.uncertainties.every(Number.isNaN)).toBe(true);
  });

  it('match the textbook straight-line formulas', () => {
    const x = [0, 1, 2, 3, 4, 5, 6, 7];
    const y = x.map((v, i) => 1 + 2 * v + noise(i));
    const fit = polyfit(x, y, 1);
    const n = x.length;
    const mx = x.reduce((a, b) => a + b) / n;
    const sxx = x.reduce((a, v) => a + (v - mx) ** 2, 0);
    const s2 = fit.residuals.reduce((a, r) => a + r * r, 0) / (n - 2);
    expect(fit.uncertainties[1]).toBeCloseTo(Math.sqrt(s2 / sxx), 12);
    expect(fit.uncertainties[0]).toBeCloseTo(Math.sqrt(s2 * (1 / n + (mx * mx) / sxx)), 12);
  });

  it('stay well conditioned for degree 4 on pixel-sized x', () => {
    const x = Array.from({ length: 30 }, (_, i) => 400 + i * 25);
    const y = x.map((v) => 3 - 0.5 * v + 2e-4 * v * v - 1e-7 * v ** 3 + 1e-11 * v ** 4);
    const fit = polyfit(x, y, 4);
    expect(fit.coefficients[4]! / 1e-11).toBeCloseTo(1, 5);
    expect(fit.coefficients[1]).toBeCloseTo(-0.5, 5);
  });

  it('cover the true value about as often as one standard error should', () => {
    // 200 noisy quadratics with known acceleration: |a - true| < se for roughly 68 % of them.
    let inside = 0;
    let seed = 7;
    const rand = () => ((seed = (seed * 16807) % 2147483647) / 2147483647) - 0.5;
    const gauss = () => rand() + rand() + rand() + rand() + rand() + rand(); // sd about 0.707
    for (let k = 0; k < 200; k++) {
      const y = t.map((v) => 1 + 2 * v - 4.9 * v * v + 0.01 * gauss());
      const f = polyfit(t, y, 2);
      if (Math.abs(f.coefficients[2]! + 4.9) < f.uncertainties[2]!) inside++;
    }
    expect(inside).toBeGreaterThan(120);
    expect(inside).toBeLessThan(160);
  });
});

describe('evaluatePoly', () => {
  it('evaluates ascending coefficients', () => {
    expect(evaluatePoly([1, 2, 3], 2)).toBe(17);
    expect(evaluatePoly([], 5)).toBe(0);
  });
});

describe('residualPattern', () => {
  it('flags long runs of one sign, not random scatter', () => {
    const curved = Array.from({ length: 16 }, (_, i) => (i - 7.5) ** 2 - 20);
    expect(residualPattern(curved)).toBe(true);
    const scatter = [1, -1, 1, 1, -1, 1, -1, -1, 1, -1, 1, -1, -1, 1, -1, 1];
    expect(residualPattern(scatter)).toBe(false);
    expect(residualPattern([1, -1, 1])).toBe(false);
  });
});

describe('formatPM', () => {
  it('rounds the value to the uncertainty\'s decimal place', () => {
    expect(formatPM(-9.8123, 0.0456, 2)).toBe('−9.812 ± 0.046');
    expect(formatPM(-9.8123, 0.0456, 1)).toBe('−9.81 ± 0.05');
    expect(formatPM(1234.5, 37, 1)).toBe('1230 ± 40');
    expect(formatPM(0.5, Number.NaN)).toBe('0.5');
    expect(formatPM(-0.0001, 0.02, 1)).toBe('0.00 ± 0.02');
    expect(formatPM(2.4, 0.0996, 1)).toBe('2.4 ± 0.1'); // rounds up to one figure, not 0.10
    expect(formatPM(-4.9, 1e-15, 2)).toBe('−4.9 ± 0'); // exact data
    expect(formatPM(0.5, -1)).toBe('0.5');
  });
});
