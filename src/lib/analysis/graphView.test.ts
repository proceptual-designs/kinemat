import { describe, expect, it } from 'vitest';
import { clampWindow, graphInUnit, inWindow, isWindow, keepPointInView, panWindow, pinchWindow, toWorld, zoomCentre, zoomWindow, type GraphWindow, type PlotRect } from './graphView';

const W: GraphWindow = { x: [0, 2], y: [-1, 3] };
const R: PlotRect = { l: 40, t: 10, w: 200, h: 100 };

describe('graph view (FR-ANL-04)', () => {
  it('maps screen points to world points, y upwards', () => {
    expect(toWorld(W, R, 40, 110)).toEqual([0, -1]); // bottom left
    expect(toWorld(W, R, 240, 10)).toEqual([2, 3]); // top right
    expect(toWorld(W, R, 140, 60)).toEqual([1, 1]);
  });

  it('zooms about a point, which stays put', () => {
    const z = zoomWindow(W, 2, 0.5, 0);
    expect(z.x[0]).toBeCloseTo(0.25, 12);
    expect(z.x[1]).toBeCloseTo(1.25, 12);
    expect(z.y[0]).toBeCloseTo(-0.5, 12);
    expect(z.y[1]).toBeCloseTo(1.5, 12);
    // The point's fraction across the window is unchanged.
    expect((0.5 - z.x[0]) / (z.x[1] - z.x[0])).toBeCloseTo((0.5 - W.x[0]) / (W.x[1] - W.x[0]), 12);
    // Zooming back out by the same factor restores the window.
    const back = zoomWindow(z, 0.5, 0.5, 0);
    expect(back.x[0]).toBeCloseTo(0, 12);
    expect(back.y[1]).toBeCloseTo(3, 12);
    const c = zoomCentre(W, 4);
    expect(c).toEqual({ x: [0.75, 1.25], y: [0.5, 1.5] });
  });

  it('pans by a pixel drag: content follows the finger', () => {
    const p = panWindow(W, R, 100, -50); // half the width right, half the height up
    expect(p.x).toEqual([-1, 1]);
    expect(p.y).toEqual([-3, 1]);
  });

  it('pinch zooms about the fingers and pans with their midpoint', () => {
    // Fingers spread to twice the distance around the middle of the plot: zoom in about (1, 1).
    const z = pinchWindow(W, R, [140, 60], [140, 60], 2);
    expect(z.x).toEqual([0.5, 1.5]);
    expect(z.y).toEqual([0, 2]);
    // Moving the midpoint as well pans: the world point first under it is under it again.
    const m = pinchWindow(W, R, [140, 60], [190, 35], 2);
    const [wx, wy] = toWorld(m, R, 190, 35);
    expect(wx).toBeCloseTo(1, 12);
    expect(wy).toBeCloseTo(1, 12);
  });

  it('limits zoom to between a thousandth and ten times the data window', () => {
    const tiny = clampWindow({ x: [1, 1 + 1e-9], y: [0, 1] }, W);
    expect(tiny.x[1] - tiny.x[0]).toBeCloseTo(2e-3, 12);
    expect((tiny.x[0] + tiny.x[1]) / 2).toBeCloseTo(1 + 5e-10, 12); // the middle stays put
    const huge = clampWindow({ x: [-100, 100], y: [-1, 3] }, W);
    expect(huge.x).toEqual([-10, 10]);
    expect(huge.y).toEqual([-1, 3]);
  });

  it('keeps a point in view by panning the least, at the same zoom', () => {
    const w: GraphWindow = { x: [0, 1], y: [0, 1] };
    expect(keepPointInView(w, 0.5, 0.5)).toEqual(w);
    const r = keepPointInView(w, 3, 0.5, 0.1);
    expect(r.x[1]).toBeCloseTo(3.1, 12);
    expect(r.x[1] - r.x[0]).toBeCloseTo(1, 12);
    expect(r.y).toEqual([0, 1]);
    const l = keepPointInView(w, 0.5, -2, 0.1);
    expect(l.y[0]).toBeCloseTo(-2.1, 12);
    expect(l.y[1]).toBeCloseTo(-1.1, 12);
    expect(inWindow(r, 3, 0.5)).toBe(true);
    expect(inWindow(w, 3, 0.5)).toBe(false);
  });

  it('accepts only finite, increasing windows', () => {
    expect(isWindow(W)).toBe(true);
    expect(isWindow({ x: [1, 0], y: [0, 1] })).toBe(false);
    expect(isWindow({ x: [0, Number.NaN], y: [0, 1] })).toBe(false);
    expect(isWindow({ x: [0, 1] })).toBe(false);
    expect(isWindow(null)).toBe(false);
  });
});

describe('graphInUnit', () => {
  const saved = { x: 't', y: 'y', tracks: ['a'], range: [0, 1] as [number, number], view: { x: [0, 1] as [number, number], y: [0, 2] as [number, number] } };

  it('keeps the range and view when they are already in the current unit', () => {
    const g = { ...saved, unit: 'cm' };
    expect(graphInUnit(g, 'cm')).toBe(g);
  });

  it('reads a file from 0.2.0 (no unit) as metres once calibrated, pixels before', () => {
    expect(graphInUnit(saved, 'm')).toEqual({ ...saved, unit: 'm' });
    expect(graphInUnit(saved, 'px')).toEqual({ ...saved, unit: 'px' });
    // A 0.2.0 project with a 50 cm stick: its view was in metres, now lengths are in cm.
    const g = graphInUnit(saved, 'cm');
    expect(g).toEqual({ x: 't', y: 'y', tracks: ['a'], unit: 'cm' });
    expect(saved.view).toBeDefined(); // the input is not changed
  });

  it('drops the range and view after the unit changed', () => {
    expect(graphInUnit({ ...saved, unit: 'cm' }, 'tiles')).toEqual({ x: 't', y: 'y', tracks: ['a'], unit: 'tiles' });
  });
});
