/**
 * Default estimators from SRS section 4.5. Valid for unevenly spaced times, and they
 * reduce to the usual central differences for even steps. Series may contain NaN for
 * missing marks; NaN propagates to any estimate that depends on it.
 */

/** v_i = (x_{i+1} - x_{i-1}) / (t_{i+1} - t_{i-1}). End points are NaN, and so is any step
 *  without its own mark: values exist only for marked steps (FR-ANL-02, FR-TRK-06). */
export function velocity(t: readonly number[], x: readonly number[]): number[] {
  assertSameLength(t, x);
  return x.map((xi, i) => {
    if (i === 0 || i === x.length - 1 || Number.isNaN(xi)) return NaN;
    return (x[i + 1]! - x[i - 1]!) / (t[i + 1]! - t[i - 1]!);
  });
}

/** a_i = 2/(t_{i+1}-t_{i-1}) * ((x_{i+1}-x_i)/(t_{i+1}-t_i) - (x_i-x_{i-1})/(t_i-t_{i-1})). End points are NaN. */
export function acceleration(t: readonly number[], x: readonly number[]): number[] {
  assertSameLength(t, x);
  return x.map((_, i) => {
    if (i === 0 || i === x.length - 1) return NaN;
    const forward = (x[i + 1]! - x[i]!) / (t[i + 1]! - t[i]!);
    const backward = (x[i]! - x[i - 1]!) / (t[i]! - t[i - 1]!);
    return (2 / (t[i + 1]! - t[i - 1]!)) * (forward - backward);
  });
}

function assertSameLength(t: readonly number[], x: readonly number[]): void {
  if (t.length !== x.length) throw new Error('t and x must have the same length');
}

/**
 * 5-point local quadratic (FR-ANL-03 smoothing): fit x = c0 + c1 (t - t_i) + c2 (t - t_i)^2 by
 * least squares to steps i-2..i+2 and take v = c1, a = 2 c2. Works for uneven times. NaN unless
 * all five steps are marked, so nothing is estimated across a gap; the two steps at each end are NaN.
 */
export function localQuadratic5(t: readonly number[], x: readonly number[]): { v: number[]; a: number[] } {
  assertSameLength(t, x);
  const v = new Array<number>(x.length).fill(NaN);
  const a = new Array<number>(x.length).fill(NaN);
  for (let i = 2; i < x.length - 2; i++) {
    const ts: number[] = [];
    const xs: number[] = [];
    for (let k = i - 2; k <= i + 2; k++) {
      ts.push(t[k]! - t[i]!);
      xs.push(x[k]!);
    }
    if (xs.some(Number.isNaN)) continue;
    // Normal equations for 3 parameters, solved by Cramer's rule (small and exact enough).
    let s0 = 0, s1 = 0, s2 = 0, s3 = 0, s4 = 0, y0 = 0, y1 = 0, y2 = 0;
    for (let k = 0; k < 5; k++) {
      const u = ts[k]!;
      const u2 = u * u;
      s0 += 1; s1 += u; s2 += u2; s3 += u2 * u; s4 += u2 * u2;
      y0 += xs[k]!; y1 += xs[k]! * u; y2 += xs[k]! * u2;
    }
    const det = s0 * (s2 * s4 - s3 * s3) - s1 * (s1 * s4 - s3 * s2) + s2 * (s1 * s3 - s2 * s2);
    if (Math.abs(det) < 1e-300) continue;
    const c1 = (s0 * (y1 * s4 - s3 * y2) - y0 * (s1 * s4 - s3 * s2) + s2 * (s1 * y2 - y1 * s2)) / det;
    const c2 = (s0 * (s2 * y2 - y1 * s3) - s1 * (s1 * y2 - y1 * s2) + y0 * (s1 * s3 - s2 * s2)) / det;
    v[i] = c1;
    a[i] = 2 * c2;
  }
  return { v, a };
}
