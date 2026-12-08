/** Project file shape from SRS section 5 (entity table). Marks are stored in image pixels;
 *  world coordinates are derived and never stored (DM-01). */

import { MAX_UNIT_LENGTH } from '../analysis/calibration';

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
  /** ISO 8601 time of the last export (a file shared or saved, or the table copied), so the
   *  Export step stays ticked. */
  exported?: string;
  media: Media;
  clip: Clip;
  calibration?: Calibration;
  axes: Axes;
  tracks: Track[];
  graphs: Graph[];
  fits: Fit[];
  /** Fields this version does not know about are kept, so newer files survive a round trip (DM-03). */
  [unknownField: string]: unknown;
}

export interface Media {
  kind: 'video' | 'images';
  /** Path inside the project bundle, for example "media/ball-toss.mp4" (DM-04). */
  file: string;
  /** Original file name, size, type and duration: an analysis-only export records these so
   *  import can ask for the matching video (DM-04). */
  name: string;
  bytes: number;
  mimeType: string;
  durationS: number;
  /** SHA-256 of the file's bytes, as lowercase hex. Media is stored once on the device under this
   *  name and shared by every project that uses it. */
  sha256: string;
  width: number;
  height: number;
  rotation: 0 | 90 | 180 | 270;
  /** Frame presentation timestamps in integer microseconds, as decoded (DM-02: never rewritten).
   *  Empty until the video layer (build step 2) has read the frame times. */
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
  /** Marker shape chosen by the student; absent (older files): the colour's own shape. */
  shape?: string;
  massKg?: number;
  /** The autotracker marks the centre of the object's outline, keeping the student's offset from
   *  it, rather than where the template matches: for a rolling or spinning object, whose turning
   *  markings pull a template round with them. Absent: off. */
  centre?: boolean;
  /** Frames whose marks the autotracker was unsure of, for the student to check (FR-TRK-09),
   *  ascending. Absent: none. A frame leaves the list when the student checks or moves its mark. */
  check?: number[];
  /** Marks keyed by frame index, sub-pixel floats (FR-TRK-05). */
  marks: Record<string, Point>;
  overlays: { trail: boolean; velocity: boolean; acceleration: boolean };
}

export interface Graph {
  x: string;
  y: string;
  /** Tracks shown on the graph: their points and their fits are drawn. With no graph saved yet,
   *  every track is shown; once saved, the list is explicit (a track added later is added to it). */
  tracks: string[];
  /** Fit range on the x column, shared by every shown track's fit. Absent means all the points. */
  range?: [number, number];
  /** Visible window in world units (FR-ANL-04); absent means auto-fit to the data. */
  view?: { x: [number, number]; y: [number, number] };
  /** The length unit `range` and `view` are in (the stick's unit, or 'px'). Absent in files from
   *  0.2.0 and earlier, whose lengths were in m once calibrated. See `graphInUnit`. */
  unit?: string;
  /** Velocity and acceleration estimator (FR-ANL-03): 3-point central differences or a 5-point
   *  local quadratic. Absent (older files) or unknown means 'central3'. */
  estimator?: string;
  /** Show the residual strip under the graph for the analysed track. */
  residuals?: boolean;
}

/** The model fitted to one track's points on a graph. Each track keeps its own model; the range
 *  is the graph's (Graph.range). */
export interface Fit {
  graph: number;
  track: string;
  family: string;
  /** Cached results, recomputed from marks whenever they or the calibration change. */
  parameters?: number[];
  uncertainties?: number[];
  rSquared?: number;
}

export type MediaInfo = Omit<Media, 'kind' | 'file' | 'rotation' | 'ptsUs'> & Partial<Pick<Media, 'rotation' | 'ptsUs'>>;

/** Longest project name kept, in UTF-16 code units (as `String.length` and an input's maxlength
 *  count them, and as `validateProject` checks). */
export const MAX_PROJECT_NAME = 200;

/** A project name, trimmed and cut to length without splitting a character made of two code
 *  units (most emoji); '' when there is nothing in it. */
export function cleanProjectName(name: string): string {
  let out = '';
  for (const ch of name.trim()) {
    if (out.length + ch.length > MAX_PROJECT_NAME) break;
    out += ch;
  }
  return out.trim();
}

/** A name with a suffix such as " (copy)" (`wrap` puts the name in), the name shortened first so
 *  the suffix always fits within MAX_PROJECT_NAME. */
export function suffixedName(name: string, wrap: (name: string) => string): string {
  const room = MAX_PROJECT_NAME - wrap('').length;
  let base = '';
  for (const ch of name.trim()) {
    if (base.length + ch.length > room) break;
    base += ch;
  }
  return cleanProjectName(wrap(base.trim()));
}

/** File name without its extension, as the default project name. */
export function nameFromFile(fileName: string): string {
  const base = fileName.replace(/^.*[\\/]/, '');
  const dot = base.lastIndexOf('.');
  return cleanProjectName(dot > 0 ? base.slice(0, dot) : base) || 'Untitled project';
}

/** A new, empty project for a video that has just been stored. */
export function newProject(id: string, media: MediaInfo, nowIso: string): Project {
  return {
    schemaVersion: SCHEMA_VERSION,
    id,
    name: nameFromFile(media.name),
    created: nowIso,
    modified: nowIso,
    media: {
      kind: 'video',
      file: `media/${media.name.replace(/^.*[\\/]/, '')}`,
      rotation: 0,
      ptsUs: [],
      ...media,
    },
    clip: { start: 0, end: 0, step: 1, fps: null, t0Step: 0 },
    axes: { origin: [media.width / 2, media.height / 2], angleDeg: 0, grid: false },
    tracks: [],
    graphs: [],
    fits: [],
  };
}

