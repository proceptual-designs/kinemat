/**
 * Polynomial least squares (SRS FR-ANL-05). Closed form via the normal equations on a
 * centred variable for numerical stability. TODO: parameter uncertainties from the
 * scaled covariance matrix, and Levenberg-Marquardt for nonlinear models (P2).
 */

export interface PolyFit {
  /** Coefficients in ascending powers of x: y = c[0] + c[1] x + c[2] x^2 + ... */
  coefficients: number[];
  rSquared: number;
  residuals: number[];
}

export function polyfit(x: readonly number[], y: readonly number[], degree: number): PolyFit {
  if (x.length !== y.length) throw new Error('x and y must have the same length');
  if (!Number.isInteger(degree) || degree < 0) throw new Error('degree must be a non-negative integer');
  const n = x.length;
  const m = degree + 1;
  if (n < m) throw new Error(`need at least ${m} points for degree ${degree}`);

  const x0 = x.reduce((s, v) => s + v, 0) / n;
  const u = x.map((v) => v - x0);

  // Normal equations (A^T A) c = A^T y for the centred Vandermonde matrix.
  const ata: number[][] = Array.from({ length: m }, () => new Array<number>(m).fill(0));
  const aty: number[] = new Array<number>(m).fill(0);
  for (let i = 0; i < n; i++) {
    const powers = [1];
    for (let k = 1; k < 2 * m - 1; k++) powers.push(powers[k - 1]! * u[i]!);
    for (let j = 0; j < m; j++) {
      aty[j]! += y[i]! * powers[j]!;
      for (let k = 0; k < m; k++) ata[j]![k]! += powers[j + k]!;
    }
  }
  const centred = solve(ata, aty);

  const coefficients = recentre(centred, x0);
  const evaluate = (v: number) => coefficients.reduce((s, c, k) => s + c * v ** k, 0);
  const residuals = x.map((v, i) => y[i]! - evaluate(v));
  const yMean = y.reduce((s, v) => s + v, 0) / n;
  const ssRes = residuals.reduce((s, r) => s + r * r, 0);
  const ssTot = y.reduce((s, v) => s + (v - yMean) ** 2, 0);
  return { coefficients, rSquared: ssTot === 0 ? 1 : 1 - ssRes / ssTot, residuals };
}

/** Gaussian elimination with partial pivoting. */
function solve(a: number[][], b: number[]): number[] {
  const m = b.length;
  const M = a.map((row, i) => [...row, b[i]!]);
  for (let col = 0; col < m; col++) {
    let pivot = col;
    for (let r = col + 1; r < m; r++) if (Math.abs(M[r]![col]!) > Math.abs(M[pivot]![col]!)) pivot = r;
    if (Math.abs(M[pivot]![col]!) < 1e-14) throw new Error('singular system: points are not distinct enough for this degree');
    [M[col], M[pivot]] = [M[pivot]!, M[col]!];
    for (let r = col + 1; r < m; r++) {
      const f = M[r]![col]! / M[col]![col]!;
      for (let c = col; c <= m; c++) M[r]![c]! -= f * M[col]![c]!;
    }
  }
  const out = new Array<number>(m).fill(0);
  for (let r = m - 1; r >= 0; r--) {
    let s = M[r]![m]!;
    for (let c = r + 1; c < m; c++) s -= M[r]![c]! * out[c]!;
    out[r] = s / M[r]![r]!;
  }
  return out;
}

/** Convert sum c_j (x - x0)^j into ascending powers of x. */
function recentre(c: readonly number[], x0: number): number[] {
  const out = new Array<number>(c.length).fill(0);
  for (let j = 0; j < c.length; j++) {
    let binom = 1;
    for (let k = 0; k <= j; k++) {
      out[k]! += c[j]! * binom * (-x0) ** (j - k);
      binom = (binom * (j - k)) / (k + 1);
    }
  }
  return out;
}
