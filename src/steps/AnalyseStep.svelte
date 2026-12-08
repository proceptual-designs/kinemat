<script lang="ts">
  /** Analyse step (FR-ANL-01 to -05, UX-04, UX-05). One graph: choose which tracks it shows, the
   *  object to analyse (its model, fit card, residuals and table), and the columns shared by the
   *  whole graph. Each shown track is drawn and fitted with its own model over one shared fit range
   *  (the handles under the graph, or a drag across it). Pan and zoom the graph (FR-ANL-04). A tap
   *  on a point seeks the video there and shows that frame. The Table tab is the text alternative
   *  to the graph (NFR-A11Y-05). */
  import { tick } from 'svelte';
  import FrameThumb from '../components/FrameThumb.svelte';
  import Graph, { type GraphSeries } from '../components/Graph.svelte';
  import Sheet from '../components/Sheet.svelte';
  import { COLUMN_DIMS, COLUMN_IDS, coefficientDim, unitText, type ColumnId, type Estimator } from '../lib/analysis/columns';
  import { formatPM, residualPattern } from '../lib/analysis/fit';
  import { formatValue } from '../lib/analysis/format';
  import { storedNotation, storedRounding } from '../lib/app/settings';
  import { columnLabel, FAMILIES, familyOf, graphModel, shownIds, type Family, type ModelSeries } from '../lib/analysis/graphModel';
  import type { GraphWindow } from '../lib/analysis/graphView';
  import { t, type StringKey } from '../lib/i18n';
  import type { Axes, Calibration, Clip, Fit, Graph as GraphSpec, Track } from '../lib/project/schema';
  import { trackStyle } from '../lib/project/tracks';
  import { markerPath } from '../lib/ui/markers';
  import type { FrameSource } from '../lib/video/types';

  const LETTERS = ['A', 'B', 'C', 'D', 'E'];
  const SUP = ['', '', '²', '³', '⁴'];
  const MEASURED = ['t', 'x', 'y', 'd'];

  let {
    source,
    tracks,
    clip,
    ptsUs,
    axes,
    cal,
    graph,
    fits,
    index = $bindable(0),
    selected = $bindable(),
    estimator = $bindable('central3'),
    onsetgraph,
    onsetfit,
    ongotrack,
    ongoscale,
    ondeletemark,
  }: {
    source: FrameSource;
    tracks: Track[];
    clip: Clip;
    ptsUs: readonly number[];
    axes: Axes;
    cal: Calibration | undefined;
    graph: GraphSpec | undefined;
    /** Every fit in the project; graph 0's, one per track, are used. */
    fits: Fit[];
    index?: number;
    selected: string | null;
    estimator?: Estimator;
    onsetgraph: (g: GraphSpec) => void;
    onsetfit: (f: Fit) => void;
    ongotrack: (frame: number) => void;
    ongoscale: () => void;
    ondeletemark: (trackId: string, frame: number) => void;
  } = $props();

  // What is plotted and fitted comes from the shared model, so exports match the screen.
  const model = $derived(graphModel({ tracks, clip, ptsUs, axes, cal, graph, fits, selected, estimator }));
  const xCol = $derived(model.xCol);
  const yCol = $derived(model.yCol);
  const unit = $derived(model.unit);
  const main = $derived(tracks.find((tr) => tr.id === model.analysedId) ?? null);
  /** The analysed track's series, or null when it is hidden. */
  const an = $derived(model.analysed);
  const anPts = $derived(an?.points ?? []);
  const family = $derived<Family>(main ? familyOf(fits, main.id) : 'none');
  const range = $derived(model.range);
  const xs = $derived(model.xs);
  const shown = $derived(new Set(shownIds(tracks, graph)));
  const many = $derived(model.series.length > 1);
  const showResiduals = $derived(!!graph?.residuals);

  const colUnit = (c: ColumnId) => unitText(COLUMN_DIMS[c], unit);
  const colLabel = (c: ColumnId) => columnLabel(c, unit);
  const colName = (c: ColumnId) => t(`col.${c}` as StringKey);
  const fmt = (v: number) => formatValue(v, 'auto', notation);
  /** Table values, rounded as chosen in Settings (FR-ANL-10). */
  const rounding = storedRounding();
  /** Very large and small values: 1.5 × 10⁻⁷ or 1.5e−7 (Settings). */
  const notation = storedNotation();
  const cell = (v: number) => formatValue(v, rounding, notation);

  /** The saved graph, or the one a new project starts with: time and y, every track shown. */
  const spec = (): GraphSpec => graph ?? { x: xCol, y: yCol, tracks: tracks.map((tr) => tr.id) };
  /** Save the graph with `patch` applied; an undefined field is removed. Not an undo step. */
  function saveGraph(patch: Partial<GraphSpec>) {
    const next: GraphSpec = { ...spec(), ...patch };
    for (const k of Object.keys(next) as (keyof GraphSpec)[]) if (next[k] === undefined) delete next[k];
    onsetgraph(next);
  }
  const showList = (ids: Set<string>) => tracks.filter((tr) => ids.has(tr.id)).map((tr) => tr.id);
  function toggleShown(id: string) {
    const next = new Set(shown);
    if (next.has(id)) next.delete(id);
    else next.add(id);
    if (next.size === 0) return; // at least one track stays shown (an empty list means all)
    if (picked && !next.has(picked.track)) picked = null;
    saveGraph({ tracks: showList(next) });
  }
  /** Choose the track the model, fit card, residuals and table are for; it is shown too. */
  function chooseObject(id: string) {
    selected = id;
    picked = null;
    if (!shown.has(id)) saveGraph({ tracks: showList(new Set([...shown, id])) });
  }
  /** New columns: the range and the window were in the old columns' units, so they go. */
  const setColumns = (x: ColumnId, y: ColumnId) => saveGraph({ x, y, range: undefined, view: undefined });
  function setFamily(f: Family) {
    if (!main) return;
    onsetfit({ graph: 0, track: main.id, family: f });
    if (!shown.has(main.id)) saveGraph({ tracks: showList(new Set([...shown, main.id])) });
  }
  const setRange = (r: [number, number]) => saveGraph({ range: r });
  const setView = (v: GraphWindow | undefined) => saveGraph({ view: v });
  /** The estimator changes derived columns; a range or window on one of them starts again. */
  function setEstimator(e: Estimator) {
    if (e === estimator) return;
    estimator = e;
    const derived = !MEASURED.includes(xCol) || !MEASURED.includes(yCol);
    // Saved with the project's graph, so it is the same next time and on another device.
    saveGraph(derived ? { estimator: e, view: undefined, ...(MEASURED.includes(xCol) ? {} : { range: undefined }) } : { estimator: e });
  }

  // Range handles: indexes into every shown point's x, in order. With no saved range they span
  // all the points. A saved range with no points in it (marks deleted since) highlights nothing.
  const inRangeCount = $derived(model.series.reduce((n, s) => n + s.model.inRange.length, 0));
  const emptyRange = $derived(!!range && model.rangeSet && !xs.some((x) => x >= range[0] - 1e-12 && x <= range[1] + 1e-12));
  const ia = $derived(range ? Math.max(0, xs.findIndex((x) => x >= range[0] - 1e-12)) : 0);
  const ib = $derived.by(() => {
    if (!range) return Math.max(0, xs.length - 1);
    let k = 0;
    xs.forEach((x, i) => x <= range[1] + 1e-12 && (k = i));
    return k;
  });
  const setHandle = (which: 'a' | 'b', i: number) => {
    if (xs.length < 2) return;
    const a = which === 'a' ? Math.min(i, ib - 1) : ia;
    const b = which === 'b' ? Math.max(i, ia + 1) : ib;
    setRange([xs[Math.max(0, a)]!, xs[Math.min(xs.length - 1, b)]!]);
  };
  const xUnitOnly = $derived(colUnit(xCol));

  // Current point (UX-04: the graph follows the video and the video follows the graph).
  const here = $derived(anPts.find((p) => p.frame === index) ?? null);
  const pointText = $derived(
    main
      ? here
        ? t('analyse.pointText', { name: main.name, n: index, x: `${xCol} = ${fmt(here.x)} ${colUnit(xCol)}`.trim(), y: `${yCol} = ${fmt(here.y)} ${colUnit(yCol)}`.trim() })
        : t('analyse.noPointHere', { name: main.name, n: index })
      : t('analyse.noTrack'),
  );
  function step(d: 1 | -1 | 'first' | 'last') {
    const pts = [...anPts].sort((a, b) => a.frame - b.frame);
    if (!pts.length) return;
    if (d === 'first') index = pts[0]!.frame;
    else if (d === 'last') index = pts.at(-1)!.frame;
    else {
      const next = d === 1 ? pts.find((p) => p.frame > index) : [...pts].reverse().find((p) => p.frame < index);
      if (next) index = next.frame;
    }
  }

  let tab = $state<'graph' | 'table'>('graph');
  /** The tapped point: its card shows that frame, the values and the mark's actions. */
  let picked = $state<{ track: string; frame: number } | null>(null);
  let details = $state(false);
  let sf = $state(2);
  let columns = $state<ColumnId[]>(['t', 'x', 'y', 'vx', 'vy']);
  let columnsOpen = $state(false);
  let card: HTMLElement | undefined = $state();
  /** A tapped point (any shown track's) seeks the video and opens its card. */
  async function seek(f: number, seriesId: string) {
    index = f;
    picked = { track: seriesId, frame: f };
    tab = 'graph';
    await tick();
    card?.scrollIntoView({ block: 'nearest' });
  }
  const pickCurrent = () => {
    if (here && main) void seek(here.frame, main.id);
  };
  const pickedSeries = $derived(picked ? (model.series.find((s) => s.id === picked!.track) ?? null) : null);
  const pickedPoint = $derived(picked && pickedSeries ? (pickedSeries.points.find((p) => p.frame === picked!.frame) ?? null) : null);
  /** Adjust: Track at that frame, with that track chosen. */
  function adjust(trackId: string, frame: number) {
    selected = trackId;
    ongotrack(frame);
  }

  const eqn = (degree: number) => {
    const terms: string[] = [];
    for (let p = degree; p >= 0; p--) terms.push(`${LETTERS[degree - p]}${p >= 1 ? ` ${xCol}` : ''}${SUP[p]}`);
    return `${yCol} = ${terms.join(' + ')}`;
  };
  function paramsOf(s: ModelSeries): { name: string; val: string; unit: string }[] {
    const f = s.model.fit;
    if (!f) return [];
    const d = s.model.degree;
    const out: { name: string; val: string; unit: string }[] = [];
    for (let p = d; p >= 0; p--) {
      out.push({ name: LETTERS[d - p]!, val: formatPM(f.coefficients[p]!, f.uncertainties[p]!, sf), unit: unitText(coefficientDim(COLUMN_DIMS[yCol], COLUMN_DIMS[xCol], p), unit) });
    }
    return out;
  }
  const r2 = (v: number) => (v > 0.999 ? v.toFixed(5) : v.toFixed(3));
  const result = $derived(an?.model.fit ?? null);
  const pattern = $derived(result ? residualPattern(result.residuals) : false);
  // Residuals (point minus fit) of the analysed track: under the graph when ticked, and a table column.
  let resColumn = $state(false);
  const residualPoints = $derived(result && an ? an.model.inRange.map((p, i) => ({ x: p.x, r: result.residuals[i]!, frame: p.frame })) : []);
  const residualOf = $derived(new Map(residualPoints.map((p) => [p.frame, p.r])));
  const usesEstimate = $derived(!MEASURED.includes(xCol) || !MEASURED.includes(yCol));
  const estimatorText = $derived(t(estimator === 'central3' ? 'analyse.est3' : 'analyse.est5'));
  const fitted = $derived(model.series.filter((s) => s.model.fit));
  const tableFor = $derived(main ? model.tables.get(main.id) : undefined);

  const series = $derived<GraphSeries[]>(
    model.series.map((s) => ({ id: s.id, name: s.name, ink: s.ink, shape: s.shape, points: s.points, analysed: s.analysed, fit: s.model.fit?.coefficients ?? null, modelled: s.model.family !== 'none' })),
  );
  const others = $derived(model.series.filter((s) => !s.analysed).map((s) => s.name));
  const graphLabel = $derived(
    t('analyse.graphLabel', { y: colName(yCol), x: colName(xCol), name: main?.name ?? '', n: anPts.length, others: others.length ? t('analyse.graphOthers', { names: others.join(', ') }) : '' }),
  );
