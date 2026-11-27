<script lang="ts">
  /** The workspace: header with save status, the six-step stepper, the video, and the current
   *  step's panel. The project autosaves about half a second after each change and at once when
   *  the tab is hidden or closed (FR-PRJ-02). */
  import { onDestroy } from 'svelte';
  import AxesOverlay from '../components/AxesOverlay.svelte';
  import FrameBar from '../components/FrameBar.svelte';
  import ScaleOverlay from '../components/ScaleOverlay.svelte';
  import Stepper, { type StepId } from '../components/Stepper.svelte';
  import VideoCanvas from '../components/VideoCanvas.svelte';
  import { defaultCalibration, pixelsPerMetre } from '../lib/analysis/calibration';
  import type { Library } from '../lib/app/library.svelte';
  import { t } from '../lib/i18n';
  import { frameTime, normaliseClip } from '../lib/project/clip';
  import type { Axes, Calibration, Project } from '../lib/project/schema';
  import { createAutosaver } from '../lib/storage/autosave';
  import { routeHref } from '../lib/ui/route';
  import { alignToTimes } from '../lib/video/align';
  import { uprightSize } from '../lib/video/codecs';
  import { openVideo } from '../lib/video/open';
  import type { FrameSource } from '../lib/video/types';
  import AxesStep from '../steps/AxesStep.svelte';
  import ClipStep from '../steps/ClipStep.svelte';
  import ScaleStep from '../steps/ScaleStep.svelte';

  let { library, id }: { library: Library; id: string } = $props();

  const record = $derived(library.find(id));
  let project = $state<Project | null>(null);
  // Raw, not deep: the source and its frame times never need to be reactive proxies.
  let source = $state.raw<FrameSource | null>(null);
  let openError = $state('');
  let index = $state(0);
  let playing = $state(false);
  let step = $state<StepId>('clip');
  let saveState = $state<'saved' | 'saving' | 'failed'>('saved');
  let clipStep: ClipStep | undefined = $state();
  let frameBar: FrameBar | undefined = $state();
  let speed = $state(0.5); // playback speed, shared by every step's frame buttons
  let snap = $state(false); // snap the axis angle to 5 degrees on request (FR-CAL-02); a working setting, not saved
  let axesVisited = $state(false);
  $effect(() => {
    if (step === 'axes') axesVisited = true;
  });
  /** Length and unit typed before the stick has been placed: kept here, not saved, so an untouched
   *  draft stick is never taken as the calibration (hard rule 7). */
  let draft = $state<Calibration | null>(null);
  let started = false;
  let destroyed = false;

  const saver = createAutosaver<Project>((p) => library.saveProject(p), {
    onSaved: () => (saveState = saver.pending ? 'saving' : 'saved'),
    onError: () => (saveState = 'failed'),
  });

  /** One frame table for counting, limits and timing: the source is aligned to the stored exact
   *  times when there are some, so its ptsUs are those times. */
  const ptsUs = $derived(source?.ptsUs ?? []);

  $effect(() => {
    if (library.status === 'ready' && !record) location.hash = routeHref({ name: 'home' });
  });

  $effect(() => {
    if (started || library.status !== 'ready' || !record) return;
    started = true;
    project = $state.snapshot(record.project) as Project;
    void openSource();
  });

  async function openSource() {
    if (!project) return;
    try {
      const file = await library.mediaFile(project.media.sha256);
      const opened = await openVideo(file);
      if (destroyed) {
        opened.close(); // left before the video finished opening
        return;
      }
      const stored = project.media.ptsUs;
      let dirty = false;
      if (stored.length === 0 && !opened.approximateTiming) {
        // Store exact frame times the first time (DM-02); approximate ones are never stored as if exact.
        const old = project.media;
        project.media = { ...project.media, ptsUs: [...opened.ptsUs], width: opened.width, height: opened.height, rotation: opened.rotation };
        // The default origin was put at the centre of the size the probe saw; move it to the centre
        // of the upright frame, which is what overlays and marks use.
        const [ox, oy] = project.axes.origin;
        if (project.axes.angleDeg === 0 && ox === old.width / 2 && oy === old.height / 2) {
          const up = uprightSize(opened.width, opened.height, opened.rotation);
          project.axes = { ...project.axes, origin: [up.width / 2, up.height / 2] };
        }
        dirty = true;
      }
      // Exact stored times rule, even if this browser opened the video through the fallback.
      const s = alignToTimes(opened, project.media.ptsUs);
      source = s;
      const n = s.ptsUs.length;
      const before = JSON.stringify(project.clip);
      const clip = project.clip.end === 0 ? { ...project.clip, start: 0, end: n - 1 } : project.clip;
      project.clip = normaliseClip(clip, n);
      dirty ||= JSON.stringify(project.clip) !== before;
      index = project.clip.start;
      // Only save when something changed: just looking at a project must not mark it as edited.
      if (dirty) changed();
    } catch (err) {
      openError = err instanceof Error ? err.message : String(err);
    }
  }

  function changed() {
    if (!project) return;
    saveState = 'saving';
    saver.change($state.snapshot(project) as Project);
  }

  const flush = () => void saver.flush();
  const onVisibility = () => document.visibilityState === 'hidden' && flush();
  addEventListener('pagehide', flush);
  document.addEventListener('visibilitychange', onVisibility);
  onDestroy(() => {
    destroyed = true;
    removeEventListener('pagehide', flush);
    document.removeEventListener('visibilitychange', onVisibility);
    flush();
    saver.dispose();
    source?.close();
  });

  const valueText = $derived(
    project ? `${t('video.frame', { n: index })}, ${t('video.time', { t: frameTime(ptsUs, project.clip, index).toFixed(3) })}` : '',
  );
  /** Overlays, calibration and marks all use upright image pixels. */
  const up = $derived(source ? uprightSize(source.width, source.height, source.rotation) : { width: 1, height: 1 });
  /** The stick shown before the student sets one; it is saved only once they change it. */
  const cal = $derived(project?.calibration ?? draft ?? defaultCalibration(up.width, up.height));
  /** A stick end was placed: from now on the stick is the calibration. */
  const placeStick = (c: Calibration) => {
    project!.calibration = c;
    draft = null;
    changed();
  };
  /** Length or unit changed: saved once the stick has been placed, otherwise kept as a draft. */
  const setLength = (c: Calibration) => {
    if (project!.calibration) placeStick(c);
    else draft = c;
  };
  const setAxes = (a: Axes) => {
    project!.axes = a;
    changed();
  };
  // Axes are done once looked at (the centred, level default is a fine choice) or changed.
  const axesMoved = $derived(!!source && !!project && (project.axes.angleDeg !== 0 || Math.abs(project.axes.origin[0] - up.width / 2) > 0.5 || Math.abs(project.axes.origin[1] - up.height / 2) > 0.5));
  const done = $derived({ clip: !!project && project.media.ptsUs.length > 0, scale: pixelsPerMetre(project?.calibration) !== null, axes: !!source && (axesVisited || axesMoved) });
  const hint = $derived(step === 'scale' ? t('scale.hint') : step === 'axes' ? t('axes.hint') : undefined);
  const comingIn: Record<StepId, number> = { clip: 3, scale: 4, axes: 4, track: 5, analyse: 6, export: 7 };
