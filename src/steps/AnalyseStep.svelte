<script lang="ts">
  /** Analyse step (FR-ANL-01 to -05, UX-04, UX-05). The graph is the main view; the video is a
   *  thumbnail that opens it in Track. Drag across the graph (or move the range handles) to choose
   *  the fit range, pick a model, and read the parameters with uncertainties, R squared and the
   *  residuals. The Table tab is the text alternative to the graph (NFR-A11Y-05). */
  import FrameThumb from '../components/FrameThumb.svelte';
  import Graph, { type GraphSeries } from '../components/Graph.svelte';
  import Sheet from '../components/Sheet.svelte';
  import { COLUMN_DIMS, COLUMN_IDS, coefficientDim, trackTable, unitText, type ColumnId, type Estimator } from '../lib/analysis/columns';
  import { formatPM, residualPattern } from '../lib/analysis/fit';
  import { formatValue } from '../lib/analysis/format';
  import { storedRounding } from '../lib/app/settings';
  import { columnLabel, FAMILIES, graphModel, type Family } from '../lib/analysis/graphModel';
  import { t, type StringKey } from '../lib/i18n';
  import { frameTime } from '../lib/project/clip';
  import type { Axes, Calibration, Clip, Fit, Graph as GraphSpec, Track } from '../lib/project/schema';
  import { trackStyle } from '../lib/project/tracks';
  import { markerPath } from '../lib/ui/markers';
  import type { FrameSource } from '../lib/video/types';

  const LETTERS = ['A', 'B', 'C', 'D', 'E'];
  const SUP = ['', '', '²', '³', '⁴'];

  let {
    source,
    tracks,
    clip,
    ptsUs,
    axes,
    cal,
    graph,
    fit,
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
    fit: Fit | undefined;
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
  const model = $derived(graphModel({ tracks, clip, ptsUs, axes, cal, graph, fit, selected, estimator }));
  const xCol = $derived(model.xCol);
  const yCol = $derived(model.yCol);
  const main = $derived(tracks.find((tr) => tr.id === model.mainId) ?? null);
  const tables = $derived(model.tables);
  const unit = $derived(model.unit);
  const series = $derived<GraphSeries[]>(model.series);
  const mainPts = $derived(series.find((s) => s.main)?.points ?? []);
  /** Main points in x order, for the range handles. */
  const byX = $derived(model.byX);
  // Fit (saved in the project): family 'none' keeps a range without a model.
  const family = $derived<Family>(model.family);
  const range = $derived(model.range);
  const degree = $derived(model.degree);
  const inRange = $derived(model.inRange);
  const attempt = $derived({ fit: model.fit, failed: model.failed });
  const result = $derived(model.fit);
  const tooFew = $derived(degree >= 1 && !!range && inRange.length < degree + 2);

  const colUnit = (c: ColumnId) => unitText(COLUMN_DIMS[c], unit);
  const colLabel = (c: ColumnId) => columnLabel(c, unit);
  const colName = (c: ColumnId) => t(`col.${c}` as StringKey);

  const setAxes = (x: ColumnId, y: ColumnId) => {
    onsetgraph({ ...(graph ?? { tracks: [] }), x, y });
    // A range is in the horizontal column's units: a new column starts from all its points.
    if ((x !== xCol || y !== yCol) && fit) onsetfit({ graph: 0, family, range: fullRangeOf(x, y) });
  };
  const toggleTrack = (id: string) => {
    const now = graph?.tracks ?? [];
    onsetgraph({ x: xCol, y: yCol, ...(graph ?? {}), tracks: now.includes(id) ? now.filter((x) => x !== id) : [...now, id] });
  };
  /** Choose the track that the graph's fit, the point card and the table are for (several tracks:
   *  a collision). The fit keeps its range when the new track has points in it, otherwise it
   *  starts from all of the new track's points. */
  function analyseTrack(id: string) {
    if (id === main?.id) return;
    const old = main?.id;
    selected = id;
    picked = null;
    // A track shown alongside that becomes the analysed one swaps places with the old one, so the
    // two stay compared on the graph.
    const shown = graph?.tracks ?? [];
    if (old && shown.includes(id)) onsetgraph({ x: xCol, y: yCol, ...(graph ?? {}), tracks: [...shown.filter((x) => x !== id && x !== old), old] });
    const tr = tracks.find((x) => x.id === id);
    if (!fit || !tr) return;
    const tab = trackTable(tr, clip, ptsUs, axes, cal, estimator);
    const vals = tab.cols[xCol].filter((v, i) => Number.isFinite(v) && Number.isFinite(tab.cols[yCol][i]!));
    if (vals.length && !vals.some((v) => v >= fit.range[0] - 1e-12 && v <= fit.range[1] + 1e-12))
      onsetfit({ graph: 0, family, range: [Math.min(...vals), Math.max(...vals)] });
  }
  /** Arrow keys move the choice along the tracks, as in any radio group. */
  function radioKeys(e: KeyboardEvent) {
    const d = { ArrowRight: 1, ArrowDown: 1, ArrowLeft: -1, ArrowUp: -1 }[e.key];
    if (!d) return;
    e.preventDefault();
    const i = tracks.findIndex((x) => x.id === main?.id);
    const next = tracks[(i + d + tracks.length) % tracks.length]!;
    analyseTrack(next.id);
    const group = (e.currentTarget as HTMLElement).parentElement;
    requestAnimationFrame(() => group?.querySelector<HTMLElement>('[aria-checked="true"]')?.focus());
  }
  const fullRange = (): [number, number] => (byX.length ? [byX[0]!.x, byX.at(-1)!.x] : [0, 0]);
  /** Full range of column `c` over the points actually plotted (x and y both known). */
  function fullRangeOf(c: ColumnId, yc: ColumnId = yCol, est: Estimator = estimator): [number, number] {
    const tab = main ? (est === estimator ? tables.get(main.id) : trackTable(main, clip, ptsUs, axes, cal, est)) : undefined;
    const vals = tab ? tab.cols[c].filter((v, i) => Number.isFinite(v) && Number.isFinite(tab.cols[yc][i]!)) : [];
    return vals.length ? [Math.min(...vals), Math.max(...vals)] : [0, 0];
  }
  /** The estimator changes derived columns; a range on one of them starts again from all points. */
  function setEstimator(e: Estimator) {
    if (e === estimator) return;
    if (fit && !['t', 'x', 'y', 's'].includes(xCol)) onsetfit({ graph: 0, family, range: fullRangeOf(xCol, yCol, e) });
    estimator = e;
    // Saved with the project's graph, so it is the same next time and on another device.
    onsetgraph({ x: xCol, y: yCol, tracks: [], ...(graph ?? {}), estimator: e });
  }
  const setFamily = (f: Family) => onsetfit({ graph: 0, family: f, range: range ?? fullRange() });
  const setRange = (r: [number, number]) => onsetfit({ graph: 0, family, range: r });
  const pattern = $derived(result ? residualPattern(result.residuals) : false);

  // Range handles: indexes into the main points in x order. A range with no points in it (marks
  // deleted since) highlights nothing.
  const emptyRange = $derived(!!range && inRange.length === 0);
  const ia = $derived(range ? Math.max(0, byX.findIndex((p) => p.x >= range[0] - 1e-12)) : 0);
  const ib = $derived.by(() => {
    if (!range) return Math.max(0, byX.length - 1);
    let k = 0;
    byX.forEach((p, i) => p.x <= range[1] + 1e-12 && (k = i));
    return k;
  });
  const setHandle = (which: 'a' | 'b', i: number) => {
    if (byX.length < 2) return;
    const a = which === 'a' ? Math.min(i, ib - 1) : ia;
    const b = which === 'b' ? Math.max(i, ia + 1) : ib;
    setRange([byX[Math.max(0, a)]!.x, byX[Math.min(byX.length - 1, b)]!.x]);
  };

  // Current point (UX-04: the graph follows the video and the video follows the graph).
  const tNow = $derived(frameTime(ptsUs, clip, index));
  const here = $derived(mainPts.find((p) => p.frame === index) ?? null);
  const fmt = (v: number) => formatValue(v);
  /** Table values, rounded as chosen in Settings (FR-ANL-10). */
  const rounding = storedRounding();
  const cell = (v: number) => formatValue(v, rounding);
  const pointText = $derived(
    main ? (here ? t('analyse.point', { name: main.name, col: yCol, v: fmt(here.y), unit: colUnit(yCol) }) : t('analyse.noMark')) : t('analyse.noTrack'),
  );
  function step(d: 1 | -1 | 'first' | 'last') {
    const pts = [...mainPts].sort((a, b) => a.frame - b.frame);
    if (!pts.length) return;
    if (d === 'first') index = pts[0]!.frame;
    else if (d === 'last') index = pts.at(-1)!.frame;
    else {
      const next = d === 1 ? pts.find((p) => p.frame > index) : [...pts].reverse().find((p) => p.frame < index);
      if (next) index = next.frame;
    }
  }

  let tab = $state<'graph' | 'table'>('graph');
  let picked = $state<number | null>(null);
  let details = $state(false);
  let sf = $state(2);
  let columns = $state<ColumnId[]>(['t', 'x', 'y', 'vx', 'vy']);
  let columnsOpen = $state(false);
  /** A tapped point seeks the video; the selected-point card (Adjust, Delete) is for the
   *  selected track's points, so a tap on another track's point only seeks. */
  const seek = (f: number, seriesId: string) => {
    index = f;
    picked = seriesId === main?.id ? f : null;
    tab = 'graph';
  };
  const pickCurrent = () => {
    if (here) picked = here.frame;
  };

  const xUnitOnly = $derived(colUnit(xCol));
  const eqn = $derived.by(() => {
    if (!result) return '';
    const terms: string[] = [];
    for (let p = degree; p >= 0; p--) terms.push(`${LETTERS[degree - p]}${p >= 1 ? ` ${xCol}` : ''}${SUP[p]}`);
    return `${yCol} = ${terms.join(' + ')}`;
  });
  const params = $derived.by(() => {
    if (!result) return [];
    const out: { name: string; val: string; unit: string }[] = [];
    for (let p = degree; p >= 0; p--) {
      out.push({
        name: LETTERS[degree - p]!,
        val: formatPM(result.coefficients[p]!, result.uncertainties[p]!, sf),
        unit: unitText(coefficientDim(COLUMN_DIMS[yCol], COLUMN_DIMS[xCol], p), unit),
      });
    }
    return out;
  });
  // Residuals (point minus fit): off until asked for, then under the graph and as a table column.
  let showRes = $state(false);
  let resColumn = $state(false);
  const residualPoints = $derived(result ? inRange.map((p, i) => ({ x: p.x, r: result.residuals[i]!, frame: p.frame })) : []);
  const residualOf = $derived(new Map(residualPoints.map((p) => [p.frame, p.r])));
  const usesEstimate = $derived(!['t', 'x', 'y', 's'].includes(xCol) || !['t', 'x', 'y', 's'].includes(yCol));
  const estimatorText = $derived(t(estimator === 'central3' ? 'analyse.est3' : 'analyse.est5'));

  const tableFor = $derived(main ? tables.get(main.id) : undefined);
</script>

<section class="top" aria-label={t('analyse.graphAndVideo')}>
  <div class="now">
    <FrameThumb {source} {index} label={t('analyse.openVideo', { n: index })} onopen={() => ongotrack(index)} />
    <div class="nowtext">
      <span><b>{t('video.frame', { n: index })}</b> · {t('video.time', { t: tNow.toFixed(3) })}</span>
      <span class="muted2">{pointText}</span>
      {#if !cal}
        <button type="button" class="warn" onclick={ongoscale}>{t('analyse.pixels')}</button>
      {/if}
      {#if source.approximateTiming}
        <span class="approx" title={t('video.approxExplain')}>{t('video.approx')}</span>
      {/if}
    </div>
  </div>

  {#if tracks.length > 1}
    <div class="which" role="radiogroup" aria-label={t('analyse.trackPick')}>
      <span class="whichlab" aria-hidden="true">{t('analyse.trackPick')}</span>
      {#each tracks as tr (tr.id)}
        {@const st = trackStyle(tr)}
        <button type="button" class="chip" role="radio" aria-checked={tr.id === main?.id} tabindex={tr.id === main?.id ? 0 : -1} onclick={() => analyseTrack(tr.id)} onkeydown={radioKeys}>
          <svg width="14" height="14" viewBox="-7 -7 14 14" aria-hidden="true"><path d={markerPath(st.shape, 4.5)} fill="none" stroke={st.ink} stroke-width="2.2" /></svg>
          {tr.name}
        </button>
      {/each}
    </div>
  {/if}

  {#if tab === 'graph'}
  <div class="pickers">
    <label class="vh" for="an-y">{t('analyse.yAxis')}</label>
    <select id="an-y" class="pick" value={yCol} onchange={(e) => setAxes(xCol, e.currentTarget.value as ColumnId)}>
      {#each COLUMN_IDS as c}<option value={c}>{colLabel(c)}</option>{/each}
    </select>
    <span class="vs" aria-hidden="true">{t('analyse.vs')}</span>
    <label class="vh" for="an-x">{t('analyse.xAxis')}</label>
    <select id="an-x" class="pick" value={xCol} onchange={(e) => setAxes(e.currentTarget.value as ColumnId, yCol)}>
      {#each COLUMN_IDS as c}<option value={c}>{colLabel(c)}</option>{/each}
    </select>
    <label class="vh" for="an-fam">{t('analyse.model')}</label>
    <select id="an-fam" class="pick fam" value={family} onchange={(e) => setFamily(e.currentTarget.value as Family)}>
      {#each FAMILIES as f}<option value={f}>{t(`fit.${f}` as StringKey)}</option>{/each}
    </select>
  </div>

  {#if tracks.length > 1}
    <div class="series" role="group" aria-label={t('analyse.series')}>
      <span class="whichlab" aria-hidden="true">{t('analyse.alsoShow')}</span>
      {#each tracks.filter((x) => x.id !== main?.id) as tr (tr.id)}
        {@const st = trackStyle(tr)}
        <button type="button" class="chip" aria-pressed={series.some((s) => s.id === tr.id)} onclick={() => toggleTrack(tr.id)}>
          <svg width="14" height="14" viewBox="-7 -7 14 14" aria-hidden="true"><path d={markerPath(st.shape, 4.5)} fill="none" stroke={st.ink} stroke-width="2.2" /></svg>
          {tr.name}
        </button>
      {/each}
    </div>
  {/if}

  <Graph
    {series}
    xLabel={colLabel(xCol)}
    yLabel={colLabel(yCol)}
    {range}
    fit={result?.coefficients ?? null}
    frame={index}
    label={t('analyse.graphLabel', { y: colName(yCol), x: colName(xCol), name: main?.name ?? '', n: mainPts.length })}
    valueText={pointText}
    onseek={seek}
    onrange={setRange}
    onstep={step}
    onpick={pickCurrent}
    residuals={showRes && result ? residualPoints : null}
    residualLabel={t('analyse.resTitle', { unit: colUnit(yCol) })}
  />
  {#if showRes && result}
    <!-- The residual strip is drawn in the graph; this is its text alternative (NFR-A11Y-05). -->
    <p class="vh" aria-live="polite">{t('analyse.resLabel', { n: result.residuals.length, max: fmt(Math.max(...result.residuals.map(Math.abs))), unit: colUnit(yCol) })}</p>
  {/if}

  <div class="range">
    <div class="rangehead">
      <span><b>{t('analyse.range')}</b> {range ? `${fmt(range[0])}–${fmt(range[1])} ${xUnitOnly}` : t('analyse.rangeNotSet')}</span>
      <span class="muted2">{range ? t('analyse.points', { n: inRange.length }) : t('analyse.dragHint')}</span>
    </div>
    <div class="dr">
      <svg class="drbg" viewBox="0 0 {Math.max(1, byX.length - 1)} 44" preserveAspectRatio="none" aria-hidden="true">
        <rect x="0" y="20" width={Math.max(1, byX.length - 1)} height="4" fill="var(--line)" />
        {#if range && !emptyRange}<rect x={ia} y="10" width={Math.max(0.0001, ib - ia)} height="24" fill="var(--brand)" fill-opacity="0.12" />{/if}
        {#each byX as _, i}<rect x={i - 0.04} y="14" width="0.08" height="16" fill={range && !emptyRange && i >= ia && i <= ib ? 'var(--brand)' : 'var(--line-strong)'} />{/each}
      </svg>
      <input type="range" min="0" max={Math.max(1, byX.length - 1)} value={ia} disabled={byX.length < 2} aria-label={t('analyse.rangeStart')} aria-valuetext={byX[ia] ? `${fmt(byX[ia]!.x)} ${xUnitOnly}` : ''} oninput={(e) => { setHandle('a', +e.currentTarget.value); e.currentTarget.value = String(ia); }} />
      <input type="range" min="0" max={Math.max(1, byX.length - 1)} value={ib} disabled={byX.length < 2} aria-label={t('analyse.rangeEnd')} aria-valuetext={byX[ib] ? `${fmt(byX[ib]!.x)} ${xUnitOnly}` : ''} oninput={(e) => { setHandle('b', +e.currentTarget.value); e.currentTarget.value = String(ib); }} />
    </div>
  </div>
  {/if}
</section>

<section class="panel">
  <div role="tablist" aria-label={t('analyse.panel')} class="tabs">
    <button type="button" role="tab" id="tab-graph" aria-controls="panel-graph" aria-selected={tab === 'graph'} onclick={() => (tab = 'graph')}>{t('analyse.tabGraph')}</button>
    <button type="button" role="tab" id="tab-table" aria-controls="panel-table" aria-selected={tab === 'table'} onclick={() => (tab = 'table')}>{t('analyse.tabTable')}</button>
  </div>

  {#if tab === 'graph'}
    <div role="tabpanel" id="panel-graph" aria-labelledby="tab-graph" class="body">
      {#if picked !== null && main && mainPts.some((p) => p.frame === picked)}
        {@const p = mainPts.find((q) => q.frame === picked)!}
        <section class="card picked" aria-label={t('analyse.selected')}>
          <div class="row">
            <span class="grow"><b>{t('analyse.pickedTitle', { name: main.name, n: p.frame })}</b> · {colLabel(xCol)} = {fmt(p.x)} · {colLabel(yCol)} = {fmt(p.y)}</span>
            <button type="button" class="x" aria-label={t('analyse.close')} onclick={() => (picked = null)}>
              <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" aria-hidden="true"><path d="M6 6l12 12M18 6L6 18" /></svg>
            </button>
          </div>
          <div class="row">
            <button type="button" class="act pri" onclick={() => ongotrack(p.frame)}>{t('analyse.adjust')}</button>
            <button type="button" class="act" onclick={() => { ondeletemark(main.id, p.frame); picked = null; }}>{t('track.deleteMark')}</button>
          </div>
        </section>
      {/if}

      {#if result}
        <section class="card" aria-label={t('analyse.results')}>
          <div class="fithead">
            <!-- Fit quality stays in view (hard rule 7): R squared sits beside the equation. -->
            <div class="row between"><b class="eqn">{eqn}</b><span class="small r2"><i>R</i>² {result.rSquared > 0.999 ? result.rSquared.toFixed(5) : result.rSquared.toFixed(3)}</span></div>
            <div class="params">
              {#each params as q}<span class="pn">{q.name}</span><span class="pv">{q.val}</span><span class="pu">{q.unit}</span>{/each}
            </div>
          </div>
          <div class="foldrow">
            <button type="button" class="fold" aria-expanded={details} onclick={() => (details = !details)}>
              <span class="grow">{t('analyse.fitOver', { n: inRange.length, a: fmt(range![0]), b: fmt(range![1]), unit: xUnitOnly })} · {t('analyse.rms', { v: fmt(result.rms), unit: colUnit(yCol) })}</span>
              <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" class:flip={details}><path d="M6 9l6 6 6-6" /></svg>
            </button>
            <button type="button" class="restog" aria-pressed={showRes} aria-label={t('analyse.showResiduals')} onclick={() => (showRes = !showRes)}>{t('analyse.residuals')}</button>
          </div>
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
      {:else if attempt.failed}
        <p class="card warnbox">{t('analyse.failed', { model: t(`fit.${family}` as StringKey).toLowerCase() })}</p>
      {:else if tooFew}
        <p class="card warnbox">{t('analyse.tooFew', { model: t(`fit.${family}` as StringKey).toLowerCase(), need: degree + 2, n: inRange.length })}</p>
      {:else if mainPts.length === 0}
        <p class="card dashed">{t('analyse.empty', { y: colName(yCol), x: colName(xCol) })}</p>
      {:else}
        <p class="card dashed">{range ? t('analyse.pickModel', { n: inRange.length }) : t('analyse.howTo')}</p>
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
                  {#if resColumn}<td>{residualOf.has(f) ? cell(residualOf.get(f)!) : '\u2014'}</td>{/if}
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
  .top { padding: 8px 12px 4px; background: var(--surface); border-bottom: 1px solid var(--line); display: flex; flex-direction: column; gap: 6px; }
  .now { display: flex; align-items: center; gap: 10px; }
  .nowtext { flex: 1; min-width: 0; display: flex; flex-direction: column; gap: 1px; font-size: 0.875rem; }
  .muted2 { color: var(--muted); }
  .small { font-size: 0.8125rem; }
  .approx { align-self: flex-start; padding: 1px 8px; border-radius: 10px; background: var(--approx-bg); color: var(--approx-ink); font-size: 0.75rem; font-weight: 700; }
  .warn { align-self: flex-start; min-height: var(--tap); padding: 0; border: 0; background: none; color: var(--danger-ink); font-size: 0.8125rem; font-weight: 700; text-decoration: underline; text-align: left; }
  .pickers { display: flex; align-items: center; gap: 6px; }
  .pick { min-width: 0; flex: 1; height: var(--tap); border: 1px solid var(--line-strong); border-radius: 22px; padding: 0 8px; font-size: 0.875rem; background: var(--surface); color: var(--ink); }
  .pick.fam { flex: 1.2; }
  .vs { font-size: 0.8125rem; color: var(--muted); }
  .vh { position: absolute; width: 1px; height: 1px; overflow: hidden; clip: rect(0 0 0 0); white-space: nowrap; }
  .series { display: flex; align-items: center; gap: 6px; overflow-x: auto; }
  .chip { flex: none; display: flex; align-items: center; gap: 6px; min-height: var(--tap); padding: 0 10px; border-radius: 18px; border: 1px solid var(--line-strong); background: var(--surface); color: var(--ink); font-size: 0.8125rem; }
  .chip[aria-pressed='true'] { background: var(--info-bg); border-color: var(--brand); }
  .which { display: flex; align-items: center; gap: 6px; overflow-x: auto; }
  .whichlab { flex: none; font-size: 0.8125rem; font-weight: 600; color: var(--ink-2); }
  .chip[aria-checked='true'] { background: var(--brand); border-color: var(--brand); color: var(--on-brand); font-weight: 600; }
  .chip[aria-checked='true'] path { stroke: currentColor; }
  .range { display: flex; flex-direction: column; }
  .rangehead { display: flex; justify-content: space-between; gap: 8px; font-size: 0.8125rem; }
  .dr { position: relative; height: 44px; margin: 0 12px; }
  .drbg { position: absolute; left: 0; top: 0; width: 100%; height: 44px; }
  .dr input { position: absolute; left: -12px; top: 0; width: calc(100% + 24px); height: 44px; margin: 0; background: transparent; pointer-events: none; -webkit-appearance: none; appearance: none; }
  .dr input::-webkit-slider-runnable-track { background: transparent; height: 44px; }
  .dr input::-moz-range-track { background: transparent; }
  .dr input::-webkit-slider-thumb { pointer-events: auto; -webkit-appearance: none; appearance: none; width: 24px; height: 40px; margin-top: 2px; border-radius: 10px; background: var(--brand); border: 2px solid #fff; box-shadow: 0 1px 4px rgba(0, 0, 0, 0.3); cursor: ew-resize; }
  .dr input::-moz-range-thumb { pointer-events: auto; width: 20px; height: 36px; border-radius: 10px; background: var(--brand); border: 2px solid #fff; cursor: ew-resize; }
  .dr input:focus-visible::-webkit-slider-thumb { outline: 3px solid var(--accent); outline-offset: 2px; }

  /* At least room for the fit card's equation, parameters and R squared; on a short window the
     workspace scrolls rather than squeezing the results away (hard rule 7). */
  .panel { flex: 1; min-height: 196px; display: flex; flex-direction: column; }
  .tabs { flex: none; display: flex; background: var(--surface); border-bottom: 1px solid var(--line); padding: 0 8px; }
  .tabs button { flex: 1; min-height: var(--tap); border: 0; border-bottom: 3px solid transparent; background: transparent; font-size: 0.875rem; font-weight: 600; color: var(--muted); }
  .tabs button[aria-selected='true'] { color: var(--brand); border-bottom-color: var(--brand); }
  .body { flex: 1; min-height: 0; overflow: auto; padding: 8px 12px 16px; display: flex; flex-direction: column; gap: 8px; }
  .card { margin: 0; background: var(--surface); border: 1px solid var(--line); border-radius: 12px; overflow: hidden; }
  .card.dashed { padding: 12px; border-style: dashed; font-size: 0.9375rem; line-height: 1.4; }
  .warnbox { padding: 8px 10px; background: var(--warn-bg); border: 1px solid var(--warn-line); border-radius: 10px; color: var(--warn-ink); font-size: 0.875rem; line-height: 1.35; }
  .card.warnbox { padding: 12px; font-size: 0.9375rem; }
  .note { margin: 0 12px 8px; }
  .picked { padding: 10px 12px; border: 2px solid var(--brand); display: flex; flex-direction: column; gap: 8px; }
  .row { display: flex; align-items: center; gap: 6px; }
  .between { justify-content: space-between; }
  .grow { flex: 1; min-width: 0; }
  .x { width: var(--tap); height: var(--tap); margin: -8px -8px -8px 0; border: 0; background: none; color: var(--muted); display: grid; place-items: center; }
  .act { flex: 1; min-height: var(--tap); padding: 0 10px; border-radius: 10px; border: 1px solid var(--line-strong); background: var(--surface); color: var(--brand); font-size: 0.875rem; font-weight: 600; }
  .act.pri { background: var(--brand); border-color: var(--brand); color: var(--on-brand); }
  .act.narrow { flex: none; }
  .fithead { padding: 8px 12px 0; display: flex; flex-direction: column; gap: 4px; }
  .eqn { font-size: 0.9375rem; white-space: nowrap; }
  .r2 { font-weight: 600; white-space: nowrap; }
  .params { display: grid; grid-template-columns: auto 1fr auto; column-gap: 12px; row-gap: 1px; font-size: 0.875rem; align-items: baseline; }
  .pn { font-weight: 700; font-style: italic; }
  .pv { text-align: right; }
  .pu { font-size: 0.8125rem; color: var(--ink-2); min-width: 40px; }
  .foldrow { display: flex; align-items: center; gap: 6px; padding-right: 8px; }
  .fold { flex: 1; min-width: 0; display: flex; align-items: center; gap: 12px; min-height: var(--tap); padding: 0 12px; border: 0; background: transparent; font-size: 0.8125rem; color: var(--ink-2); text-align: left; }
  .restog { flex: none; min-height: 36px; padding: 0 12px; border-radius: 18px; border: 1px solid var(--line-strong); background: var(--surface); color: var(--brand); font-size: 0.8125rem; font-weight: 600; }
  .restog[aria-pressed='true'] { background: var(--brand); border-color: var(--brand); color: var(--on-brand); }
  .flip { transform: rotate(180deg); }
  .sfrow { display: flex; align-items: center; justify-content: space-between; gap: 8px; padding: 0 12px; }
  .explain { margin: 4px 12px 10px; line-height: 1.35; }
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
