/** Which workflow steps are done, for the ticks on the stepper. Everything but Axes comes from
 *  the saved project, so the ticks survive a reload. */

import { pixelsPerUnit } from '../analysis/calibration';
import { FAMILIES } from '../analysis/graphModel';
import { markedSteps } from './tracks';
import type { Project } from './schema';

/** Fewest marks in the clip for a track to count as tracked. */
export const MIN_TRACKED = 3;

export interface StepsDone {
  clip: boolean;
  scale: boolean;
  axes: boolean;
  track: boolean;
  analyse: boolean;
  export: boolean;
}

/** `axesSeen`: the Axes step was opened or the axes moved from their default (the centred,
 *  level axes are a fine choice, so looking at them is enough). */
export function stepsDone(p: Project | null | undefined, axesSeen: boolean): StepsDone {
  if (!p) return { clip: false, scale: false, axes: false, track: false, analyse: false, export: false };
  const tracked = new Set(p.tracks.filter((tr) => markedSteps(tr, p.clip).length >= MIN_TRACKED).map((tr) => tr.id));
  return {
    clip: p.media.ptsUs.length > 0,
    scale: pixelsPerUnit(p.calibration) !== null,
    axes: axesSeen,
    track: tracked.size > 0,
    // A model (not None) chosen on the graph for a tracked object.
    analyse: p.fits.some((f) => f.graph === 0 && f.family !== 'none' && (FAMILIES as readonly string[]).includes(f.family) && tracked.has(f.track)),
    export: p.exported !== undefined,
  };
}
