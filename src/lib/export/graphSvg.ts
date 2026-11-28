/**
 * The Analyse graph as a stand-alone SVG document (FR-EXP-03): axes with labels and units, every
 * series with its marker shape, the fit (solid in its range, dashed outside), and the fit's
 * equation, parameters with uncertainties, R squared and range written underneath. Light colours
 * only, whatever the app's theme, so it prints and pastes well.
 */
import { axisBounds, minMax, niceTicks } from '../analysis/columns';
import { evaluatePoly, formatPM } from '../analysis/fit';
import { coefficientUnit, columnLabel, type GraphModel } from '../analysis/graphModel';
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

/** Lines of text describing the fit, as on the Analyse fit card. */
export function fitLines(model: GraphModel, sf = 2): string[] {
  const f = model.fit;
  if (!f || !model.range) return [];
  const d = model.degree;
  const terms: string[] = [];
  for (let p = d; p >= 0; p--) terms.push(`${LETTERS[d - p]}${p >= 1 ? ` ${model.xCol}` : ''}${SUP[p]}`);
  const lines = [`${model.yCol} = ${terms.join(' + ')}`];
  for (let p = d; p >= 0; p--) {
    const u = coefficientUnit(model, p);
    lines.push(`${LETTERS[d - p]} = ${formatPM(f.coefficients[p]!, f.uncertainties[p]!, sf)}${u ? ` ${u}` : ''}`);
  }
  if (d === 2 && model.xCol === 't' && (model.yCol === 'x' || model.yCol === 'y')) {
    lines.push(`2A = ${formatPM(2 * f.coefficients[2]!, 2 * f.uncertainties[2]!, sf)} ${coefficientUnit({ ...model, yCol: 'ay', xCol: 't' }, 0)} (${t('analyse.accel')})`);
  }
  const xu = coefficientUnit({ ...model, yCol: model.xCol }, 0);
  lines.push(
    t('graphExport.summary', {
      r2: f.rSquared > 0.999 ? f.rSquared.toFixed(5) : f.rSquared.toFixed(3),
      n: model.inRange.length,
      a: fmt(model.range[0]),
      b: fmt(model.range[1]),
      unit: xu,
    }).trimEnd(),
  );
  lines.push(t('graphExport.se'));
  return lines;
}

export function graphSvg(model: GraphModel, title: string, opts: { width?: number; height?: number; sf?: number } = {}): string {
  const W = opts.width ?? 800;
  const plotH = opts.height ?? 440;
  const lines = fitLines(model, opts.sf);
  const H = plotH + (lines.length ? 16 + lines.length * 20 : 0) + 10;
  const M = { l: 70, r: 20, t: 66, b: 44 }; // title on top, then the y label, then the plot
  const all = model.series.flatMap((s) => s.points);
  const out: string[] = [];
  out.push(`<svg xmlns="http://www.w3.org/2000/svg" width="${W}" height="${H}" viewBox="0 0 ${W} ${H}" font-family="system-ui, -apple-system, 'Segoe UI', Roboto, sans-serif">`);
  out.push(`<rect width="${W}" height="${H}" fill="#ffffff"/>`);
  out.push(`<text x="${M.l}" y="24" font-size="18" font-weight="700" fill="#12202b">${escapeXml(title)}</text>`);
  if (all.length) {
    const xt = niceTicks(...minMax(all.map((p) => p.x)), 8);
    const yt = niceTicks(...minMax(all.map((p) => p.y)), 6);
    const [x0, x1] = axisBounds(all.map((p) => p.x), xt.step);
    const [y0, y1] = axisBounds(all.map((p) => p.y), yt.step);
    const sx = (x: number) => M.l + ((x - x0) / (x1 - x0)) * (W - M.l - M.r);
    const sy = (y: number) => plotH - M.b - ((y - y0) / (y1 - y0)) * (plotH - M.t - M.b);
    const n = (v: number) => v.toFixed(2);
    if (model.range) {
      const a = Math.max(M.l, sx(model.range[0]));
      const b = Math.min(W - M.r, sx(model.range[1]));
      if (b > a) out.push(`<rect x="${n(a)}" y="${M.t}" width="${n(b - a)}" height="${plotH - M.t - M.b}" fill="#0b3d5c" fill-opacity="0.07"/>`);
    }
    const xs = [x0, ...xt.ticks, x1].filter((v, i, arr) => v >= x0 - 1e-12 && v <= x1 + 1e-12 && arr.indexOf(v) === i);
    const ys = [y0, ...yt.ticks, y1].filter((v, i, arr) => v >= y0 - 1e-12 && v <= y1 + 1e-12 && arr.indexOf(v) === i);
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
    if (model.fit) {
      const curve = (from: number, to: number) => {
        const pts: string[] = [];
        for (let i = 0; i <= 120; i++) {
          const x = from + ((to - from) * i) / 120;
          const y = evaluatePoly(model.fit!.coefficients, x);
          if (y >= y0 - (y1 - y0) && y <= y1 + (y1 - y0)) pts.push(`${n(sx(x))},${n(sy(y))}`);
        }
        return pts.join(' ');
      };
      out.push(`<clipPath id="plot"><rect x="${M.l}" y="${M.t}" width="${W - M.l - M.r}" height="${plotH - M.t - M.b}"/></clipPath>`);
      out.push('<g clip-path="url(#plot)" fill="none" stroke="#0072b2">');
      out.push(`<polyline points="${curve(x0, x1)}" stroke-width="1.5" stroke-dasharray="5 4"/>`);
      if (model.range && Math.max(x0, model.range[0]) < Math.min(x1, model.range[1])) {
        out.push(`<polyline points="${curve(Math.max(x0, model.range[0]), Math.min(x1, model.range[1]))}" stroke-width="3"/>`);
      }
      out.push('</g>');
    }
    const inR = (x: number) => !!model.range && x >= model.range[0] - 1e-12 && x <= model.range[1] + 1e-12;
    for (const s of [...model.series].sort((a, b) => Number(a.main) - Number(b.main))) {
      for (const p of s.points) {
        out.push(`<path d="${markerPath(s.shape, 4.5)}" transform="translate(${n(sx(p.x))} ${n(sy(p.y))})" fill="${s.main && inR(p.x) ? s.ink : '#ffffff'}" stroke="${s.ink}" stroke-width="2"/>`);
      }
    }
    if (model.series.length > 1) {
      model.series.forEach((s, i) => {
        const lx = W - M.r - 160;
        const ly = M.t + 14 + i * 18;
        out.push(`<path d="${markerPath(s.shape, 4.5)}" transform="translate(${lx} ${ly - 4})" fill="none" stroke="${s.ink}" stroke-width="2"/>`);
        out.push(`<text x="${lx + 10}" y="${ly}" font-size="13" fill="#12202b">${escapeXml(s.name)}</text>`);
      });
    }
  }
  lines.forEach((l, i) => {
    out.push(`<text x="${M.l}" y="${plotH + 16 + i * 20}" font-size="${i === 0 ? 15 : 14}" ${i === 0 ? 'font-weight="700" ' : ''}fill="#12202b">${escapeXml(l)}</text>`);
  });
  out.push('</svg>');
  return out.join('\n');
}
