/**
 * Sample projects (FR-PRJ-06): short animated clips shipped with the app and precached, so they
 * work offline. Opening one makes an editable copy in Your projects (step 1 decision); the sample
 * itself never changes. Each copy starts with the scale set from the clip's 1 m ruler and the axes
 * origin on the floor line, read from the clip's truth file.
 */
import type { Axes, Calibration, Point } from '../project/schema';

export type SampleId = 'projectile' | 'constant-velocity' | 'free-fall' | 'pendulum' | 'collision';

export interface Sample {
  id: SampleId;
  /** i18n key of its title (also the copy's project name). */
  title: 'sample.projectile' | 'sample.constantVelocity' | 'sample.freeFall' | 'sample.pendulum' | 'sample.collision';
  /** Icon: a small SVG path drawn at 24 x 24 (stroked, not filled). Circles are written as two arcs. */
  icon: string;
  tint: 'orange' | 'blue' | 'green' | 'purple';
}

export const SAMPLES: readonly Sample[] = [
  { id: 'projectile', title: 'sample.projectile', icon: 'M3 20 Q12 -4 21 20', tint: 'orange' },
  { id: 'constant-velocity', title: 'sample.constantVelocity', icon: 'M3 8h18v7H3zM5.5 18a2 2 0 1 0 4 0a2 2 0 1 0 -4 0M14.5 18a2 2 0 1 0 4 0a2 2 0 1 0 -4 0', tint: 'blue' },
  { id: 'free-fall', title: 'sample.freeFall', icon: 'M9.5 5a2.5 2.5 0 1 0 5 0a2.5 2.5 0 1 0 -5 0M11 5a1 1 0 1 0 2 0a1 1 0 1 0 -2 0M12 5V21M8.5 17.5 12 21l3.5-3.5', tint: 'purple' },
  { id: 'pendulum', title: 'sample.pendulum', icon: 'M5 3h14M12 3 6.08 15.69M3.58 15.69a2.5 2.5 0 1 0 5 0a2.5 2.5 0 1 0 -5 0M5.08 15.69a1 1 0 1 0 2 0a1 1 0 1 0 -2 0', tint: 'green' },
  { id: 'collision', title: 'sample.collision', icon: 'M1.5 11h9v4h-9zM2.5 17.5a1 1 0 1 0 2 0a1 1 0 1 0 -2 0M7.5 17.5a1 1 0 1 0 2 0a1 1 0 1 0 -2 0M13.5 10h9v5h-9zM14.5 17.5a1 1 0 1 0 2 0a1 1 0 1 0 -2 0M19.5 17.5a1 1 0 1 0 2 0a1 1 0 1 0 -2 0', tint: 'blue' },
];

/** Where a sample's files are served from (the app's base path, so it works under a subfolder). */
export function sampleUrl(id: SampleId, ext: 'mp4' | 'json', base = import.meta.env.BASE_URL): string {
  return `${base}sample-clips/${id}.${ext}`;
}

/** The part of a clip's truth file the sample needs. */
export interface SampleTruth {
  width: number;
  height: number;
  stick: { a: Point; b: Point; lengthM: number };
  origin: { imageX: number; imageY: number };
}

/** Why a sample could not be opened (the screen turns this into a plain message). */
export class SampleError extends Error {
  constructor(readonly reason: 'missing' | 'damaged' | 'mismatch') {
    super(reason);
  }
}

const isNum = (v: unknown): v is number => typeof v === 'number' && Number.isFinite(v);
const isPoint = (v: unknown): v is Point => Array.isArray(v) && v.length === 2 && v.every(isNum);

/** Check a fetched truth file has what the sample needs; throws SampleError('damaged') if not. */
export function readTruth(raw: unknown): SampleTruth {
  const r = raw as Partial<SampleTruth> | null;
  if (
    !r ||
    !isNum(r.width) ||
    !isNum(r.height) ||
    !r.stick ||
    !isPoint(r.stick.a) ||
    !isPoint(r.stick.b) ||
    !isNum(r.stick.lengthM) ||
    !(r.stick.lengthM > 0) ||
    !r.origin ||
    !isNum(r.origin.imageX) ||
    !isNum(r.origin.imageY)
  ) {
    throw new SampleError('damaged');
  }
  return r as SampleTruth;
}

/** The scale (from the ruler) and axes (origin on the floor line, +x to the right) a sample starts with. */
export function sampleSetup(truth: SampleTruth): { calibration: Calibration; axes: Axes } {
  return {
    calibration: { a: [...truth.stick.a], b: [...truth.stick.b], length: { value: truth.stick.lengthM, unit: 'm' } },
    axes: { origin: [truth.origin.imageX, truth.origin.imageY], angleDeg: 0, grid: false },
  };
}
