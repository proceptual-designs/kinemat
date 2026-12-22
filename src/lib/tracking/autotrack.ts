/**
 * Autotracker (FR-TRK-09): follows one object from a mark the student placed, frame by frame.
 *
 * The method came out of the autotracking spike (2026-11-29, branch `spike/autotracking`), which
 * compared it with OpenCV's classical trackers and two small learned trackers on the samples and on
 * filmed clips. Clean-room, from published ideas only: zero-mean normalised cross-correlation
 * (ZNCC), coarse-to-fine search, parabolic sub-pixel peaks, colour segmentation and
 * constant-acceleration prediction.
 *
 * - The template is taken once, from the student's mark, in colour (R, G and B planes, the score is
 *   their mean ZNCC). It is never blended forward, because blending drifts.
 * - Search is coarse to fine: first on a box-downsampled copy where the template is about 21 px
 *   across, then at full resolution around the coarse peak. Large templates are sampled sparsely at
 *   full resolution so the cost stays bounded.
 * - Only the pixels around the prediction are read (`Frame.read`), never the whole frame.
 * - The search reaches at least 3 object radii, because objects that rest and then leap (a launch,
 *   a bounce) move much further than the prediction expects. When the match is weak it searches
 *   wider; when it is weaker still and the object's colour stands out, it finds the object by its
 *   colour and takes a new template there (the background behind the object has changed).
 * - When nothing matches well it reports no match (a gap), never a guess (FR-TRK-06). When a
 *   look-alike (another identical ball) matches about as well, the motion decides which is the
 *   object; when it cannot, the run stops. Once the object has been missed, every match stays
 *   within 8 object radii of the prediction, and any jump must be to something of the object's
 *   colour (as at the first mark or at the last match where the motion expected it).
 *
 * Marks and windows are in upright image pixels with (0, 0) the top-left corner of the top-left
 * pixel, so pixel (i, j) has its centre at (i + 0.5, j + 0.5), as the video overlay draws it.
 */
import type { Point } from '../project/schema';

export interface Rect {
  x: number;
  y: number;
  w: number;
  h: number;
}

/** RGBA pixels of a rectangle of the frame (as `ImageData` gives them). */
export interface Pixels extends Rect {
  data: ArrayLike<number>;
}

/** One frame, read a rectangle at a time. `read` is called only with rectangles inside the frame. */
export interface Frame {
  width: number;
  height: number;
  read(r: Rect): Pixels;
}

/** An object going out of the view: its last mark, and how far from it a match may be. */
export interface Leaving {
  from: Point;
  max: number;
}

export interface Match {
  /** Where the student's point is now. */
  x: number;
  y: number;
  /** Mean ZNCC of the best match, -1 to 1. */
  score: number;
  /** False: no good match, leave a gap. */
  found: boolean;
  /** Found, but worth a look: found again by a wider or colour search, or chosen over a look-alike
   *  by the motion. (The run also flags a sudden drop in score.) */
  uncertain: boolean;
  /** Not found because two look-alikes matched about equally well and the motion could not tell
   *  them apart (two identical balls in contact): the run stops rather than guess (FR-TRK-06). */
  ambiguous?: boolean;
  /** Not where the motion expected it: found again by a wider or colour search, or a look-alike
   *  chosen by the motion. The run doubts the marks after a far one (flags them until a sure match). */
  jumped?: boolean;
  /** Not found because the match was on another track's object (`others`), and no other match was. */
  taken?: boolean;
  /** Not found because the object is leaving the view and the match was further from its last mark
   *  than it could have moved (`leaving`): the run ends as left the view (FR-TRK-06). */
  left?: boolean;
  /** Found by the ring test (a spinning object): its weak score says nothing about the run, which
   *  neither flags it for a drop in score nor counts the score as typical. */
  ringed?: boolean;
}

/** Scores: below FOUND is a gap; below SURE the search widens before deciding. */
export const FOUND = 0.6;
export const SURE = 0.8;
/** Marks can follow the outline's centre when the object stands this far apart from its background
 *  (`Outline.separation`): 44 to 181 for the objects in the filmed test clips, under 20 for a
 *  mark on plain background in the synthetic scenes. */
const OUTLINE_SEPARATION = 35;
/** Below this, search wider before deciding. */
const WIDE = 0.75;
/** A second match at least an object radius away from the best, scoring within this of it, is a
 *  look-alike that could be the object (another identical ball). */
export const LOOKALIKE = 0.15;
/** A jump away from the prediction is to something of about the object's colour: mean colours
 *  this close (Euclidean RGB). Far below magenta to cyan (about 200); above the change of shading
 *  across a frame. */
const JUMP_COLOUR = 100;
/** A match that is not sure keeps closer to the object's colour (its first, or its latest): a still
 *  dark pivot that a blurred magenta pendulum tip passes over is about 70 away, the tip itself
 *  within about 25 of its latest. */
const HOLD_COLOUR = 50;
/** The ring test (`ringProfile`) for a spinning object, whose markings turn away from the template:
 *  a peak scoring at least RING_SCORE, but under FOUND, is found when its rings' colours are within
 *  RING_NEAR of the start mark's (mean absolute difference, 0 to 255) within a radius of the
 *  prediction, or RING_FAR beyond it. On the bench, a spinning ball's rings differed by 1.6 to 3.7
 *  where the ball bounced away from the prediction; a wrong spot in a collision differed by 9.9. */
const RING_SCORE = 0.4;
const RING_NEAR = 18;
const RING_FAR = 5;
/** Rings counted inside the object, out to this fraction of its radius (clear of its edge). */
const RINGS = 4;
const RING_REACH = 0.9;
/** The surroundings the ring test compares a match with, as fractions of the radius. */
const SURROUND_IN = 1.3;
const SURROUND_OUT = 1.8;
/** Smaller objects have no ring profile: their inner ring would hold no pixel, or one or two
 *  depending on where in a pixel the mark falls. */
const RING_MIN_R = 4;
/** How much better a far match must be to replace a good-enough one where the motion expects the object. */
const CLEARLY = 0.2;
/** The coarse template is about this many pixels across. */
const COARSE_SIDE = 21;
/** At full resolution, large templates are sampled on a grid so about this many pixels across are used. */
const FINE_SIDE = 31;

// ---------------------------------------------------------------- pixels

/** R, G and B planes of a window, as floats. */
interface Planes {
  x: number;
  y: number;
  w: number;
  h: number;
  c: [Float32Array, Float32Array, Float32Array];
}

function clipRect(x0: number, y0: number, x1: number, y1: number, W: number, H: number): Rect | null {
  const x = Math.max(0, x0);
  const y = Math.max(0, y0);
  const w = Math.min(W, x1) - x;
  const h = Math.min(H, y1) - y;
  return w > 0 && h > 0 ? { x, y, w, h } : null;
}

function planesOf(p: Pixels): Planes {
  const n = p.w * p.h;
  const c: Planes['c'] = [new Float32Array(n), new Float32Array(n), new Float32Array(n)];
  const d = p.data;
  for (let i = 0, j = 0; i < n; i++, j += 4) {
    c[0][i] = d[j]!;
    c[1][i] = d[j + 1]!;
    c[2][i] = d[j + 2]!;
  }
  return { x: p.x, y: p.y, w: p.w, h: p.h, c };
}

/** Read frame pixels [x0, x1) x [y0, y1), clipped to the frame. */
function readPlanes(f: Frame, x0: number, y0: number, x1: number, y1: number): Planes | null {
  const r = clipRect(x0, y0, x1, y1, f.width, f.height);
  return r ? planesOf(f.read(r)) : null;
}

/**
 * Box-downsample by s on the frame's grid: coarse pixel (X, Y) is the mean of frame pixels
 * [sX, sX + s) x [sY, sY + s). Covers coarse pixels [X0, X1) x [Y0, Y1) that lie wholly in the frame.
 */
function readCoarse(f: Frame, s: number, X0: number, Y0: number, X1: number, Y1: number): Planes | null {
  const xa = Math.max(0, X0);
  const ya = Math.max(0, Y0);
  const xb = Math.min(Math.floor(f.width / s), X1);
  const yb = Math.min(Math.floor(f.height / s), Y1);
  if (xb <= xa || yb <= ya) return null;
  const full = readPlanes(f, xa * s, ya * s, xb * s, yb * s)!;
  const w = xb - xa;
  const h = yb - ya;
  const c: Planes['c'] = [new Float32Array(w * h), new Float32Array(w * h), new Float32Array(w * h)];
  const inv = 1 / (s * s);
  for (let k = 0; k < 3; k++) {
    const src = full.c[k]!;
    const dst = c[k]!;
    // Sum rows of s pixels, then columns.
    for (let Y = 0; Y < h; Y++) {
      for (let yy = 0; yy < s; yy++) {
        let i = (Y * s + yy) * full.w;
        for (let X = 0; X < w; X++) {
          let t = 0;
          for (let xx = 0; xx < s; xx++, i++) t += src[i]!;
          dst[Y * w + X]! += t;
        }
      }
    }
    for (let i = 0; i < dst.length; i++) dst[i]! *= inv;
  }
  return { x: xa, y: ya, w, h, c };
}

// ---------------------------------------------------------------- ZNCC

/** A zero-mean template on a sampling grid: offsets (dx, dy) from its centre, values per channel. */
interface Template {
  dx: Int32Array;
  dy: Int32Array;
  z: [Float32Array, Float32Array, Float32Array];
  norm: [number, number, number];
  half: number;
}

