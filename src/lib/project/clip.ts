/**
 * The clip and its time axis (FR-CLP-03, -04, -05; DM-02).
 *
 * Frame times always come from the stored presentation timestamps. A true-frame-rate override
 * (for slow-motion video) does not change them: it scales them by recorded fps / real fps, so it
 * can be undone by clearing it. t = 0 is at the chosen step (by default the clip's first step).
 */
import { nominalFps } from '../video/frameTable';
import type { Clip } from './schema';

/** Keep a clip valid for a video with `frameCount` frames. At least 3 frames, so v and a exist. */
export function normaliseClip(clip: Clip, frameCount: number): Clip {
  const last = Math.max(0, frameCount - 1);
  const minSpan = Math.min(2, last);
  let start = clamp(Math.round(clip.start), 0, Math.max(0, last - minSpan));
  let end = clamp(Math.round(clip.end), start + minSpan, last);
  if (end < start) [start, end] = [end, start];
  // At most half the span, so there are always at least 3 steps and acceleration exists.
  const step = clamp(Math.round(clip.step) || 1, 1, Math.max(1, Math.floor((end - start) / 2)));
  const steps = Math.floor((end - start) / step) + 1;
  const t0Step = clamp(Math.round(clip.t0Step), 0, steps - 1);
  const fps = clip.fps !== null && Number.isFinite(clip.fps) && clip.fps > 0 ? clip.fps : null;
  return { start, end, step, fps, t0Step };
}

/** The frame that t = 0 is at. */
export function zeroFrame(clip: Clip): number {
  return clip.start + clip.t0Step * clip.step;
}

/**
 * Apply a change to the clip and keep it valid. t = 0 stays on the same frame when the start or
 * step size changes (it is stored as a step number, so it would otherwise move), or on the
 * nearest step to it; if that frame leaves the clip, t = 0 goes to the clip's first step.
 */
export function changeClip(old: Clip, patch: Partial<Clip>, frameCount: number): Clip {
  const next = normaliseClip({ ...old, ...patch }, frameCount);
  if (patch.t0Step !== undefined) return next;
  const zero = zeroFrame(old);
  const t0Step = zero >= next.start && zero <= next.end ? Math.round((zero - next.start) / next.step) : 0;
  return normaliseClip({ ...next, t0Step }, frameCount);
}

/** Frame indices of the clip's steps, in order. */
export function clipFrames(clip: Clip): number[] {
  const out: number[] = [];
  for (let f = clip.start; f <= clip.end; f += clip.step) out.push(f);
  return out;
}

/** The video's frame rate as recorded: the mean rate over the whole video. The mean, not the
 *  median frame gap, because timestamps are rounded to whole microseconds and the mean averages
 *  that rounding away (exact for constant frame rate, sensible for variable). */
export function recordedFps(ptsUs: readonly number[]): number {
  const n = ptsUs.length;
  if (n < 2) return nominalFps(ptsUs);
  const span = ptsUs[n - 1]! - ptsUs[0]!;
  return span > 0 ? ((n - 1) * 1e6) / span : 0;
}

/** Factor that converts stored video time to real time: 1 normally, recorded/real for slow motion. */
export function timeScale(ptsUs: readonly number[], fpsOverride: number | null): number {
  if (fpsOverride === null) return 1;
  const recorded = recordedFps(ptsUs);
  return recorded > 0 ? recorded / fpsOverride : 1;
}

/** Real time in seconds of any frame, measured from the t = 0 step. */
export function frameTime(ptsUs: readonly number[], clip: Clip, frame: number): number {
  const t0 = ptsUs[zeroFrame(clip)] ?? 0;
  const t = ptsUs[frame] ?? 0;
  return ((t - t0) / 1e6) * timeScale(ptsUs, clip.fps);
}

/** Times of every clip step, in seconds. */
export function stepTimes(ptsUs: readonly number[], clip: Clip): number[] {
  return clipFrames(clip).map((f) => frameTime(ptsUs, clip, f));
}

/** Nearest clip step at or before a frame, or null if the frame is outside the clip. */
export function stepOfFrame(clip: Clip, frame: number): number | null {
  if (frame < clip.start || frame > clip.end) return null;
  return Math.floor((frame - clip.start) / clip.step);
}

function clamp(v: number, lo: number, hi: number): number {
  return Math.min(hi, Math.max(lo, v));
}
