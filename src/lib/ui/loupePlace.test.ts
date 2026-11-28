import { describe, expect, it } from 'vitest';
import { cornerBox, nextCorner } from './loupePlace';

const W = 360;
const H = 240;
const S = 112;

describe('loupe placement', () => {
  it('starts in the corner farthest from the finger', () => {
    expect(nextCorner(null, 20, 20, W, H, S)).toBe('br');
    expect(nextCorner(null, 340, 230, W, H, S)).toBe('tl');
    expect(nextCorner(null, 30, 220, W, H, S)).toBe('tr');
  });

  it('stays put while the finger moves about, even along an edge', () => {
    let c = nextCorner(null, 60, 120, W, H, S); // finger on the left: loupe on the right
    for (const [x, y] of [[60, 5], [70, 235], [100, 10], [130, 200], [40, 120]] as const) {
      c = nextCorner(c, x, y, W, H, S);
      expect(c[1]).toBe('r');
    }
  });

  it('moves away only when the finger reaches it, never covering the finger', () => {
    let c = nextCorner(null, 40, 200, W, H, S); // tr
    expect(c).toBe('tr');
    const b = cornerBox('tr', W, H, S);
    c = nextCorner(c, b.left + 10, b.top + 10, W, H, S);
    expect(c).not.toBe('tr');
    const nb = cornerBox(c, W, H, S);
    const inside = (x: number, y: number) => x >= nb.left && x <= nb.left + S && y >= nb.top && y <= nb.top + S;
    expect(inside(b.left + 10, b.top + 10)).toBe(false);
  });

  it('keeps a mouse loupe in the top corners (the hint runs along the bottom)', () => {
    expect(nextCorner(null, 20, 20, W, H, S, 24, true)).toBe('tr');
    expect(nextCorner(null, 340, 20, W, H, S, 24, true)).toBe('tl');
    expect(nextCorner(null, 340, 230, W, H, S, 24, true)).toBe('tl');
  });

  it('keeps the top corners clear of the badge and buttons', () => {
    expect(cornerBox('tl', W, H, S).top).toBe(40);
    expect(cornerBox('tr', W, H, S)).toEqual({ left: W - S - 8, top: 52 });
    expect(cornerBox('br', W, H, S)).toEqual({ left: W - S - 8, top: H - S - 8 });
  });
});