</script>

{#snippet marker(tr: { colour: string; shape?: string }, filled = false)}
  {@const st = trackStyle(tr)}
  <svg class="mk" width="14" height="14" viewBox="-7 -7 14 14" aria-hidden="true"><path d={markerPath(st.shape, 4.5)} fill={filled ? st.ink : 'none'} stroke={st.ink} stroke-width="2.2" /></svg>
{/snippet}

<div class="top">
  {#if unit === 'px' || source.approximateTiming}
    <div class="status" role="group" aria-label={t('analyse.status')}>
      {#if unit === 'px'}
        <button type="button" class="warn" onclick={ongoscale}>{t('analyse.pixels')}</button>
      {/if}
      {#if source.approximateTiming}
        <span class="approx" title={t('video.approxExplain')}>{t('video.approx')}</span>
      {/if}
    </div>
  {/if}

  {#if tab === 'graph' && tracks.length > 1}
    <div class="show" role="group" aria-label={t('analyse.showGroup')}>
      <span class="lab" aria-hidden="true">{t('analyse.show')}</span>
      {#each tracks as tr (tr.id)}
        {@const on = shown.has(tr.id)}
        <button type="button" class="chip" role="checkbox" aria-checked={on} onclick={() => toggleShown(tr.id)}>
          <span class="tick" aria-hidden="true">
            {#if on}<svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="3.4" stroke-linecap="round" stroke-linejoin="round"><path d="M5 12.5l4.5 4.5L19 7" /></svg>{/if}
          </span>
          {@render marker(tr, on)}
          <span class="name">{tr.name}</span>
        </button>
      {/each}
    </div>
  {/if}

  {#if tracks.length}
    <div class="pickers" class:tablemode={tab === 'table'} role="group" aria-label={t('analyse.analyseGroup')}>
      <label class="vh" for="an-obj">{t('analyse.object')}</label>
      <select id="an-obj" class="pick obj" value={main?.id ?? ''} onchange={(e) => chooseObject(e.currentTarget.value)}>
        {#each tracks as tr (tr.id)}<option value={tr.id}>{tr.name}</option>{/each}
      </select>
      {#if tab === 'graph'}
        <label class="vh" for="an-fam">{t('analyse.model')}</label>
        <select id="an-fam" class="pick fam" value={family} onchange={(e) => setFamily(e.currentTarget.value as Family)}>
          {#each FAMILIES as f}<option value={f}>{t(`fit.${f}` as StringKey)}</option>{/each}
        </select>
        <label class="res"><input type="checkbox" checked={showResiduals} onchange={(e) => saveGraph({ residuals: e.currentTarget.checked || undefined })} />{t('analyse.residuals')}</label>
        <div class="axes">
          <label class="vh" for="an-y">{t('analyse.yAxis')}</label>
          <select id="an-y" class="pick" value={yCol} onchange={(e) => setColumns(xCol, e.currentTarget.value as ColumnId)}>
            {#each COLUMN_IDS as c}<option value={c}>{colLabel(c)}</option>{/each}
          </select>
          <span class="vs" aria-hidden="true">{t('analyse.vs')}</span>
          <label class="vh" for="an-x">{t('analyse.xAxis')}</label>
          <select id="an-x" class="pick" value={xCol} onchange={(e) => setColumns(e.currentTarget.value as ColumnId, yCol)}>
            {#each COLUMN_IDS as c}<option value={c}>{colLabel(c)}</option>{/each}
          </select>
        </div>
      {/if}
    </div>
  {/if}
</div>

<section class="panel">
  <div role="tablist" aria-label={t('analyse.panel')} class="tabs">
    <button type="button" role="tab" id="tab-graph" aria-controls="panel-graph" aria-selected={tab === 'graph'} onclick={() => (tab = 'graph')}>{t('analyse.tabGraph')}</button>
    <button type="button" role="tab" id="tab-table" aria-controls="panel-table" aria-selected={tab === 'table'} onclick={() => (tab = 'table')}>{t('analyse.tabTable')}</button>
  </div>

  {#if tab === 'graph'}
    <div role="tabpanel" id="panel-graph" aria-labelledby="tab-graph" class="body">
      <Graph
        {series}
        xLabel={colLabel(xCol)}
        yLabel={colLabel(yCol)}
        {range}
        shade={model.rangeSet}
        view={graph?.view}
        frame={index}
        ring={picked && picked.frame === index ? picked.track : (main?.id ?? null)}
        label={graphLabel}
        valueText={pointText}
        onseek={seek}
        onrange={setRange}
        onstep={step}
        onview={setView}
        onpick={pickCurrent}
        residuals={showResiduals && result ? residualPoints : null}
        residualLabel={t('analyse.resTitle', { unit: colUnit(yCol) })}
        residualInk={an?.ink}
      />
      {#if showResiduals && result}
        <!-- The residual strip is drawn in the graph; this is its text alternative (NFR-A11Y-05). -->
        <p class="vh" aria-live="polite">{t('analyse.resLabel', { n: result.residuals.length, max: fmt(Math.max(...result.residuals.map(Math.abs))), unit: colUnit(yCol) })}</p>
      {/if}

      <div class="range">
        <div class="rangehead">
          <span><b>{t('analyse.range')}</b> {range && model.rangeSet ? `${fmt(range[0])}–${fmt(range[1])} ${xUnitOnly}` : t('analyse.rangeAll')}</span>
          <span class="muted2">{t('analyse.points', { n: inRangeCount })}</span>
        </div>
        <div class="dr">
          <svg class="drbg" viewBox="0 0 {Math.max(1, xs.length - 1)} 44" preserveAspectRatio="none" aria-hidden="true">
            <rect x="0" y="20" width={Math.max(1, xs.length - 1)} height="4" fill="var(--line)" />
            {#if range && !emptyRange}<rect x={ia} y="10" width={Math.max(0.0001, ib - ia)} height="24" fill="var(--brand)" fill-opacity="0.12" />{/if}
            {#each xs as _, i}<rect x={i - 0.04} y="14" width="0.08" height="16" fill={range && !emptyRange && i >= ia && i <= ib ? 'var(--brand)' : 'var(--line-strong)'} />{/each}
          </svg>
          <input type="range" min="0" max={Math.max(1, xs.length - 1)} value={ia} disabled={xs.length < 2} aria-label={t('analyse.rangeStart')} aria-valuetext={xs[ia] !== undefined ? `${fmt(xs[ia]!)} ${xUnitOnly}` : ''} oninput={(e) => { setHandle('a', +e.currentTarget.value); e.currentTarget.value = String(ia); }} />
          <input type="range" min="0" max={Math.max(1, xs.length - 1)} value={ib} disabled={xs.length < 2} aria-label={t('analyse.rangeEnd')} aria-valuetext={xs[ib] !== undefined ? `${fmt(xs[ib]!)} ${xUnitOnly}` : ''} oninput={(e) => { setHandle('b', +e.currentTarget.value); e.currentTarget.value = String(ib); }} />
        </div>
      </div>

      {#if picked && pickedSeries && pickedPoint}
        {@const tr = tracks.find((x) => x.id === pickedSeries.id)}
        <section class="card picked" aria-label={t('analyse.selected')} bind:this={card}>
          <div class="row top-row">
            <FrameThumb {source} index={pickedPoint.frame} label={t('analyse.openFrame', { n: pickedPoint.frame })} onopen={() => adjust(pickedSeries.id, pickedPoint.frame)} />
            <div class="grow ptext">
              <b class="ptitle">{#if tr}{@render marker(tr, true)}{/if}{t('analyse.pickedTitle', { name: pickedSeries.name, n: pickedPoint.frame })}</b>
              <span>{colLabel(xCol)} = {fmt(pickedPoint.x)}</span>
              <span>{colLabel(yCol)} = {fmt(pickedPoint.y)}</span>
            </div>
            <button type="button" class="x" aria-label={t('analyse.close')} onclick={() => (picked = null)}>
              <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" aria-hidden="true"><path d="M6 6l12 12M18 6L6 18" /></svg>
            </button>
          </div>
          <div class="row">
            <button type="button" class="act pri" onclick={() => adjust(pickedSeries.id, pickedPoint.frame)}>{t('analyse.adjust')}</button>
            <button type="button" class="act" onclick={() => { ondeletemark(pickedSeries.id, pickedPoint.frame); picked = null; }}>{t('track.deleteMark')}</button>
          </div>
        </section>
      {/if}

      {#if !main}
        <p class="card dashed">{t('analyse.noTrack')}</p>
      {:else if !an}
        <div class="card dashed hiddenbox">
          <p>{t('analyse.hidden', { name: main.name })}</p>
          <button type="button" class="act narrow" onclick={() => chooseObject(main.id)}>{t('analyse.showIt', { name: main.name })}</button>
        </div>
      {:else if result}
        <section class="card" aria-label={t('analyse.results')}>
          <div class="fithead">
            <!-- Fit quality stays in view (hard rule 7): R squared sits beside the equation. -->
            <div class="row between"><b class="eqn">{#if many}{@render marker(main, true)}{/if}{eqn(an.model.degree)}</b><span class="small r2"><i>R</i>² {r2(result.rSquared)}</span></div>
            <div class="params">
              {#each paramsOf(an) as q}<span class="pn">{q.name}</span><span class="pv">{q.val}</span><span class="pu">{q.unit}</span>{/each}
            </div>
          </div>
          <button type="button" class="fold" aria-expanded={details} onclick={() => (details = !details)}>
            <span class="grow">{t('analyse.fitOver', { n: an.model.inRange.length, a: fmt(range![0]), b: fmt(range![1]), unit: xUnitOnly })} · {t('analyse.rms', { v: fmt(result.rms), unit: colUnit(yCol) })}</span>
            <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" class:flip={details}><path d="M6 9l6 6 6-6" /></svg>
          </button>
          {#if pattern}
            <p class="note warnbox">{t('analyse.pattern')}</p>
          {/if}
          {#if details}
            <div class="sfrow">
              <span class="small">{t('analyse.sfLabel')}</span>
              <div class="seg" role="group" aria-label={t('analyse.sfGroup')}>
                {#each [1, 2, 3] as n}<button type="button" aria-pressed={sf === n} onclick={() => (sf = n)}>{t('analyse.sf', { n })}</button>{/each}
              </div>
            </div>
            <p class="small muted2 explain">{t('analyse.seExplain', { dof: result.dof })}</p>
          {/if}
        </section>
      {:else if an.model.failed}
        <p class="card warnbox">{t('analyse.failed', { model: t(`fit.${family}` as StringKey).toLowerCase() })}</p>
      {:else if an.model.tooFew}
        <p class="card warnbox">{t('analyse.tooFew', { model: t(`fit.${family}` as StringKey).toLowerCase(), need: an.model.degree + 2, n: an.model.inRange.length })}</p>
      {:else if anPts.length === 0}
        <p class="card dashed">{t('analyse.empty', { y: colName(yCol), x: colName(xCol) })}</p>
      {:else}
        <p class="card dashed">{t('analyse.pickModel', { n: an.model.inRange.length, name: main.name })}</p>
      {/if}

      {#if fitted.length >= 2}
        <section class="compare" aria-label={t('analyse.compare')}>
          {#each fitted as s (s.id)}
            {@const tr = tracks.find((x) => x.id === s.id)}
            <div class="ccol" role="group" aria-label={s.name}>
              <div class="chead">{#if tr}{@render marker(tr, true)}{/if}<b>{s.name}</b> <span class="muted2">{t(`fit.${s.model.family}` as StringKey)}</span></div>
              <div class="small ceqn">{eqn(s.model.degree)}</div>
              <div class="params">
                {#each paramsOf(s) as q}<span class="pn">{q.name}</span><span class="pv">{q.val}</span><span class="pu">{q.unit}</span>{/each}
              </div>
              <div class="small r2"><i>R</i>² {r2(s.model.fit!.rSquared)} · {t('analyse.points', { n: s.model.inRange.length })}</div>
            </div>
          {/each}
        </section>
      {/if}
      {#if usesEstimate}<p class="small muted2">{estimatorText}</p>{/if}
    </div>
  {:else}
    <div role="tabpanel" id="panel-table" aria-labelledby="tab-table" class="body">
      <div class="row between">
        <div class="seg" role="group" aria-label={t('analyse.estimator')}>
          <button type="button" aria-pressed={estimator === 'central3'} onclick={() => setEstimator('central3')}>{t('analyse.est3short')}</button>
          <button type="button" aria-pressed={estimator === 'quadratic5'} onclick={() => setEstimator('quadratic5')}>{t('analyse.est5short')}</button>
        </div>
        <button type="button" class="act narrow" aria-haspopup="dialog" onclick={() => (columnsOpen = true)}>{t('analyse.columns')}</button>
      </div>
      <p class="small muted2">{estimatorText}</p>
      {#if tableFor && main}
        <div class="tablebox">
          <table>
            <caption class="vh">{t('analyse.tableCaption', { name: main.name })}</caption>
            <thead>
              <tr><th scope="col">{t('analyse.frameCol')}</th>{#each columns as c}<th scope="col">{colLabel(c)}</th>{/each}{#if resColumn}<th scope="col">{t('analyse.resColumn')} ({colUnit(yCol)})</th>{/if}</tr>
            </thead>
            <tbody>
              {#each tableFor.frames as f, i (f)}
                <tr class:cur={f === index} aria-current={f === index ? 'true' : undefined}>
                  <th scope="row"><button type="button" class="rowbtn" onclick={() => (index = f)} aria-label={t('analyse.goFrame', { n: f })}>{f}</button></th>
                  {#each columns as c}<td>{c === 't' ? tableFor.cols.t[i]!.toFixed(3) : cell(tableFor.cols[c][i]!)}</td>{/each}
                  {#if resColumn}<td>{residualOf.has(f) ? cell(residualOf.get(f)!) : '—'}</td>{/if}
                </tr>
              {/each}
            </tbody>
          </table>
        </div>
      {:else}
        <p class="card dashed">{t('analyse.noTrack')}</p>
      {/if}
    </div>
  {/if}
</section>

<Sheet open={columnsOpen} onclose={() => (columnsOpen = false)} label={t('analyse.columns')}>
  <h2>{t('analyse.columns')}</h2>
  <div class="cols">
    {#each COLUMN_IDS as c}
      <label class="chk"><input type="checkbox" checked={columns.includes(c)} onchange={(e) => (columns = e.currentTarget.checked ? COLUMN_IDS.filter((x) => x === c || columns.includes(x)) : columns.filter((x) => x !== c))} />{colLabel(c)} <span class="muted2">{colName(c)}</span></label>
    {/each}
    <label class="chk"><input type="checkbox" bind:checked={resColumn} />{t('analyse.resColumn')} <span class="muted2">{t('analyse.resColumnHelp')}</span></label>
  </div>
  <button type="button" class="btn" onclick={() => (columnsOpen = false)}>{t('clip.done')}</button>
</Sheet>

<style>
  .top { padding: 6px 12px; background: var(--surface); border-bottom: 1px solid var(--line); display: flex; flex-direction: column; gap: 4px; }
  .muted2 { color: var(--muted); }
  .small { font-size: 0.8125rem; }
  .status { display: flex; flex-wrap: wrap; align-items: center; gap: 4px 12px; }
  .approx { padding: 1px 8px; border-radius: 10px; background: var(--approx-bg); color: var(--approx-ink); font-size: 0.75rem; font-weight: 700; }
  .warn { min-height: var(--tap); padding: 0; border: 0; background: none; color: var(--danger-ink); font-size: 0.8125rem; font-weight: 700; text-decoration: underline; text-align: left; }
  .vh { position: absolute; width: 1px; height: 1px; overflow: hidden; clip: rect(0 0 0 0); white-space: nowrap; }
  .mk { flex: none; vertical-align: -2px; margin-right: 4px; }

  /* Show: one checkbox chip per track, wrapping onto more lines rather than scrolling sideways. */
  .show { display: flex; flex-wrap: wrap; align-items: center; gap: 4px 6px; }
  .lab { flex: none; font-size: 0.8125rem; font-weight: 600; color: var(--ink-2); margin-right: 2px; }
  .chip { flex: none; max-width: 100%; display: flex; align-items: center; gap: 4px; min-height: var(--tap); padding: 0 10px 0 6px; border-radius: 18px; border: 1px solid var(--line-strong); background: var(--surface); color: var(--ink); font-size: 0.8125rem; }
  .chip .name { min-width: 0; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
  .chip .mk { margin-right: 0; }
  .tick { width: 16px; height: 16px; flex: none; display: grid; place-items: center; border-radius: 4px; border: 1.5px solid var(--line-strong); color: var(--on-brand); }
  .chip[aria-checked='true'] { background: var(--info-bg); border-color: var(--brand); }
  .chip[aria-checked='true'] .tick { background: var(--brand); border-color: var(--brand); }

  /* Analyse: object, model and residuals on one line, y vs x on the next (one line from 600 px). */
  .pickers { display: grid; grid-template-columns: minmax(0, 1fr) minmax(0, 1fr) auto; grid-template-areas: 'obj fam res' 'axes axes axes'; align-items: center; gap: 4px 6px; }
  .pickers.tablemode { grid-template-columns: minmax(0, 1fr); grid-template-areas: 'obj'; }
  .obj { grid-area: obj; }
  .fam { grid-area: fam; }
  .res { grid-area: res; }
  .axes { grid-area: axes; display: flex; align-items: center; gap: 6px; min-width: 0; }
  .axes .pick { flex: 1; }
  .pick { min-width: 0; width: 100%; height: var(--tap); border: 1px solid var(--line-strong); border-radius: 22px; padding: 0 8px; font-size: 0.875rem; background: var(--surface); color: var(--ink); text-overflow: ellipsis; }
  .vs { flex: none; font-size: 0.8125rem; color: var(--muted); }
  .res { display: flex; align-items: center; gap: 6px; min-height: var(--tap); font-size: 0.8125rem; font-weight: 600; color: var(--ink-2); white-space: nowrap; }
  .res input { width: 24px; height: 24px; margin: 0; accent-color: var(--brand); }
  @media (min-width: 600px) {
    .pickers { grid-template-columns: minmax(0, 1fr) minmax(0, 2.2fr) minmax(0, 1fr) auto; grid-template-areas: 'obj axes fam res'; }
  }

  .range { display: flex; flex-direction: column; }
  .rangehead { display: flex; flex-wrap: wrap; justify-content: space-between; gap: 0 8px; font-size: 0.8125rem; }
  .dr { position: relative; height: 44px; margin: 0 12px; }
  .drbg { position: absolute; left: 0; top: 0; width: 100%; height: 44px; }
  .dr input { position: absolute; left: -12px; top: 0; width: calc(100% + 24px); height: 44px; margin: 0; background: transparent; pointer-events: none; -webkit-appearance: none; appearance: none; }
  .dr input::-webkit-slider-runnable-track { background: transparent; height: 44px; }
  .dr input::-moz-range-track { background: transparent; }
  .dr input::-webkit-slider-thumb { pointer-events: auto; -webkit-appearance: none; appearance: none; width: 24px; height: 40px; margin-top: 2px; border-radius: 10px; background: var(--brand); border: 2px solid #fff; box-shadow: 0 1px 4px rgba(0, 0, 0, 0.3); cursor: ew-resize; }
  .dr input::-moz-range-thumb { pointer-events: auto; width: 20px; height: 36px; border-radius: 10px; background: var(--brand); border: 2px solid #fff; cursor: ew-resize; }
  .dr input:focus-visible::-webkit-slider-thumb { outline: 3px solid var(--accent); outline-offset: 2px; }

  /* At least room for the graph and the start of the fit card; on a short window the workspace
     scrolls rather than squeezing the results away (hard rule 7). */
  .panel { flex: 1; min-height: 240px; display: flex; flex-direction: column; }
  .tabs { flex: none; display: flex; background: var(--surface); border-bottom: 1px solid var(--line); padding: 0 8px; }
  .tabs button { flex: 1; min-height: var(--tap); border: 0; border-bottom: 3px solid transparent; background: transparent; font-size: 0.875rem; font-weight: 600; color: var(--muted); }
  .tabs button[aria-selected='true'] { color: var(--brand); border-bottom-color: var(--brand); }
  .body { flex: 1; min-height: 0; overflow: auto; padding: 8px 12px 16px; display: flex; flex-direction: column; gap: 8px; }
  /* The panel scrolls; its parts keep their own height (a shrunk graph would hide its points). */
  #panel-graph > :global(*) { flex: none; }
  .card { margin: 0; flex: none; background: var(--surface); border: 1px solid var(--line); border-radius: 12px; overflow: hidden; }
  .card.dashed { padding: 12px; border-style: dashed; font-size: 0.9375rem; line-height: 1.4; }
  .hiddenbox { display: flex; flex-direction: column; gap: 8px; align-items: flex-start; }
  .hiddenbox p { margin: 0; }
  .warnbox { padding: 8px 10px; background: var(--warn-bg); border: 1px solid var(--warn-line); border-radius: 10px; color: var(--warn-ink); font-size: 0.875rem; line-height: 1.35; }
  .card.warnbox { padding: 12px; font-size: 0.9375rem; }
  .note { margin: 0 12px 8px; }
  .picked { padding: 10px 12px; border: 2px solid var(--brand); display: flex; flex-direction: column; gap: 8px; }
  .top-row { align-items: flex-start; gap: 10px; }
  .ptext { display: flex; flex-direction: column; gap: 1px; font-size: 0.875rem; overflow-wrap: anywhere; }
  .ptitle { display: flex; align-items: center; }
  .row { display: flex; align-items: center; gap: 6px; }
  .between { justify-content: space-between; }
  .grow { flex: 1; min-width: 0; }
  .x { flex: none; width: var(--tap); height: var(--tap); margin: -8px -8px -8px 0; border: 0; background: none; color: var(--muted); display: grid; place-items: center; }
  .act { flex: 1; min-height: var(--tap); padding: 0 10px; border-radius: 10px; border: 1px solid var(--line-strong); background: var(--surface); color: var(--brand); font-size: 0.875rem; font-weight: 600; }
  .act.pri { background: var(--brand); border-color: var(--brand); color: var(--on-brand); }
  .act.narrow { flex: none; }
  .fithead { padding: 8px 12px 0; display: flex; flex-direction: column; gap: 4px; }
  .eqn { font-size: 0.9375rem; white-space: nowrap; display: flex; align-items: center; }
  .r2 { font-weight: 600; white-space: nowrap; }
  .params { display: grid; grid-template-columns: auto 1fr auto; column-gap: 12px; row-gap: 1px; font-size: 0.875rem; align-items: baseline; }
  .pn { font-weight: 700; font-style: italic; }
  .pv { text-align: right; }
  .pu { font-size: 0.8125rem; color: var(--ink-2); min-width: 40px; }
  .fold { width: 100%; display: flex; align-items: center; gap: 12px; min-height: var(--tap); padding: 0 12px; border: 0; background: transparent; font-size: 0.8125rem; color: var(--ink-2); text-align: left; }
  .flip { transform: rotate(180deg); }
  .sfrow { display: flex; align-items: center; justify-content: space-between; gap: 8px; padding: 0 12px; }
  .explain { margin: 4px 12px 10px; line-height: 1.35; }

  /* Comparison of the shown tracks' fits: stacked on a phone, side by side from 600 px. */
  .compare { flex: none; display: grid; grid-template-columns: minmax(0, 1fr); gap: 8px; }
  .ccol { padding: 8px 12px; border: 1px solid var(--line); border-radius: 12px; background: var(--surface); display: flex; flex-direction: column; gap: 4px; min-width: 0; }
  .chead { display: flex; align-items: center; gap: 4px; flex-wrap: wrap; font-size: 0.875rem; }
  .ceqn { font-weight: 600; }
  @media (min-width: 600px) {
    .compare { grid-template-columns: repeat(auto-fit, minmax(200px, 1fr)); }
  }

  .seg { display: flex; }
  .seg button { min-width: 44px; min-height: var(--tap); padding: 0 10px; border: 1px solid var(--line-strong); background: var(--surface); color: var(--ink); margin-left: -1px; font-size: 0.8125rem; font-weight: 600; }
  .seg button:first-child { border-radius: 10px 0 0 10px; margin-left: 0; }
  .seg button:last-child { border-radius: 0 10px 10px 0; }
  .seg button[aria-pressed='true'] { background: var(--brand); border-color: var(--brand); color: var(--on-brand); }
  .tablebox { overflow: auto; border: 1px solid var(--line); border-radius: 10px; background: var(--surface); max-height: 100%; }
  table { border-collapse: collapse; font-size: 0.8125rem; width: max-content; min-width: 100%; }
  th, td { padding: 0 10px; height: var(--tap); text-align: right; white-space: nowrap; border-bottom: 1px solid var(--line); }
  thead th { position: sticky; top: 0; background: var(--surface-2); font-weight: 600; z-index: 1; }
  tbody th { text-align: left; padding: 0; }
  .rowbtn { min-width: 52px; min-height: var(--tap); border: 0; background: none; color: var(--brand); font-weight: 600; font-size: 0.8125rem; text-align: left; padding: 0 10px; }
  tr.cur td, tr.cur th { background: var(--info-bg); }
  h2 { margin: 0; font-size: 1.125rem; }
  .cols { display: flex; flex-direction: column; }
  .chk { display: flex; align-items: center; gap: 10px; min-height: var(--tap); font-size: 0.9375rem; }
  .chk input { width: 24px; height: 24px; margin: 0; accent-color: var(--brand); }
</style>
