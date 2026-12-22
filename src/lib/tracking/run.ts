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
  /** The project's other tracks' marks on step f, one entry per track in the same order every
   *  call (undefined: none, or one not to trust). A match on one is that track's object, not this
   *  one (two tracks claiming one object after a collision), so the run does not take it. A track
   *  with a mark on this run's own start point follows the same object (to compare, say) and is
   *  left out. */
  others?(f: number): readonly (Point | undefined)[];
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
  /** The last found step was a ring match (a spinning object): see `Match.ringed`. */
  let ringing = false;
  // Another track on this run's own object (two tracks to compare) is not a rival: one whose marks
  // are within a radius of this track's on at least half the frames where both have one (the
  // start mark and the marks behind the run).
  const near: number[] = [];
  const both: number[] = [];
  for (const [f, x, y] of [[o.from, o.at[0], o.at[1]] as const, ...(o.history ?? [])]) {
    (o.others?.(f) ?? []).forEach((q, i) => {
      if (!q) return;
      both[i] = (both[i] ?? 0) + 1;
      if (Math.hypot(q[0] - x, q[1] - y) < r) near[i] = (near[i] ?? 0) + 1;
    });
  }
  const same = (i: number) => !!both[i] && (near[i] ?? 0) >= both[i]! / 2;
  const othersAt = (f: number): Point[] => (o.others?.(f) ?? []).flatMap((q, i) => (q && !same(i) ? [q] : []));
  /** Where the object was last marked going out of the view, and how fast it went (`leaving`). */
  let exit: { t: number; at: Point; speed: number } | null = null;
  /** The last miss was on another track's object: the run stops as two objects together, not lost. */
  let blocked = false;
  /** A miss since the last match was on another track's object: the next mark is worth a look. */
  let overlapped = false;
  for (const f of o.steps) {
    if (o.stopped()) return { end: 'stopped', frame: last, marked, uncertain, radius: r };
    if (o.existing(f) === 'hand') return { end: 'mark', frame: f, marked, uncertain, radius: r };
    const p = predict(known, t(f));
    if (!p) return { end: 'lost', frame: f, marked, uncertain, radius: r };
    const fr = await o.frame(f);
    if (o.stopped()) return { end: 'stopped', frame: last, marked, uncertain, radius: r };
    if (p.x < -r || p.y < -r || p.x > fr.width + r || p.y > fr.height + r) return { end: 'left', frame: last, marked, uncertain, radius: r };
    // Going out of the view: the prediction is within 1.5 radii of an edge of the frame and the object
    // is moving towards that edge, which need not be the nearest one (a ball rolling along the bottom
    // and out of the side) (over its last few marks; one at rest by the edge, or moving along
    // it, is not leaving). From then on, until a sure match shows it in view again or it is marked
    // well inside the frame, a good match further from where it went out than it could have moved
    // since (at that speed, or as far as the prediction has gone, and 3 radii more) is not the
    // object: by the edge the run ends as left the view, elsewhere it is a miss. As it goes out its
    // match slides back from the edge, pulling the prediction back inside, and an identical ball
    // elsewhere (on a shelf) is not it. A match near the prediction is always within reach, and a
    // bounce off the edge lands near where the object went out (FR-TRK-06).
    const [lt, lx, ly] = known.at(-1)!;
    const [at, ax, ay] = known.slice(-4).find((k) => lt - k[0] <= 10) ?? known.at(-1)!;
    const vx = lt > at ? (lx - ax) / (lt - at) : 0;
    const vy = lt > at ? (ly - ay) / (lt - at) : 0;
    const edges = [p.x, p.y, fr.width - p.x, fr.height - p.y];
    const outward = [-vx, -vy, vx, vy];
    if (edges.some((d, i) => d < 1.5 * r && outward[i]! > 0.1 * r)) exit = { t: lt, at: [lx, ly], speed: Math.hypot(vx, vy) };
    // Marked well inside the frame again (more than 3 radii from every edge): not leaving.
    else if (Math.min(lx, ly, fr.width - lx, fr.height - ly) > 3 * r) exit = null;
    const leaving = exit ? { from: exit.at, max: Math.max(exit.speed * (t(f) - exit.t), Math.hypot(p.x - exit.at[0], p.y - exit.at[1])) + 3 * r } : undefined;
    const m = tracker.step(fr, [p.x, p.y], searchRadius(r, p.speed, misses), misses, searchRadius(r, p.speed, 0), othersAt(f), leaving);
    last = f;
    o.onstep?.(f);
    if (m.left) return { end: 'left', frame: last, marked, uncertain, radius: r };
    // Two look-alikes the motion cannot tell apart: whichever the run took next could be the other
    // one, so it stops here, leaving the rest for the student (FR-TRK-06). After misses, the object
    // was lost first.
    if (m.ambiguous) return { end: misses ? (atEdge ? 'left' : 'lost') : 'ambiguous', frame: misses ? (atEdge ? last : firstMiss) : f, marked, uncertain, radius: r };
    if (m.found) {
      // Found again (wider, by colour, or by the ring test off the prediction or after a miss):
      // already flagged, and its score says nothing about the run.
      const refound = m.uncertain;
      // The first ring match after template matches is a sudden fall in score: worth a look (the
      // object may be partly hidden). Later ones, while it spins, are not flagged for their score.
      if (m.ringed && !ringing) m.uncertain = true;
      ringing = !!m.ringed;
      if (!refound && !m.ringed && recent.length >= 3) {
        const typical = [...recent].sort((a, b) => a - b)[recent.length >> 1]!;
        if (m.score < typical - DROP) m.uncertain = true;
      }
      // The first mark after an overlap with another track's object is always worth a look.
      if (overlapped) m.uncertain = true;
      overlapped = false;
      if (m.jumped && Math.hypot(m.x - p.x, m.y - p.y) > 3 * r) doubt = true;
      else if (doubt && m.score >= SURE) doubt = false;
      else if (doubt) m.uncertain = true;
      // Scores from marks in doubt may be on something else, and a ring match's is weak by nature:
      // neither sets the run's typical score.
      if (!refound && !doubt && !m.ringed) {
        recent.push(m.score);
        if (recent.length > 15) recent.shift();
      }
      // A sure match: the object is clearly in view (back from the edge, or not leaving after all).
      if (m.score >= SURE) exit = null;
      known.push([t(f), m.x, m.y]);
      misses = 0;
      marked++;
      if (m.uncertain) uncertain++;
      o.onmark(f, m);
    } else {
      ringing = false;
      if (misses === 0) {
        firstMiss = f;
        atEdge = Math.min(p.x, p.y, fr.width - p.x, fr.height - p.y) < 1.5 * r;
      }
      // On another track's object: which one comes out of the overlap is in doubt.
      blocked = !!m.taken;
      if (m.taken) overlapped = doubt = true;
      if (++misses >= MAX_MISSES) return { end: blocked ? 'ambiguous' : atEdge ? 'left' : 'lost', frame: atEdge && !blocked ? last : firstMiss, marked, uncertain, radius: r };
    }
  }
  return { end: misses ? (blocked ? 'ambiguous' : atEdge ? 'left' : 'lost') : 'end', frame: misses ? firstMiss : last, marked, uncertain, radius: r };
}
