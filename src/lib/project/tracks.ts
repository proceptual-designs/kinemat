/**
 * Tracks and marks (FR-TRK-01, -02, -05, -06). Marks are image-pixel floats keyed by frame index
 * (DM-01). Only marks on the clip's steps are analysed; others are kept and shown greyed (design
 * decision 2026-11-27: changing the clip never deletes marks).
 */
import { acceleration, velocity } from '../analysis/kinematics';
import { clipFrames, frameTime } from './clip';
import type { Clip, Point, Track } from './schema';

export type MarkerShape = 'circle' | 'square' | 'triangle' | 'diamond' | 'plus' | 'cross' | 'down' | 'hexagon';

/**
 * Eight colour and shape pairs (NFR-A11Y-04: never colour alone). Colours are Okabe-Ito, with
 * white in place of black so every track shows on dark video. `ink` is a darker shade of the same
 * hue for drawing the track's icon on light panels (3:1 against white).
 */
export const TRACK_STYLES: readonly { colour: string; ink: string; shape: MarkerShape }[] = [
  { colour: '#E69F00', ink: '#A66F00', shape: 'circle' },
  { colour: '#56B4E9', ink: '#1F78AD', shape: 'square' },
  { colour: '#009E73', ink: '#007A59', shape: 'triangle' },
  { colour: '#F0E442', ink: '#857B00', shape: 'diamond' },
  { colour: '#0072B2', ink: '#0072B2', shape: 'plus' },
  { colour: '#D55E00', ink: '#B54F00', shape: 'cross' },
  { colour: '#CC79A7', ink: '#A6487D', shape: 'down' },
  { colour: '#FFFFFF', ink: '#5A6B78', shape: 'hexagon' },
];
export const MAX_TRACKS = TRACK_STYLES.length;

export const MARKER_SHAPES: readonly MarkerShape[] = ['circle', 'square', 'triangle', 'diamond', 'plus', 'cross', 'down', 'hexagon'];

/**
 * Colours a student can give a track (to match the object): the eight above, with a red and a
 * purple added, each named. Markers keep their shape too, so colour is never the only cue.
 */
export const TRACK_COLOURS: readonly { colour: string; ink: string; name: string }[] = [
  { colour: '#E53935', ink: '#C62828', name: 'red' },
  { colour: '#D55E00', ink: '#B54F00', name: 'vermilion' },
  { colour: '#E69F00', ink: '#A66F00', name: 'orange' },
  { colour: '#F0E442', ink: '#857B00', name: 'yellow' },
  { colour: '#009E73', ink: '#007A59', name: 'green' },
  { colour: '#56B4E9', ink: '#1F78AD', name: 'skyBlue' },
  { colour: '#0072B2', ink: '#0072B2', name: 'blue' },
  { colour: '#9C6ADE', ink: '#7445B5', name: 'purple' },
  { colour: '#CC79A7', ink: '#A6487D', name: 'pink' },
  { colour: '#FFFFFF', ink: '#5A6B78', name: 'white' },
];

/** How a track is drawn: its colour (with a darker ink for light panels) and marker shape. */
export function trackStyle(track: Pick<Track, 'colour' | 'shape'>): { colour: string; ink: string; shape: MarkerShape } {
  const c = track.colour.toLowerCase();
  const pair = TRACK_STYLES.find((s) => s.colour.toLowerCase() === c);
  const named = TRACK_COLOURS.find((s) => s.colour.toLowerCase() === c);
  const base = pair ?? (named ? { ...named, shape: 'circle' as MarkerShape } : TRACK_STYLES[0]!);
  const shape = MARKER_SHAPES.includes(track.shape as MarkerShape) ? (track.shape as MarkerShape) : base.shape;
  return { colour: base.colour, ink: base.ink, shape };
}

/**
 * A new empty track in the first default pair whose colour and marker are both unused (tracks
 * may have been given other colours or markers), so it never looks like another track; null at 8.
 */
export function newTrack(existing: readonly Track[], id: string, name: string): Track | null {
  if (existing.length >= MAX_TRACKS) return null;
  const looks = existing.map((t) => trackStyle(t));
  const colours = new Set(looks.map((s) => s.colour.toLowerCase()));
  const shapes = new Set(looks.map((s) => s.shape));
  const base = { id, name, marks: {}, overlays: { trail: true, velocity: false, acceleration: false } };
  const both = TRACK_STYLES.find((s) => !colours.has(s.colour.toLowerCase()) && !shapes.has(s.shape));
  if (both) return { ...base, colour: both.colour };
  // Otherwise an unused colour with a marker no other track has (there are as many markers as tracks).
  const colour = TRACK_STYLES.find((s) => !colours.has(s.colour.toLowerCase()))?.colour ?? TRACK_STYLES[0]!.colour;
  const shape = MARKER_SHAPES.find((m) => !shapes.has(m))!;
  return { ...base, colour, shape };
}

export function getMark(track: Track, frame: number): Point | undefined {
  return Object.hasOwn(track.marks, String(frame)) ? track.marks[String(frame)] : undefined;
}

export function setMark(track: Track, frame: number, p: Point): Track {
  return { ...track, marks: { ...track.marks, [String(frame)]: [p[0], p[1]] } };
}

