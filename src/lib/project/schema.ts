/** Project file shape from SRS section 5. Marks are stored in image pixels; world
 *  coordinates are derived and never stored (DM-01). */

export const SCHEMA_VERSION = 1;

export type Point = [x: number, y: number];

export interface Project {
  schemaVersion: number;
  id: string;
  name: string;
  notes?: string;
  media: {
    kind: 'video' | 'images';
    file: string;
    width: number;
    height: number;
    rotation: 0 | 90 | 180 | 270;
    /** Frame presentation timestamps in integer microseconds. */
    ptsUs: number[];
  };
  clip: { start: number; end: number; step: number; fps: number | null; t0Step: number };
  calibration?: { a: Point; b: Point; length: { value: number; unit: string } };
  axes: { origin: Point; angleDeg: number; grid: boolean };
  tracks: Track[];
  graphs: { x: string; y: string; tracks: string[] }[];
  fits: { graph: number; family: string; range: [number, number] }[];
}

export interface Track {
  id: string;
  name: string;
  massKg?: number;
  /** Marks keyed by frame index. */
  marks: Record<string, Point>;
}
