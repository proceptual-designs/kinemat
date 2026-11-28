/**
 * Playback pacing. Playback shows the frame due at (elapsed time x speed). When the decoder is
 * slower than real time (a phone, a 60 fps clip), the due frame may not be decoded yet; showing it
 * anyway means the screen waits on the decoder and then jumps ahead. Instead, show the newest
 * decoded frame on the way to it, and let the playback clock wait there, so a slow device plays
 * smoothly but more slowly rather than pausing and jumping.
 */

/**
 * The frame to show now: `due` if it is ready, else the newest ready frame after `shown` and
 * before `due`, else `shown` (hold). `due` is never behind `shown`.
 */
export function playbackFrame(shown: number, due: number, ready: (f: number) => boolean): number {
  if (due <= shown || ready(due)) return due;
  for (let f = due - 1; f > shown; f--) if (ready(f)) return f;
  return shown;
}

/** How long playback holds one frame waiting for the decoder before it shows the due frame anyway
 *  (asking for it directly), so a frame that was never requested cannot stop playback. */
export const MAX_WAIT_MS = 400;
