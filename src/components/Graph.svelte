<script lang="ts" module>
  import type { MarkerShape } from '../lib/project/tracks';

  export interface GraphPoint {
    x: number;
    y: number;
    frame: number;
  }
  export interface GraphSeries {
    id: string;
    name: string;
    ink: string;
    shape: MarkerShape;
    points: GraphPoint[];
    /** The series fits apply to (drawn on top, filled inside the range). */
    main: boolean;
  }
</script>

<script lang="ts">
  /** A plot of one column against another (FR-ANL-04, UX-04, UX-05). Tap a point to seek the video
   *  to it; drag across the plot to choose the fit range; arrow keys move between points. The
   *  table is the text alternative (NFR-A11Y-05). */
  import { axisBounds, minMax, niceTicks } from '../lib/analysis/columns';
  import { evaluatePoly } from '../lib/analysis/fit';
  import { markerPath } from '../lib/ui/markers';

  let {
    series,
    xLabel,
    yLabel,
    range,
    fit,
    frame,
    label,
    valueText,
    onseek,
    onrange,
    onstep,
    onpick,
    residuals = null,
    residualLabel = '',
  }: {
    series: GraphSeries[];
    xLabel: string;
    yLabel: string;
    range: [number, number] | null;
    fit: number[] | null;
    frame: number;
    label: string;
    valueText: string;
    /** A point was tapped: its frame and series. */
    onseek: (frame: number, seriesId: string) => void;
    /** Called once, when a drag across the plot ends. */
    onrange: (r: [number, number]) => void;
    onstep: (dir: 1 | -1 | 'first' | 'last') => void;
    /** Enter or Space on the graph: open the current point (keyboard path to its actions). */
    onpick?: () => void;
    /** Residuals (point minus fit) to draw in a strip under the plot, on the same x scale. */
    residuals?: { x: number; r: number }[] | null;
    residualLabel?: string;
  } = $props();

  /** Height of the residual strip when shown. */
  const RH = 72;

  const uid = $props.id();
  const clipId = `plot-clip-${uid}`; // unique per graph
  let box: HTMLDivElement | undefined = $state();
  let W = $state(328);
  let viewH = $state(globalThis.innerHeight || 670);
  // Never more than about a third of the window, so the results stay reachable in landscape.
  const H = $derived(Math.round(Math.max(110, Math.min(300, W * 0.44, viewH * 0.3))));
  // Margins for the tick labels, which follow the text size (rem): 1 at Standard, 1.25 at Larger.
  const em = Math.max(1, (parseFloat(getComputedStyle(document.documentElement).fontSize) || 16) / 16);
  const M = { l: Math.round(46 * em), r: 10, t: Math.round(14 * em), b: Math.round(24 * em) };

  $effect(() => {
    const el = box;
    if (!el) return;
    const ro = new ResizeObserver(() => {
      W = Math.max(200, el.clientWidth);
      viewH = globalThis.innerHeight || viewH;
    });
    ro.observe(el);
    const onResize = () => (viewH = globalThis.innerHeight || viewH);
    addEventListener('resize', onResize);
    return () => {
      ro.disconnect();
      removeEventListener('resize', onResize);
    };
  });

  const all = $derived(series.flatMap((s) => s.points));
  const xt = $derived(niceTicks(...minMax(all.map((p) => p.x)), Math.max(3, Math.round(W / 70))));
  const yt = $derived(niceTicks(...minMax(all.map((p) => p.y)), 4));
  const xb = $derived(axisBounds(all.map((p) => p.x), xt.step));
  const yb = $derived(axisBounds(all.map((p) => p.y), yt.step));
  const x0 = $derived(xb[0]);
  const x1 = $derived(xb[1]);
  const y0 = $derived(yb[0]);
  const y1 = $derived(yb[1]);
  const sx = (x: number) => M.l + ((x - x0) / (x1 - x0 || 1)) * (W - M.l - M.r);
  const sy = (y: number) => H - M.b - ((y - y0) / (y1 - y0 || 1)) * (H - M.t - M.b);
  const ticksX = $derived([...new Set([x0, ...xt.ticks, x1])].filter((v) => v >= x0 - 1e-12 && v <= x1 + 1e-12));
  const ticksY = $derived([...new Set([y0, ...yt.ticks, y1])].filter((v) => v >= y0 - 1e-12 && v <= y1 + 1e-12));
  const fmt = (v: number, d: number) => (v === 0 ? '0' : v.toFixed(d)).replace(/^-/, '−');

  // While dragging, the range is drawn here and saved once on release (not on every move).
  let dragRange = $state<[number, number] | null>(null);
  const shownRange = $derived(dragRange ?? range);
  const inRange = (x: number) => !!shownRange && x >= shownRange[0] - 1e-12 && x <= shownRange[1] + 1e-12;
  const main = $derived(series.find((s) => s.main));
  const frames = $derived((main?.points ?? []).map((p) => p.frame).sort((a, b) => a - b));
  const current = $derived(main?.points.find((p) => p.frame === frame) ?? null);

  /** A round top value for the residual strip that the largest residual fits under. */
  function resScale(rs: { r: number }[]): number {
    let m = 0;
    for (const p of rs) m = Math.max(m, Math.abs(p.r));
    if (!(m > 0)) return 1;
    const p10 = 10 ** Math.floor(Math.log10(m));
    return [1, 2, 5, 10].map((k) => k * p10).find((v) => v >= m) ?? 10 * p10;
  }
  const fmtRes = (v: number) => (v >= 100 ? v.toFixed(0) : Number(v.toPrecision(2)).toString());

  function curve(from: number, to: number): string {
    if (!fit) return '';
    const pts: string[] = [];
    for (let i = 0; i <= 80; i++) {
      const x = from + ((to - from) * i) / 80;
      pts.push(`${sx(x).toFixed(1)},${sy(evaluatePoly(fit, x)).toFixed(1)}`);
    }
    return pts.join(' ');
  }

  // Pointer: a short tap seeks to the nearest point; a horizontal drag selects a range.
  let press: { x: number; y: number; id: number; dragging: boolean } | null = null;
  const local = (e: PointerEvent) => {
    const r = (e.currentTarget as Element).closest('svg')!.getBoundingClientRect();
    return { x: e.clientX - r.left, y: e.clientY - r.top };
  };
  const toX = (px: number) => x0 + ((px - M.l) / (W - M.l - M.r)) * (x1 - x0);
  function down(e: PointerEvent) {
    if (e.button !== 0 || press) return;
    const p = local(e);
    press = { ...p, id: e.pointerId, dragging: false };
    try {
      (e.currentTarget as Element).setPointerCapture(e.pointerId);
    } catch {
      // synthetic or lifted pointer
    }
  }
  function move(e: PointerEvent) {
    if (!press || e.pointerId !== press.id) return;
    const p = local(e);
    if (!press.dragging && Math.abs(p.x - press.x) > 8) press.dragging = true;
    if (press.dragging) {
      const a = toX(press.x);
      const b = toX(p.x);
      dragRange = [Math.min(a, b), Math.max(a, b)];
    }
  }
  function up(e: PointerEvent) {
    if (!press || e.pointerId !== press.id) return;
    const p = local(e);
    const wasDrag = press.dragging;
    press = null;
    if (wasDrag) {
      if (dragRange) onrange(dragRange);
      dragRange = null;
      return;
    }
    let best: { q: GraphPoint; id: string } | null = null;
    let bd = 28; // generous: a finger is wide
    for (const s of series) {
      for (const q of s.points) {
        const d = Math.hypot(sx(q.x) - p.x, sy(q.y) - p.y);
        if (d < bd || (s.main && d <= bd)) {
          bd = d;
          best = { q, id: s.id };
        }
      }
    }
    if (best) onseek(best.q.frame, best.id);
  }
  function key(e: KeyboardEvent) {
    const map: Record<string, 1 | -1 | 'first' | 'last'> = { ArrowRight: 1, ArrowUp: 1, ArrowLeft: -1, ArrowDown: -1, Home: 'first', End: 'last' };
    if ((e.key === 'Enter' || e.key === ' ') && onpick) {
      e.preventDefault();
      onpick();
      return;
    }
    const d = map[e.key];
    if (d === undefined) return;
    e.preventDefault();
    onstep(d);
  }
