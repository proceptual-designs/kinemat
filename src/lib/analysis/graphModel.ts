/**
 * What the Analyse graph shows and fits, from the saved project (graphs[0], fits for graph 0).
 * Analyse and the exports both use this, so an exported graph or table matches the screen.
 *
 * One graph: shared x and y columns, the tracks shown on it, and one fit range on x that every
 * shown track's fit uses. Each track keeps its own model (Fit.family). The analysed track (the
 * Workspace's selected track) is the one the fit card, the residuals and the table are for.
 */
import type { Axes, Calibration, Clip, Fit, Graph, Track } from '../project/schema';
import { trackStyle, type MarkerShape } from '../project/tracks';
import { worldFrame } from './calibration';
import { COLUMN_DIMS, COLUMN_IDS, coefficientDim, trackTable, unitText, type ColumnId, type Estimator, type TrackTable } from './columns';
import { polyfit, type PolyFit } from './fit';

export const FAMILIES = ['none', 'linear', 'quadratic', 'cubic', 'quartic'] as const;
export type Family = (typeof FAMILIES)[number];

export interface ModelPoint {
  x: number;
  y: number;
  frame: number;
}

/** One shown track's model over the graph's range. */
export interface SeriesFit {
  family: Family;
  /** Polynomial degree; 0 for no model. */
  degree: number;
  /** This track's points inside the range, in x order. */
  inRange: ModelPoint[];
  fit: PolyFit | null;
  /** A model is picked and there are enough points, but the fit could not be made. */
  failed: boolean;
  /** A model is picked but the range has fewer than degree + 2 of this track's points. */
  tooFew: boolean;
}

export interface ModelSeries {
  id: string;
  name: string;
  colour: string;
  ink: string;
  shape: MarkerShape;
  points: ModelPoint[];
  /** The analysed track (fit card, residuals, table, arrow keys). */
  analysed: boolean;
  model: SeriesFit;
}

export interface GraphModel {
  xCol: ColumnId;
  yCol: ColumnId;
  unit: string;
  /** Tables of the shown tracks and of the analysed track (shown or not). */
  tables: Map<string, TrackTable>;
  /** Shown tracks, in track order. */
  series: ModelSeries[];
  /** The analysed track's id (null with no tracks), whether or not it is shown. */
  analysedId: string | null;
  /** The analysed track's series, or null when it is not shown. */
  analysed: ModelSeries | null;
  /** Every shown point's x, sorted, each value once: the range handles step through these. */
  xs: number[];
  /** The fit range in use: the saved one, or all the shown points when none is saved. */
  range: [number, number] | null;
  /** A range was chosen (and saved), rather than all the points. */
  rangeSet: boolean;
}

export interface ModelInput {
  tracks: Track[];
  clip: Clip;
  ptsUs: readonly number[];
  axes: Axes;
  cal: Calibration | undefined;
  graph: Graph | undefined;
  /** All the project's fits; those for graph 0 are used, one per track. */
  fits: readonly Fit[];
  selected: string | null;
  estimator: Estimator;
}

const isCol = (v: string | undefined): v is ColumnId => !!v && (COLUMN_IDS as readonly string[]).includes(v);
const EPS = 1e-12;

export const graphColumns = (graph: Graph | undefined): { xCol: ColumnId; yCol: ColumnId } => ({
  xCol: isCol(graph?.x) ? (graph!.x as ColumnId) : 't',
  yCol: isCol(graph?.y) ? (graph!.y as ColumnId) : 'y',
});

/**
 * Ids of the tracks shown on the graph: the saved list, or every track before a graph is saved,
 * when the list is empty (older projects), or when every listed track has been deleted; at least
 * one track always stays shown.
 */
export function shownIds(tracks: readonly Track[], graph: Graph | undefined): string[] {
  const listed = tracks.filter((tr) => graph?.tracks.includes(tr.id)).map((tr) => tr.id);
  // No graph yet, an empty list, or only deleted tracks listed: every track.
  return listed.length ? listed : tracks.map((tr) => tr.id);
}

/** The model saved for a track on graph 0 ('none' if there is none or it is unknown). */
export function familyOf(fits: readonly Fit[], trackId: string): Family {
  const f = fits.find((x) => x.graph === 0 && x.track === trackId);
  return f && (FAMILIES as readonly string[]).includes(f.family) ? (f.family as Family) : 'none';
}

