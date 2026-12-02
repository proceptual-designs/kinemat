/**
 * Synthetic video frames for the autotracker's tests: shaded, anti-aliased balls over a textured
 * background with a little noise. Pixels are computed only for the rectangles the tracker reads.
 * A ball may carry markings that turn with it (a can's lid rolling), for testing turning objects.
 */
import type { Frame, Pixels, Rect } from '../autotrack';

export interface Ball {
  x: number;
  y: number;
  r: number;
  rgb: [number, number, number];
  /** Markings turned by this angle (radians): a dark hole off the centre, a bright bar and a red
   *  rim, like the end of a can. The lighting does not turn. No markings when undefined. */
  spin?: number;
}

/** Colour of a ball's markings at (u, v) from its centre in the ball's own turned frame, or null. */
function marking(u: number, v: number, r: number): [number, number, number] | null {
  if (u * u + v * v > 0.85 * 0.85 * r * r) return [200, 35, 40];
  const hu = (u - 0.45 * r) / (0.22 * r);
  const hv = v / (0.3 * r);
  if (hu * hu + hv * hv <= 1) return [25, 25, 30];
  if (Math.abs(v) < 0.08 * r && u > -0.65 * r && u < -0.05 * r) return [245, 245, 235];
  return null;
}

export interface SceneOptions {
  width?: number;
  height?: number;
  /** Background colour at a pixel; the default is a soft texture. */
  background?: (x: number, y: number) => [number, number, number];
  /** Noise amplitude (± grey levels). */
  noise?: number;
  seed?: number;
}

const texture = (x: number, y: number): [number, number, number] => {
  const a = 30 * Math.sin(x / 23) * Math.cos(y / 17) + 15 * Math.sin((x + 2 * y) / 9);
  return [120 + a, 130 + 0.8 * a, 110 - 0.5 * a];
};

/** Deterministic noise in [-1, 1] for a pixel. */
function hash(x: number, y: number, seed: number): number {
  let h = (x * 374761393 + y * 668265263 + seed * 2147483647) | 0;
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  h ^= h >>> 16;
  return ((h >>> 0) / 4294967295) * 2 - 1;
}

/** A frame showing `balls` (later balls in front). */
export function scene(balls: readonly Ball[], o: SceneOptions = {}): Frame {
  const width = o.width ?? 640;
  const height = o.height ?? 360;
  const bg = o.background ?? texture;
  const noise = o.noise ?? 3;
  const seed = o.seed ?? 1;
  const pixel = (px: number, py: number): [number, number, number] => {
    let c = bg(px + 0.5, py + 0.5);
    for (const b of balls) {
      // Cheap reject, then 4 x 4 supersampling for coverage, shading by the distance from a highlight.
      if (Math.abs(px + 0.5 - b.x) > b.r + 1 || Math.abs(py + 0.5 - b.y) > b.r + 1) continue;
      let cover = 0;
      const sum = [0, 0, 0];
      const cos = Math.cos(b.spin ?? 0);
      const sin = Math.sin(b.spin ?? 0);
      for (let j = 0; j < 4; j++)
        for (let i = 0; i < 4; i++) {
          const dx = px + (i + 0.5) / 4 - b.x;
          const dy = py + (j + 0.5) / 4 - b.y;
          if (dx * dx + dy * dy <= b.r * b.r) {
            cover++;
            const k = 1.15 - (0.35 * Math.hypot(dx + 0.3 * b.r, dy + 0.3 * b.r)) / b.r;
            const m = b.spin === undefined ? null : marking(cos * dx + sin * dy, -sin * dx + cos * dy, b.r);
            const rgb = m ?? b.rgb;
            for (let q = 0; q < 3; q++) sum[q]! += rgb[q]! * k;
          }
        }
      if (!cover) continue;
      const u = cover / 16;
      c = [0, 1, 2].map((i) => (1 - u) * c[i]! + (u * sum[i]!) / cover) as [number, number, number];
    }
    const n = noise * hash(px, py, seed);
    return c.map((v) => Math.max(0, Math.min(255, Math.round(v + n)))) as [number, number, number];
  };
  return {
    width,
    height,
    read(r: Rect): Pixels {
      if (r.x < 0 || r.y < 0 || r.x + r.w > width || r.y + r.h > height || r.w <= 0 || r.h <= 0) throw new Error(`read outside the frame: ${JSON.stringify(r)}`);
      const data = new Uint8ClampedArray(r.w * r.h * 4);
      for (let y = 0; y < r.h; y++)
        for (let x = 0; x < r.w; x++) {
          const c = pixel(r.x + x, r.y + y);
          const i = 4 * (y * r.w + x);
          data[i] = c[0];
          data[i + 1] = c[1];
          data[i + 2] = c[2];
          data[i + 3] = 255;
        }
      return { ...r, data };
    },
  };
}