</script>

<div class="graph" bind:this={box}>
  <svg
    width={W}
    height={H + (residuals ? RH : 0)}
    viewBox="0 0 {W} {H + (residuals ? RH : 0)}"
    role="slider"
    tabindex="0"
    aria-label={label}
    aria-valuetext={valueText}
    aria-valuenow={frame}
    aria-valuemin={frames[0] ?? 0}
    aria-valuemax={frames.at(-1) ?? 0}
    onkeydown={key}
  >
    {#if all.length === 0}
      <text x={W / 2} y={H / 2} text-anchor="middle" class="empty">{yLabel}</text>
    {:else}
      {#if shownRange}
        {@const a = Math.max(M.l, sx(shownRange[0]))}
        {@const b = Math.min(W - M.r, sx(shownRange[1]))}
        {#if b > a}<rect x={a} y={M.t} width={b - a} height={H - M.t - M.b} class="shade" />{/if}
      {/if}
      <g class="grid">
        {#each ticksY as v}<line x1={M.l} x2={W - M.r} y1={sy(v)} y2={sy(v)} />{/each}
        {#each ticksX as v}<line y1={M.t} y2={H - M.b} x1={sx(v)} x2={sx(v)} />{/each}
      </g>
      <path class="axis" d="M{M.l} {M.t}V{H - M.b}H{W - M.r}" />
      <g class="labels" aria-hidden="true">
        {#each ticksY as v}<text x={M.l - 5} y={sy(v) + 3.5} text-anchor="end">{fmt(v, yt.decimals)}</text>{/each}
        {#each ticksX as v, i}<text x={sx(v)} y={H - M.b + 14} text-anchor={i === ticksX.length - 1 ? 'end' : 'middle'}>{fmt(v, xt.decimals)}</text>{/each}
        <text x="4" y="10" class="title">{yLabel}</text>
        <text x={W - M.r} y={M.t - 4} text-anchor="end" class="title">{xLabel}</text>
      </g>
      {#if fit}
        <clipPath id={clipId}><rect x={M.l} y={M.t} width={W - M.l - M.r} height={H - M.t - M.b} /></clipPath>
        <g clip-path="url(#{clipId})">
          <polyline points={curve(x0, x1)} class="fit-all" />
          {#if range && Math.max(x0, range[0]) < Math.min(x1, range[1])}<polyline points={curve(Math.max(x0, range[0]), Math.min(x1, range[1]))} class="fit-in" />{/if}
        </g>
      {/if}
      {#if current}
        <line class="cursor" x1={sx(current.x)} x2={sx(current.x)} y1={M.t} y2={H - M.b} />
      {/if}
      {#each [...series].sort((a, b) => Number(a.main) - Number(b.main)) as s (s.id)}
        {#each s.points as p (p.frame)}
          <path
            d={markerPath(s.shape, 3.6)}
            transform="translate({sx(p.x).toFixed(1)} {sy(p.y).toFixed(1)})"
            fill={s.main && inRange(p.x) ? s.ink : 'var(--surface)'}
            stroke={s.ink}
            stroke-width="1.8"
            opacity={s.main ? 1 : 0.8}
          />
        {/each}
      {/each}
      {#if current}
        <circle class="ring" cx={sx(current.x)} cy={sy(current.y)} r="8" />
      {/if}
      {#if residuals && residuals.length}
        {@const top = resScale(residuals)}
        {@const mid = H + RH / 2 + 4}
        {@const ry = (r: number) => mid - (r / top) * (RH / 2 - 12)}
        <g class="resid" aria-hidden="true">
          <text x="4" y={H + 12} class="title">{residualLabel}</text>
          <line x1={M.l} x2={W - M.r} y1={mid} y2={mid} class="zero" />
          <text x={M.l - 5} y={ry(top) + 3.5} text-anchor="end">+{fmtRes(top)}</text>
          <text x={M.l - 5} y={mid + 3.5} text-anchor="end">0</text>
          <text x={M.l - 5} y={ry(-top) + 3.5} text-anchor="end">{'\u2212'}{fmtRes(top)}</text>
          {#each residuals as p}
            <line x1={sx(p.x)} x2={sx(p.x)} y1={mid} y2={ry(p.r)} class="stem" />
            <circle cx={sx(p.x)} cy={ry(p.r)} r="2.6" class="dot" />
          {/each}
        </g>
      {/if}
      <rect class="hit" x={M.l} y={0} width={W - M.l} height={H} onpointerdown={down} onpointermove={move} onpointerup={up} onpointercancel={() => ((press = null), (dragRange = null))} role="presentation" />
    {/if}
  </svg>
</div>

<style>
  .graph { width: 100%; background: var(--surface); border: 1px solid var(--line); border-radius: 12px; overflow: hidden; }
  svg { display: block; touch-action: none; user-select: none; -webkit-user-select: none; }
  svg:focus-visible { outline: 3px solid var(--accent); outline-offset: -3px; }
  .grid line { stroke: var(--line); stroke-width: 1; }
  .axis { fill: none; stroke: var(--line-strong); }
  .labels text { font-size: 0.625rem; fill: var(--muted); }
  .labels .title { font-size: 0.6875rem; font-weight: 600; fill: var(--ink-2); }
  .shade { fill: var(--brand); fill-opacity: 0.08; }
  .fit-all { fill: none; stroke: var(--fit); stroke-width: 1.5; stroke-dasharray: 4 3; }
  .fit-in { fill: none; stroke: var(--fit); stroke-width: 2.5; }
  .cursor { stroke: var(--brand); stroke-width: 1.5; stroke-dasharray: 2 2; }
  .ring { fill: none; stroke: var(--brand); stroke-width: 2.5; }
  .hit { fill: transparent; cursor: crosshair; }
  .empty { font-size: 0.8125rem; fill: var(--muted); }
  .resid text { font-size: 0.625rem; fill: var(--muted); }
  .resid .title { font-size: 0.6875rem; font-weight: 600; fill: var(--ink-2); }
  .resid .zero { stroke: var(--line-strong); }
  .resid .stem { stroke: var(--fit); stroke-opacity: 0.4; }
  .resid .dot { fill: var(--fit); }
</style>
