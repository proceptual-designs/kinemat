/**
 * Which corner of the autotracker's box carries its resize handle (FR-TRK-09). Bottom-right by
 * default; when the object is near the right or bottom edge of the video the handle would sit off
 * the frame where nobody can reach it, so it moves to a corner that fits, preferring to flip only
 * the side that is short of room.
 */

/** Signs of the corner from the box centre: +1 right or down, -1 left or up. */
export type Corner = readonly [sx: 1 | -1, sy: 1 | -1];

/**
 * The corner for a box centred on `at` with its handle `h` image pixels out on each axis, in a
 * `width` x `height` frame. `margin` (image pixels) keeps the handle's centre that far inside.
 */
export function trackerCorner(at: readonly [number, number], h: number, width: number, height: number, margin = 0): Corner {
  const fits = (v: number, d: number, size: number) => fitsOn(v + d, size, margin);
  const sx = fits(at[0], h, width) ? 1 : fits(at[0], -h, width) ? -1 : at[0] < width / 2 ? 1 : -1;
  const sy = fits(at[1], h, height) ? 1 : fits(at[1], -h, height) ? -1 : at[1] < height / 2 ? 1 : -1;
  return [sx, sy];
}

const fitsOn = (v: number, size: number, margin: number) => v >= margin && v <= size - margin;

/**
 * The corner to use now, given the one in use (`prev`, or null for a new box): kept while its
 * handle still fits, so a box resized by the arrow keys or a drag never sends its handle to the
 * other side mid-way (the same key would then work the other way round); else a fresh choice.
 */
export function keepCorner(prev: Corner | null, at: readonly [number, number], h: number, width: number, height: number, margin = 0): Corner {
  if (prev && fitsOn(at[0] + prev[0] * h, width, margin) && fitsOn(at[1] + prev[1] * h, height, margin)) return prev;
  return trackerCorner(at, h, width, height, margin);
}
