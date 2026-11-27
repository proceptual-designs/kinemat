import { describe, expect, it } from 'vitest';
import { polyfit } from './fit';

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

  it('rejects too few points', () => {
    expect(() => polyfit([0, 1], [0, 1], 2)).toThrow();
  });
});
