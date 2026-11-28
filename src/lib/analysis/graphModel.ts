/**
 * What the Analyse graph shows and fits, from the saved project (graphs[0], fits for graph 0).
 * Analyse and the exports both use this, so an exported graph or table matches the screen.
 */
import type { Axes, Calibration, Clip, Fit, Graph, Track } from '../project/schema';
import { trackStyle, type MarkerShape } from '../project/tracks';
import { COLUMN_DIMS, COLUMN_IDS, coefficientDim, trackTable, unitText, type ColumnId, type Estimator, type TrackTable } from './columns';
import { polyfit, type PolyFit } from './fit';

export const FAMILIES = ['none', 'linear', 'quadratic', 'cubic', 'quartic'] as const;
export type Family = (typeof FAMILIES)[number];

export interface ModelPoint {
  x: number;
  y: number;
  frame: number;
}
export interface ModelSeries {
  id: string;
  name: string;
  colour: string;
  ink: string;
  shape: MarkerShape;
  points: ModelPoint[];
  main: boolean;
}

export interface GraphModel {
  xCol: ColumnId;
  yCol: ColumnId;
  unit: 'm' | 'px';
  tables: Map<string, TrackTable>;
  series: ModelSeries[];
  mainId: string | null;
  /** Main points in x order (the range handles step through these). */
  byX: ModelPoint[];
  family: Family;
  degree: number;
  range: [number, number] | null;
  inRange: ModelPoint[];
  fit: PolyFit | null;
  /** A model is picked and there are enough points, but the fit could not be made. */
  failed: boolean;
}

export interface ModelInput {
  tracks: Track[];
  clip: Clip;
  ptsUs: readonly number[];
  axes: Axes;
  cal: Calibration | undefined;
  graph: Graph | undefined;
  fit: Fit | undefined;
  selected: string | null;
  estimator: Estimator;
}

const isCol = (v: string | undefined): v is ColumnId => !!v && (COLUMN_IDS as readonly string[]).includes(v);

export function graphModel(m: ModelInput): GraphModel {
  const xCol: ColumnId = isCol(m.graph?.x) ? m.graph!.x as ColumnId : 't';
  const yCol: ColumnId = isCol(m.graph?.y) ? m.graph!.y as ColumnId : 'y';
  const main = m.tracks.find((tr) => tr.id === m.selected) ?? m.tracks[0] ?? null;
  const shown = m.tracks.filter((tr) => tr.id === main?.id || m.graph?.tracks.includes(tr.id));
  const tables = new Map(shown.map((tr) => [tr.id, trackTable(tr, m.clip, m.ptsUs, m.axes, m.cal, m.estimator)] as const));
  const unit = main ? (tables.get(main.id)?.unit ?? 'px') : m.cal ? 'm' : 'px';
  const series: ModelSeries[] = shown.map((tr) => {
    const st = trackStyle(tr);
    const tab = tables.get(tr.id)!;
    const xs = tab.cols[xCol];
    const ys = tab.cols[yCol];
    const points = tab.frames.flatMap((f, i) => (Number.isFinite(xs[i]!) && Number.isFinite(ys[i]!) ? [{ x: xs[i]!, y: ys[i]!, frame: f }] : []));
    return { id: tr.id, name: tr.name, colour: st.colour, ink: st.ink, shape: st.shape, points, main: tr.id === main?.id };
  });
  const mainPts = series.find((s) => s.main)?.points ?? [];
  const byX = [...mainPts].sort((a, b) => a.x - b.x);
  const family: Family = m.fit && (FAMILIES as readonly string[]).includes(m.fit.family) ? (m.fit.family as Family) : 'none';
  const degree = FAMILIES.indexOf(family);
  const range = m.fit ? m.fit.range : null;
  const inRange = range ? byX.filter((p) => p.x >= range[0] - 1e-12 && p.x <= range[1] + 1e-12) : [];
  let fit: PolyFit | null = null;
  let failed = false;
  if (degree >= 1 && inRange.length >= degree + 2) {
    try {
      fit = polyfit(inRange.map((p) => p.x), inRange.map((p) => p.y), degree);
    } catch {
      failed = true; // e.g. every point at the same x
    }
  }
  return { xCol, yCol, unit, tables, series, mainId: main?.id ?? null, byX, family, degree, range, inRange, fit, failed };
}

/** "y (m)" style label for a column. */
export function columnLabel(c: ColumnId, unit: 'm' | 'px'): string {
  const u = unitText(COLUMN_DIMS[c], unit);
  return u ? `${c} (${u})` : c;
}

/** Unit of the coefficient of x^k in the model. */
export function coefficientUnit(model: Pick<GraphModel, 'xCol' | 'yCol' | 'unit'>, k: number): string {
  return unitText(coefficientDim(COLUMN_DIMS[model.yCol], COLUMN_DIMS[model.xCol], k), model.unit);
}
