/** Draw a decoded frame upright (FR-MED-04) onto a canvas of any size. */
import { uprightSize } from './codecs';
import type { FrameSource } from './types';

export function drawUpright(c: HTMLCanvasElement | OffscreenCanvas, bitmap: ImageBitmap, source: Pick<FrameSource, 'width' | 'height' | 'rotation'>, scale = 1): void {
  const up = uprightSize(source.width, source.height, source.rotation);
  const w = Math.max(1, Math.round(up.width * scale));
  const h = Math.max(1, Math.round(up.height * scale));
  if (c.width !== w || c.height !== h) {
    c.width = w;
    c.height = h;
  }
  // Both canvas kinds have the 2D methods used here (the union's getContext overloads do not merge).
  const ctx = c.getContext('2d') as CanvasRenderingContext2D | null;
  if (!ctx) return;
  ctx.save();
  ctx.scale(scale, scale);
  if (source.rotation === 90) {
    ctx.translate(up.width, 0);
    ctx.rotate(Math.PI / 2);
  } else if (source.rotation === 180) {
    ctx.translate(up.width, up.height);
    ctx.rotate(Math.PI);
  } else if (source.rotation === 270) {
    ctx.translate(0, up.height);
    ctx.rotate(-Math.PI / 2);
  }
  ctx.drawImage(bitmap, 0, 0, source.width, source.height);
  ctx.restore();
}
