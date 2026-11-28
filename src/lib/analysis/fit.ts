/**
 * Polynomial least squares (FR-ANL-05) with parameter uncertainties from the scaled covariance
 * matrix (SRS section 8: s^2 (A^T A)^-1, s^2 = SS_res / (n - m)).
 *
 * The normal equations are solved on a centred and scaled variable u = (x - x0) / sx, which keeps
 * them well conditioned even for degree 4 on pixel coordinates, then mapped back to ascending
 * powers of x, covariance included.
 */

export interface PolyFit {
  /** Coefficients in ascending powers of x: y = c[0] + c[1] x + c[2] x^2 + ... */
  coefficients: number[];
  /** One standard error for each coefficient; NaN when there are no degrees of freedom. */
  uncertainties: number[];
  rSquared: number;
  residuals: number[];
  /** Degrees of freedom, n - (degree + 1). */
  dof: number;
  /** Root mean square of the residuals. */
  rms: number;
}

export function polyfit(x: readonly number[], y: readonly number[], degree: number): PolyFit {
  if (x.length !== y.length) throw new Error('x and y must have the same length');
  if (!Number.isInteger(degree) || degree < 0) throw new Error('degree must be a non-negative integer');
  const n = x.length;
  const m = degree + 1;
  if (n < m) throw new Error(`need at least ${m} points for degree ${degree}`);

  const x0 = x.reduce((s, v) => s + v, 0) / n;
  const sx = Math.max(...x.map((v) => Math.abs(v - x0)));
  // x values that differ only by rounding (a constant column) give no information about a slope;
  // scaling would magnify the rounding into a confident-looking nonsense fit.
  if (degree > 0 && !(sx > 1e-9 * Math.max(1, Math.abs(x0)))) throw new Error('singular system: points are not distinct enough for this degree');
  const u = x.map((v) => (v - x0) / (sx || 1));

  // Normal equations (A^T A) c = A^T y in u.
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
  const inv = invert(ata);
  const cu = inv.map((row) => row.reduce((s, v, k) => s + v * aty[k]!, 0));

  // Map u-coefficients to x-coefficients: c_x = T c_u (linear), so cov_x = T cov_u T^T.
  const T = toPowersOfX(m, x0, sx || 1);
  const coefficients = T.map((row) => row.reduce((s, v, j) => s + v * cu[j]!, 0));

  const evaluate = (v: number) => cu.reduce((s, c, k) => s + c * ((v - x0) / (sx || 1)) ** k, 0);
  const residuals = x.map((v, i) => y[i]! - evaluate(v));
  const yMean = y.reduce((s, v) => s + v, 0) / n;
  const ssRes = residuals.reduce((s, r) => s + r * r, 0);
  const ssTot = y.reduce((s, v) => s + (v - yMean) ** 2, 0);
  const dof = n - m;
  let uncertainties = new Array<number>(m).fill(NaN);
  if (dof > 0) {
    const s2 = ssRes / dof;
    const cov = matMul(matMul(T, inv.map((r) => r.map((v) => v * s2))), transpose(T));
    uncertainties = cov.map((row, k) => Math.sqrt(Math.max(0, row[k]!)));
  }
  return {
    coefficients,
    uncertainties,
    rSquared: ssTot === 0 ? 1 : 1 - ssRes / ssTot,
    residuals,
    dof,
    rms: Math.sqrt(ssRes / n),
  };
}

/** Value of a polynomial with ascending coefficients. */
export function evaluatePoly(c: readonly number[], x: number): number {
  let v = 0;
  for (let k = c.length - 1; k >= 0; k--) v = v * x + c[k]!;
  return v;
}