export class ProjectFormatError extends Error {}

/** Bring a stored or imported project up to the current schema (DM-03). Unknown fields are kept.
 *  Throws ProjectFormatError, with a plain-English message, if the data is not a usable project. */
export function migrateProject(raw: unknown): Project {
  if (!isObject(raw)) throw new ProjectFormatError('This is not a Kinemat project.');
  const version = raw.schemaVersion;
  if (typeof version !== 'number' || !Number.isInteger(version) || version < 1) {
    throw new ProjectFormatError('This project has no valid version number.');
  }
  if (version > SCHEMA_VERSION) {
    throw new ProjectFormatError('This project was made with a newer Kinemat. Update Kinemat to open it.');
  }
  // Version 1 is current: nothing to migrate yet. Later versions add steps here, oldest first.
  const project = { ...raw } as Project;
  validateProject(project);
  return project;
}

/** Structural checks on a project (NFR-SEC-03). Throws ProjectFormatError on the first problem. */
export function validateProject(p: Project): void {
  const fail = (what: string): never => {
    throw new ProjectFormatError(`This project file is damaged (${what}).`);
  };
  if (typeof p.id !== 'string' || p.id.length === 0 || p.id.length > 64) fail('id');
  if (typeof p.name !== 'string' || p.name.length > 200) fail('name');
  if (!isIsoDate(p.created) || !isIsoDate(p.modified) || (p.exported !== undefined && !isIsoDate(p.exported))) fail('dates');
  if (!isObject(p.media)) fail('media');
  const m = p.media;
  if (m.kind !== 'video' && m.kind !== 'images') fail('media kind');
  if (typeof m.sha256 !== 'string' || !/^[0-9a-f]{64}$/.test(m.sha256)) fail('media hash');
  if (!isFiniteNonNegative(m.width) || !isFiniteNonNegative(m.height) || !isFiniteNonNegative(m.bytes)) fail('media size');
  if (!Array.isArray(m.ptsUs) || !m.ptsUs.every((v) => Number.isInteger(v))) fail('frame times');
  if (!isObject(p.clip) || !isObject(p.axes)) fail('clip or axes');
  const ax = p.axes;
  if (!isPoint(ax.origin) || typeof ax.angleDeg !== 'number' || !Number.isFinite(ax.angleDeg) || typeof ax.grid !== 'boolean') fail('axes');
  if (p.calibration !== undefined) {
    const c: unknown = p.calibration;
    if (!isObject(c) || !isPoint(c.a) || !isPoint(c.b) || !isObject(c.length)) fail('calibration');
    const len = (c as { length: Record<string, unknown> }).length;
    if (typeof len.value !== 'number' || !Number.isFinite(len.value) || typeof len.unit !== 'string' || len.unit.length > MAX_UNIT_LENGTH) fail('calibration length');
  }
  if (!Array.isArray(p.tracks) || !Array.isArray(p.graphs) || !Array.isArray(p.fits)) fail('lists');
  for (const g of p.graphs) {
    if (!isObject(g) || typeof g.x !== 'string' || typeof g.y !== 'string' || !Array.isArray(g.tracks) || !g.tracks.every((x) => typeof x === 'string')) fail('graph');
    if (g.estimator !== undefined && typeof g.estimator !== 'string') fail('graph');
    if (g.residuals !== undefined && typeof g.residuals !== 'boolean') fail('graph');
    if (g.unit !== undefined && (typeof g.unit !== 'string' || g.unit.length > MAX_UNIT_LENGTH)) fail('graph');
    if (g.range !== undefined && !isRange(g.range)) fail('graph range');
    if (g.view !== undefined && !(isObject(g.view) && isRange(g.view.x) && isRange(g.view.y))) fail('graph view');
  }
  // A fit names its graph and its model; one without a track (an older draft) is kept but not used.
  for (const f of p.fits) {
    if (!isObject(f) || typeof f.graph !== 'number' || typeof f.family !== 'string' || (f.track !== undefined && typeof f.track !== 'string')) fail('fit');
  }
  for (const tr of p.tracks) {
    if (!isObject(tr) || typeof tr.id !== 'string' || !isObject(tr.marks)) fail('track');
    if (tr.centre !== undefined && typeof tr.centre !== 'boolean') fail('track');
    // Whole frames in ascending order, at most one per mark: anything else is damaged.
    if (tr.check !== undefined && !(Array.isArray(tr.check) && tr.check.length <= Object.keys(tr.marks).length && tr.check.every((f, i, a) => Number.isInteger(f) && f >= 0 && (i === 0 || f > a[i - 1]))))
      fail('track check');
    for (const [frame, pt] of Object.entries(tr.marks)) {
      if (!/^\d+$/.test(frame) || !isPoint(pt)) fail('mark');
    }
  }
}

function isObject(v: unknown): v is Record<string, unknown> {
  return typeof v === 'object' && v !== null && !Array.isArray(v);
}
function isPoint(v: unknown): boolean {
  return Array.isArray(v) && v.length === 2 && v.every((n) => typeof n === 'number' && Number.isFinite(n));
}
/** Two finite numbers, the first not above the second. */
function isRange(v: unknown): boolean {
  return isPoint(v) && (v as number[])[0]! <= (v as number[])[1]!;
}
function isIsoDate(v: unknown): boolean {
  return typeof v === 'string' && !Number.isNaN(Date.parse(v));
}
function isFiniteNonNegative(v: unknown): boolean {
  return typeof v === 'number' && Number.isFinite(v) && v >= 0;
}
