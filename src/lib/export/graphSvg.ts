/**
 * The Analyse graph as a stand-alone SVG document (FR-EXP-03): axes with labels and units, every
 * shown track with its marker shape and colour, a legend, each track's fit in its colour (solid
 * in the range, dashed outside), and each fit's equation, parameters with uncertainties, R squared
 * and range written underneath. The window is the one on screen (a saved pan and zoom), or the
 * data's own. Light colours only, whatever the app's theme, so it prints and pastes well.
 */
import { axisBounds, minMax, niceTicks } from '../analysis/columns';
import { evaluatePoly, formatPM } from '../analysis/fit';
import { coefficientUnit, columnLabel, type GraphModel, type ModelSeries } from '../analysis/graphModel';
import { isWindow, type GraphWindow } from '../analysis/graphView';
import { t } from '../i18n';
import { markerPath } from '../ui/markers';

const LETTERS = ['A', 'B', 'C', 'D', 'E'];
const SUP = ['', '', '²', '³', '⁴'];

export function escapeXml(s: string): string {
  return s.replace(/[<>&"']/g, (c) => ({ '<': '&lt;', '>': '&gt;', '&': '&amp;', '"': '&quot;', "'": '&apos;' })[c]!);
}

const fmtTick = (v: number, d: number) => (v === 0 ? '0' : v.toFixed(d)).replace(/^-/, '−');
const fmt = (v: number) => {
  if (!Number.isFinite(v)) return '—';
  const d = v === 0 ? 3 : Math.max(0, Math.min(6, 2 - Math.floor(Math.log10(Math.abs(v)))));
  return v.toFixed(d).replace(/^-/, '−');
};

/** The fit's equation, as on the Analyse fit card: "y = A t² + B t + C". */
export function equation(model: Pick<GraphModel, 'xCol' | 'yCol'>, degree: number): string {
  const terms: string[] = [];
  for (let p = degree; p >= 0; p--) terms.push(`${LETTERS[degree - p]}${p >= 1 ? ` ${model.xCol}` : ''}${SUP[p]}`);
  return `${model.yCol} = ${terms.join(' + ')}`;
}

/** Lines of text describing one track's fit: the equation, each parameter, then R² and the range. */
export function fitLines(model: GraphModel, s: ModelSeries | null | undefined = model.analysed, sf = 2): string[] {
  const f = s?.model.fit;
  if (!s || !f || !model.range) return [];
  const d = s.model.degree;
  const lines = [equation(model, d)];
  for (let p = d; p >= 0; p--) {
    const u = coefficientUnit(model, p);
    lines.push(`${LETTERS[d - p]} = ${formatPM(f.coefficients[p]!, f.uncertainties[p]!, sf)}${u ? ` ${u}` : ''}`);
  }
  const xu = coefficientUnit({ ...model, yCol: model.xCol }, 0);
  lines.push(
    t('graphExport.summary', {
      r2: f.rSquared > 0.999 ? f.rSquared.toFixed(5) : f.rSquared.toFixed(3),
      n: s.model.inRange.length,
      a: fmt(model.range[0]),
      b: fmt(model.range[1]),
      unit: xu,
    }).trimEnd(),
  );
  return lines;
}

export function graphSvg(model: GraphModel, title: string, opts: { width?: number; height?: number; sf?: number; view?: GraphWindow } = {}): string {
  const W = opts.width ?? 800;
  const plotH = opts.height ?? 440;
  const M = { l: 70, r: 20, t: 66, b: 44 }; // title on top, then the y label, then the plot
  const all = model.series.flatMap((s) => s.points);
  const fitted = model.series.filter((s) => s.model.fit);
  const many = model.series.length > 1;
  // Below the plot: a legend row when several tracks are shown, then each fit's lines.
  // Legend items wrap onto more rows when they do not fit across (names are at most ~8 px a letter).
  const legend: { s: ModelSeries; x: number; row: number }[] = [];
  if (many) {
    let lx = M.l;
    let row = 0;
    for (const s of model.series) {
      const w = 36 + s.name.length * 8;
      if (lx > M.l && lx + w > W - M.r) {
        lx = M.l;
        row++;
      }
      legend.push({ s, x: lx, row });
      lx += w;
    }
  }
  const legendH = legend.length ? 28 * (legend.at(-1)!.row + 1) : 0;
  const blocks = fitted.map((s) => ({ s, lines: fitLines(model, s, opts.sf) }));
  const textH = blocks.reduce((h, b) => h + b.lines.length * 20 + 8, 0) + (blocks.length ? 24 : 0);
  const H = plotH + legendH + textH + 10;
  const out: string[] = [];
  out.push(`<svg xmlns="http://www.w3.org/2000/svg" width="${W}" height="${H}" viewBox="0 0 ${W} ${H}" font-family="system-ui, -apple-system, 'Segoe UI', Roboto, sans-serif">`);
  out.push(`<rect width="${W}" height="${H}" fill="#ffffff"/>`);
  out.push(`<text x="${M.l}" y="24" font-size="18" font-weight="700" fill="#12202b">${escapeXml(title)}</text>`);
  const n = (v: number) => v.toFixed(2);
  if (all.length) {
    let x0: number, x1: number, y0: number, y1: number;
    let xt: ReturnType<typeof niceTicks>, yt: ReturnType<typeof niceTicks>;
    // The data's window has its edges on ticks, labelled too; a saved window labels its ticks only.
    const zoomed = !!opts.view && isWindow(opts.view);
    if (opts.view && zoomed) {
      [x0, x1] = opts.view.x;
      [y0, y1] = opts.view.y;
      xt = niceTicks(x0, x1, 8);
      yt = niceTicks(y0, y1, 6);
    } else {
      xt = niceTicks(...minMax(all.map((p) => p.x)), 8);
      yt = niceTicks(...minMax(all.map((p) => p.y)), 6);
      [x0, x1] = axisBounds(all.map((p) => p.x), xt.step);
      [y0, y1] = axisBounds(all.map((p) => p.y), yt.step);
    }
    const sx = (x: number) => M.l + ((x - x0) / (x1 - x0)) * (W - M.l - M.r);
    const sy = (y: number) => plotH - M.b - ((y - y0) / (y1 - y0)) * (plotH - M.t - M.b);
    const range = model.range;
    if (range && model.rangeSet) {
      const a = Math.max(M.l, sx(range[0]));
      const b = Math.min(W - M.r, sx(range[1]));
      if (b > a) out.push(`<rect x="${n(a)}" y="${M.t}" width="${n(b - a)}" height="${plotH - M.t - M.b}" fill="#0b3d5c" fill-opacity="0.07"/>`);
    }
    const inside = (v: number, lo: number, hi: number) => v >= lo - 1e-12 && v <= hi + 1e-12;
    const list = (vals: number[], lo: number, hi: number, step: number) => vals.filter((v, i) => inside(v, lo, hi) && vals.findIndex((w) => Math.abs(w - v) < step * 1e-6) === i);
    const xs = list(zoomed ? xt.ticks : [x0, ...xt.ticks, x1], x0, x1, xt.step);
    const ys = list(zoomed ? yt.ticks : [y0, ...yt.ticks, y1], y0, y1, yt.step);
    out.push('<g stroke="#d5dde3" stroke-width="1">');
    for (const v of ys) out.push(`<line x1="${M.l}" x2="${W - M.r}" y1="${n(sy(v))}" y2="${n(sy(v))}"/>`);
    for (const v of xs) out.push(`<line y1="${M.t}" y2="${plotH - M.b}" x1="${n(sx(v))}" x2="${n(sx(v))}"/>`);
    out.push('</g>');
    out.push(`<path d="M${M.l} ${M.t}V${plotH - M.b}H${W - M.r}" fill="none" stroke="#5a6b78"/>`);
    out.push('<g font-size="13" fill="#3b4b57">');
    for (const v of ys) out.push(`<text x="${M.l - 8}" y="${n(sy(v) + 4)}" text-anchor="end">${fmtTick(v, yt.decimals)}</text>`);
    for (const v of xs) out.push(`<text x="${n(sx(v))}" y="${plotH - M.b + 18}" text-anchor="middle">${fmtTick(v, xt.decimals)}</text>`);
    out.push('</g>');
    out.push(`<text x="${M.l}" y="${M.t - 10}" font-size="14" font-weight="600" fill="#12202b">${escapeXml(columnLabel(model.yCol, model.unit))}</text>`);
    out.push(`<text x="${W - M.r}" y="${plotH - 8}" text-anchor="end" font-size="14" font-weight="600" fill="#12202b">${escapeXml(columnLabel(model.xCol, model.unit))}</text>`);
    // Points and curves stay inside the plot (a zoomed window cuts them off at its edges).
    out.push(`<clipPath id="plot"><rect x="${M.l}" y="${M.t}" width="${W - M.l - M.r}" height="${plotH - M.t - M.b}"/></clipPath>`);
    out.push('<g clip-path="url(#plot)">');
    const curve = (c: number[], from: number, to: number) => {
      const pts: string[] = [];
      for (let i = 0; i <= 120; i++) {
        const x = from + ((to - from) * i) / 120;
        const y = evaluatePoly(c, x);
        if (y >= y0 - (y1 - y0) && y <= y1 + (y1 - y0)) pts.push(`${n(sx(x))},${n(sy(y))}`);
      }
      return pts.join(' ');
    };
    for (const s of fitted) {
      const c = s.model.fit!.coefficients;
      out.push(`<g fill="none" stroke="${s.ink}">`);
      out.push(`<polyline points="${curve(c, x0, x1)}" stroke-width="1.5" stroke-dasharray="5 4"/>`);
      if (range && Math.max(x0, range[0]) < Math.min(x1, range[1])) {
        out.push(`<polyline points="${curve(c, Math.max(x0, range[0]), Math.min(x1, range[1]))}" stroke-width="3"/>`);
      }
      out.push('</g>');
    }
    const inR = (x: number) => !!range && inside(x, range[0], range[1]);
    for (const s of [...model.series].sort((a, b) => Number(a.analysed) - Number(b.analysed))) {
      const solid = s.model.family !== 'none';
      for (const p of s.points) {
        out.push(`<path d="${markerPath(s.shape, 4.5)}" transform="translate(${n(sx(p.x))} ${n(sy(p.y))})" fill="${solid && inR(p.x) ? s.ink : '#ffffff'}" stroke="${s.ink}" stroke-width="2"/>`);
      }
    }
    out.push('</g>');
  }
  // Legend: marker, name and model of each shown track, in a row under the plot.
  let y = plotH + 6;
  for (const { s, x, row } of legend) {
    const ly = y + 28 * row;
    out.push(`<path d="${markerPath(s.shape, 5)}" transform="translate(${x + 6} ${ly + 9})" fill="${s.model.family !== 'none' ? s.ink : '#ffffff'}" stroke="${s.ink}" stroke-width="2"/>`);
    out.push(`<text x="${x + 16}" y="${ly + 14}" font-size="14" fill="#12202b">${escapeXml(s.name)}</text>`);
  }
  y += legendH;
  // Each fit: its track (marker and name) on the equation line, then the parameters.
  for (const { s, lines } of blocks) {
    lines.forEach((l, i) => {
      y += 20;
      if (i === 0 && many) {
        out.push(`<path d="${markerPath(s.shape, 5)}" transform="translate(${M.l + 6} ${y - 5})" fill="${s.ink}" stroke="${s.ink}" stroke-width="2"/>`);
        out.push(`<text x="${M.l + 18}" y="${y}" font-size="15" font-weight="700" fill="#12202b">${escapeXml(`${s.name}: ${l}`)}</text>`);
      } else {
        out.push(`<text x="${M.l + (many ? 18 : 0)}" y="${y}" font-size="${i === 0 ? 15 : 14}" ${i === 0 ? 'font-weight="700" ' : ''}fill="#12202b">${escapeXml(l)}</text>`);
      }
    });
    y += 8;
  }
  if (blocks.length) out.push(`<text x="${M.l}" y="${y + 20}" font-size="14" fill="#12202b">${escapeXml(t('graphExport.se'))}</text>`);
  out.push('</svg>');
  return out.join('\n');
}