/** Template of half-width `half` around integer centre (cx, cy) of `p`, sampled every `k` pixels. */
function template(p: Planes, cx: number, cy: number, half: number, k: number): Template | null {
  const offs: number[] = [];
  const steps = Math.floor(half / k);
  for (let j = -steps; j <= steps; j++) for (let i = -steps; i <= steps; i++) offs.push(i * k, j * k);
  const n = offs.length / 2;
  const dx = new Int32Array(n);
  const dy = new Int32Array(n);
  const z: Template['z'] = [new Float32Array(n), new Float32Array(n), new Float32Array(n)];
  const norm: Template['norm'] = [0, 0, 0];
  for (let q = 0; q < n; q++) {
    dx[q] = offs[2 * q]!;
    dy[q] = offs[2 * q + 1]!;
    const x = cx - p.x + dx[q]!;
    const y = cy - p.y + dy[q]!;
    if (x < 0 || y < 0 || x >= p.w || y >= p.h) return null; // too near the edge of the frame
  }
  for (let c = 0; c < 3; c++) {
    let m = 0;
    for (let q = 0; q < n; q++) m += (z[c]![q] = p.c[c]![(cy - p.y + dy[q]!) * p.w + (cx - p.x + dx[q]!)]!);
    m /= n;
    let ss = 0;
    for (let q = 0; q < n; q++) {
      const v = (z[c]![q]! -= m);
      ss += v * v;
    }
    norm[c] = Math.sqrt(ss);
  }
  return { dx, dy, z, norm, half: steps * k };
}

/**
 * Mean ZNCC over the colour channels, for template centres at integer positions [x0, x1] x [y0, y1]
 * of `p`'s grid. Centres where the template would leave `p` score -1. A channel with no contrast in
 * the template carries no information and is left out; a flat image patch scores 0.
 */
function scoreMap(p: Planes, T: Template, x0: number, y0: number, x1: number, y1: number): { out: Float32Array; W: number; H: number } {
  const W = x1 - x0 + 1;
  const H = y1 - y0 + 1;
  const out = new Float32Array(W * H).fill(-1);
  const n = T.dx.length;
  const chans = [0, 1, 2].filter((c) => T.norm[c]! > 1e-3 * Math.sqrt(n));
  const h = T.half;
  const ya = Math.max(y0, p.y + h);
  const yb = Math.min(y1, p.y + p.h - 1 - h);
  const xa = Math.max(x0, p.x + h);
  const xb = Math.min(x1, p.x + p.w - 1 - h);
  if (!chans.length || ya > yb || xa > xb) return { out, W, H };
  const side = 2 * h + 1;
  const acc = new Float32Array(W * H);
  const box = { xa: xa - p.x, ya: ya - p.y, xb: xb - p.x, yb: yb - p.y, ox: x0 - p.x, oy: y0 - p.y, W };
  for (const c of chans) {
    if (n === side * side) denseChannel(p.c[c]!, p.w, p.h, T.z[c]!, T.norm[c]!, h, box, acc);
    else sparseChannel(p.c[c]!, p.w, T, c, box, acc);
  }
  const inv = 1 / chans.length;
  for (let cy = ya; cy <= yb; cy++)
    for (let cx = xa, i = (cy - y0) * W + (xa - x0); cx <= xb; cx++, i++) out[i] = acc[i]! * inv;
  return { out, W, H };
}

interface Box {
  /** Template centres to score, in window pixels. */
  xa: number;
  ya: number;
  xb: number;
  yb: number;
  /** Window pixel of the score map's (0, 0), and the map's width. */
  ox: number;
  oy: number;
  W: number;
}

/** One channel's ZNCC for a dense square template, with window sums from integral images. */
function denseChannel(img: Float32Array, pw: number, ph: number, tz: Float32Array, tn: number, h: number, b: Box, acc: Float32Array): void {
  const side = 2 * h + 1;
  const n = side * side;
  const iw = pw + 1;
  const I1 = new Float64Array(iw * (ph + 1));
  const I2 = new Float64Array(iw * (ph + 1));
  for (let y = 0; y < ph; y++) {
    let r1 = 0;
    let r2 = 0;
    for (let x = 0; x < pw; x++) {
      const v = img[y * pw + x]!;
      r1 += v;
      r2 += v * v;
      I1[(y + 1) * iw + x + 1] = I1[y * iw + x + 1]! + r1;
      I2[(y + 1) * iw + x + 1] = I2[y * iw + x + 1]! + r2;
    }
  }
  for (let ly = b.ya; ly <= b.yb; ly++) {
    for (let lx = b.xa; lx <= b.xb; lx++) {
      let s = 0;
      let q = 0;
      for (let j = 0; j < side; j++) {
        let k = (ly - h + j) * pw + (lx - h);
        const end = k + side;
        while (k < end) s += tz[q++]! * img[k++]!;
      }
      const a = (ly - h) * iw + (lx - h);
      const s1 = I1[a + side * iw + side]! - I1[a + side]! - I1[a + side * iw]! + I1[a]!;
      const s2 = I2[a + side * iw + side]! - I2[a + side]! - I2[a + side * iw]! + I2[a]!;
      const varI = s2 - (s1 * s1) / n;
      if (varI > 1e-6 * n) acc[(ly - b.oy) * b.W + (lx - b.ox)]! += s / (tn * Math.sqrt(varI));
    }
  }
}

/** One channel's ZNCC for a template sampled on a grid. */
function sparseChannel(img: Float32Array, pw: number, T: Template, c: number, b: Box, acc: Float32Array): void {
  const n = T.dx.length;
  const tz = T.z[c]!;
  const tn = T.norm[c]!;
  const off = new Int32Array(n);
  for (let q = 0; q < n; q++) off[q] = T.dy[q]! * pw + T.dx[q]!;
  for (let ly = b.ya; ly <= b.yb; ly++) {
    for (let lx = b.xa; lx <= b.xb; lx++) {
      const base = ly * pw + lx;
      let s = 0;
      let s1 = 0;
      let s2 = 0;
      for (let q = 0; q < n; q++) {
        const v = img[base + off[q]!]!;
        s += tz[q]! * v;
        s1 += v;
        s2 += v * v;
      }
      const varI = s2 - (s1 * s1) / n;
      if (varI > 1e-6 * n) acc[(ly - b.oy) * b.W + (lx - b.ox)]! += s / (tn * Math.sqrt(varI));
    }
  }
}

/** Best score in a map, refined to sub-pixel by a parabola through its neighbours in x and in y. */
function peak(m: { out: Float32Array; W: number; H: number }, x0: number, y0: number): { x: number; y: number; score: number } {
  const { out, W, H } = m;
  let best = -2;
  let bi = 0;
  for (let i = 0; i < out.length; i++)
    if (out[i]! > best) {
      best = out[i]!;
      bi = i;
    }
  const px = bi % W;
  const py = (bi - px) / W;
  const at = (x: number, y: number) => (x < 0 || y < 0 || x >= W || y >= H || out[y * W + x]! <= -1 ? best : out[y * W + x]!);
  const sub = (a: number, b: number, c: number) => {
    const d = a - 2 * b + c;
    return d < 0 ? Math.max(-0.5, Math.min(0.5, (a - c) / (2 * d))) : 0;
  };
  return { x: x0 + px + sub(at(px - 1, py), best, at(px + 1, py)), y: y0 + py + sub(at(px, py - 1), best, at(px, py + 1)), score: best };
}

/**
 * The best local maximum of a map more than `sep` map pixels from (bx, by) (the best peak, in the
 * map's coordinates): a second object that matches, not the shoulder of the first. Null if none.
 * Only interior pixels count: on the map's border, the slope of the best peak or a ridge running
 * out of the map would look like a maximum, since what lies beyond is unknown.
 */
export function runnerUp(m: { out: Float32Array; W: number; H: number }, x0: number, y0: number, bx: number, by: number, sep: number): { x: number; y: number; score: number } | null {
  const { out, W, H } = m;
  let best = -1;
  let bi = -1;
  const s2 = sep * sep;
  for (let y = 1; y < H - 1; y++)
    for (let x = 1; x < W - 1; x++) {
      const i = y * W + x;
      const v = out[i]!;
      if (v <= best || v <= -1) continue;
      const dx = x0 + x - bx;
      const dy = y0 + y - by;
      if (dx * dx + dy * dy <= s2) continue;
      let top = true;
      for (let j = -1; j <= 1 && top; j++)
        for (let k = -1; k <= 1; k++) {
          if (!j && !k) continue;
          if (out[(y + j) * W + x + k]! > v) {
            top = false;
            break;
          }
        }
      if (top) {
        best = v;
        bi = i;
      }
    }
  if (bi < 0) return null;
  const px = bi % W;
  return { x: x0 + px, y: y0 + (bi - px) / W, score: best };
}

// ---------------------------------------------------------------- object size and colour

/**
 * The radius of the object under a mark: the ρ that best separates a disc of radius ρ around the
 * mark from the ring ρ to 1.5ρ around it (largest difference of mean colour), like a blob detector.
 * Averaging over the disc makes it robust to highlights and shading. Between 3 and `maxR` pixels;
 * 8 when nothing stands out.
 */
