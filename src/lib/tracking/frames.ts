/**
 * Video frames for the autotracker: each decoded frame is drawn upright (FR-MED-04) on one
 * reusable canvas, and the tracker reads only the rectangles it needs from it. The bitmap is
 * drawn at once and not kept (it belongs to the frame cache, hard rule 6).
 */
import { uprightSize } from '../video/codecs';
import { drawUpright } from '../video/draw';
import type { FrameSource } from '../video/types';
import type { Frame } from './autotrack';

export function frameReader(source: FrameSource): (index: number) => Promise<Frame> {
  const up = uprightSize(source.width, source.height, source.rotation);
  const canvas = typeof OffscreenCanvas === 'function' ? new OffscreenCanvas(up.width, up.height) : document.createElement('canvas');
  // CPU-backed: the tracker reads back small rectangles every frame.
  const ctx = canvas.getContext('2d', { willReadFrequently: true }) as CanvasRenderingContext2D | OffscreenCanvasRenderingContext2D | null;
  return async (index) => {
    const bitmap = await source.getFrame(index, true);
    if (!ctx) throw new Error('No 2D canvas for autotracking.');
    drawUpright(canvas, bitmap, source);
    return { width: up.width, height: up.height, read: (r) => ({ ...r, data: ctx.getImageData(r.x, r.y, r.w, r.h).data }) };
  };
}
