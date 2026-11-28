/**
 * Zoom and pan of the video (FR-CLP-06, UX-02): up to 8x, kept so the frame always covers the
 * stage. The view is a CSS transform `translate(tx, ty) scale(zoom)` with its origin at the
 * stage's top-left corner; all lengths are stage (CSS) pixels.
 */
export interface View {
  zoom: number;
  tx: number;
  ty: number;
}

export const MAX_ZOOM = 8;
export const NO_ZOOM: View = { zoom: 1, tx: 0, ty: 0 };

/** Keep zoom in [1, 8] and the zoomed content covering the stage. */
export function clampView(v: View, w: number, h: number): View {
  const zoom = Math.min(MAX_ZOOM, Math.max(1, v.zoom));
  const tx = Math.min(0, Math.max(w - w * zoom, v.tx));
  const ty = Math.min(0, Math.max(h - h * zoom, v.ty));
  return { zoom, tx: tx === 0 ? 0 : tx, ty: ty === 0 ? 0 : ty };
}

/** Zoom by `factor` keeping the stage point (px, py) still. */
export function zoomAbout(v: View, factor: number, px: number, py: number, w: number, h: number): View {
  const zoom = Math.min(MAX_ZOOM, Math.max(1, v.zoom * factor));
  const k = zoom / v.zoom;
  return clampView({ zoom, tx: px - (px - v.tx) * k, ty: py - (py - v.ty) * k }, w, h);
}

export function panBy(v: View, dx: number, dy: number, w: number, h: number): View {
  return clampView({ zoom: v.zoom, tx: v.tx + dx, ty: v.ty + dy }, w, h);
}

/** Bring a content point (in unzoomed stage pixels) into view, for keyboard work while zoomed. */
export function keepInView(v: View, x: number, y: number, w: number, h: number, margin = 40): View {
  const sx = v.tx + x * v.zoom;
  const sy = v.ty + y * v.zoom;
  let { tx, ty } = v;
  if (sx < margin) tx += margin - sx;
  else if (sx > w - margin) tx -= sx - (w - margin);
  if (sy < margin) ty += margin - sy;
  else if (sy > h - margin) ty -= sy - (h - margin);
  return clampView({ ...v, tx, ty }, w, h);
}
