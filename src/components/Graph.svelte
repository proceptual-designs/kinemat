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
    /** The analysed track: drawn on top; the arrow keys step through its points. */
    analysed: boolean;
    /** Fitted polynomial coefficients (lowest power first), or null with no fit. */
    fit: number[] | null;
    /** A model is picked: points inside the range are drawn filled. */
    modelled: boolean;
  }
</script>

<script lang="ts">
  /** A plot of one column against another for every shown track (FR-ANL-04, UX-04, UX-05). Tap a
   *  point to seek the video to it; drag across the plot to choose the fit range; arrow keys move
   *  between the analysed track's points. Pan and zoom: pinch and two-finger drag on touch, the
   *  Ctrl (or Cmd) + wheel and a trackpad pinch at the pointer (a plain wheel scrolls the page),
   *  Shift-drag or middle-drag with a mouse, the Zoom buttons, and + - 0 and Shift + arrows (pan)
   *  on the focused graph. The window is saved with the project. The table is the text alternative
   *  (NFR-A11Y-05). */
  import { axisBounds, minMax, niceTicks } from '../lib/analysis/columns';
  import { evaluatePoly } from '../lib/analysis/fit';
  import { clampWindow, inWindow, isWindow, keepPointInView, panWindow, pinchWindow, toWorld, zoomCentre, zoomWindow, type GraphWindow, type PlotRect } from '../lib/analysis/graphView';
  import { t } from '../lib/i18n';
  import { markerPath } from '../lib/ui/markers';

  let {
    series,
    xLabel,
    yLabel,
    range,
    shade,
    view,
    frame,
    ring,
    label,
    valueText,
    onseek,
    onrange,
    onstep,
    onview,
    onpick,
    residuals = null,
    residualLabel = '',
    residualInk = 'var(--fit)',
  }: {
    series: GraphSeries[];
    xLabel: string;
    yLabel: string;
    /** The fit range in use: curves are solid inside it. */
    range: [number, number] | null;
    /** Shade the range (it was chosen, rather than all the points). */
    shade: boolean;
    /** Saved window in world units; undefined fits the data. */
    view: GraphWindow | undefined;
    frame: number;
    /** The series whose point on `frame` is ringed. */
    ring: string | null;
    label: string;
    valueText: string;
    /** A point was tapped: its frame and series. */
    onseek: (frame: number, seriesId: string) => void;
    /** Called once, when a drag across the plot ends. */
    onrange: (r: [number, number]) => void;
    onstep: (dir: 1 | -1 | 'first' | 'last') => void;
    /** A new window (pan or zoom), or undefined to fit the data again. */
    onview: (v: GraphWindow | undefined) => void;
    /** Enter or Space on the graph: open the current point (keyboard path to its actions). */
    onpick?: () => void;
    /** Residuals (point minus fit) to draw in a strip under the plot, on the same x scale. */
    residuals?: { x: number; r: number }[] | null;
    residualLabel?: string;
    residualInk?: string;
  } = $props();

  /** One press of Zoom in, Zoom out, + or -. */
  const STEP = 1.5;

  const uid = $props.id();
  const clipId = `plot-clip-${uid}`; // unique per graph
  const resClipId = `res-clip-${uid}`;
  let box: HTMLDivElement | undefined = $state();
  let svgEl: SVGSVGElement | undefined = $state();
  let W = $state(328);
  let viewH = $state(globalThis.innerHeight || 670);
  // Never more than about a third of the window, so the results stay reachable in landscape.
  const H = $derived(Math.round(Math.max(110, Math.min(300, W * 0.44, viewH * 0.3))));
  // Margins for the tick labels, which follow the text size (rem): 1 at Standard, 1.25 at Larger.
  const em = Math.max(1, (parseFloat(getComputedStyle(document.documentElement).fontSize) || 16) / 16);
  const M = { l: Math.round(46 * em), r: 10, t: 8, b: Math.round(36 * em) };
  /** Height of the residual strip when shown, and where its plot starts (under its title). */
  const RH = Math.round(76 * em);
  const RT = Math.round(16 * em);
  const plot = $derived<PlotRect>({ l: M.l, t: M.t, w: Math.max(1, W - M.l - M.r), h: Math.max(1, H - M.t - M.b) });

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
  /** The data's own window: whole tick steps around every shown point. */
  const auto = $derived.by<GraphWindow>(() => {
    const xt = niceTicks(...minMax(all.map((p) => p.x)), Math.max(3, Math.round(W / 70)));
    const yt = niceTicks(...minMax(all.map((p) => p.y)), 4);
    return { x: axisBounds(all.map((p) => p.x), xt.step), y: axisBounds(all.map((p) => p.y), yt.step) };
  });
  // While pinching or panning, the window is drawn from here and saved when the gesture ends.
  let live = $state<GraphWindow | null>(null);
  const zoomed = $derived(!!view && isWindow(view));
  const win = $derived<GraphWindow>(live ?? (zoomed ? view! : auto));
  const x0 = $derived(win.x[0]);
  const x1 = $derived(win.x[1]);
  const y0 = $derived(win.y[0]);
  const y1 = $derived(win.y[1]);
  const xt = $derived(niceTicks(x0, x1, Math.max(3, Math.round(W / 70))));
  const yt = $derived(niceTicks(y0, y1, 4));
  const sx = (x: number) => M.l + ((x - x0) / (x1 - x0 || 1)) * plot.w;
  const sy = (y: number) => H - M.b - ((y - y0) / (y1 - y0 || 1)) * plot.h;
  const inside = (v: number, lo: number, hi: number) => v >= lo - 1e-12 && v <= hi + 1e-12;
  // The data's window has its edges on ticks, labelled too; a zoomed window labels its ticks only.
  /** Values inside [lo, hi], each once (an edge and a tick can differ by a rounding error). */
  const tickList = (vals: number[], lo: number, hi: number, step: number) =>
    vals.filter((v, i) => inside(v, lo, hi) && vals.findIndex((w) => Math.abs(w - v) < step * 1e-6) === i);
  const ticksX = $derived(tickList(zoomed || live ? xt.ticks : [x0, ...xt.ticks, x1], x0, x1, xt.step));
  const ticksY = $derived(tickList(zoomed || live ? yt.ticks : [y0, ...yt.ticks, y1], y0, y1, yt.step));
  const fmt = (v: number, d: number) => (v === 0 ? '0' : v.toFixed(d)).replace(/^-/, '−');

  // While dragging, the range is drawn here and saved once on release (not on every move).
  let dragRange = $state<[number, number] | null>(null);
  const shownRange = $derived(dragRange ?? range);
  const shadeRange = $derived(dragRange ?? (shade ? range : null));
  const inRange = (x: number) => !!shownRange && inside(x, shownRange[0], shownRange[1]);
  const analysed = $derived(series.find((s) => s.analysed));
  const frames = $derived((analysed?.points ?? []).map((p) => p.frame).sort((a, b) => a - b));
  const ringSeries = $derived(series.find((s) => s.id === ring) ?? analysed);
  const current = $derived(ringSeries?.points.find((p) => p.frame === frame) ?? null);

  /** A round top value for the residual strip that the largest residual fits under. */
  function resScale(rs: { r: number }[]): number {
    let m = 0;
    for (const p of rs) m = Math.max(m, Math.abs(p.r));
    if (!(m > 0)) return 1;
    const p10 = 10 ** Math.floor(Math.log10(m));
    return [1, 2, 5, 10].map((k) => k * p10).find((v) => v >= m) ?? 10 * p10;
  }
  const fmtRes = (v: number) => (v >= 100 ? v.toFixed(0) : Number(v.toPrecision(2)).toString());

  /** A fitted curve from x = `from` to `to`, its screen y kept to a sane size (it is clipped). */
  function curve(c: number[], from: number, to: number): string {
    const pts: string[] = [];
    const lim = 10 * (H + W);
    for (let i = 0; i <= 100; i++) {
      const x = from + ((to - from) * i) / 100;
      const y = Math.max(-lim, Math.min(lim, sy(evaluatePoly(c, x))));
      pts.push(`${sx(x).toFixed(1)},${y.toFixed(1)}`);
    }
    return pts.join(' ');
  }

  const setView = (v: GraphWindow) => onview(clampWindow(v, auto));
  const zoomBy = (f: number) => setView(zoomCentre(win, f));

  // Pointers: one finger or the mouse taps a point (seek) or drags across (fit range); two fingers
  // pinch and pan; Shift-drag or the middle button pans with a mouse.
  const pointers = new Map<number, [number, number]>();
  type Gesture =
    | { kind: 'press'; id: number; x: number; y: number; dragging: boolean }
    | { kind: 'pan'; id: number; x: number; y: number; start: GraphWindow }
    | { kind: 'pinch'; start: GraphWindow; m0: [number, number]; d0: number }
    | { kind: 'done' };
  let gesture: Gesture | null = null;
  const local = (e: PointerEvent): [number, number] => {
    const r = svgEl!.getBoundingClientRect();
    return [e.clientX - r.left, e.clientY - r.top];
  };
  const toX = (px: number) => x0 + ((px - M.l) / plot.w) * (x1 - x0);
  const pair = (): [[number, number], [number, number]] => {
    const [a, b] = [...pointers.values()];
    return [a!, b!];
  };
  function down(e: PointerEvent) {
    const p = local(e);
    pointers.set(e.pointerId, p);
    try {
      (e.currentTarget as Element).setPointerCapture(e.pointerId);
    } catch {
      // synthetic or lifted pointer
    }
    if (pointers.size === 2) {
      // A second finger: whatever the first was doing becomes a pinch.
      dragRange = null;
      const [a, b] = pair();
      gesture = { kind: 'pinch', start: win, m0: [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2], d0: Math.max(10, Math.hypot(a[0] - b[0], a[1] - b[1])) };
      return;
    }
    if (pointers.size > 2 || gesture) return;
    if (e.button === 1 || (e.button === 0 && e.shiftKey)) {
      e.preventDefault();
      gesture = { kind: 'pan', id: e.pointerId, x: p[0], y: p[1], start: win };
    } else if (e.button === 0) gesture = { kind: 'press', id: e.pointerId, x: p[0], y: p[1], dragging: false };
  }
  function move(e: PointerEvent) {
    if (!pointers.has(e.pointerId)) return;
    const p = local(e);
    pointers.set(e.pointerId, p);
    const g = gesture;
    if (!g) return;
    if (g.kind === 'pinch' && pointers.size >= 2) {
      const [a, b] = pair();
      const d = Math.max(10, Math.hypot(a[0] - b[0], a[1] - b[1]));
      live = clampWindow(pinchWindow(g.start, plot, g.m0, [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2], d / g.d0), auto);
    } else if (g.kind === 'pan' && e.pointerId === g.id) {
      live = clampWindow(panWindow(g.start, plot, p[0] - g.x, p[1] - g.y), auto);
    } else if (g.kind === 'press' && e.pointerId === g.id) {
      if (!g.dragging && Math.abs(p[0] - g.x) > 8) g.dragging = true;
      if (g.dragging) {
        const a = toX(g.x);
        const b = toX(p[0]);
        dragRange = [Math.min(a, b), Math.max(a, b)];
      }
    }
  }
  function up(e: PointerEvent) {
    if (!pointers.has(e.pointerId)) return;
    const p = local(e);
    pointers.delete(e.pointerId);
    const g = gesture;
    if (!g) return;
    if (g.kind === 'pinch' || g.kind === 'pan') {
      // The gesture ends when a finger lifts; the other is ignored until it lifts too.
      if (live) onview(live);
      live = null;
      gesture = pointers.size ? { kind: 'done' } : null;
      return;
    }
    if (g.kind === 'done') {
      if (!pointers.size) gesture = null;
      return;
    }
    if (e.pointerId !== g.id) return;
    gesture = null;
    if (g.dragging) {
      if (dragRange) onrange(dragRange);
      dragRange = null;
      return;
    }
    let best: { q: GraphPoint; id: string } | null = null;
    let bd = 28; // generous: a finger is wide
    for (const s of series) {
      for (const q of s.points) {
        if (!inWindow(win, q.x, q.y)) continue;
        const d = Math.hypot(sx(q.x) - p[0], sy(q.y) - p[1]);
        if (d < bd || (s.analysed && d <= bd)) {
          bd = d;
          best = { q, id: s.id };
        }
      }
    }
    if (best) onseek(best.q.frame, best.id);
  }
  function cancel(e: PointerEvent) {
    pointers.delete(e.pointerId);
    if (!pointers.size) {
      gesture = null;
      live = null;
      dragRange = null;
    }
  }

  // Ctrl (or Cmd) + wheel, which a trackpad pinch also sends, zooms at the pointer; a plain wheel or
  // two-finger swipe scrolls the page as usual. Not passive, so the browser does not zoom as well.
  $effect(() => {
    const el = svgEl;
    if (!el) return;
    const wheel = (e: WheelEvent) => {
      if (!all.length || !(e.ctrlKey || e.metaKey)) return;
      const r = el.getBoundingClientRect();
      const px = e.clientX - r.left;
      const py = e.clientY - r.top;
      if (px < M.l || px > W - M.r || py < M.t || py > H - M.b) return;
      e.preventDefault();
      const dy = e.deltaMode === 1 ? e.deltaY * 16 : e.deltaMode === 2 ? e.deltaY * 400 : e.deltaY;
      const [cx, cy] = toWorld(win, plot, px, py);
      setView(zoomWindow(win, Math.exp(-dy * 0.002), cx, cy));
    };
    el.addEventListener('wheel', wheel, { passive: false });
    return () => el.removeEventListener('wheel', wheel);
  });

  // Arrow keys step through the analysed track's points; while zoomed, the view follows the point.
  let follow = false;
  $effect(() => {
    const c = current;
    if (!follow || !c) return;
    follow = false;
    if (zoomed && !inWindow(view!, c.x, c.y)) onview(keepPointInView(view!, c.x, c.y));
  });
  function key(e: KeyboardEvent) {
    if (e.ctrlKey || e.metaKey || e.altKey) return;
    // Shift + arrows pan a zoomed graph by a tenth of the plot (the keyboard path for panning).
    const panKeys: Record<string, [number, number]> = { ArrowLeft: [1, 0], ArrowRight: [-1, 0], ArrowUp: [0, 1], ArrowDown: [0, -1] };
    if (e.shiftKey && panKeys[e.key]) {
      e.preventDefault();
      if (zoomed) {
        const [dx, dy] = panKeys[e.key]!;
        setView(panWindow(win, plot, dx * plot.w * 0.1, dy * plot.h * 0.1));
      }
      return;
    }
    const map: Record<string, 1 | -1 | 'first' | 'last'> = { ArrowRight: 1, ArrowUp: 1, ArrowLeft: -1, ArrowDown: -1, Home: 'first', End: 'last' };
    if ((e.key === 'Enter' || e.key === ' ') && onpick) {
      e.preventDefault();
      onpick();
      return;
    }
    if (e.key === '+' || e.key === '=') {
      e.preventDefault();
      if (all.length) zoomBy(STEP);
      return;
    }
    if (e.key === '-' || e.key === '_') {
      e.preventDefault();
      if (all.length) zoomBy(1 / STEP);
      return;
    }
    if (e.key === '0') {
      e.preventDefault();
      onview(undefined);
      return;
    }
    const d = map[e.key];
    if (d === undefined) return;
    e.preventDefault();
    follow = true;
    onstep(d);
  }