export function estimateRadius(f: Frame, at: Point, maxR = 80): number {
  const outer = Math.ceil(1.5 * maxR) + 1;
  const cx = at[0];
  const cy = at[1];
  const p = readPlanes(f, Math.floor(cx - outer), Math.floor(cy - outer), Math.ceil(cx + outer) + 1, Math.ceil(cy + outer) + 1);
  if (!p) return 8;
  // Colour sums and pixel counts per ring of whole-pixel radius, then cumulative (a disc up to ρ).
  const sum = [new Float64Array(outer + 2), new Float64Array(outer + 2), new Float64Array(outer + 2)];
  const cnt = new Float64Array(outer + 2);
  for (let y = 0; y < p.h; y++)
    for (let x = 0; x < p.w; x++) {
      const ring = Math.ceil(Math.hypot(p.x + x + 0.5 - cx, p.y + y + 0.5 - cy));
      if (ring > outer) continue;
      const i = y * p.w + x;
      for (let c = 0; c < 3; c++) sum[c]![ring]! += p.c[c]![i]!;
      cnt[ring]!++;
    }
  for (let ring = 1; ring <= outer; ring++) {
    for (let c = 0; c < 3; c++) sum[c]![ring]! += sum[c]![ring - 1]!;
    cnt[ring]! += cnt[ring - 1]!;
  }
  let best = 0;
  let bestR = 0;
  for (let r = 3; r <= maxR; r++) {
    const o = Math.min(outer, Math.round(1.5 * r));
    const nIn = cnt[r]!;
    const nOut = cnt[o]! - nIn;
    if (!nIn || !nOut) continue;
    let d2 = 0;
    for (let c = 0; c < 3; c++) {
      const a = sum[c]![r]! / nIn;
      const b = (sum[c]![o]! - sum[c]![r]!) / nOut;
      d2 += (a - b) * (a - b);
    }
    const d = Math.sqrt(d2);
    if (d > best) {
      best = d;
      bestR = r;
    }
  }
  return best < 20 ? 8 : bestR;
}

/** Colour model of the object: its mean colour, a distance threshold, and whether it stands out from its surroundings. */
interface Colour {
  c: [number, number, number];
  thr: number;
  distinct: boolean;
}

function colourModel(f: Frame, at: Point, r: number): Colour | null {
  const p = readPlanes(f, Math.floor(at[0] - 3 * r), Math.floor(at[1] - 3 * r), Math.ceil(at[0] + 3 * r) + 1, Math.ceil(at[1] + 3 * r) + 1);
  if (!p) return null;
  const s = [0, 0, 0];
  let n = 0;
  const each = (fn: (i: number, d: number) => void) => {
    for (let y = 0; y < p.h; y++)
      for (let x = 0; x < p.w; x++) fn(y * p.w + x, Math.hypot(p.x + x + 0.5 - at[0], p.y + y + 0.5 - at[1]));
  };
  each((i, d) => {
    if (d <= 0.6 * r) {
      for (let c = 0; c < 3; c++) s[c]! += p.c[c]![i]!;
      n++;
    }
  });
  if (!n) return null;
  const c: Colour['c'] = [s[0]! / n, s[1]! / n, s[2]! / n];
  const dist = (i: number) => Math.hypot(p.c[0][i]! - c[0], p.c[1][i]! - c[1], p.c[2][i]! - c[2]);
  const inner: number[] = [];
  const ring: number[] = [];
  each((i, d) => {
    if (d <= 0.7 * r) inner.push(dist(i));
    else if (d >= 1.8 * r && d <= 3 * r) ring.push(dist(i));
  });
  if (!inner.length || !ring.length) return null;
  inner.sort((a, b) => a - b);
  ring.sort((a, b) => a - b);
  const dIn = inner[Math.floor(inner.length * 0.9)]!;
  const dOut = ring[Math.floor(ring.length * 0.05)]!;
  return { c, thr: dOut > dIn ? (dIn + dOut) / 2 : dIn * 1.2, distinct: dOut > 1.5 * Math.max(1, dIn) };
}

/** Mean RGB in RINGS rings inside the object at `p` (out to RING_REACH of `r`), innermost first:
 *  a ball keeps these as it spins, though its markings move. Null if the rings leave the frame. */
export function ringProfile(f: Frame, p: Point, r: number): number[] | null {
  if (r < RING_MIN_R) return null;
  const R = RING_REACH * r;
  const x0 = Math.floor(p[0] - R), y0 = Math.floor(p[1] - R);
  const w = Math.ceil(2 * R) + 1;
  if (x0 < 0 || y0 < 0 || x0 + w > f.width || y0 + w > f.height) return null;
  const d = f.read({ x: x0, y: y0, w, h: w }).data;
  const sum = new Array<number>(3 * RINGS).fill(0);
  const n = new Array<number>(RINGS).fill(0);
  for (let j = 0; j < w; j++) {
    for (let i = 0; i < w; i++) {
      const q = Math.hypot(x0 + i + 0.5 - p[0], y0 + j + 0.5 - p[1]) / R;
      if (q >= 1) continue;
      const k = Math.min(RINGS - 1, Math.floor(q * RINGS));
      const o = 4 * (j * w + i);
      sum[3 * k]! += d[o]!;
      sum[3 * k + 1]! += d[o + 1]!;
      sum[3 * k + 2]! += d[o + 2]!;
      n[k]!++;
    }
  }
  // Should a ring hold no pixel centre: no profile, rather than a black ring.
  if (n.some((c) => c === 0)) return null;
  return sum.map((v, i) => v / n[Math.floor(i / 3)]!);
}

/** True when the object at `p` (its mean colour out to RING_REACH of `r`) stands out from its
 *  surroundings (SURROUND_IN to SURROUND_OUT radii) by more than a ring match may differ from the
 *  start: a patch of background that happens to look like the object's rings does not pass. */
export function standsOut(f: Frame, p: Point, r: number): boolean {
  const R = SURROUND_OUT * r;
  const x0 = Math.max(0, Math.floor(p[0] - R)), y0 = Math.max(0, Math.floor(p[1] - R));
  const x1 = Math.min(f.width, Math.ceil(p[0] + R) + 1), y1 = Math.min(f.height, Math.ceil(p[1] + R) + 1);
  if (x1 <= x0 || y1 <= y0) return false;
  const w = x1 - x0;
  const d = f.read({ x: x0, y: y0, w, h: y1 - y0 }).data;
  const inside = [0, 0, 0], around = [0, 0, 0];
  let nIn = 0, nOut = 0;
  for (let j = 0; j < y1 - y0; j++) {
    for (let i = 0; i < w; i++) {
      const q = Math.hypot(x0 + i + 0.5 - p[0], y0 + j + 0.5 - p[1]) / r;
      const to = q < RING_REACH ? inside : q >= SURROUND_IN && q < SURROUND_OUT ? around : null;
      if (!to) continue;
      const o = 4 * (j * w + i);
      to[0]! += d[o]!;
      to[1]! += d[o + 1]!;
      to[2]! += d[o + 2]!;
      if (to === inside) nIn++;
      else nOut++;
    }
  }
  if (!nIn || !nOut) return false;
  return [0, 1, 2].reduce((t, c) => t + Math.abs(inside[c]! / nIn - around[c]! / nOut), 0) / 3 > RING_NEAR;
}

/** Mean absolute difference between two ring profiles (0 to 255). */
export function ringDiff(a: number[], b: number[]): number {
  let t = 0;
  for (let i = 0; i < a.length; i++) t += Math.abs(a[i]! - b[i]!);
  return t / a.length;
}

/** The centre of the blob of the object's colour nearest (px, py), within `rad`, that `ok` accepts; null if none of a plausible size. */
function findByColour(f: Frame, col: Colour, px: number, py: number, rad: number, area: number, ok: (c: Point) => boolean = () => true): Point | null {
  const R = Math.ceil(rad);
  const p = readPlanes(f, Math.round(px) - R, Math.round(py) - R, Math.round(px) + R + 1, Math.round(py) + R + 1);
  if (!p) return null;
  const { w, h } = p;
  const mask = new Uint8Array(w * h);
  const t2 = col.thr * col.thr;
  for (let i = 0; i < mask.length; i++) {
    const a = p.c[0][i]! - col.c[0];
    const b = p.c[1][i]! - col.c[1];
    const c = p.c[2][i]! - col.c[2];
    mask[i] = a * a + b * b + c * c < t2 ? 1 : 0;
  }
  // 4-connected components; keep the plausible one nearest the prediction.
  const seen = new Uint8Array(w * h);
  const stack: number[] = [];
  let best: Point | null = null;
  let bd = Infinity;
  for (let i = 0; i < mask.length; i++) {
    if (!mask[i] || seen[i]) continue;
    let n = 0;
    let sx = 0;
    let sy = 0;
    seen[i] = 1;
    stack.push(i);
    while (stack.length) {
      const k = stack.pop()!;
      const x = k % w;
      const y = (k - x) / w;
      n++;
      sx += x;
      sy += y;
      if (x > 0 && mask[k - 1] && !seen[k - 1]) (seen[k - 1] = 1), stack.push(k - 1);
      if (x < w - 1 && mask[k + 1] && !seen[k + 1]) (seen[k + 1] = 1), stack.push(k + 1);
      if (y > 0 && mask[k - w] && !seen[k - w]) (seen[k - w] = 1), stack.push(k - w);
      if (y < h - 1 && mask[k + w] && !seen[k + w]) (seen[k + w] = 1), stack.push(k + w);
    }
    if (n < 0.15 * area || n > 4 * area) continue;
    const c: Point = [p.x + sx / n + 0.5, p.y + sy / n + 0.5];
    const d = Math.hypot(c[0] - px, c[1] - py);
    if (d < bd && ok(c)) {
      bd = d;
      best = c;
    }
  }
  return best;
}