</script>

<div class="app">
  <header>
    <a class="icon-btn" href={routeHref({ name: 'home' })} aria-label={t('app.backToProjects')}>
      <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M15 5l-7 7 7 7" /></svg>
    </a>
    <div class="title">
      <h1>{project?.name ?? record?.project.name ?? ''}</h1>
      <span class="status" role="status">{t(saveState === 'saved' ? 'save.saved' : saveState === 'saving' ? 'save.saving' : 'save.failed')}</span>
    </div>
  </header>

  <Stepper current={step} {done} onselect={(s) => (step = s)} />

  {#if source && project}
    <VideoCanvas {source} bind:index max={source.ptsUs.length - 1} {valueText} {hint} ontoggleplay={() => (step === 'clip' ? clipStep : frameBar)?.togglePlay()}>
      {#snippet overlay()}
        {#if step === 'scale'}
          <ScaleOverlay {cal} width={up.width} height={up.height} onchange={placeStick} />
        {:else if step === 'axes'}
          <AxesOverlay axes={project!.axes} cal={project!.calibration} width={up.width} height={up.height} {snap} onchange={setAxes} />
        {/if}
      {/snippet}
    </VideoCanvas>
    {#if step === 'clip'}
      <ClipStep bind:this={clipStep} {ptsUs} bind:clip={() => project!.clip, (c) => { project!.clip = c; changed(); }} bind:index bind:playing bind:speed />
    {:else if step === 'scale' || step === 'axes'}
      <FrameBar bind:this={frameBar} {ptsUs} clip={project.clip} bind:index bind:playing {speed} />
      {#if step === 'scale'}
        <ScaleStep {cal} set={!!project.calibration} onchange={setLength} />
      {:else}
        <AxesStep axes={project.axes} bind:snap onchange={setAxes} />
      {/if}
    {:else}
      <p class="later">{t('step.comingIn', { n: comingIn[step] })}</p>
    {/if}
  {:else if openError}
    <p class="problem" role="alert">{openError}</p>
  {:else}
    <p class="opening" role="status">{t('video.opening')}</p>
  {/if}
</div>

<style>
  .app { display: flex; flex-direction: column; min-height: 100dvh; max-width: 760px; margin: 0 auto; background: var(--page); }
  header { display: flex; align-items: center; gap: 4px; height: 56px; padding: 0 4px; background: var(--brand); color: var(--on-brand); }
  .title { flex: 1; min-width: 0; display: flex; flex-direction: column; padding-left: 2px; }
  h1 { margin: 0; font-size: 16px; font-weight: 600; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
  .status { font-size: 12px; opacity: 0.85; }
  .opening { margin: 0; padding: 48px 16px; text-align: center; background: var(--video-bg); color: #cfd8de; }
  .problem { margin: 16px; padding: 12px; border: 2px solid var(--danger); border-radius: var(--radius); background: var(--surface); font-size: 15px; line-height: 1.45; }
  .later { margin: 16px; color: var(--muted); font-size: 14px; }
</style>