</script>

<div class="graph" bind:this={box}>
  <div class="head">
    <span class="ytitle" aria-hidden="true">{yLabel}</span>
    <div class="tools" role="group" aria-label={t('analyse.viewGroup')}>
      <button type="button" class="tool" aria-label={t('analyse.zoomOut')} disabled={!all.length} onclick={() => zoomBy(1 / STEP)}>
        <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" aria-hidden="true"><circle cx="10.5" cy="10.5" r="6.5" /><path d="M20 20l-5-5M7.5 10.5h6" /></svg>
      </button>
      <button type="button" class="tool" aria-label={t('analyse.zoomIn')} disabled={!all.length} onclick={() => zoomBy(STEP)}>
        <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" aria-hidden="true"><circle cx="10.5" cy="10.5" r="6.5" /><path d="M20 20l-5-5M7.5 10.5h6M10.5 7.5v6" /></svg>
      </button>
      <button type="button" class="tool" aria-label={t('analyse.resetView')} disabled={!zoomed} onclick={() => onview(undefined)}>
        <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M4 9V4h5M20 15v5h-5M4 4l6 6M20 20l-6-6M15 4h5v5M9 20H4v-5" /></svg>
      </button>
    </div>
  </div>
  <svg
    bind:this={svgEl}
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
      {#if shadeRange}
        {@const a = Math.max(M.l, sx(shadeRange[0]))}
        {@const b = Math.min(W - M.r, sx(shadeRange[1]))}
        {#if b > a}<rect x={a} y={M.t} width={b - a} height={plot.h} class="shade" />{/if}
      {/if}
      <g class="grid">
        {#each ticksY as v}<line x1={M.l} x2={W - M.r} y1={sy(v)} y2={sy(v)} />{/each}
        {#each ticksX as v}<line y1={M.t} y2={H - M.b} x1={sx(v)} x2={sx(v)} />{/each}
      </g>
      <path class="axis" d="M{M.l} {M.t}V{H - M.b}H{W - M.r}" />
      <g class="labels" aria-hidden="true">
        {#each ticksY as v}<text x={M.l - 5} y={sy(v) + 3.5} text-anchor="end">{fmt(v, yt.decimals)}</text>{/each}
        {#each ticksX as v, i}<text x={sx(v)} y={H - M.b + 14} text-anchor={i === ticksX.length - 1 && sx(v) > W - M.r - 20 ? 'end' : 'middle'}>{fmt(v, xt.decimals)}</text>{/each}
        <text x={W - M.r} y={H - 4} text-anchor="end" class="title">{xLabel}</text>
      </g>
      <clipPath id={clipId}><rect x={M.l} y={M.t} width={plot.w} height={plot.h} /></clipPath>
      <g clip-path="url(#{clipId})">
        {#each series as s (s.id)}
          {#if s.fit}
            <polyline points={curve(s.fit, x0, x1)} class="fit-all" stroke={s.ink} />
            {#if range && Math.max(x0, range[0]) < Math.min(x1, range[1])}<polyline points={curve(s.fit, Math.max(x0, range[0]), Math.min(x1, range[1]))} class="fit-in" stroke={s.ink} />{/if}
          {/if}
        {/each}
        {#if current}
          <line class="cursor" x1={sx(current.x)} x2={sx(current.x)} y1={M.t} y2={H - M.b} />
        {/if}
        {#each [...series].sort((a, b) => Number(a.analysed) - Number(b.analysed)) as s (s.id)}
          {#each s.points as p (p.frame)}
            <path
              d={markerPath(s.shape, 3.6)}
              transform="translate({sx(p.x).toFixed(1)} {sy(p.y).toFixed(1)})"
              fill={s.modelled && inRange(p.x) ? s.ink : 'var(--surface)'}
              stroke={s.ink}
              stroke-width="1.8"
            />
          {/each}
        {/each}
        {#if current}
          <circle class="ring" cx={sx(current.x)} cy={sy(current.y)} r="8" />
        {/if}
      </g>
      {#if residuals && residuals.length}
        {@const top = resScale(residuals)}
        {@const mid = H + (RT + RH) / 2}
        {@const ry = (r: number) => mid - (r / top) * ((RH - RT) / 2 - 6)}
        <g class="resid" aria-hidden="true">
          <text x="4" y={H + RT - 4} class="title">{residualLabel}</text>
          <line x1={M.l} x2={W - M.r} y1={mid} y2={mid} class="zero" />
          <text x={M.l - 5} y={ry(top) + 3.5} text-anchor="end">+{fmtRes(top)}</text>
          <text x={M.l - 5} y={mid + 3.5} text-anchor="end">0</text>
          <text x={M.l - 5} y={ry(-top) + 3.5} text-anchor="end">{'−'}{fmtRes(top)}</text>
          <clipPath id={resClipId}><rect x={M.l} y={H} width={plot.w} height={RH} /></clipPath>
          <g clip-path="url(#{resClipId})">
            {#each residuals as p}
              <line x1={sx(p.x)} x2={sx(p.x)} y1={mid} y2={ry(p.r)} class="stem" stroke={residualInk} />
              <circle cx={sx(p.x)} cy={ry(p.r)} r="2.6" class="dot" fill={residualInk} />
            {/each}
          </g>
        </g>
      {/if}
      <rect class="hit" x={M.l} y={0} width={W - M.l} height={H} onpointerdown={down} onpointermove={move} onpointerup={up} onpointercancel={cancel} role="presentation" />
    {/if}
  </svg>
</div>

<style>
  .graph { flex: none; width: 100%; background: var(--surface); border: 1px solid var(--line); border-radius: 12px; overflow: hidden; }
  .head { display: flex; align-items: center; justify-content: space-between; gap: 8px; padding-left: 8px; }
  .ytitle { font-size: 0.6875rem; font-weight: 600; color: var(--ink-2); min-width: 0; overflow-wrap: anywhere; }
  .tools { display: flex; flex: none; }
  .tool { width: var(--tap); height: var(--tap); border: 0; background: none; color: var(--brand); display: grid; place-items: center; border-radius: 10px; }
  .tool:disabled { color: var(--muted); opacity: 0.6; }
  svg { display: block; touch-action: none; user-select: none; -webkit-user-select: none; }
  svg:focus-visible { outline: 3px solid var(--accent); outline-offset: -3px; }
  .grid line { stroke: var(--line); stroke-width: 1; }
  .axis { fill: none; stroke: var(--line-strong); }
  .labels text { font-size: 0.625rem; fill: var(--muted); }
  .labels .title { font-size: 0.6875rem; font-weight: 600; fill: var(--ink-2); }
  .shade { fill: var(--brand); fill-opacity: 0.08; }
  .fit-all { fill: none; stroke-width: 1.5; stroke-dasharray: 4 3; }
  .fit-in { fill: none; stroke-width: 2.5; }
  .cursor { stroke: var(--brand); stroke-width: 1.5; stroke-dasharray: 2 2; }
  .ring { fill: none; stroke: var(--brand); stroke-width: 2.5; }
  .hit { fill: transparent; cursor: crosshair; }
  .empty { font-size: 0.8125rem; fill: var(--muted); }
  .resid text { font-size: 0.625rem; fill: var(--muted); }
  .resid .title { font-size: 0.6875rem; font-weight: 600; fill: var(--ink-2); }
  .resid .zero { stroke: var(--line-strong); }
  .resid .stem { stroke-opacity: 0.4; }
</style>
