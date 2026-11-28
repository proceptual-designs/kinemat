/**
 * Present a frame source on a project's stored, exact frame times (DM-02).
 *
 * A project made where WebCodecs works stores exact timestamps. Opened later through the
 * approximate fallback, the browser may count frames slightly differently. The project's own
 * times and frame count must still rule, so frame i is drawn from the source frame nearest in
 * time to stored time i. The timing stays marked approximate, because which frame the fallback
 * shows is still a best guess.
 */
import type { FrameSource } from './types';

/** Index of the time in a sorted list closest to `t`. */
export function nearestIndex(sorted: readonly number[], t: number): number {
  let lo = 0;
  let hi = sorted.length - 1;
  if (hi < 0) return 0;
  while (lo < hi) {
    const mid = (lo + hi) >> 1;
    if (sorted[mid]! < t) lo = mid + 1;
    else hi = mid;
  }
  if (lo > 0 && Math.abs(sorted[lo - 1]! - t) <= Math.abs(sorted[lo]! - t)) return lo - 1;
  return lo;
}

export function alignToTimes(source: FrameSource, ptsUs: readonly number[]): FrameSource {
  if (ptsUs.length === 0 || source.ptsUs === ptsUs) return source;
  return {
    width: source.width,
    height: source.height,
    rotation: source.rotation,
    ptsUs,
    approximateTiming: source.approximateTiming,
    codecLabel: source.codecLabel,
    getFrame: (i, stepping) => {
      const k = Math.max(0, Math.min(ptsUs.length - 1, Math.round(i)));
      return source.getFrame(nearestIndex(source.ptsUs, ptsUs[k]!), stepping);
    },
    hasFrame: (i) => {
      const k = Math.max(0, Math.min(ptsUs.length - 1, Math.round(i)));
      return source.hasFrame(nearestIndex(source.ptsUs, ptsUs[k]!));
    },
    close: () => source.close(),
  };
}
