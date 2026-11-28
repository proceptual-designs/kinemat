import { describe, expect, it } from 'vitest';
import { placeMenu } from './menuPlace';

describe('dropdown menus attached to their button (tablets and computers)', () => {
  const view = [1280, 800] as const;

  it('opens under a button on the left, lined up with its left edge', () => {
    expect(placeMenu({ left: 16, top: 6, right: 160, bottom: 50 }, 300, 260, ...view)).toEqual({ left: 16, top: 56 });
  });

  it('lines up with the right edge for a button on the right (the offline chip)', () => {
    expect(placeMenu({ left: 1100, top: 12, right: 1264, bottom: 44 }, 300, 200, ...view)).toEqual({ left: 964, top: 50 });
  });

  it('opens above a button near the bottom of the window', () => {
    expect(placeMenu({ left: 900, top: 700, right: 944, bottom: 744 }, 260, 240, ...view)).toEqual({ left: 684, top: 454 });
  });

  it('stays inside the window, even for a menu taller than the space either side', () => {
    const p = placeMenu({ left: 1250, top: 380, right: 1280, bottom: 420 }, 300, 700, ...view);
    expect(p.left).toBe(1280 - 8 - 300);
    expect(p.top).toBeGreaterThanOrEqual(8);
    expect(p.top + 700).toBeLessThanOrEqual(800 - 8 + 1e-9);
  });
});