function pointsOf(tab: TrackTable, xCol: ColumnId, yCol: ColumnId): ModelPoint[] {
  const xs = tab.cols[xCol];
  const ys = tab.cols[yCol];
  return tab.frames.flatMap((f, i) => (Number.isFinite(xs[i]!) && Number.isFinite(ys[i]!) ? [{ x: xs[i]!, y: ys[i]!, frame: f }] : []));
}

/** Sorted x values, each once. */
function uniqueSorted(vals: number[]): number[] {
  const s = [...vals].sort((a, b) => a - b);
  return s.filter((v, i) => i === 0 || v !== s[i - 1]);
}

/** Every shown point's x (sorted, unique), without fitting: for re-basing the range after an edit. */
export function graphXs(m: Omit<ModelInput, 'fits' | 'selected'>): number[] {
  const { xCol, yCol } = graphColumns(m.graph);
  const ids = shownIds(m.tracks, m.graph);
  const vals: number[] = [];
  for (const tr of m.tracks) {
    if (!ids.includes(tr.id)) continue;
    for (const p of pointsOf(trackTable(tr, m.clip, m.ptsUs, m.axes, m.cal, m.estimator), xCol, yCol)) vals.push(p.x);
  }
  return uniqueSorted(vals);
}

export function fitSeries(points: readonly ModelPoint[], family: Family, range: [number, number] | null): SeriesFit {
  const degree = FAMILIES.indexOf(family);
  const inRange = range ? points.filter((p) => p.x >= range[0] - EPS && p.x <= range[1] + EPS).sort((a, b) => a.x - b.x) : [];
  let fit: PolyFit | null = null;
  let failed = false;
  if (degree >= 1 && inRange.length >= degree + 2) {
    try {
      fit = polyfit(inRange.map((p) => p.x), inRange.map((p) => p.y), degree);
    } catch {
      failed = true; // e.g. every point at the same x
    }
  }
  return { family, degree, inRange, fit, failed, tooFew: degree >= 1 && inRange.length < degree + 2 };
}

export function graphModel(m: ModelInput): GraphModel {
  const { xCol, yCol } = graphColumns(m.graph);
  const analysedTrack = m.tracks.find((tr) => tr.id === m.selected) ?? m.tracks[0] ?? null;
  const ids = shownIds(m.tracks, m.graph);
  const tables = new Map<string, TrackTable>();
  for (const tr of m.tracks) {
    if (ids.includes(tr.id) || tr.id === analysedTrack?.id) tables.set(tr.id, trackTable(tr, m.clip, m.ptsUs, m.axes, m.cal, m.estimator));
  }
  const unit = analysedTrack ? (tables.get(analysedTrack.id)?.unit ?? 'px') : worldFrame(m.axes, m.cal).unit;
  const shown = m.tracks.filter((tr) => ids.includes(tr.id));
  const pts = new Map(shown.map((tr) => [tr.id, pointsOf(tables.get(tr.id)!, xCol, yCol)] as const));
  const xs = uniqueSorted([...pts.values()].flatMap((p) => p.map((q) => q.x)));
  const saved = m.graph?.range;
  const rangeSet = !!saved;
  const range: [number, number] | null = saved ? [saved[0], saved[1]] : xs.length ? [xs[0]!, xs.at(-1)!] : null;
  const series: ModelSeries[] = shown.map((tr) => {
    const st = trackStyle(tr);
    const points = pts.get(tr.id)!;
    return {
      id: tr.id,
      name: tr.name,
      colour: st.colour,
      ink: st.ink,
      shape: st.shape,
      points,
      analysed: tr.id === analysedTrack?.id,
      model: fitSeries(points, familyOf(m.fits, tr.id), range),
    };
  });
  return {
    xCol,
    yCol,
    unit,
    tables,
    series,
    analysedId: analysedTrack?.id ?? null,
    analysed: series.find((s) => s.analysed) ?? null,
    xs,
    range,
    rangeSet,
  };
}

/** "y (m)" style label for a column. */
export function columnLabel(c: ColumnId, unit: string): string {
  const u = unitText(COLUMN_DIMS[c], unit);
  return u ? `${c} (${u})` : c;
}

/** Unit of the coefficient of x^k in the model. */
export function coefficientUnit(model: Pick<GraphModel, 'xCol' | 'yCol' | 'unit'>, k: number): string {
  return unitText(coefficientDim(COLUMN_DIMS[model.yCol], COLUMN_DIMS[model.xCol], k), model.unit);
}
