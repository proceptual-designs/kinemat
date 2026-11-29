/**
 * Numbers in the table (FR-ANL-10): automatic, a fixed number of decimal places, or of significant
 * figures, chosen in Settings. Exports keep full precision; only what is shown is rounded.
 */
export type Rounding = 'auto' | `dp${1 | 2 | 3 | 4}` | `sf${2 | 3 | 4 | 5}`;

export const ROUNDINGS: readonly Rounding[] = ['auto', 'dp1', 'dp2', 'dp3', 'dp4', 'sf2', 'sf3', 'sf4', 'sf5'];

export const asRounding = (v: unknown): Rounding => (ROUNDINGS.includes(v as Rounding) ? (v as Rounding) : 'auto');

const SUP: Record<string, string> = { '-': '⁻', '0': '⁰', '1': '¹', '2': '²', '3': '³', '4': '⁴', '5': '⁵', '6': '⁶', '7': '⁷', '8': '⁸', '9': '⁹' };

/** n significant figures in scientific notation, as written in class: 1.5 × 10⁻⁷. */
function scientific(v: number, n: number): string {
  const [m, e] = v.toExponential(n - 1).split('e');
  const exp = String(Number(e)).replace(/./g, (c) => SUP[c] ?? c);
  return `${m} × 10${exp}`;
}

/** A value as shown: "—" for a gap, a true minus sign for negatives. */
export function formatValue(v: number, r: Rounding = 'auto'): string {
  if (!Number.isFinite(v)) return '—';
  let s: string;
  if (r === 'auto') {
    // About three significant figures, never more than six decimal places.
    const d = v === 0 ? 3 : Math.max(0, Math.min(6, 2 - Math.floor(Math.log10(Math.abs(v)))));
    s = v.toFixed(d);
  } else if (r.startsWith('dp')) {
    s = v.toFixed(Number(r.slice(2)));
  } else {
    const n = Number(r.slice(2));
    // Fixed notation for everyday sizes; exponent notation only for very large or small values.
    const mag = v === 0 ? 0 : Math.floor(Math.log10(Math.abs(v)));
    if (mag < -4 || mag >= 9) s = scientific(v, n);
    else {
      // Rounded at the n-th figure; that can carry into the next power of ten (9.996 to 10.0).
      const k = mag - n + 1; // power of ten of the last kept figure
      // Halves round away from zero for either sign (−125 to −130, as 125 to 130).
      const q = Math.sign(v) * Math.round(Math.abs(v) / 10 ** k) * 10 ** k;
      const m = q === 0 ? mag : Math.floor(Math.log10(Math.abs(q)));
      s = q.toFixed(Math.max(0, n - 1 - m));
    }
  }
  // -0.00 is just 0.00.
  if (/^-0(\.0*)?$/.test(s)) s = s.slice(1);
  return s.replace(/^-/, '−');
}