// ---------------------------------------------------------------- centre from the outline

/** Rays cast from the centre to find the outline. */
const RAYS = 48;
/** Samples along each ray, from 0.5r to 1.5r. */
const SAMPLES = 41;

/** Bilinear sample of plane `c` of `p` at image point (x, y); the caller keeps (x, y) inside `p`. */
function bilinear(p: Planes, c: number, x: number, y: number): number {
  const fx = x - 0.5 - p.x;
  const fy = y - 0.5 - p.y;
  const ix = Math.floor(fx);
  const iy = Math.floor(fy);
  const ax = fx - ix;
  const ay = fy - iy;
  const pl = p.c[c]!;
  const i = iy * p.w + ix;
  return (1 - ay) * ((1 - ax) * pl[i]! + ax * pl[i + 1]!) + ay * ((1 - ax) * pl[i + p.w]! + ax * pl[i + p.w + 1]!);
}

export interface Outline {
  /** The centre: the centroid of the area inside the outline. */
  x: number;
  y: number;
  /** Distance from the point the rays were cast from to the outline, ray k at angle 2πk / RAYS. */
  radii: Float32Array;
  /** Mean colour step across the outline (0 to about 440). */
  edge: number;
  /** How the outline's edges compare with all the edges on the rays (1: no stronger than the rest). */
  contrast: number;
  /** How much less like the background the rays are inside the outline than outside it, on
   *  average (colour distance): high for an object against its background, near 0 for a patch of
   *  the background itself. */
  separation: number;
}

/**
 * The object's outline around `c`, for an object of radius about `r`: on each ray, the edge where
 * the colour changes most between 0.5r and 1.5r from `c`, chosen together by dynamic programming so
 * the outline is a smooth closed curve, and near `prior` (the radii found on the last frame) when
 * given. Its centre is the centroid of the area inside. The outline does not turn when the object
 * rolls or spins, and shading across it does not move it, so its centre stays on the object's
 * centre where a template wanders with the markings. Where the frame cuts the rays (an object near
 * its edge) the outline bridges the gap. Null if there is nothing to go by.
 */
export function outline(f: Frame, c: Point, r: number, prior?: Float32Array): Outline | null {
  const step = r / (SAMPLES - 1);
  const h = Math.max(1, r / 20);
  const reach = 1.75 * r + h + 2;
  const p = readPlanes(f, Math.floor(c[0] - reach), Math.floor(c[1] - reach), Math.ceil(c[0] + reach) + 1, Math.ceil(c[1] + reach) + 1);
  if (!p) return null;
  const inside = (x: number, y: number) => x >= p.x + 0.5 && y >= p.y + 0.5 && x < p.x + p.w - 1.5 && y < p.y + p.h - 1.5;
  const colour = (x: number, y: number): [number, number, number] => [bilinear(p, 0, x, y), bilinear(p, 1, x, y), bilinear(p, 2, x, y)];
  const dist = (a: readonly number[], b: readonly number[]) => Math.hypot(a[0]! - b[0]!, a[1]! - b[1]!, a[2]! - b[2]!);
  // The background on each ray: its colour beyond the object, 1.55r to 1.75r out, averaged with
  // the neighbouring rays.
  const ray = (k: number) => [Math.cos((2 * Math.PI * k) / RAYS), Math.sin((2 * Math.PI * k) / RAYS)] as const;
  const far: ([number, number, number] | null)[] = [];
  for (let k = 0; k < RAYS; k++) {
    const [ux, uy] = ray(k);
    const sum = [0, 0, 0];
    let n = 0;
    for (const t of [1.55, 1.6, 1.65, 1.7, 1.75]) {
      const x = c[0] + ux * t * r;
      const y = c[1] + uy * t * r;
      if (!inside(x, y)) continue;
      const q = colour(x, y);
      for (let i = 0; i < 3; i++) sum[i]! += q[i]!;
      n++;
    }
    far.push(n ? [sum[0]! / n, sum[1]! / n, sum[2]! / n] : null);
  }
  const bg = far.map((_, k) => {
    const sum = [0, 0, 0];
    let n = 0;
    for (let d = -2; d <= 2; d++) {
      const q = far[(k + d + RAYS) % RAYS];
      if (!q) continue;
      for (let i = 0; i < 3; i++) sum[i]! += q[i]!;
      n++;
    }
    return n ? [sum[0]! / n, sum[1]! / n, sum[2]! / n] : null;
  });
  // Edge strength e[k][j] at 0.5r + j step along ray k, where the object should give way to the
  // background: how much less like the background the ray is inside that point than outside it
  // (the mean distance of its colours from the background, from 0.5r to the point and from the
  // point to 1.5r), plus the sharp step there, outside more like the background than inside. A
  // marking inside the object (a can's dark drinking hole) has more of the object beyond it, so it
  // scores low however strong its edge. None where the ray leaves the frame.
  const e = new Float32Array(RAYS * SAMPLES);
  const split = new Float32Array(RAYS * SAMPLES);
  /** Rays that stay inside the frame (the others have no edges and no separation). */
  const measured = new Uint8Array(RAYS);
  const d = new Float32Array(SAMPLES);
  let all = 0;
  for (let k = 0; k < RAYS; k++) {
    const [ux, uy] = ray(k);
    const B = bg[k];
    if (!B) continue;
    let ok = true;
    for (let j = 0; j < SAMPLES && ok; j++) {
      const rho = 0.5 * r + j * step;
      const x = c[0] + ux * rho;
      const y = c[1] + uy * rho;
      if (!inside(x - h, y - h) || !inside(x + h, y + h)) ok = false;
      else d[j] = dist(colour(x, y), B);
    }
    if (!ok) continue;
    measured[k] = 1;
    let total = 0;
    for (let j = 0; j < SAMPLES; j++) total += d[j]!;
    let before = 0;
    for (let j = 0; j < SAMPLES; j++) {
      const rho = 0.5 * r + j * step;
      const inner = j ? before / j : d[0]!;
      const outer = (total - before) / (SAMPLES - j);
      before += d[j]!;
      const a = dist(colour(c[0] + ux * (rho - h), c[1] + uy * (rho - h)), B);
      const o = dist(colour(c[0] + ux * (rho + h), c[1] + uy * (rho + h)), B);
      split[k * SAMPLES + j] = inner - outer;
      all += e[k * SAMPLES + j] = Math.max(0, inner - outer) + Math.max(0, a - o);
    }
  }
  const mean = all / e.length;
  if (mean < 1) return null;
  // Dynamic programming round the rays twice (the outline is closed); the middle turn is kept.
  // Neighbouring rays may differ by up to D samples; each sample of difference, and each step away
  // from the prior, costs a little.
  const D = 3;
  const turn = 0.15 * mean;
  const pull = 0.1 * mean;
  const N = 2 * RAYS;
  const score = new Float32Array(N * SAMPLES);
  const from = new Int8Array(N * SAMPLES);
  const gain = (k: number, j: number) => e[(k % RAYS) * SAMPLES + j]! - (prior ? (pull * Math.abs(0.5 * r + j * step - prior[k % RAYS]!)) / step : 0);
  for (let j = 0; j < SAMPLES; j++) score[j] = gain(0, j);
  for (let k = 1; k < N; k++)
    for (let j = 0; j < SAMPLES; j++) {
      let best = -Infinity;
      let bd = 0;
      for (let d = -D; d <= D; d++) {
        const i = j + d;
        if (i < 0 || i >= SAMPLES) continue;
        const s = score[(k - 1) * SAMPLES + i]! - turn * Math.abs(d);
        if (s > best) {
          best = s;
          bd = d;
        }
      }
      score[k * SAMPLES + j] = best + gain(k, j);
      from[k * SAMPLES + j] = bd;
    }
  let j = 0;
  for (let i = 1; i < SAMPLES; i++) if (score[(N - 1) * SAMPLES + i]! > score[(N - 1) * SAMPLES + j]!) j = i;
  const pick = new Int32Array(N);
  for (let k = N - 1; k >= 0; k--) {
    pick[k] = j;
    j += from[k * SAMPLES + j]!;
  }
  // The middle turn, refined to sub-sample by a parabola through each edge's neighbours.
  const radii = new Float32Array(RAYS);
  let edge = 0;
  let sep = 0;
  let seen = 0;
  const lo = RAYS >> 1;
  for (let q = 0; q < RAYS; q++) {
    const k = (lo + q) % RAYS;
    const jj = pick[lo + q]!;
    const at = (i: number) => e[k * SAMPLES + Math.max(0, Math.min(SAMPLES - 1, i))]!;
    const a = at(jj - 1);
    const b = at(jj);
    const cc = at(jj + 1);
    const den = a - 2 * b + cc;
    const sub = den < 0 ? Math.max(-0.5, Math.min(0.5, (a - cc) / (2 * den))) : 0;
    radii[k] = 0.5 * r + (jj + sub) * step;
    edge += b;
    if (measured[k]) {
      sep += split[k * SAMPLES + jj]!;
      seen++;
    }
  }
  edge /= RAYS;
  const ctr = polygonCentroid(radii);
  return ctr && { x: c[0] + ctr[0], y: c[1] + ctr[1], radii, edge, contrast: edge / mean, separation: seen ? sep / seen : 0 };
}

