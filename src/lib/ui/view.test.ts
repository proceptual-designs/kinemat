import { describe, expect, it } from 'vitest';
import { NO_ZOOM, clampView, keepInView, panBy, zoomAbout } from './view';

const W = 360;
const H = 240;

describe('view', () => {
  it('zooms about a point, which stays still on screen', () => {
    const v = zoomAbout(NO_ZOOM, 2, 90, 60, W, H);
    expect(v.zoom).toBe(2);
    // Content point (90, 60) is still at stage (90, 60).
    expect(v.tx + 90 * v.zoom).toBeCloseTo(90, 9);
    expect(v.ty + 60 * v.zoom).toBeCloseTo(60, 9);
  });

  it('stops at 1x and 8x', () => {
    expect(zoomAbout(NO_ZOOM, 0.5, 10, 10, W, H)).toEqual(NO_ZOOM);
    let v = NO_ZOOM;
    for (let i = 0; i < 10; i++) v = zoomAbout(v, 2, 180, 120, W, H);
    expect(v.zoom).toBe(8);
  });

  it('never pans the frame away from the stage edges', () => {
    const v = zoomAbout(NO_ZOOM, 2, 0, 0, W, H);
    expect(panBy(v, 50, 50, W, H)).toEqual({ zoom: 2, tx: 0, ty: 0 });
    expect(panBy(v, -1000, -1000, W, H)).toEqual({ zoom: 2, tx: -W, ty: -H });
    expect(clampView({ zoom: 1, tx: -5, ty: 3 }, W, H)).toEqual(NO_ZOOM);
  });

  it('scrolls to keep a point in view', () => {
    const v = zoomAbout(NO_ZOOM, 4, 0, 0, W, H); // showing the top-left quarter-ish
    const k = keepInView(v, 300, 200, W, H);
    const sx = k.tx + 300 * k.zoom;
    const sy = k.ty + 200 * k.zoom;
    expect(sx).toBeLessThanOrEqual(W - 40 + 1e-9);
    expect(sy).toBeLessThanOrEqual(H - 40 + 1e-9);
  });
});
