<script lang="ts">
  /** Export step (S6; FR-EXP-01 to -04, FR-PRJ-04, -05): CSV with a units row, copy the table,
   *  the graph as PNG or SVG, this frame with overlays, and the project as a `.kinemat` file
   *  (whole, or analysis only). Files go to the share sheet where there is one, else Downloads. */
  import Sheet from '../components/Sheet.svelte';
  import { COLUMN_IDS, trackTable, type ColumnId, type Estimator } from '../lib/analysis/columns';
  import { graphModel } from '../lib/analysis/graphModel';
  import { bundleFileName, writeBundle } from '../lib/export/bundle';
  import { tableRows, toClipboardText, toCsv } from '../lib/export/csv';
  import { graphSvg } from '../lib/export/graphSvg';
  import { frameImage, svgToPng } from '../lib/export/images';
  import { copyText, download, safeBase, shareFile, shareOrDownload, type ShareResult } from '../lib/export/share';
  import { ZipTooLargeError } from '../lib/export/zip';
  import { formatBytes, t } from '../lib/i18n';
  import type { Project } from '../lib/project/schema';
  import type { FrameSource } from '../lib/video/types';

  let {
    project,
    source,
    ptsUs,
    index,
    selected,
    estimator,
    hasVideo,
    getMedia,
    thumbnail,
    toast,
    onexported,
  }: {
    project: Project;
    source: FrameSource | null;
    ptsUs: readonly number[];
    index: number;
    selected: string | null;
    estimator: Estimator;
    hasVideo: boolean;
    getMedia: () => Promise<Blob>;
    thumbnail: Blob | null;
    toast: (text: string) => void;
    /** A file of project `id` was shared or saved, or its table copied (named, because a share
     *  sheet can finish after another project has opened). */
    onexported: (id: string) => void;
  } = $props();

  let sep = $state<',' | '\t'>(',');
  let columns = $state<ColumnId[]>(['x', 'y', 'vx', 'vy', 'ax', 'ay']);
  let chosen = $state<string[] | null>(null); // null: every track
  let sheet = $state(false);
  let busy = $state('');
  /** A prepared file whose share sheet the browser refused (the tap had expired): one more tap
   *  downloads it (what most students want here) or shares it. */
  let ready = $state<File | null>(null);
  let readyFrom = '';

  const trackIds = $derived(chosen ?? project.tracks.map((tr) => tr.id));
  const exportTracks = $derived(project.tracks.filter((tr) => trackIds.includes(tr.id)));
  const base = $derived(safeBase(project.name));
  const named = () =>
    exportTracks.map((tr) => ({ name: tr.name, table: trackTable(tr, project.clip, ptsUs, project.axes, project.calibration, estimator) }));
  const rows = () => tableRows(named(), ['t', ...columns]);
  const analysisBytes = $derived(JSON.stringify(project).length + (thumbnail?.size ?? 0) + 300);

  async function run(file: string, make: () => Promise<Blob>, type?: string) {
    if (busy) return;
    busy = file;
    const id = project.id;
    try {
      const blob = await make();
      const r: ShareResult = await shareOrDownload(blob, file, type);
      if (r === 'retry') {
        ready = new File([blob], file, { type: type ?? blob.type });
        readyFrom = id;
      } else if (r !== 'cancelled') {
        toast(t(r === 'shared' ? 'export.shared' : 'export.saved', { file }));
        onexported(id);
      }
    } catch (err) {
      toast(err instanceof ZipTooLargeError ? t('export.tooLarge') : t('export.failed', { detail: err instanceof Error ? err.message : String(err) }));
    } finally {
      busy = '';
    }
  }

  const csv = () => run(`${base}.${sep === ',' ? 'csv' : 'tsv'}`, async () => new Blob([toCsv(rows(), sep)], { type: sep === ',' ? 'text/csv' : 'text/tab-separated-values' }));
  async function copy() {
    const id = project.id;
    const ok = await copyText(toClipboardText(rows()));
    toast(t(ok ? 'export.copied' : 'export.copyFailed'));
    if (ok) onexported(id);
  }
  const model = () => graphModel({ tracks: project.tracks, clip: project.clip, ptsUs, axes: project.axes, cal: project.calibration, graph: project.graphs[0], fits: project.fits, selected, estimator });
  /** The project's name, and the track's when the graph shows only one. */
  const title = (m: ReturnType<typeof model>) => (m.series.length === 1 ? `${project.name}: ${m.series[0]!.name}` : project.name);
  /** As on screen: every shown track and its fit, in the saved pan and zoom window. */
  const svgText = () => {
    const m = model();
    return graphSvg(m, title(m), { view: project.graphs[0]?.view });
  };
  const graphPng = () => run(`${base} graph.png`, () => svgToPng(svgText()), 'image/png');
  const graphSvgFile = () => run(`${base} graph.svg`, async () => new Blob([svgText()], { type: 'image/svg+xml' }), 'image/svg+xml');
  const frame = () => run(`${base} frame ${index}.png`, () => frameImage(source!, index, project, ptsUs), 'image/png');
  const whole = () => run(bundleFileName(project, false), async () => writeBundle({ project, media: await getMedia(), thumbnail }));
  const analysis = () => run(bundleFileName(project, true), () => writeBundle({ project, thumbnail }));

  const colSummary = $derived(['t', ...columns].join(', '));
  const trackSummary = $derived(exportTracks.map((tr) => tr.name).join(', ') || '—');
  /** Times come from the stored frame times; a project never opened here with exact timing has none. */
  const noTimes = $derived(ptsUs.length === 0);
  const noData = $derived(exportTracks.length === 0 || noTimes);
  /** The graph shows the tracks shown in Analyse, whatever the CSV choice. */
  const noGraph = $derived(project.tracks.length === 0 || noTimes);
  async function shareReady() {
    const f = ready;
    ready = null;
    if (!f) return;
    const r = await shareFile(f);
    if (r === 'shared' || r === 'downloaded') {
      toast(t(r === 'shared' ? 'export.shared' : 'export.saved', { file: f.name }));
      onexported(readyFrom);
    }
  }
  function downloadReady() {
    const f = ready;
    ready = null;
    if (!f) return;
    download(f, f.name);
    toast(t('export.saved', { file: f.name }));
    onexported(readyFrom);
  }