/** Centroid of the area inside a star-shaped outline (ray k at angle 2πk / n, distance radii[k]), by the shoelace formula. */
export function polygonCentroid(radii: ArrayLike<number>): Point | null {
  const n = radii.length;
  let A = 0;
  let cx = 0;
  let cy = 0;
  for (let k = 0; k < n; k++) {
    const t0 = (2 * Math.PI * k) / n;
    const t1 = (2 * Math.PI * (k + 1)) / n;
    const x0 = radii[k]! * Math.cos(t0);
    const y0 = radii[k]! * Math.sin(t0);
    const x1 = radii[(k + 1) % n]! * Math.cos(t1);
    const y1 = radii[(k + 1) % n]! * Math.sin(t1);
    const cr = x0 * y1 - x1 * y0;
    A += cr;
    cx += (x0 + x1) * cr;
    cy += (y0 + y1) * cr;
  }
  return A > 0 ? [cx / (3 * A), cy / (3 * A)] : null;
}

/** The outline found from `c`, then again from its centre (the rays are then about square to it). */
export function outlineAt(f: Frame, c: Point, r: number, prior?: Float32Array): Outline | null {
  const o = outline(f, c, r, prior);
  // The first pass's radii, though measured from `c`, still steady the second pass: without them the
  // filmed cans wobbled more (2026-12-02: 4.7 to 9.2 px on one), and an off-centre tap still finds the centre (tested).
  return o && outline(f, [o.x, o.y], r, prior ?? o.radii);
}

/** Round: the outline's distance from its centre varies by at most this fraction of its mean (its
 *  standard deviation). Synthetic balls of radius 4 to 40, noisy or not and tapped up to 0.6 of
 *  their radius off the centre, were 0.005 to 0.012; squares 0.085 to 0.1, bars 0.11 to 0.15. */
const ROUND_SPREAD = 0.05;

/**
 * The centre and size of the round object (a ball, a bob, a round sticker) that `at` was tapped on,
 * or null if it was not tapped on one: the object must stand apart from its background, its outline
 * must be round, and `at` must be inside it. A student's tap is never exactly on the centre, and a
 * template taken off the centre holds more background, so it matches the object less well and can
 * slip to a look-alike (FR-TRK-09). `r`: the object's radius, estimated again from its centre.
 */
export function centreObject(f: Frame, at: Point): { at: Point; r: number } | null {
  let c = at;
  let r = estimateRadius(f, at);
  // From an off-centre tap the size is off (a disc round the tap takes in background on one side),
  // so find the outline, then the size from its centre, until they settle.
  for (let i = 0; i < 4; i++) {
    const o = outlineAt(f, c, r);
    if (!o) return null;
    const moved = Math.hypot(o.x - c[0], o.y - c[1]);
    c = [o.x, o.y];
    const r2 = estimateRadius(f, c);
    if (moved < 0.25 && r2 === r) break;
    r = r2;
  }
  // Judge the outline as seen from the centre found.
  const o = outlineAt(f, c, r);
  if (!o || o.separation < OUTLINE_SEPARATION) return null;
  const n = o.radii.length;
  const mean = o.radii.reduce((s, x) => s + x, 0) / n;
  const sd = Math.sqrt(o.radii.reduce((s, x) => s + (x - mean) * (x - mean), 0) / n);
  if (sd > ROUND_SPREAD * mean) return null;
  if (Math.hypot(at[0] - o.x, at[1] - o.y) > 0.85 * mean) return null;
  // Partly out of view: the outline bridges the part beyond the frame's edge, so its centre is a guess.
  if (o.x - mean < 0 || o.y - mean < 0 || o.x + mean > f.width || o.y + mean > f.height) return null;
  // An outline round more than the object (touching balls: 1.35 times the size of the disc that
  // stands out most). On the bench's clips, true centres were 0.95 to 1.03.
  if (Math.abs(mean / r - 1) > 0.12) return null;
  return { at: [o.x, o.y], r };
}

/** A round object a tracker size came from: the frame it was found on, its centre and radius. */
export interface RoundSize {
  frame: number;
  at: Point;
  r: number;
}

/**
 * Whether a tap at `at` on `frame` that finds no round object keeps the size found from one before
 * (FR-TRK-09). A faint or blurred ball tapped again where a run lost it does, since only a rougher
 * estimate is to be had there; a tap on something else does not. On the same frame, one off the round
 * object is on something else. On another frame, the track still follows that object if its mark there
 * (`mark`: the track's on the round object's frame) is still on it. Something on the object (a
 * sticker on a wheel) keeps the object's size: it cannot be told from a ball's own markings.
 */
export function keepsRoundSize(round: RoundSize | undefined, frame: number, at: Point, mark: Point | undefined): boolean {
  if (!round) return false;
  const p = frame === round.frame ? at : mark;
  return !!p && Math.hypot(p[0] - round.at[0], p[1] - round.at[1]) <= round.r;
}

// ---------------------------------------------------------------- the tracker

export interface Tracker {
  /** Object radius used, in pixels. */
  readonly radius: number;
  /** Marks follow the centre of the object's outline (it has a clear one), not only the template. */
  readonly centred: boolean;
  /** Find the object near a predicted position (`rad`: how far it may be from it; `lost`: steps
   *  missed since the last match; `base`: the search radius at this speed with no step missed;
   *  `others`: other tracks' marks on this frame, whose objects are not this one; `leaving`: the
   *  object is going out of the view, so no match more than `max` from its last mark `from` is it). */
  step(f: Frame, pred: Point, rad: number, lost?: number, base?: number, others?: readonly Point[], leaving?: Leaving): Match;
}

/** Half the side of the square template for an object of radius `r` (the box the tracker matches). */
export const templateHalf = (r: number): number => Math.max(5, Math.round(1.25 * Math.max(3, r)));

/** The radius the tracker uses at `at` in a `width` x `height` frame: near the edge, a smaller template that fits. */
export function fittedRadius(width: number, height: number, at: Point, r: number): number {
  const room = Math.min(at[0], at[1], width - at[0], height - at[1]) / 1.25 - 1.5;
  return Math.max(3, Math.min(r, room));
}

/**
 * A tracker for the object at `at` on frame `f` (the student's mark). `radius` overrides the
 * estimated object size. Returns null if the mark is too near the edge of the frame for a template.
 */
export interface TrackOptions {
  /** Put the marks at the centre of the object's outline (keeping the student's offset from it)
   *  rather than where the template matches. Off by default. */
  centre?: boolean;
}