export function removeMark(track: Track, frame: number): Track {
  const marks = { ...track.marks };
  delete marks[String(frame)];
  return { ...track, marks };
}

/** The track with these frames to check (FR-TRK-09); an empty list leaves the field out. */
export function withChecks(track: Track, list: readonly number[]): Track {
  const { check, ...rest } = track;
  void check;
  return list.length ? { ...rest, check: [...list] } : rest;
}

/** The track without a check flag on this frame (its mark was placed, moved or deleted). */
export function dropCheck(track: Track, frame: number): Track {
  return track.check?.includes(frame) ? withChecks(track, track.check.filter((f) => f !== frame)) : track;
}

/** The frames to check after an undo or redo. A frame whose mark it changes takes its flag from
 *  the restored state (`then`); every other frame keeps its flag as it is `now`, so a flag the
 *  student has already checked does not come back. */
export function mergeChecks(now: readonly number[], then: readonly number[], same: (f: number) => boolean): number[] {
  return [...new Set([...now, ...then])].filter((f) => (same(f) ? now.includes(f) : then.includes(f))).sort((a, b) => a - b);
}

/** The frames to check after an autotrack run. A frame the run searched whose mark is still the
 *  run's is flagged when the run was unsure of it; every other frame (not searched, or its mark
 *  changed since, by an undo or the student) keeps its flag as it is now. */
export function runChecks(now: readonly number[], searched: ReadonlySet<number>, unsure: ReadonlySet<number>, runs: (f: number) => boolean): number[] {
  const mine = (f: number) => searched.has(f) && runs(f);
  return [...new Set([...now, ...unsure])].filter((f) => (mine(f) ? unsure.has(f) : now.includes(f))).sort((a, b) => a - b);
}

/** Clip steps with a mark, in order. */
export function markedSteps(track: Track, clip: Clip): number[] {
  return clipFrames(clip).filter((f) => getMark(track, f) !== undefined);
}

/** Marked frames that are not analysed: outside the clip or off its step size. */
export function marksOutsideClip(track: Track, clip: Clip): number[] {
  const steps = new Set(clipFrames(clip));
  return Object.keys(track.marks)
    .map(Number)
    .filter((f) => !steps.has(f))
    .sort((a, b) => a - b);
}

/** Unmarked clip steps between the first and last marked step (FR-TRK-06). */
export function gapFrames(track: Track, clip: Clip): number[] {
  const frames = clipFrames(clip);
  const marked = frames.map((f) => getMark(track, f) !== undefined);
  const first = marked.indexOf(true);
  const last = marked.lastIndexOf(true);
  if (first < 0) return [];
  return frames.slice(first, last + 1).filter((_, i) => !marked[first + i]);
}

/**
 * Fill every gap by linear interpolation in time between the marked steps either side
 * (FR-TRK-06: offered, never automatic). Returns the new track and how many marks were added.
 */
export function fillGaps(track: Track, clip: Clip, ptsUs: readonly number[]): { track: Track; added: number } {
  const frames = clipFrames(clip);
  const marks = { ...track.marks };
  let added = 0;
  let prev = -1; // index into frames of the last marked step
  frames.forEach((f, i) => {
    const m = getMark(track, f);
    if (!m) return;
    if (prev >= 0 && i - prev > 1) {
      const a = getMark(track, frames[prev]!)!;
      const ta = frameTime(ptsUs, clip, frames[prev]!);
      const tb = frameTime(ptsUs, clip, f);
      for (let j = prev + 1; j < i; j++) {
        const u = tb > ta ? (frameTime(ptsUs, clip, frames[j]!) - ta) / (tb - ta) : (j - prev) / (i - prev);
        marks[String(frames[j]!)] = [a[0] + u * (m[0] - a[0]), a[1] + u * (m[1] - a[1])];
        added++;
      }
    }
    prev = i;
  });
  return { track: { ...track, marks }, added };
}

export interface ImageSeries {
  frames: number[];
  t: number[];
  x: number[];
  y: number[];
  vx: number[];
  vy: number[];
  ax: number[];
  ay: number[];
}

/**
 * Position, velocity and acceleration over the clip steps in image pixels (y down) and seconds,
 * for drawing vectors on the video. NaN where a step has no mark or the estimate would span a gap.
 */
export function imageSeries(track: Track, clip: Clip, ptsUs: readonly number[]): ImageSeries {
  const frames = clipFrames(clip);
  const t = frames.map((f) => frameTime(ptsUs, clip, f));
  const x = frames.map((f) => getMark(track, f)?.[0] ?? Number.NaN);
  const y = frames.map((f) => getMark(track, f)?.[1] ?? Number.NaN);
  return { frames, t, x, y, vx: velocity(t, x), vy: velocity(t, y), ax: acceleration(t, x), ay: acceleration(t, y) };
}

/** The clip step nearest a frame (for snapping the playhead in the Track step). */
export function nearestStep(clip: Clip, frame: number): number {
  const frames = clipFrames(clip);
  let best = frames[0] ?? clip.start;
  for (const f of frames) if (Math.abs(f - frame) < Math.abs(best - frame)) best = f;
  return best;
}

/** The last clip step (the clip's end may fall between steps). */
export function lastStep(clip: Clip): number {
  return clip.start + Math.floor((clip.end - clip.start) / clip.step) * clip.step;
}
