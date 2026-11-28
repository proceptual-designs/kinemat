/**
 * One autotrack run (FR-TRK-09): from the student's mark, step forward through the clip, marking
 * the object on each step until the clip ends, the object is lost or leaves the view, the run
 * reaches a mark the student placed, or the student stops it.
 *
 * Independent of the video layer: `frame(f)` supplies pixels, so it runs the same on real video
 * and on the synthetic scenes in the tests.
 */
import type { Point } from '../project/schema';
import { createTracker, predict, searchRadius, type Frame, type Match } from './autotrack';

/** Consecutive steps without a match before the run gives up. */
export const MAX_MISSES = 5;
/** A match this far below the run's recent scores is flagged for checking. */
export const DROP = 0.15;

export type RunEnd = 'end' | 'lost' | 'left' | 'mark' | 'stopped' | 'edge';

export interface RunOptions {
  /** The frame of the student's mark, and the mark. */
  from: number;
  at: Point;
  /** The clip's steps after `from`, in order. */
  steps: readonly number[];
  /** Frames between steps, for the prediction's time base. */
  stepSize: number;
  /** Earlier marks of the track (frame, x, y), for the first predictions. */
  history?: readonly (readonly [number, number, number])[];
  /** Pixels of a frame. */
  frame(f: number): Promise<Frame>;
  /** What is already on a step: nothing, a mark a run placed (replaced), or one the student placed (the run stops). */
  existing(f: number): 'none' | 'auto' | 'hand';
  /** A match was found on step f. */
  onmark(f: number, m: Match): void;
  /** A step was searched (found or not), for progress. */
  onstep?(f: number): void;
  /** True once the student asks to stop. */
  stopped(): boolean;
  /** Object radius, if known. */
  radius?: number;
}

export interface RunResult {
  end: RunEnd;
  /** The step where the run ended: the first missed step when lost, the student's mark, or the last step searched. */
  frame: number;
  marked: number;
  uncertain: number;
  radius: number;
}

export async function autotrack(o: RunOptions): Promise<RunResult> {
  const first = await o.frame(o.from);
  const tracker = createTracker(first, o.at, o.radius);
  if (!tracker) return { end: 'edge', frame: o.from, marked: 0, uncertain: 0, radius: 0 };
  const r = tracker.radius;
  const t = (f: number) => f / o.stepSize;
  const known: [number, number, number][] = (o.history ?? []).filter((h) => h[0] < o.from).map((h) => [t(h[0]), h[1], h[2]]);
  known.push([t(o.from), o.at[0], o.at[1]]);
  // Recent scores: a match well below them is flagged for checking. (Absolute scores vary a lot
  // between objects: a turning pendulum bob may match at 0.7 all the way and be right.)
  const recent: number[] = [];
  let marked = 0;
  let uncertain = 0;
  let misses = 0;
  let firstMiss = o.from;
  let last = o.from;
  for (const f of o.steps) {
    if (o.stopped()) return { end: 'stopped', frame: last, marked, uncertain, radius: r };
    if (o.existing(f) === 'hand') return { end: 'mark', frame: f, marked, uncertain, radius: r };
    const p = predict(known, t(f));
    if (!p) return { end: 'lost', frame: f, marked, uncertain, radius: r };
    const fr = await o.frame(f);
    if (o.stopped()) return { end: 'stopped', frame: last, marked, uncertain, radius: r };
    if (p.x < -r || p.y < -r || p.x > fr.width + r || p.y > fr.height + r) return { end: 'left', frame: last, marked, uncertain, radius: r };
    const m = tracker.step(fr, [p.x, p.y], searchRadius(r, p.speed, misses));
    last = f;
    o.onstep?.(f);
    if (m.found) {
      // Found again (wider or by colour): already flagged, and its score says nothing about the run.
      const refound = m.uncertain;
      if (!refound && recent.length >= 3) {
        const typical = [...recent].sort((a, b) => a - b)[recent.length >> 1]!;
        if (m.score < typical - DROP) m.uncertain = true;
      }
      if (!refound) {
        recent.push(m.score);
        if (recent.length > 15) recent.shift();
      }
      known.push([t(f), m.x, m.y]);
      misses = 0;
      marked++;
      if (m.uncertain) uncertain++;
      o.onmark(f, m);
    } else {
      if (misses === 0) firstMiss = f;
      if (++misses >= MAX_MISSES) return { end: 'lost', frame: firstMiss, marked, uncertain, radius: r };
    }
  }
  return { end: misses ? 'lost' : 'end', frame: misses ? firstMiss : last, marked, uncertain, radius: r };
}