export function createTracker(f: Frame, at: Point, radius?: number, opts: TrackOptions = {}): Tracker | null {
  // Near the edge of the frame, a smaller template that fits (an object entering the view).
  const r = fittedRadius(f.width, f.height, at, radius ?? estimateRadius(f, at));
  const half = templateHalf(r);
  const s = Math.max(1, Math.ceil((2 * half + 1) / COARSE_SIDE));
  const halfC = Math.max(3, Math.round(half / s));
  const k = Math.max(1, Math.round((2 * half + 1) / FINE_SIDE));
  const col = colourModel(f, at, r);
  const ring0 = ringProfile(f, at, r);
  const distinct = !!col?.distinct;
  const area = Math.PI * r * r;

  /** Templates of the object around a point: the template centres on a whole pixel, and the
   *  student's point keeps its offset `off` from it. `dC` is the fine template's centre relative
   *  to the coarse one's, in full-resolution pixels. */
  interface Look {
    T: Template;
    Tc: Template;
    off: Point;
    dC: Point;
  }
  const look = (fr: Frame, p: Point): Look | null => {
    const cx = Math.floor(p[0]);
    const cy = Math.floor(p[1]);
    const fine = readPlanes(fr, cx - half, cy - half, cx + half + 1, cy + half + 1);
    const CX = Math.floor(p[0] / s);
    const CY = Math.floor(p[1] / s);
    const coarse = readCoarse(fr, s, CX - halfC, CY - halfC, CX + halfC + 1, CY + halfC + 1);
    const T = fine && template(fine, cx, cy, half, k);
    const Tc = coarse && template(coarse, CX, CY, halfC, 1);
    if (!T || !Tc) return null;
    // Coarse pixel X covers full-resolution pixels [sX, sX + s), so its centre is at sX + (s - 1) / 2.
    return { T, Tc, off: [p[0] - cx, p[1] - cy], dC: [cx - (CX * s + (s - 1) / 2), cy - (CY * s + (s - 1) / 2)] };
  };
  /** The student's own template (kept for good), and the one in use (new after finding the object by colour). */
  const original = look(f, at);
  if (!original) return null;
  let current = original;
  // Where the student's point sits relative to the colour blob, for finding it again by colour.
  const blob = distinct ? findByColour(f, col!, at[0], at[1], 1.5 * r, area) : null;
  const fromBlob: Point | null = blob ? [at[0] - blob[0], at[1] - blob[1]] : null;
  // The object's outline, when it has a clear one: marks then follow its centre, and the student's
  // point keeps its offset from that centre.
  const o0 = opts.centre ? outlineAt(f, at, r) : null;
  const centred = !!opts.centre && !!o0 && o0.separation >= OUTLINE_SEPARATION && Math.hypot(o0.x - at[0], o0.y - at[1]) <= 0.5 * r;
  const off: Point = centred ? [at[0] - o0!.x, at[1] - o0!.y] : [0, 0];
  let shape = o0?.radii;
  /** Look-alikes seen beside the object on the last step (other identical balls). */
  let lookalikes: Point[] = [];
  /** The student's point from the outline's centre near p (the student's point as matched); null if unclear. */
  const centre = (fr: Frame, p: Point): Point | null => {
    if (!centred) return null;
    const o = outlineAt(fr, [p[0] - off[0], p[1] - off[1]], r, shape);
    if (!o || o.separation < 0.5 * o0!.separation) return null;
    // The same shape as on the last frame, and not far from the first frame's (a ball touching
    // another makes an outline round both).
    let diff = 0;
    let drift = 0;
    for (let k = 0; k < o.radii.length; k++) {
      diff += Math.abs(o.radii[k]! - shape![k]!);
      drift += Math.abs(o.radii[k]! - o0!.radii[k]!);
    }
    if (diff / o.radii.length > 0.15 * r || drift / o.radii.length > 0.25 * r) return null;
    const q: Point = [o.x + off[0], o.y + off[1]];
    if (Math.hypot(q[0] - p[0], q[1] - p[1]) > 0.5 * r) return null;
    shape = o.radii; // only an outline that was used: a rejected one would reject the next frames too
    return q;
  };

  interface Found {
    x: number;
    y: number;
    score: number;
  }
  /** Full-resolution match of a look near template centre (cx, cy), within R pixels; if the peak
   *  lands on the edge of its window, look again around it (`tries` windows in all). Template
   *  coordinates; `map` is the last window's scores, for finding a look-alike in it. */
  const fine = (fr: Frame, L: Look, cx: number, cy: number, R: number, tries: number) => {
    let X = Math.round(cx);
    let Y = Math.round(cy);
    for (;;) {
      const w = readPlanes(fr, X - R - L.T.half, Y - R - L.T.half, X + R + L.T.half + 1, Y + R + L.T.half + 1);
      if (!w) return null;
      const map = scoreMap(w, L.T, X - R, Y - R, X + R, Y + R);
      const m = peak(map, X - R, Y - R);
      const edge = Math.abs(Math.round(m.x) - X) >= R || Math.abs(Math.round(m.y) - Y) >= R;
      if (!edge || --tries <= 0) return { m, map, x0: X - R, y0: Y - R };
      X = Math.round(m.x);
      Y = Math.round(m.y);
    }
  };
  /** Best match of a look within `rad` of the student's point p: coarse, then full resolution.
   *  Returns the student's point, and the best other match at least an object radius away (`alt`),
   *  if any: a look-alike in the search area. */
  const search = (fr: Frame, L: Look, p: Point, rad: number): Found & { alt: Found | null } => {
    const cx = p[0] - L.off[0];
    const cy = p[1] - L.off[1];
    const none = { x: p[0], y: p[1], score: -1, alt: null };
    const pt = (q: { m: Found }): Found => ({ x: q.m.x + L.off[0], y: q.m.y + L.off[1], score: q.m.score });
    if (s > 1) {
      const R = Math.ceil(rad / s) + 1;
      const X = Math.round((cx - L.dC[0] - (s - 1) / 2) / s);
      const Y = Math.round((cy - L.dC[1] - (s - 1) / 2) / s);
      const coarse = readCoarse(fr, s, X - R - halfC, Y - R - halfC, X + R + halfC + 1, Y + R + halfC + 1);
      if (!coarse) return none;
      const map = scoreMap(coarse, L.Tc, X - R, Y - R, X + R, Y + R);
      const m = peak(map, X - R, Y - R);
      if (m.score <= -1) return none;
      // The coarse peak is good to about half a coarse pixel.
      const full = (q: { x: number; y: number }) => fine(fr, L, q.x * s + (s - 1) / 2 + L.dC[0], q.y * s + (s - 1) / 2 + L.dC[1], Math.ceil(s / 2) + 1, 2);
      const b = full(m);
      if (!b) return none;
      const a = runnerUp(map, X - R, Y - R, Math.round(m.x), Math.round(m.y), r / s);
      const af = a && full(a);
      return { ...pt(b), alt: af ? pt(af) : null };
    }
    const b = fine(fr, L, cx, cy, Math.ceil(rad), 1);
    if (!b) return none;
    const a = runnerUp(b.map, b.x0, b.y0, Math.round(b.m.x), Math.round(b.m.y), r);
    const af = a && fine(fr, L, a.x, a.y, 2, 2);
    return { ...pt(b), alt: af ? pt(af) : null };
  };
  /** When the object's colour stands out, a match must show that colour (a template can match an
   *  edge of the background instead, above all one taken where the background changes). */
  const looksRight = (fr: Frame, p: Point) => {
    if (!distinct || !fromBlob) return true;
    const c = meanColour(fr, [p[0] - fromBlob[0], p[1] - fromBlob[1]], 0.6 * r);
    return !!c && Math.hypot(c[0] - col!.c[0], c[1] - col!.c[1], c[2] - col!.c[2]) < col!.thr;
  };
  /** The object's colour at the last match where the motion expected it. */
  let lastColour = col?.c ?? null;
  /** Before jumping to a match away from the prediction (a far match, a look-alike): it must be
   *  roughly the object's colour, even when that colour does not stand out from the background
   *  (a template matches a cyan dot as well as a magenta one: ZNCC ignores each channel's level).
   *  Compared with its colour at the first mark and at the last match where the motion expected it,
   *  since light and turning change how an object looks over a run. */
  const sameColour = (fr: Frame, p: Point) => {
    if (!col) return true;
    const c = meanColour(fr, p, 0.6 * r);
    const near = (k: readonly number[]) => !!c && Math.hypot(c[0] - k[0]!, c[1] - k[1]!, c[2] - k[2]!) < JUMP_COLOUR;
    return near(col.c) || near(lastColour!);
  };
  /** A match that is not sure keeps to the object's colour (its first, or its latest) within
   *  HOLD_COLOUR. Where no colour can be read, it is not refused for that. */
  const holdsColour = (fr: Frame, p: Point) => {
    if (!col) return true;
    const c = meanColour(fr, p, 0.6 * r);
    if (!c) return true;
    const near = (k: readonly number[]) => Math.hypot(c[0] - k[0]!, c[1] - k[1]!, c[2] - k[2]!) < HOLD_COLOUR;
    return near(col.c) || near(lastColour!);
  };
  /** The better of the current and the original template; `L` is the one that matched (adopted
   *  only if the step keeps this match). */
  const best = (fr: Frame, pred: Point, rad: number) => {
    const m = search(fr, current, pred, rad);
    if (current !== original && m.score < SURE) {
      const o = search(fr, original, pred, rad);
      if (o.score > m.score) return { ...o, L: original }; // the object looks as it did at the start again
    }
    return { ...m, L: current };
  };

  return {
    radius: r,
    centred,
    step(fr, pred, rad, lost = 0, base = 0, others = [], leaving) {
      const before = lookalikes;
      lookalikes = [];
      /** On another track's mark: that track's object (two tracks on one object after a collision). */
      const taken = (q: { x: number; y: number }) => others.some((o) => Math.hypot(o[0] - q.x, o[1] - q.y) < r);
      /** A match turned down only because it was on another track's object. */
      let takenSeen = false;
      const from = (q: { x: number; y: number }) => Math.hypot(q.x - pred[0], q.y - pred[1]);
      const far = (q: { x: number; y: number }) => from(q) > 3 * r;
      // Once the object has been missed (hidden, or gone), the search radius has grown with each
      // miss; every match then stays within 8 object radii, or twice the search at this speed for
      // a small fast object (searched in a square, so checked as a distance too), since a match far
      // beyond that is more likely a look-alike elsewhere in the frame than the object (FR-TRK-06).
      const cap = Math.max(8 * r, 2 * base);
      const first = lost ? Math.min(rad, cap) : rad;
      // Leaving the view, a match further from the last mark than the object could have moved is
      // something else (an identical ball on a shelf): refused before anything is learnt from it.
      const gone = (q: { x: number; y: number }) => !!leaving && Math.hypot(q.x - leaving.from[0], q.y - leaving.from[1]) > leaving.max;
      const reach = (q: { x: number; y: number }) => (!lost || from(q) <= cap) && !gone(q);
      // The predicted radius first; at least 3 radii unless that match is sure (a still object may leap).
      let m = best(fr, pred, first);
      /** Whether the search that found m looked for a look-alike within 3 radii. */
      let altWide = first >= 3 * r;
      if (first < 3 * r && (m.score < SURE || !looksRight(fr, [m.x, m.y]))) {
        const near = best(fr, pred, 3 * r);
        if (near.score > m.score && !taken(near) && !gone(near)) {
          m = near;
          altWide = true;
        }
      }
      let again = false;
      // After a miss, a match more than 3 radii from the prediction is a jump like a far match: it
      // must be the object's colour, and is flagged. So is one that is not sure (a fast object's
      // wide search can reach something else nearby, such as the background beside a whipping
      // pendulum).
      if ((lost || m.score < SURE) && m.score >= FOUND && far(m)) {
        if (reach(m) && sameColour(fr, [m.x, m.y])) again = true;
        // Out of reach as the object leaves the view: left for the fallback below (its runner-up,
        // or the object gone by the edge).
        else if (!gone(m)) m = { ...m, score: -1 };
      }
      // Searching far beyond the prediction finds a sudden jump. A far match does not replace a
      // weaker one that is good enough where the motion expects the object (a blurred pendulum bob),
      // since a better match far away is as likely something else, unless it is clearly better.
      const nearOk = m.score >= FOUND && !gone(m) && !far(m) && looksRight(fr, [m.x, m.y]);
      /** A weak peak whose rings look like the start mark's: a spinning ball (improvement 4). Far from
       *  the prediction (a bounce), the rings must match much more closely; more than 3 radii away it
       *  is a jump like any far match: the object's colour. */
      const ringMatch = (q: Found) => {
        if (!ring0 || q.score >= FOUND || q.score < RING_SCORE || !reach(q) || taken(q) || !looksRight(fr, [q.x, q.y])) return false;
        const rp = ringProfile(fr, [q.x, q.y], r);
        return !!rp && ringDiff(rp, ring0) < (from(q) < r ? RING_NEAR : RING_FAR) && standsOut(fr, [q.x, q.y], r) && (!far(q) || sameColour(fr, [q.x, q.y]));
      };
      /** Near the prediction, and good enough to be the object when the best match is out of reach. */
      const nearAlt = (a: Found | null): a is Found => !!a && !far(a) && (ringMatch(a) || (a.score >= FOUND && reach(a) && !taken(a) && looksRight(fr, [a.x, a.y])));
      /** With the best match out of reach: the object where the motion expects it, searched for there
       *  (the runner-up of a wide search may be something else again). Of two, the nearer, unless
       *  only the other would pass the colour check at the end. */
      const near = gone(m) ? best(fr, pred, 3 * r) : null;
      const peaks = near ? [near, near.alt] : [];
      const holds = (q: Found) => q.score < FOUND || q.score >= SURE || holdsColour(fr, [q.x, q.y]);
      const [close = null, beside = null] = peaks.filter(nearAlt).sort((a, b) => Number(holds(b)) - Number(holds(a)) || from(a) - from(b));
      /** The best match says at once that the object has gone: a sure match of its look and colour that
       *  it could not have reached, with the object expected by the edge. After a weaker one it may be
       *  hidden for a moment, so that is a miss, and the run ends after a few of them. */
      const saysLeft = gone(m) && m.score >= SURE && looksRight(fr, [m.x, m.y]) && sameColour(fr, [m.x, m.y]) && Math.min(pred[0], pred[1], fr.width - pred[0], fr.height - pred[1]) < 3 * r;
      // Nothing there but another track's object: an overlap with it.
      if (!close && peaks.some((q) => !!q && q.score >= FOUND && !far(q) && !gone(q) && taken(q))) takenSeen = true;
      let heldNear = false;
      // A match it could not have reached is not the object, however good: look further as if none was found.
      if (m.score < WIDE || gone(m) || !looksRight(fr, [m.x, m.y])) {
        let wide = best(fr, pred, Math.min(Math.max(fr.width, fr.height) / 3, lost ? cap : Math.max(8 * r, 3 * rad)));
        // The look-alike out of reach may win here too: then its runner-up.
        if (gone(wide) && wide.alt && !gone(wide.alt)) wide = { ...wide, ...wide.alt, alt: null };
        // A weak far peak (not a match by itself) does not push aside a near one the ring test takes:
        // at a fast spinning ball's bounce the background elsewhere can score a little higher, and
        // whether it does turned on a pixel of where the student tapped.
        const keepNear = wide.score < FOUND && far(wide) && ringMatch(m);
        const takeWide = (gone(m) ? wide.score >= FOUND && (!close || (holds(close) ? far(wide) && wide.score >= close.score + CLEARLY : holds(wide))) : wide.score > m.score + 0.05) && reach(wide) && !taken(wide) && looksRight(fr, [wide.x, wide.y]) && sameColour(fr, [wide.x, wide.y]) && (!nearOk || !far(wide) || wide.score >= m.score + CLEARLY);
        // Kept over a peak elsewhere that would have been taken: the student checks it.
        if (keepNear && takeWide) heldNear = true;
        if (!keepNear && takeWide) {
          m = wide;
          altWide = true;
          again = true;
        }
      }
      const right = looksRight(fr, [m.x, m.y]);
      /** The look has changed (new background, blur): find the object by its colour near the
       *  prediction, and start a new template there. No template matched there, so its score is -1:
       *  m's is of something else, and must not count as a sure match of the object.
       *  `whole`: not if it is cut by the frame's edge (its centre would be a guess).
       *  `held`: only if it would pass the colour check at the end. */
      const byColour = (whole = false, held = false) => {
        if (!distinct || !fromBlob) return null;
        const b = findByColour(fr, col!, pred[0] - fromBlob[0], pred[1] - fromBlob[1], Math.max(first, 3 * r), area, held ? (c) => holdsColour(fr, [c[0] + fromBlob[0], c[1] + fromBlob[1]]) : undefined);
        const bq = b && { x: b[0] + fromBlob[0], y: b[1] + fromBlob[1] };
        // Out of reach, another track's object is not an overlap with this one.
        if (bq && taken(bq)) takenSeen ||= !gone(bq);
        else if (bq && reach(bq) && !(whole && Math.min(bq.x, bq.y, fr.width - bq.x, fr.height - bq.y) < 0.9 * r)) {
          const q: Point = [bq.x, bq.y];
          const p = centre(fr, q) ?? q;
          const L = look(fr, p);
          if (L) current = L;
          return { x: p[0], y: p[1], score: -1, found: true, uncertain: true, jumped: true };
        }
        return null;
      };
      if (!(gone(m) && close) && (m.score < FOUND || !right)) {
        const b = byColour();
        if (b) return b;
      }
      // Leaving the view, a good match of the object's look that it could not have reached is
      // something else: a runner-up near the prediction, within reach and looking right, is the
      // object (still partly in view, or spinning and taken by the ring test; flagged); else its colour may still show it there (blurred, or
      // on a new background); else, by the edge, the object has gone, and elsewhere it is a miss. The
      // same on another track's mark: that object is out of reach, so this is not an overlap with it.
      let fellBack = false;
      if (gone(m) && close) {
        // The other one there, if any, is a look-alike like any other: the rules below choose, or stop.
        m = { ...m, x: close.x, y: close.y, score: close.score, alt: beside && { x: beside.x, y: beside.y, score: beside.score } };
        fellBack = true;
      } else if (gone(m)) {
        if (m.score >= FOUND && right) {
          // Not the sliver left of an object nearly out: a mark there would pull the prediction back in.
          const b = byColour(true);
          if (b) return b;
          // Its colour is there but on another track's mark: an overlap, not gone.
          if (!takenSeen && saysLeft) return { x: m.x, y: m.y, score: m.score, found: false, uncertain: false, left: true };
        }
        m = { ...m, score: -1 };
      }
      let found = m.score >= FOUND && (fellBack || right);
      // The ring test (ringMatch, above): a ring match more than 3 radii away is flagged. After a miss
      // a ring match is flagged (below), but not held to the closer match: on filmed clips that lost
      // most of the gain.
      let ringed = false;
      const ringable = !found && (fellBack || right) && !!ring0 && m.score >= RING_SCORE && reach(m);
      if (ringable && ringMatch(m)) {
        found = ringed = true;
        if (far(m)) again = true;
      }
      // A peak good enough for a match, or for the ring test, on another track's mark is an overlap.
      if (!found) return { x: m.x, y: m.y, score: m.score, found, uncertain: false, taken: takenSeen || ((m.score >= FOUND || ringable) && taken(m)) };
      /** Where the ring test found the object: a look-alike taken instead below is not a ring match. */
      const ringAt = ringed ? [m.x, m.y] : null;
      // Taken as the object leaves the view, a match does not give way to one the colour check would refuse,
      // nor a spinning ball the ring test took to a better score (a ring match's is weak by nature).
      const rival = (q: Found | null): q is Found => !!q && q.score >= FOUND && q.score >= m.score - LOOKALIKE && Math.hypot(q.x - m.x, q.y - m.y) > r && reach(q) && !taken(q) && (!fellBack || (!ringed && holds(q)));
      if (!altWide && !rival(m.alt)) {
        // A look-alike touching the object is 2 radii from it: look within 3 radii of the match (a
        // sure match skipped that search), so that one at rest is known when the object leaves it.
        // Searched around the prediction, as far again as the match is from it. Its best match may
        // be m itself, or another point on the same object (along a long one).
        const w = search(fr, m.L, pred, 3 * r + Math.hypot(m.x - pred[0], m.y - pred[1]));
        let alt: Found | null = m.alt;
        for (const q of [w.score > -1 ? w : null, w.alt]) if (q && rival(q) && (!rival(alt) || q.score > alt!.score)) alt = { x: q.x, y: q.y, score: q.score };
        m = { ...m, alt };
      }
      // Another track's object is not this one (FR-TRK-06): its runner-up is taken instead when it
      // is good enough, this object's colour and nobody else's (flagged); otherwise a gap, before
      // anything (template, colour, look-alikes) is learnt from this frame.
      let switched = false;
      if (taken(m)) {
        const a = m.alt;
        if (a && a.score >= FOUND && !taken(a) && reach(a) && looksRight(fr, [a.x, a.y]) && sameColour(fr, [a.x, a.y])) {
          lookalikes = [[m.x, m.y]]; // the other track's object, for the next step's look-alike rules
          m = { ...m, ...a, alt: null };
          switched = true;
        } else {
          lookalikes = before;
          return { x: m.x, y: m.y, score: m.score, found: false, uncertain: false, taken: true };
        }
      }
      // A look-alike matching about as well (another identical ball, above all one touching it):
      // the score alone cannot say which is the object, so the motion decides. The one at least half
      // an object radius nearer the prediction is kept (flagged if that means switching to the
      // weaker match), unless a look-alike stood there on the last step. When they are about as near,
      // a look-alike that has not moved since the last step is not the object, else a clearly better
      // match is kept, both flagged; otherwise the run stops rather than guess (FR-TRK-06).
      let chosen = false;
      const alt = m.alt;
      if (rival(alt) && looksRight(fr, [alt.x, alt.y]) && sameColour(fr, [alt.x, alt.y])) {
        const dm = Math.hypot(m.x - pred[0], m.y - pred[1]);
        const da = Math.hypot(alt.x - pred[0], alt.y - pred[1]);
        // A match where a look-alike stood on the last step, not moved, is that look-alike (a ball
        // at rest beside the one struck).
        const stayed = (q: { x: number; y: number }) => before.some((b) => Math.hypot(q.x - b[0], q.y - b[1]) < r / 2);
        const other = { x: m.x, y: m.y };
        if (Math.abs(dm - da) >= r / 2) {
          // The motion decides. Switching to a weaker match is flagged; keeping the nearer match is
          // not, even when a farther one scores better, which on a real object is often another
          // spot on the same object (a cart, a book's label) rather than a look-alike. But the nearer
          // one is not taken if a look-alike stood there on the last step and the other did not
          // move there: that is the look-alike, however near (flagged).
          const altNearer = da < dm;
          if (stayed(altNearer ? alt : m) && !stayed(altNearer ? m : alt)) {
            if (!altNearer) m = { ...m, ...alt, alt: null };
            chosen = true;
          } else {
            chosen = altNearer && alt.score < m.score;
            if (altNearer) m = { ...m, ...alt, alt: null };
          }
        } else if (stayed(alt) !== stayed(m)) {
          if (stayed(m)) m = { ...m, ...alt, alt: null };
          chosen = true;
          // As it leaves the view, a better score says little (part of the object may be out of view or
          // hidden, and the other one whole): the run stops.
        } else if (!fellBack && Math.abs(m.score - alt.score) > LOOKALIKE / 3) {
          if (alt.score > m.score) m = { ...m, ...alt, alt: null };
          chosen = true;
        } else return { x: m.x, y: m.y, score: m.score, found: false, uncertain: false, ambiguous: true };
        const left = m.x === other.x && m.y === other.y ? alt : other;
        lookalikes = [[left.x, left.y]];
      } else if (alt && alt.score >= FOUND && Math.hypot(alt.x - m.x, alt.y - m.y) > r) lookalikes = [[alt.x, alt.y]];
      // The match chosen, if it is not sure, must be close to the object's colour: as a blurred
      // pendulum tip passed over the still dark pivot, the pivot scored like the tip, held the run,
      // and was marked unflagged for 70 frames, never sure enough to raise a doubt. Then it is only
      // a miss, before anything is learnt from it.
      // A ring match is exempt: the ring test already holds it to the start mark's colours. A
      // runner-up taken as the object leaving the view that fails is the object gone, if the match it
      // replaced said so.
      const ringKept = !!ringAt && ringAt[0] === m.x && ringAt[1] === m.y;
      if (m.score < SURE && !ringKept && !holdsColour(fr, [m.x, m.y])) {
        // It was not the object, which its colour may still show there (blurred).
        const b = fellBack ? byColour(true, true) : null;
        if (b) return b;
        lookalikes = before;
        // A runner-up taken in place of another track's object that fails is still an overlap.
        return { x: m.x, y: m.y, score: m.score, found: false, uncertain: false, ...(switched || takenSeen ? { taken: true } : {}), ...(fellBack && saysLeft && !takenSeen ? { left: true } : {}) };
      }
      // A runner-up taken as the object leaves the view is not learnt from (not even which template
      // matched): it is flagged, and may be only part of the object.
      if (!fellBack) current = m.L;
      const c = centre(fr, [m.x, m.y]);
      if (c && m.score < SURE && !again && !chosen && !switched && !fellBack && Math.hypot(m.x - pred[0], m.y - pred[1]) <= 0.5 * r) {
        // The template matches less well (a turning object): take it again at the outline's
        // centre, which the outline pins, so the template follows the object without drifting.
        // Only where the motion said the object would be: a match that jumped may be something
        // else, and a new template there would follow that thing confidently.
        const L = look(fr, c);
        if (L) current = L;
      }
      // Only from a good match: a weak one where the motion expected the object may be on something
      // else (a pendulum's arm), whose colour would then lead the latest colour off, step by step,
      // and let a jump to another object through.
      if (!again && !chosen && !switched && !fellBack && !far(m) && m.score >= WIDE) lastColour = meanColour(fr, [m.x, m.y], 0.6 * r) ?? lastColour;
      // A frame where a centred track's outline was not clear falls back to the template, which on a
      // turning object may sit on the markings: ask the student to check it.
      // A ring match is flagged unless it is where the motion expects the object, straight after a
      // found step: off the prediction, or after a miss, the student checks it.
      ringed = !!ringAt && ringAt[0] === m.x && ringAt[1] === m.y;
      const ringUnsure = ringed && (lost > 0 || from(m) >= r / 2);
      return { x: c?.[0] ?? m.x, y: c?.[1] ?? m.y, score: m.score, found, uncertain: heldNear || fellBack || ringUnsure || again || chosen || switched || (centred && !c), jumped: again || chosen || switched, ringed };
    },
  };
}

