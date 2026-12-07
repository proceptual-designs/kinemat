/**
 * One autotrack run (FR-TRK-09): from the student's mark, step forward (or backward) through the
 * clip, marking the object on each step until the clip ends, the object is lost or leaves the view,
 * the run reaches a mark the student placed, or the student stops it.
 *
 * Independent of the video layer: `frame(f)` supplies pixels, so it runs the same on real video
 * and on the synthetic scenes in the tests.
 */
import type { Point } from '../project/schema';
import { createTracker, predict, searchRadius, SURE, type Frame, type Match, type TrackOptions } from './autotrack';

/** Consecutive steps without a match before the run gives up. */
export const MAX_MISSES = 5;
/** A match this far below the run's recent scores is flagged for checking. */
export const DROP = 0.15;

/** How a run ended. 'ambiguous': two look-alikes the motion could not tell apart (the object is
 *  in view, but which one it is is not clear). */
export type RunEnd = 'end' | 'lost' | 'ambiguous' | 'left' | 'mark' | 'stopped' | 'edge';

export interface RunOptions {
  /** The frame of the student's mark, and the mark. */
  from: number;
  at: Point;
  /** The clip's steps to visit, in order: after `from`, or before it (nearest first) going backward. */
  steps: readonly number[];
  /** Going backward in time: the prediction runs on reversed time. */
  backward?: boolean;
  /** Frames between steps, for the prediction's time base. */
  stepSize: number;
  /** Marks of the track behind the run (frame, x, y), for the first predictions. */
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
  /** How to follow the object (turning, centring). */
  track?: TrackOptions;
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
  const tracker = createTracker(first, o.at, o.radius, o.track);
  if (!tracker) return { end: 'edge', frame: o.from, marked: 0, uncertain: 0, radius: 0 };
  const r = tracker.radius;
  // Time in steps, reversed going backward, so the prediction always looks at "earlier" marks.
  const t = (f: number) => (o.backward ? -f : f) / o.stepSize;
  const known: [number, number, number][] = (o.history ?? [])
    .map((h) => [t(h[0]), h[1], h[2]] as [number, number, number])
    .filter((h) => h[0] < t(o.from))
    .sort((a, b) => a[0] - b[0]);
  known.push([t(o.from), o.at[0], o.at[1]]);
  // Recent scores: a match well below them is flagged for checking. (Absolute scores vary a lot
  // between objects: a turning pendulum bob may match at 0.7 all the way and be right.)
  const recent: number[] = [];
  let marked = 0;
  let uncertain = 0;
  let misses = 0;
  let firstMiss = o.from;
  /** The object was predicted at the edge of the view when it was first missed: it is leaving, not lost. */
  let atEdge = false;
  let last = o.from;
  /** After a jump (found again more than 3 radii from the prediction): the run may now be on
   *  something else, so its marks stay flagged until a sure match (FR-TRK-06). Not until one as
   *  good as before the jump: a wrong jump (a can to a patch of floor, a still cart to a spot 71 px
   *  away) matched just as well as the run had, so a run that never matches surely stays flagged
   *  after a jump. A sure match on an identical object also clears it: only the jump is flagged. */
  let doubt = false;
  for (const f of o.steps) {
    if (o.stopped()) return { end: 'stopped', frame: last, marked, uncertain, radius: r };
    if (o.existing(f) === 'hand') return { end: 'mark', frame: f, marked, uncertain, radius: r };
    const p = predict(known, t(f));
    if (!p) return { end: 'lost', frame: f, marked, uncertain, radius: r };
    const fr = await o.frame(f);
    if (o.stopped()) return { end: 'stopped', frame: last, marked, uncertain, radius: r };
    if (p.x < -r || p.y < -r || p.x > fr.width + r || p.y > fr.height + r) return { end: 'left', frame: last, marked, uncertain, radius: r };
    const m = tracker.step(fr, [p.x, p.y], searchRadius(r, p.speed, misses), misses, searchRadius(r, p.speed, 0));
    last = f;
    o.onstep?.(f);
    // Two look-alikes the motion cannot tell apart: whichever the run took next could be the other
    // one, so it stops here, leaving the rest for the student (FR-TRK-06). After misses, the object
    // was lost first.
    if (m.ambiguous) return { end: misses ? (atEdge ? 'left' : 'lost') : 'ambiguous', frame: misses ? (atEdge ? last : firstMiss) : f, marked, uncertain, radius: r };
    if (m.found) {
      // Found again (wider or by colour): already flagged, and its score says nothing about the run.
      const refound = m.uncertain;
      if (!refound && recent.length >= 3) {
        const typical = [...recent].sort((a, b) => a - b)[recent.length >> 1]!;
        if (m.score < typical - DROP) m.uncertain = true;
      }
      if (m.jumped && Math.hypot(m.x - p.x, m.y - p.y) > 3 * r) doubt = true;
      else if (doubt && m.score >= SURE) doubt = false;
      else if (doubt) m.uncertain = true;
      // Scores from marks in doubt may be on something else: they do not set the run's typical score.
      if (!refound && !doubt) {
        recent.push(m.score);
        if (recent.length > 15) recent.shift();
      }
      known.push([t(f), m.x, m.y]);
      misses = 0;
      marked++;
      if (m.uncertain) uncertain++;
      o.onmark(f, m);
    } else {
      if (misses === 0) {
        firstMiss = f;
        atEdge = Math.min(p.x, p.y, fr.width - p.x, fr.height - p.y) < 1.5 * r;
      }
      if (++misses >= MAX_MISSES) return { end: atEdge ? 'left' : 'lost', frame: atEdge ? last : firstMiss, marked, uncertain, radius: r };
    }
  }
  return { end: misses ? (atEdge ? 'left' : 'lost') : 'end', frame: misses ? firstMiss : last, marked, uncertain, radius: r };
}
