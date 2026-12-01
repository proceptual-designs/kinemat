/**
 * Pan and zoom of the Analyse graph (FR-ANL-04). The view is a window in world units (the graph's
 * own columns, for example seconds across and metres up), saved with the project as `graph.view`.
 * No saved view means "fit the data". Screen positions are CSS pixels inside the plot rectangle;
 * screen y grows downwards, world y upwards.
 */
import type { Graph } from '../project/schema';

export interface GraphWindow {
  x: [number, number];
  y: [number, number];
}

/** The plot rectangle on screen: left, top, width and height in CSS pixels. */
export interface PlotRect {
  l: number;
  t: number;
  w: number;
  h: number;
}

/** A window with finite, increasing limits on both axes. */
export function isWindow(v: unknown): v is GraphWindow {
  if (typeof v !== 'object' || v === null) return false;
  const w = v as Record<string, unknown>;
  const pair = (p: unknown) => Array.isArray(p) && p.length === 2 && p.every((n) => typeof n === 'number' && Number.isFinite(n)) && p[0] < p[1];
  return pair(w.x) && pair(w.y);
}

/** World point under the screen point (px, py). */
export function toWorld(w: GraphWindow, r: PlotRect, px: number, py: number): [number, number] {
  return [w.x[0] + ((px - r.l) / r.w) * (w.x[1] - w.x[0]), w.y[0] + ((r.t + r.h - py) / r.h) * (w.y[1] - w.y[0])];
}

/** Zoom by `factor` (above 1 zooms in) keeping the world point (cx, cy) where it is on screen. */
export function zoomWindow(w: GraphWindow, factor: number, cx: number, cy: number): GraphWindow {
  const k = 1 / factor;
  return {
    x: [cx + (w.x[0] - cx) * k, cx + (w.x[1] - cx) * k],
    y: [cy + (w.y[0] - cy) * k, cy + (w.y[1] - cy) * k],
  };
}

/** Zoom about the middle of the window (the Zoom buttons and the + and - keys). */
export function zoomCentre(w: GraphWindow, factor: number): GraphWindow {
  return zoomWindow(w, factor, (w.x[0] + w.x[1]) / 2, (w.y[0] + w.y[1]) / 2);
}

/** Move the content by (dx, dy) screen pixels: a drag to the right shows what was to the left. */
export function panWindow(w: GraphWindow, r: PlotRect, dx: number, dy: number): GraphWindow {
  const ux = (dx / r.w) * (w.x[1] - w.x[0]);
  const uy = (dy / r.h) * (w.y[1] - w.y[0]);
  return { x: [w.x[0] - ux, w.x[1] - ux], y: [w.y[0] + uy, w.y[1] + uy] };
}

/**
 * Two-finger pinch from `start`: the world point that was under the fingers' first midpoint `m0`
 * follows the midpoint to `m1`, and the window shrinks by `factor` (the fingers' spread now over
 * their spread at the start). Pan and zoom in one gesture.
 */
export function pinchWindow(start: GraphWindow, r: PlotRect, m0: [number, number], m1: [number, number], factor: number): GraphWindow {
  const [wx, wy] = toWorld(start, r, m0[0], m0[1]);
  const z = zoomWindow(start, factor, wx, wy);
  return panWindow(z, r, m1[0] - m0[0], m1[1] - m0[1]);
}

/**
 * Keep zooming within sensible limits of the data's own window `auto`: in to a thousandth of its
 * span and out to ten times it, on each axis separately. The middle of the window stays put.
 */
export function clampWindow(w: GraphWindow, auto: GraphWindow, minFrac = 1e-3, maxFrac = 10): GraphWindow {
  const axis = (p: [number, number], a: [number, number]): [number, number] => {
    const span = a[1] - a[0];
    const s = Math.min(span * maxFrac, Math.max(span * minFrac, p[1] - p[0]));
    const mid = (p[0] + p[1]) / 2;
    return [mid - s / 2, mid + s / 2];
  };
  return { x: axis(w.x, auto.x), y: axis(w.y, auto.y) };
}

/**
 * Pan the least needed so the point (x, y) is inside the window with a margin of `margin` (a
 * fraction of the span) from each edge; the zoom is kept. Stepping through points by keyboard
 * while zoomed in uses this.
 */
export function keepPointInView(w: GraphWindow, x: number, y: number, margin = 0.08): GraphWindow {
  const axis = (p: [number, number], v: number): [number, number] => {
    if (!Number.isFinite(v)) return p;
    const m = (p[1] - p[0]) * margin;
    if (v < p[0] + m) return [v - m, v - m + (p[1] - p[0])];
    if (v > p[1] - m) return [v + m - (p[1] - p[0]), v + m];
    return p;
  };
  return { x: axis(w.x, x), y: axis(w.y, y) };
}

/** The point is inside the window (edges included). */
export function inWindow(w: GraphWindow, x: number, y: number): boolean {
  return x >= w.x[0] && x <= w.x[1] && y >= w.y[0] && y <= w.y[1];
}

/**
 * The graph as it stands in the current length unit. A saved fit range or view in another unit
 * (the stick's unit changed, or a file from 0.2.0 or earlier, which kept lengths in m once
 * calibrated) would show the wrong part of the data, so it is dropped; the graph is then marked
 * with the current unit.
 */
export function graphInUnit(g: Graph, unit: string): Graph {
  const was = g.unit ?? (unit === 'px' ? 'px' : 'm');
  if (was === unit && g.unit === unit) return g;
  const next: Graph = { ...g, unit };
  if (was !== unit) {
    delete next.range;
    delete next.view;
  }
  return next;
}
