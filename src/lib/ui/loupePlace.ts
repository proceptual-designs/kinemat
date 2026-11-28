/**
 * Where the loupe sits (FR-TRK-03). It takes the corner of the video farthest from the finger (or
 * pointer) when a gesture starts and stays there, so it does not jump about as the finger moves
 * near an edge; it moves only if the finger comes close to it, to the corner then farthest away.
 */
export type Corner = 'tl' | 'tr' | 'bl' | 'br';
const CORNERS: Corner[] = ['tl', 'tr', 'bl', 'br'];

/** Top edge for the top corners: clear of the timing badge (left) and the zoom buttons (right). */
export const TOP_LEFT_Y = 40;
export const TOP_RIGHT_Y = 52;
const EDGE = 8;

export function cornerBox(c: Corner, w: number, h: number, size: number): { left: number; top: number } {
  const left = c[1] === 'l' ? EDGE : Math.max(EDGE, w - size - EDGE);
  const top = c[0] === 't' ? (c[1] === 'l' ? TOP_LEFT_Y : TOP_RIGHT_Y) : Math.max(EDGE, h - size - EDGE);
  return { left, top };
}

function near(c: Corner, x: number, y: number, w: number, h: number, size: number, margin: number): boolean {
  const b = cornerBox(c, w, h, size);
  return x > b.left - margin && x < b.left + size + margin && y > b.top - margin && y < b.top + size + margin;
}

/** `topOnly`: for a mouse, keep to the top corners, clear of the hint along the bottom of the video. */
export function nextCorner(current: Corner | null, x: number, y: number, w: number, h: number, size: number, margin = 24, topOnly = false): Corner {
  if (current && !near(current, x, y, w, h, size, margin)) return current;
  let best: Corner = 'tr';
  let bd = -1;
  for (const c of topOnly ? CORNERS.filter((k) => k[0] === 't') : CORNERS) {
    const b = cornerBox(c, w, h, size);
    const d = Math.hypot(b.left + size / 2 - x, b.top + size / 2 - y);
    if (d > bd) {
      bd = d;
      best = c;
    }
  }
  return best;
}