</script>

<section class="list" aria-label={t('export.panel')} aria-busy={!!busy}>
  {#if busy}<p class="busy" role="status">{t('export.working', { file: busy })}</p>{/if}
  {#if ready}
    <div class="ready">
      <span role="status">{t('export.ready', { file: ready.name })}</span>
      <div class="row">
        <button type="button" class="go grow" aria-label={t('export.downloadNow', { file: ready.name })} disabled={!!busy} onclick={downloadReady}>{t('export.download')}</button>
        <button type="button" class="alt" aria-label={t('export.shareNow', { file: ready.name })} disabled={!!busy} onclick={shareReady}>{t('export.share')}</button>
      </div>
    </div>
  {/if}

  <div class="ex col">
    <div class="head">
      <span class="ico" aria-hidden="true"><svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><rect x="3" y="4" width="18" height="16" rx="2" /><path d="M3 10h18M3 15h18M9 4v16" /></svg></span>
      <span class="txt"><span class="t">{t('export.csv')}</span><span class="s">{noTimes ? t('export.noTimes') : noData ? t('export.noTracks') : t('export.csvWhat', { cols: colSummary, tracks: trackSummary })}</span></span>
    </div>
    <button type="button" class="link" aria-haspopup="dialog" disabled={project.tracks.length === 0} onclick={() => (sheet = true)}>{t('export.choose')}</button>
    <div class="row">
      <div class="seg" role="group" aria-label={t('export.separator')}>
        <button type="button" aria-pressed={sep === ','} onclick={() => (sep = ',')}>{t('export.comma')}</button>
        <button type="button" aria-pressed={sep === '\t'} onclick={() => (sep = '\t')}>{t('export.tab')}</button>
      </div>
      <button type="button" class="go" disabled={noData || !!busy} onclick={csv}>{t('export.shareSave')}</button>
    </div>
  </div>

  <button type="button" class="ex" disabled={noData || !!busy} onclick={copy}>
    <span class="ico" aria-hidden="true"><svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><rect x="8" y="8" width="12" height="12" rx="2" /><path d="M16 8V5a1 1 0 0 0-1-1H5a1 1 0 0 0-1 1v10a1 1 0 0 0 1 1h3" /></svg></span>
    <span class="txt"><span class="t">{t('export.copy')}</span><span class="s">{t('export.copyWhat')}</span></span>
  </button>

  <div class="ex">
    <span class="ico" aria-hidden="true"><svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M4 20V4M4 20h16" /><path d="M7 16c3-9 7-9 10 0" /></svg></span>
    <span class="txt"><span class="t" id="ex-graph">{t('export.graph')}</span><span class="s">{t('export.graphWhat')}</span></span>
    <div class="pair" role="group" aria-labelledby="ex-graph">
      <button type="button" class="go small" disabled={noGraph || !!busy} onclick={graphPng}>{t('export.png')}</button>
      <button type="button" class="go small" disabled={noGraph || !!busy} onclick={graphSvgFile}>{t('export.svg')}</button>
    </div>
  </div>

  <button type="button" class="ex" disabled={!source || !!busy} onclick={frame}>
    <span class="ico" aria-hidden="true"><svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><rect x="3" y="4" width="18" height="16" rx="2" /><circle cx="9" cy="10" r="2" /><path d="M21 17l-5-5-9 8" /></svg></span>
    <span class="txt"><span class="t">{t('export.frame')}</span><span class="s">{t('export.frameWhat', { n: index })}</span></span>
  </button>

  <button type="button" class="ex" disabled={!hasVideo || !!busy} onclick={whole}>
    <span class="ico" aria-hidden="true"><svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M3 7l9-4 9 4v10l-9 4-9-4z" /><path d="M3 7l9 4 9-4M12 11v10" /></svg></span>
    <span class="txt"><span class="t">{t('export.whole')}</span><span class="s">{hasVideo ? t('export.wholeWhat', { file: bundleFileName(project, false), size: formatBytes(project.media.bytes + analysisBytes) }) : t('export.fileNoVideo')}</span></span>
  </button>

  <button type="button" class="ex" disabled={!!busy} onclick={analysis}>
    <span class="ico" aria-hidden="true"><svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M6 3h9l4 4v14H6z" /><path d="M14 3v5h5M9 13h7M9 17h5" /></svg></span>
    <span class="txt"><span class="t">{t('export.analysis')}</span><span class="s">{t('export.analysisWhat', { file: bundleFileName(project, true), size: formatBytes(analysisBytes) })}</span></span>
  </button>
</section>

<Sheet open={sheet} onclose={() => (sheet = false)} label={t('export.columnsTitle')}>
  <h2>{t('export.columnsTitle')}</h2>
  <fieldset>
    <legend>{t('export.tracksLabel')}</legend>
    {#each project.tracks as tr (tr.id)}
      <label class="chk"><input type="checkbox" checked={trackIds.includes(tr.id)} onchange={(e) => (chosen = e.currentTarget.checked ? [...trackIds, tr.id] : trackIds.filter((x) => x !== tr.id))} />{tr.name}</label>
    {/each}
  </fieldset>
  <fieldset>
    <legend>{t('export.columnsLabel')}</legend>
    {#each COLUMN_IDS.filter((c) => c !== 't') as c}
      <label class="chk"><input type="checkbox" checked={columns.includes(c)} onchange={(e) => (columns = e.currentTarget.checked ? COLUMN_IDS.filter((x) => x === c || columns.includes(x)) : columns.filter((x) => x !== c))} />{c} <span class="muted">{t(`col.${c}`)}</span></label>
    {/each}
  </fieldset>
  <button type="button" class="btn" onclick={() => (sheet = false)}>{t('clip.done')}</button>
</Sheet>

<style>
  .list { flex: 1; min-height: 0; overflow: auto; padding: 12px 16px 16px; display: flex; flex-direction: column; gap: 8px; }
  .busy { margin: 0; font-size: 0.875rem; color: var(--ink-2); }
  .ready { display: flex; flex-direction: column; gap: 6px; padding: 10px 12px; border-radius: 12px; background: var(--info-bg); border: 1px solid var(--info-line); font-size: 0.875rem; }
  .ex {
    display: flex; align-items: center; gap: 12px; width: 100%; min-height: 60px; padding: 8px 12px; border-radius: 12px;
    border: 1px solid var(--line); background: var(--surface); color: var(--ink); text-align: left; font-size: 0.9375rem;
  }
  .ex.col { flex-direction: column; align-items: stretch; gap: 6px; }
  button.ex:disabled, .go:disabled { opacity: 0.5; }
  .head { display: flex; align-items: center; gap: 12px; }
  .ico { width: 36px; height: 36px; border-radius: 10px; background: var(--info-bg); color: var(--brand); display: grid; place-items: center; flex: none; }
  .txt { flex: 1; min-width: 0; display: flex; flex-direction: column; }
  .t { font-weight: 600; }
  .s { font-size: 0.8125rem; color: var(--muted); overflow-wrap: anywhere; }
  .row { display: flex; gap: 8px; align-items: center; }
  .seg { display: flex; flex: 1; }
  .seg button { flex: 1; min-height: var(--tap); border: 1px solid var(--line-strong); background: var(--surface); color: var(--ink); font-size: 0.875rem; }
  .seg button:first-child { border-radius: 10px 0 0 10px; }
  .seg button:last-child { border-radius: 0 10px 10px 0; border-left: 0; }
  .seg button[aria-pressed='true'] { background: var(--brand); border-color: var(--brand); color: var(--on-brand); font-weight: 600; }
  .go { min-height: var(--tap); padding: 0 16px; border-radius: 10px; border: 0; background: var(--brand); color: var(--on-brand); font-size: 0.875rem; font-weight: 600; }
  .go.small { padding: 0 12px; min-width: 56px; }
  .grow { flex: 1; }
  .alt { min-height: var(--tap); padding: 0 16px; border-radius: 10px; border: 1px solid var(--line-strong); background: var(--surface); color: var(--ink); font-size: 0.875rem; font-weight: 600; }
  .pair { display: flex; gap: 6px; }
  .link { align-self: flex-start; min-height: var(--tap); padding: 0; border: 0; background: none; color: var(--brand); font-size: 0.875rem; font-weight: 600; text-decoration: underline; }
  h2 { margin: 0; font-size: 1.125rem; }
  fieldset { border: 0; margin: 0; padding: 0; display: flex; flex-direction: column; }
  legend { font-size: 0.8125rem; font-weight: 600; color: var(--ink-2); padding: 0; margin-bottom: 2px; }
  .chk { display: flex; align-items: center; gap: 10px; min-height: var(--tap); font-size: 0.9375rem; }
  .chk input { width: 24px; height: 24px; margin: 0; accent-color: var(--brand); }
  .muted { color: var(--muted); font-size: 0.8125rem; }
</style>
