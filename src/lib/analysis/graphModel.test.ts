import { describe, expect, it } from 'vitest';
import type { Track } from '../project/schema';
import { familyOf, graphModel, graphXs, shownIds, type ModelInput } from './graphModel';

const pts = Array.from({ length: 40 }, (_, i) => i * 40_000); // 25 fps
/** A thrown object: x = 0.8 t + x0, y = 3 t - 4.9 t² (metres, 500 px per metre), frames 0 to 20. */
function thrown(name = 'ball', colour = '#E69F00', skip: number[] = [], x0 = 0): Track {
  const marks: Record<string, [number, number]> = {};
  for (let f = 0; f <= 20; f++) {
    if (skip.includes(f)) continue;
    const t = f * 0.04;
    marks[String(f)] = [100 + 500 * (x0 + 0.8 * t), 900 - 500 * (3 * t - 4.9 * t * t)];
  }
  return { id: name, name, colour, marks, overlays: { trail: true, velocity: false, acceleration: false } };
}
/** A cart: x = v t + x0, frames `from` to `to`. */
function cart(name: string, colour: string, v: number, x0: number, from = 0, to = 20): Track {
  const marks: Record<string, [number, number]> = {};
  for (let f = from; f <= to; f++) marks[String(f)] = [100 + 500 * (x0 + v * f * 0.04), 400];
  return { id: name, name, colour, marks, overlays: { trail: true, velocity: false, acceleration: false } };
}
const base = (over: Partial<ModelInput> = {}): ModelInput => ({
  tracks: [thrown()],
  clip: { start: 0, end: 20, step: 1, fps: null, t0Step: 0 },
  ptsUs: pts,
  axes: { origin: [100, 900], angleDeg: 0, grid: false },
  cal: { a: [0, 0], b: [500, 0], length: { value: 1, unit: 'm' } },
  graph: { x: 't', y: 'y', tracks: ['ball'], range: [0, 0.8] },
  fits: [{ graph: 0, track: 'ball', family: 'quadratic' }],
  selected: 'ball',
  estimator: 'central3',
  ...over,
});

