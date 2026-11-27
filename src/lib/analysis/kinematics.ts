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
