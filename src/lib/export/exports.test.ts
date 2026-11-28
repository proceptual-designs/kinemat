import { describe, expect, it } from 'vitest';
import { graphModel, type ModelInput } from '../analysis/graphModel';
import type { Track } from '../project/schema';
import { tableRows, toClipboardText, toCsv } from './csv';
import { minMax } from '../analysis/columns';
import { escapeXml, fitLines, graphSvg } from './graphSvg';
import { safeBase } from './share';

const pts = Array.from({ length: 40 }, (_, i) => i * 40_000); // 25 fps
function thrown(name = 'ball', colour = '#E69F00', skip: number[] = []): Track {
  const marks: Record<string, [number, number]> = {};
  for (let f = 0; f <= 20; f++) {
    if (skip.includes(f)) continue;
    const t = f * 0.04;
    marks[String(f)] = [100 + 500 * 0.8 * t, 900 - 500 * (3 * t - 4.9 * t * t)];
  }
  return { id: name, name, colour, marks, overlays: { trail: true, velocity: false, acceleration: false } };
}
const base = (over: Partial<ModelInput> = {}): ModelInput => ({
  tracks: [thrown()],
  clip: { start: 0, end: 20, step: 1, fps: null, t0Step: 0 },
  ptsUs: pts,
  axes: { origin: [100, 900], angleDeg: 0, grid: false },
  cal: { a: [0, 0], b: [500, 0], length: { value: 1, unit: 'm' } },
  graph: { x: 't', y: 'y', tracks: [] },
  fit: { graph: 0, family: 'quadratic', range: [0, 0.8] },
  selected: 'ball',
  estimator: 'central3',
  ...over,
});

describe('graphModel', () => {
  it('fits the saved range of the selected track', () => {
    const m = graphModel(base());
    expect(m.unit).toBe('m');
    expect(m.inRange.length).toBe(21);
    expect(2 * m.fit!.coefficients[2]!).toBeCloseTo(-9.8, 6);
    expect(m.failed).toBe(false);
  });

  it('needs degree + 2 points, and reports a fit that cannot be made', () => {
    expect(graphModel(base({ fit: { graph: 0, family: 'quartic', range: [0, 0.16] } })).fit).toBeNull(); // 5 points
    expect(graphModel(base({ fit: { graph: 0, family: 'quartic', range: [0, 0.2] } })).fit).not.toBeNull(); // 6 points
    const flat = graphModel(base({ graph: { x: 'vx', y: 'y', tracks: [] } })); // vx is constant: all x equal
    expect(flat.failed).toBe(true);
  });

  it('adds other tracks as series and ignores unknown columns', () => {
    const m = graphModel(base({ tracks: [thrown(), thrown('hand', '#56B4E9')], graph: { x: 'nope', y: 'vy', tracks: ['hand'] } }));
    expect(m.xCol).toBe('t');
    expect(m.yCol).toBe('vy');
    expect(m.series.map((s) => [s.name, s.main])).toEqual([['ball', true], ['hand', false]]);
  });
});

describe('CSV and clipboard (FR-EXP-01, -02)', () => {
  it('has a header row and a units row, and leaves gaps empty', () => {
    const m = graphModel(base({ tracks: [thrown('ball', '#E69F00', [5])] }));
    const rows = tableRows([{ name: 'ball', table: m.tables.get('ball')! }], ['t', 'x', 'y', 'vy']);
    expect(rows[0]).toEqual(['frame', 't', 'x', 'y', 'vy']);
    expect(rows[1]).toEqual(['', 's', 'm', 'm', 'm/s']);
    expect(rows[2]![0]).toBe('0');
    expect(rows[7]).toEqual(['5', '0.2', '', '', '']); // the gap
    expect(Number(rows[4]![3])).toBeCloseTo(3 * 0.08 - 4.9 * 0.08 ** 2, 9);
  });

  it('names columns by track when there are several', () => {
    const m = graphModel(base({ tracks: [thrown(), thrown('hand', '#56B4E9')], graph: { x: 't', y: 'y', tracks: ['hand'] } }));
    const rows = tableRows([...m.tables].map(([id, table]) => ({ name: id, table })), ['x']);
    expect(rows[0]).toEqual(['frame', 't', 'x ball', 'x hand']);
  });

  it('quotes where needed, adds a BOM to CSV, and keeps the clipboard plain', () => {
    const rows = [['a,b', 'say "hi"', 'm/s²'], ['1', '', '2']];
    expect(toCsv(rows, ',')).toBe('﻿"a,b","say ""hi""",m/s²\r\n1,,2\r\n');
    expect(toCsv(rows, '\t')).toBe('﻿a,b\t"say ""hi"""\tm/s²\r\n1\t\t2\r\n');
    expect(toClipboardText([['a\tb', 'c']])).toBe('a b\tc\n');
  });
});

describe('file names and big arrays', () => {
  it('strips path characters, backslashes included', () => {
    expect(safeBase('prac\\run1/x:y')).toBe('prac run1 x y');
    expect(safeBase('   ')).toBe('kinemat');
  });
  it('finds the range of a very long array without overflowing the stack', () => {
    const big = Array.from({ length: 300_000 }, (_, i) => Math.sin(i));
    const [lo, hi] = minMax(big);
    expect(lo).toBeGreaterThanOrEqual(-1);
    expect(hi).toBeLessThanOrEqual(1);
    expect(minMax([])).toEqual([Infinity, -Infinity]);
  });
});

describe('graph SVG (FR-EXP-03)', () => {
  it('has axis labels with units and the fit with uncertainties', () => {
    const m = graphModel(base());
    const svg = graphSvg(m, 'Ball <toss>');
    expect(svg.startsWith('<svg xmlns="http://www.w3.org/2000/svg"')).toBe(true);
    expect(svg).toContain('Ball &lt;toss&gt;');
    expect(svg).toContain('y (m)');
    expect(svg).toContain('t (s)');
    const lines = fitLines(m);
    expect(lines[0]).toBe('y = A t² + B t + C');
    expect(lines[1]).toMatch(/^A = −4\.9\d* ± 0 m\/s²$/);
    expect(lines.some((l) => l.startsWith('2A'))).toBe(false); // 2A is not shown (Simon, 2026-11-28)
    expect(lines.some((l) => l.startsWith('R² = 1.00000, 21 points'))).toBe(true);
    for (const l of lines) expect(svg).toContain(escapeXml(l));
  });

  it('draws an empty graph without failing', () => {
    expect(graphSvg(graphModel(base({ tracks: [] })), 'x')).toContain('</svg>');
  });
});