describe('graphModel', () => {
  it('recovers a known polynomial exactly over the saved range', () => {
    const m = graphModel(base());
    expect(m.unit).toBe('m');
    const s = m.analysed!;
    expect(s.model.inRange.length).toBe(21);
    const c = s.model.fit!.coefficients;
    expect(c[2]!).toBeCloseTo(-4.9, 9);
    expect(c[1]!).toBeCloseTo(3, 9);
    expect(c[0]!).toBeCloseTo(0, 9);
    expect(s.model.failed).toBe(false);
    expect(m.rangeSet).toBe(true);
  });

  it('needs degree + 2 points, and reports a fit that cannot be made', () => {
    const quartic = (range: [number, number]) => graphModel(base({ graph: { x: 't', y: 'y', tracks: ['ball'], range }, fits: [{ graph: 0, track: 'ball', family: 'quartic' }] })).analysed!.model;
    expect(quartic([0, 0.16]).fit).toBeNull(); // 5 points
    expect(quartic([0, 0.16]).tooFew).toBe(true);
    expect(quartic([0, 0.2]).fit).not.toBeNull(); // 6 points
    const flat = graphModel(base({ graph: { x: 'vx', y: 'y', tracks: ['ball'] } })); // vx is constant: all x equal
    expect(flat.analysed!.model.failed).toBe(true);
  });

  it('with no saved range, fits all the shown points', () => {
    const m = graphModel(base({ graph: { x: 't', y: 'y', tracks: ['ball'] } }));
    expect(m.rangeSet).toBe(false);
    expect(m.range).toEqual([0, 0.8]);
    expect(m.analysed!.model.inRange.length).toBe(21);
  });

  it('shows every track before a graph is saved; after, only the listed ones', () => {
    const tracks = [thrown(), thrown('hand', '#56B4E9')];
    expect(shownIds(tracks, undefined)).toEqual(['ball', 'hand']);
    expect(graphModel(base({ tracks, graph: undefined })).series.map((s) => s.id)).toEqual(['ball', 'hand']);
    expect(shownIds(tracks, { x: 't', y: 'y', tracks: ['hand'] })).toEqual(['hand']);
    // An empty list (older projects) shows every track.
    expect(shownIds(tracks, { x: 't', y: 'y', tracks: [] })).toEqual(['ball', 'hand']);
    // Only deleted tracks listed: every track, never an empty graph.
    expect(shownIds(tracks, { x: 't', y: 'y', tracks: ['gone'] })).toEqual(['ball', 'hand']);
  });

  it('keeps a model per track: each shown track is fitted with its own family', () => {
    const m = graphModel(
      base({
        tracks: [thrown(), cart('cart', '#56B4E9', 1.5, 0.2)],
        graph: { x: 't', y: 'x', tracks: ['ball', 'cart'] },
        fits: [
          { graph: 0, track: 'ball', family: 'quadratic' },
          { graph: 0, track: 'cart', family: 'linear' },
        ],
      }),
    );
    const [ball, c] = m.series;
    expect(ball!.model.family).toBe('quadratic');
    expect(c!.model.family).toBe('linear');
    expect(c!.model.fit!.coefficients[1]!).toBeCloseTo(1.5, 9);
    expect(c!.model.fit!.coefficients[0]!).toBeCloseTo(0.2, 9);
    expect(ball!.model.fit!.coefficients[1]!).toBeCloseTo(0.8, 9); // x of the ball is linear in t: a ≈ 0
    expect(ball!.model.fit!.coefficients[2]!).toBeCloseTo(0, 9);
    expect(familyOf([{ graph: 1, track: 'cart', family: 'linear' }], 'cart')).toBe('none'); // another graph's fit
    expect(familyOf([{ graph: 0, track: 'cart', family: 'spline' }], 'cart')).toBe('none'); // unknown model
  });

  it('applies the shared range to every shown track, and the handles step through all their x values', () => {
    // A stops at frame 10; B starts at frame 8: before and after a collision.
    const tracks = [cart('A', '#E69F00', 1, 0, 0, 10), cart('B', '#56B4E9', 0.5, 0.6, 8, 20)];
    const fits = [
      { graph: 0, track: 'A', family: 'linear' },
      { graph: 0, track: 'B', family: 'linear' },
    ];
    const m = graphModel(base({ tracks, selected: 'A', graph: { x: 't', y: 'x', tracks: ['A', 'B'], range: [0.2, 0.6] }, fits }));
    expect(m.xs.length).toBe(21); // frames 0 to 20, the overlap counted once
    expect(m.xs[0]).toBe(0);
    expect(m.xs.at(-1)).toBeCloseTo(0.8, 12);
    const [a, b] = m.series;
    expect(a!.model.inRange.map((p) => p.frame)).toEqual([5, 6, 7, 8, 9, 10]);
    expect(b!.model.inRange.map((p) => p.frame)).toEqual([8, 9, 10, 11, 12, 13, 14, 15]);
    expect(a!.model.fit!.coefficients[1]!).toBeCloseTo(1, 9);
    expect(b!.model.fit!.coefficients[1]!).toBeCloseTo(0.5, 9);
    expect(m.analysed!.id).toBe('A');
  });

  it('draws no fit for a hidden track, but still has the analysed track’s table', () => {
    const tracks = [thrown(), cart('cart', '#56B4E9', 1.5, 0.2)];
    const fits = [
      { graph: 0, track: 'ball', family: 'quadratic' },
      { graph: 0, track: 'cart', family: 'linear' },
    ];
    const m = graphModel(base({ tracks, selected: 'cart', graph: { x: 't', y: 'x', tracks: ['ball'] }, fits }));
    expect(m.series.map((s) => s.id)).toEqual(['ball']);
    expect(m.analysedId).toBe('cart');
    expect(m.analysed).toBeNull();
    expect(m.tables.has('cart')).toBe(true);
    expect(m.xs.length).toBe(21); // only the ball's points
  });

  it('ignores unknown columns, and lists x values without fitting', () => {
    const m = graphModel(base({ tracks: [thrown(), thrown('hand', '#56B4E9')], graph: { x: 'nope', y: 'vy', tracks: ['hand', 'ball'] } }));
    expect(m.xCol).toBe('t');
    expect(m.yCol).toBe('vy');
    expect(m.series.map((s) => [s.name, s.analysed])).toEqual([['ball', true], ['hand', false]]);
    const xs = graphXs(base({ graph: { x: 't', y: 'y', tracks: ['ball'] } }));
    expect(xs.length).toBe(21);
  });
});
