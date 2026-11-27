/** Project file shape from SRS section 5 (entity table). Marks are stored in image pixels;
 *  world coordinates are derived and never stored (DM-01). Migration of older versions and
 *  preservation of unknown fields (DM-03) are not implemented yet. */

export const SCHEMA_VERSION = 1;

export type Point = [x: number, y: number];

export interface Project {
  schemaVersion: number;
  id: string;
  name: string;
  /** ISO 8601 timestamps. */
  created: string;
  modified: string;
  notes?: string;
  media: Media;
  clip: Clip;
  calibration?: Calibration;
  axes: Axes;
  tracks: Track[];
  graphs: Graph[];
  fits: Fit[];
}

export interface Media {
  kind: 'video' | 'images';
  file: string;
  width: number;
  height: number;
  rotation: 0 | 90 | 180 | 270;
  /** Frame presentation timestamps in integer microseconds, as decoded (DM-02: never rewritten). */
  ptsUs: number[];
}

export interface Clip {
  start: number;
  end: number;
  step: number;
  /** True capture frame-rate override; null means use ptsUs as they are (DM-02, FR-CLP-04). */
  fps: number | null;
  t0Step: number;
}

export interface Calibration {
  a: Point;
  b: Point;
  length: { value: number; unit: string };
}

export interface Axes {
  origin: Point;
  angleDeg: number;
  grid: boolean;
}

export interface Track {
  id: string;
  name: string;
  /** CSS colour from the colour-blind-safe palette; paired with a marker shape (NFR-A11Y-04). */
  colour: string;
  massKg?: number;
  /** Marks keyed by frame index, sub-pixel floats (FR-TRK-05). */
  marks: Record<string, Point>;
  overlays: { trail: boolean; velocity: boolean; acceleration: boolean };
}

export interface Graph {
  x: string;
  y: string;
  tracks: string[];
  /** Visible window in world units; absent means auto-fit to the data. */
  view?: { x: [number, number]; y: [number, number] };
}

export interface Fit {
  graph: number;
  family: string;
  /** Fitted range on the graph's x column. */
  range: [number, number];
  /** Cached results, recomputed from marks whenever they or the calibration change. */
  parameters?: number[];
  uncertainties?: number[];
  rSquared?: number;
}
