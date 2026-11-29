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
  graph: { x: 't', y: 'y', tracks: ['ball', 'hand'], range: [0, 0.8] },
  fits: [{ graph: 0, track: 'ball', family: 'quadratic' }],
  selected: 'ball',
  estimator: 'central3',
  ...over,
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
    const m = graphModel(base({ tracks: [thrown(), thrown('hand', '#56B4E9')] }));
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
    expect(svg).toContain('± is one standard error.');
  });

  it('draws every shown track in its colour, with a legend and each fit’s parameters', () => {
    const hand = thrown('hand', '#56B4E9');
    const m = graphModel(
      base({
        tracks: [thrown(), hand],
        fits: [
          { graph: 0, track: 'ball', family: 'quadratic' },
          { graph: 0, track: 'hand', family: 'linear' },
        ],
      }),
    );
    const svg = graphSvg(m, 'Two');
    const ballInk = m.series[0]!.ink;
    const handInk = m.series[1]!.ink;
    expect(svg).toContain(`stroke="${ballInk}"`);
    expect(svg).toContain(`stroke="${handInk}"`);
    expect(svg).toContain('>ball</text>'); // the legend
    expect(svg).toContain('>hand</text>');
    expect(svg).toContain('ball: y = A t² + B t + C');
    expect(svg).toContain('hand: y = A t + B');
    for (const l of fitLines(m, m.series[1]).slice(1)) expect(svg).toContain(escapeXml(l));
    // A hidden track is neither drawn nor fitted.
    const one = graphModel(base({ tracks: [thrown(), hand], graph: { x: 't', y: 'y', tracks: ['ball'] } }));
    expect(graphSvg(one, 'One')).not.toContain('hand');
  });

  it('uses a saved view as the window, and cuts points off at the plot edge', () => {
    const m = graphModel(base());
    const svg = graphSvg(m, 'Zoomed', { view: { x: [0.2, 0.4], y: [0, 1] } });
    expect(svg).toContain('clip-path="url(#plot)"');
    expect(svg).toMatch(/>0\.20<\/text>/);
    expect(svg).toMatch(/>0\.40<\/text>/);
  });

  it('draws an empty graph without failing', () => {
    expect(graphSvg(graphModel(base({ tracks: [] })), 'x')).toContain('</svg>');
  });
});