/** Gauss-Jordan inverse with partial pivoting. */
function invert(a: readonly number[][]): number[][] {
  const m = a.length;
  const M = a.map((row, i) => [...row, ...Array.from({ length: m }, (_, j) => (i === j ? 1 : 0))]);
  const scale = Math.max(...a.map((r) => Math.max(...r.map(Math.abs)))) || 1;
  for (let col = 0; col < m; col++) {
    let pivot = col;
    for (let r = col + 1; r < m; r++) if (Math.abs(M[r]![col]!) > Math.abs(M[pivot]![col]!)) pivot = r;
    if (Math.abs(M[pivot]![col]!) < 1e-12 * scale) throw new Error('singular system: points are not distinct enough for this degree');
    [M[col], M[pivot]] = [M[pivot]!, M[col]!];
    const d = M[col]![col]!;
    for (let c = 0; c < 2 * m; c++) M[col]![c]! /= d;
    for (let r = 0; r < m; r++) {
      if (r === col) continue;
      const f = M[r]![col]!;
      if (f !== 0) for (let c = 0; c < 2 * m; c++) M[r]![c]! -= f * M[col]![c]!;
    }
  }
  return M.map((row) => row.slice(m));
}

/** T[k][j]: coefficient of x^k in ((x - x0) / sx)^j. */
function toPowersOfX(m: number, x0: number, sx: number): number[][] {
  const T = Array.from({ length: m }, () => new Array<number>(m).fill(0));
  for (let j = 0; j < m; j++) {
    let binom = 1; // C(j, k)
    for (let k = 0; k <= j; k++) {
      T[k]![j] = (binom * (-x0) ** (j - k)) / sx ** j;
      binom = (binom * (j - k)) / (k + 1);
    }
  }
  return T;
}

function transpose(a: readonly number[][]): number[][] {
  return a[0]!.map((_, j) => a.map((r) => r[j]!));
}

function matMul(a: readonly number[][], b: readonly number[][]): number[][] {
  return a.map((row) => b[0]!.map((_, j) => row.reduce((s, v, k) => s + v * b[k]![j]!, 0)));
}

/**
 * True when the residuals' signs run in long blocks rather than random scatter (Wald-Wolfowitz
 * runs test, one-sided at 5 %): a sign the model may be missing part of the motion.
 */
export function residualPattern(residuals: readonly number[]): boolean {
  const signs = residuals.filter((r) => r !== 0 && Number.isFinite(r)).map((r) => r > 0);
  const n = signs.length;
  if (n < 6) return false;
  const n1 = signs.filter(Boolean).length;
  const n2 = n - n1;
  if (n1 === 0 || n2 === 0) return true;
  let runs = 1;
  for (let i = 1; i < n; i++) if (signs[i] !== signs[i - 1]) runs++;
  const mu = (2 * n1 * n2) / n + 1;
  const v = (2 * n1 * n2 * (2 * n1 * n2 - n)) / (n * n * (n - 1));
  return v > 0 && (runs - mu) / Math.sqrt(v) < -1.645;
}

/**
 * "value ± uncertainty" with the uncertainty to `sf` significant figures and the value rounded
 * to the same decimal place. A minus sign (U+2212) is used for negatives.
 */
export function formatPM(value: number, se: number, sf = 2): string {
  const minus = (s: string) => s.replace(/^-/, '−');
  if (!Number.isFinite(value)) return '—';
  if (!Number.isFinite(se) || se < 0) return minus(Number(value.toPrecision(4)).toString());
  // Exact data: an uncertainty lost in rounding error is shown as zero, not as 12 decimals.
  if (se === 0 || se <= 1e-9 * Math.abs(value)) return `${minus(Number(value.toPrecision(6)).toString())} ± 0`;
  // Round the uncertainty first, so 0.0996 to 1 s.f. is 0.1 (one figure), not 0.10.
  const r = Number(se.toPrecision(sf));
  const e = Math.floor(Math.log10(r));
  const dec = sf - 1 - e;
  if (dec >= 0) {
    const d = Math.min(dec, 12);
    const v = value.toFixed(d);
    return `${minus(Number(v) === 0 ? (0).toFixed(d) : v)} ± ${r.toFixed(d)}`;
  }
  const f = 10 ** -dec;
  const v = Math.round(value / f) * f;
  return `${minus(String(v === 0 ? 0 : v))} ± ${Math.round(r / f) * f}`;
}
