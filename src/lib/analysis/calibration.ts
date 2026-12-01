/**
 * Image pixels to world coordinates (FR-CAL-01 to -05).
 *
 * Marks stay in image pixels (DM-01). World coordinates are always derived from them with the
 * current calibration and axes, so changing either updates every value at once (FR-CAL-05).
 *
 * Image pixels have y pointing down. World axes have +y 90 degrees anticlockwise from +x, as seen
 * on screen (FR-CAL-03), with +x at `angleDeg` anticlockwise from the image's rightward direction.
 * Pixels are assumed square. World units are the stick's own unit (m, cm, mm, in, ft, or a name the
 * student gives, such as "tiles"), not converted to metres; without a usable calibration they are
 * pixels (Analyse warns).
 */
import type { Axes, Calibration, Point } from '../project/schema';

/** The units offered for the stick, metric first. Any other name is an "Other" unit. */
export const STANDARD_UNITS = ['m', 'cm', 'mm', 'in', 'ft'] as const;

export function isStandardUnit(u: string): boolean {
  return (STANDARD_UNITS as readonly string[]).includes(u);
}

/** Longest unit name a project file may hold (`migrateProject` and the Scale step use it). */
export const MAX_UNIT_LENGTH = 16;

/**
 * A unit name the student typed, tidied, or null if it cannot be a length unit: empty, too long,
 * anything but letters, spaces, full stops, apostrophes and hyphens (so no "m2" or "km/h", which
 * would print as m2/s or km/h/s), not starting with a letter, "px" (the uncalibrated unit, so the two could not be told apart) or "s" (seconds: m/s would read s/s).
 */
export function cleanUnit(text: string): string | null {
  const u = text.replace(/\s+/g, ' ').trim();
  // It must start with a letter, so a CSV units cell can never be read as a formula (=, +, -, @).
  if (!u || u.length > MAX_UNIT_LENGTH || !/^\p{L}[\p{L}\p{M} .'-]*$/u.test(u)) return null;
  const lower = u.toLowerCase();
  if (lower === 'px' || lower === 's') return null;
  // "CM" or "Ft" is the standard unit; "M" is metres, not megametres.
  return STANDARD_UNITS.find((s) => s === lower) ?? u;
}

/** True when the stick has a positive length in a usable unit. */
export function lengthOk(length: Calibration['length']): boolean {
  return Number.isFinite(length.value) && length.value > 0 && cleanUnit(length.unit) === length.unit;
}

export function distance(a: Point, b: Point): number {
  return Math.hypot(b[0] - a[0], b[1] - a[1]);
}

/** Below this the stick's ends are effectively on top of each other and give no scale. */
export const MIN_STICK_PX = 1;

/** Image pixels per world unit (the stick's unit), or null when there is no usable calibration. */
export function pixelsPerUnit(cal: Calibration | undefined): number | null {
  if (!cal || !lengthOk(cal.length)) return null;
  const px = distance(cal.a, cal.b);
  if (!(px >= MIN_STICK_PX)) return null;
  return px / cal.length.value;
}

export interface WorldFrame {
  /** The stick's unit once calibrated; 'px' (image pixels, still on the student's axes) until then. */
  unit: string;
  /** Image pixels per world unit. */
  pxPerUnit: number;
  toWorld(p: Point): Point;
  toImage(w: Point): Point;
}

export function worldFrame(axes: Axes, cal?: Calibration): WorldFrame {
  const ppu = pixelsPerUnit(cal);
  const pxPerUnit = ppu ?? 1;
  const th = (axes.angleDeg * Math.PI) / 180;
  const c = Math.cos(th);
  const s = Math.sin(th);
  const [ox, oy] = axes.origin;
  return {
    unit: ppu === null || !cal ? 'px' : cal.length.unit,
    pxPerUnit,
    toWorld([u, v]) {
      const dx = u - ox;
      const dy = oy - v; // screen-up is positive
      return [(dx * c + dy * s) / pxPerUnit, (-dx * s + dy * c) / pxPerUnit];
    },
    toImage([x, y]) {
      const dx = (x * c - y * s) * pxPerUnit;
      const dy = (x * s + y * c) * pxPerUnit;
      return [ox + dx, oy - dy];
    },
  };
}

/** An angle in degrees, brought into (-180, 180]. */
export function normaliseAngle(deg: number): number {
  let a = deg % 360;
  if (a > 180) a -= 360;
  if (a <= -180) a += 360;
  return a === 0 ? 0 : a; // never -0
}

/** Round to the nearest multiple of `step` degrees (FR-CAL-02: 5 degree snap). */
export function snapAngle(deg: number, step = 5): number {
  return normaliseAngle(Math.round(deg / step) * step);
}

/**
 * One snapped step from `deg` in direction `dir`: to the next multiple of `step` that way, so
 * from 7.3 one step back is 5 and one step on is 10, and an angle already on a step moves a whole step.
 */
export function stepAngle(deg: number, dir: 1 | -1, step = 5): number {
  const next = dir > 0 ? Math.floor(deg / step + 1e-9) * step + step : Math.ceil(deg / step - 1e-9) * step - step;
  return normaliseAngle(next);
}

/** Direction from `from` to `to` in degrees, anticlockwise on screen from the rightward direction. */
export function angleOf(from: Point, to: Point): number {
  return normaliseAngle((Math.atan2(from[1] - to[1], to[0] - from[0]) * 180) / Math.PI);
}

/** The point `dist` image pixels from `from` in the direction `angleDeg` (anticlockwise on screen). */
export function pointAt(from: Point, angleDeg: number, dist: number): Point {
  const th = (angleDeg * Math.PI) / 180;
  return [from[0] + dist * Math.cos(th), from[1] - dist * Math.sin(th)];
}

/** Where a new stick starts: level, across the middle 40 % of the frame, 1 m long. */
export function defaultCalibration(width: number, height: number): Calibration {
  const y = height * 0.75;
  return { a: [width * 0.3, y], b: [width * 0.7, y], length: { value: 1, unit: 'm' } };
}

export function clampToImage(p: Point, width: number, height: number): Point {
  return [Math.max(0, Math.min(width, p[0])), Math.max(0, Math.min(height, p[1]))];
}

/**
 * Grid spacing in world units: the smallest 1, 2 or 5 times a power of ten that is at least
 * `minScreenPx` apart on screen, given image pixels per world unit and screen pixels per image pixel.
 */
export function gridStep(pxPerUnit: number, screenPerImagePx: number, minScreenPx = 40): number {
  const perUnit = pxPerUnit * screenPerImagePx;
  if (!(perUnit > 0) || !Number.isFinite(perUnit)) return 1;
  const raw = minScreenPx / perUnit;
  const p = 10 ** Math.floor(Math.log10(raw));
  for (const m of [1, 2, 5, 10]) if (m * p >= raw * (1 - 1e-9)) return m * p;
  return 10 * p;
}