/** Mean colour of the pixels within `rad` of p; null outside the frame. */
function meanColour(f: Frame, p: Point, rad: number): [number, number, number] | null {
  const q = readPlanes(f, Math.floor(p[0] - rad), Math.floor(p[1] - rad), Math.ceil(p[0] + rad) + 1, Math.ceil(p[1] + rad) + 1);
  if (!q) return null;
  const s = [0, 0, 0];
  let n = 0;
  for (let y = 0; y < q.h; y++)
    for (let x = 0; x < q.w; x++)
      if (Math.hypot(q.x + x + 0.5 - p[0], q.y + y + 0.5 - p[1]) <= rad) {
        const i = y * q.w + x;
        for (let c = 0; c < 3; c++) s[c]! += q.c[c]![i]!;
        n++;
      }
  return n ? [s[0]! / n, s[1]! / n, s[2]! / n] : null;
}

// ---------------------------------------------------------------- prediction

/**
 * Where the object should be at step `t`, from up to four earlier marks within 10 steps: a
 * least-squares quadratic in time (constant acceleration), a line through two, or the last mark.
 * `speed` is in pixels per step. Null without earlier marks.
 */
export function predict(history: readonly (readonly [number, number, number])[], t: number): { x: number; y: number; speed: number } | null {
  const v = history.filter((h) => h[0] < t && t - h[0] <= 10).slice(-4);
  if (!v.length) return null;
  const last = v.at(-1)!;
  if (v.length === 1) return { x: last[1], y: last[2], speed: 0 };
  if (v.length === 2) {
    const a = v[0]!;
    const dt = last[0] - a[0];
    const vx = (last[1] - a[1]) / dt;
    const vy = (last[2] - a[2]) / dt;
    return { x: last[1] + vx * (t - last[0]), y: last[2] + vy * (t - last[0]), speed: Math.hypot(vx, vy) };
  }
  // Normal equations for c0 + c1 u + c2 u^2 with u = time - t: c0 is the prediction, c1 the velocity.
  const S = [0, 0, 0, 0, 0];
  const Bx = [0, 0, 0];
  const By = [0, 0, 0];
  for (const [ti, xi, yi] of v) {
    const u = ti - t;
    let p = 1;
    for (let k = 0; k < 5; k++) {
      S[k]! += p;
      if (k < 3) {
        Bx[k]! += p * xi;
        By[k]! += p * yi;
      }
      p *= u;
    }
  }
  const M = [
    [S[0]!, S[1]!, S[2]!],
    [S[1]!, S[2]!, S[3]!],
    [S[2]!, S[3]!, S[4]!],
  ];
  const det = (m: number[][]) =>
    m[0]![0]! * (m[1]![1]! * m[2]![2]! - m[1]![2]! * m[2]![1]!) -
    m[0]![1]! * (m[1]![0]! * m[2]![2]! - m[1]![2]! * m[2]![0]!) +
    m[0]![2]! * (m[1]![0]! * m[2]![1]! - m[1]![1]! * m[2]![0]!);
  const D = det(M);
  const solve = (B: number[], col: number) => det(M.map((row, i) => row.map((x, j) => (j === col ? B[i]! : x)))) / D;
  const x = solve(Bx, 0);
  const y = solve(By, 0);
  return { x, y, speed: Math.hypot(solve(Bx, 1), solve(By, 1)) };
}

/** How far from the prediction to search: grows with speed, and after each step without a match. */
export function searchRadius(r: number, speed: number, lost: number): number {
  return Math.min(300, (1.5 * r + 0.6 * speed + 6) * (1 + 0.5 * lost));
}
