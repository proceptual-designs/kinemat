/**
 * Table columns for a track (FR-ANL-01, -02): t, x, y, speed, velocity and acceleration
 * components and magnitudes, and distance travelled (d: not s, which students know as
 * displacement), for every clip step, in world units (the stick's
 * unit, or pixels on the student's axes until the stick is set). Missing marks are NaN, and nothing is
 * estimated across a gap (FR-TRK-06).
 */
import { stepTimes, clipFrames } from '../project/clip';
import type { Axes, Calibration, Clip, Track } from '../project/schema';
import { getMark } from '../project/tracks';
import { worldFrame } from './calibration';
import { acceleration, localQuadratic5, velocity } from './kinematics';

export type ColumnId = 't' | 'x' | 'y' | 'vx' | 'vy' | 'v' | 'ax' | 'ay' | 'a' | 'd';
export const COLUMN_IDS: readonly ColumnId[] = ['t', 'x', 'y', 'vx', 'vy', 'v', 'ax', 'ay', 'a', 'd'];

/** Velocity and acceleration estimator (FR-ANL-03). */
export type Estimator = 'central3' | 'quadratic5';

/** The estimator stored on a graph: absent (older files) or unknown means 3-point. */
export const asEstimator = (v: unknown): Estimator => (v === 'quadratic5' ? 'quadratic5' : 'central3');

/** Physical dimension as powers of length and time. */
export interface Dim {
  L: number;
  T: number;
}

export const COLUMN_DIMS: Record<ColumnId, Dim> = {
  t: { L: 0, T: 1 },
  x: { L: 1, T: 0 },
  y: { L: 1, T: 0 },
  vx: { L: 1, T: -1 },
  vy: { L: 1, T: -1 },
  v: { L: 1, T: -1 },
  ax: { L: 1, T: -2 },
  ay: { L: 1, T: -2 },
  a: { L: 1, T: -2 },
  d: { L: 1, T: 0 },
};

const SUP: Record<string, string> = { '2': '²', '3': '³', '4': '⁴', '5': '⁵', '6': '⁶', '7': '⁷', '8': '⁸' };
// A unit of several words is bracketed before a power: (body lengths)².
const power = (base: string, p: number) =>
  p === 1 ? base : `${base.includes(' ') ? `(${base})` : base}${String(p).replace(/\d/g, (d) => SUP[d] ?? d)}`;

/** "m/s²", "s", "1/s", "s/m", "" for a dimension, with `len` as the length unit. */
export function unitText(dim: Dim, len: string): string {
  const top: string[] = [];
  const bottom: string[] = [];
  if (dim.L > 0) top.push(power(len, dim.L));
  if (dim.L < 0) bottom.push(dim.L === -1 && len.includes(' ') ? `(${len})` : power(len, -dim.L));
  if (dim.T > 0) top.push(power('s', dim.T));
  if (dim.T < 0) bottom.push(power('s', -dim.T));
  const num = top.join(' ') || (bottom.length ? '1' : '');
  return bottom.length ? `${num}/${bottom.join(' ')}` : num;
}

/** Dimension of the coefficient of x^k in a fit of y against x. */
export function coefficientDim(y: Dim, x: Dim, k: number): Dim {
  return { L: y.L - k * x.L, T: y.T - k * x.T };
}

export interface TrackTable {
  frames: number[];
  /** The stick's unit, or 'px' before the scale is set. */
  unit: string;
  cols: Record<ColumnId, number[]>;
}

export function trackTable(
  track: Track,
  clip: Clip,
  ptsUs: readonly number[],
  axes: Axes,
  cal: Calibration | undefined,
  estimator: Estimator = 'central3',
): TrackTable {
  const frames = clipFrames(clip);
  const t = stepTimes(ptsUs, clip);
  const w = worldFrame(axes, cal);
  const xy = frames.map((f) => {
    const m = getMark(track, f);
    return m ? w.toWorld(m) : ([NaN, NaN] as const);
  });
  const x = xy.map((p) => p[0]);
  const y = xy.map((p) => p[1]);
  let vx: number[], vy: number[], ax: number[], ay: number[];
  if (estimator === 'quadratic5') {
    const qx = localQuadratic5(t, x);
    const qy = localQuadratic5(t, y);
    [vx, vy, ax, ay] = [qx.v, qy.v, qx.a, qy.a];
  } else {
    [vx, vy, ax, ay] = [velocity(t, x), velocity(t, y), acceleration(t, x), acceleration(t, y)];
  }
  // Distance travelled along consecutive marked steps from the first mark. After a gap the path is not
  // known, so later values are NaN rather than a guess.
  const d = new Array<number>(frames.length).fill(NaN);
  let total = NaN;
  let broken = false;
  for (let i = 0; i < frames.length; i++) {
    if (Number.isNaN(x[i]!)) {
      if (!Number.isNaN(total)) broken = true;
      continue;
    }
    if (broken) continue;
    total = Number.isNaN(total) ? 0 : total + Math.hypot(x[i]! - x[i - 1]!, y[i]! - y[i - 1]!);
    d[i] = total;
  }
  return {
    frames,
    unit: w.unit,
    cols: {
      t,
      x,
      y,
      vx,
      vy,
      v: vx.map((v, i) => Math.hypot(v, vy[i]!)),
      ax,
      ay,
      a: ax.map((v, i) => Math.hypot(v, ay[i]!)),
      d,
    },
  };
}

/** Nice axis ticks: about `target` round values (1, 2 or 5 times a power of ten) covering [lo, hi]. */
export function niceTicks(lo: number, hi: number, target = 5): { ticks: number[]; step: number; decimals: number } {
  if (!Number.isFinite(lo) || !Number.isFinite(hi)) return { ticks: [], step: 1, decimals: 0 };
  if (hi - lo < 1e-12) {
    const pad = Math.abs(lo) * 0.1 || 1;
    lo -= pad;
    hi += pad;
  }
  const raw = (hi - lo) / Math.max(1, target);
  const p = 10 ** Math.floor(Math.log10(raw));
  const step = [1, 2, 5, 10].map((m) => m * p).find((s) => s >= raw * (1 - 1e-9)) ?? 10 * p;
  const first = Math.ceil(lo / step - 1e-9) * step;
  const decimals = Math.max(0, -Math.floor(Math.log10(step) + 1e-9));
  const ticks: number[] = [];
  for (let i = 0; first + i * step <= hi + step * 1e-9; i++) {
    const v = Number((first + i * step).toFixed(decimals + 1)); // clean decimals for labels
    ticks.push(v === 0 ? 0 : v);
  }
  return { ticks, step, decimals };
}

/** Smallest and largest value, by a loop (spreading a long array into Math.min can overflow the stack). */
export function minMax(vals: readonly number[]): [number, number] {
  let lo = Infinity;
  let hi = -Infinity;
  for (const v of vals) {
    if (v < lo) lo = v;
    if (v > hi) hi = v;
  }
  return [lo, hi];
}

/** Axis limits on whole tick steps around the data; a flat series gets a step either side. */
export function axisBounds(vals: readonly number[], step: number): [number, number] {
  const [min, max] = minMax(vals);
  const lo = Math.floor(min / step + 1e-9) * step;
  const hi = Math.ceil(max / step - 1e-9) * step;
  const z = (v: number) => (v === 0 ? 0 : v); // no -0
  return hi > lo ? [z(lo), z(hi)] : [z(lo - step), z(lo + step)];
}
