<script lang="ts">
  /** The workspace: header with save status, the six-step stepper, the video, and the current
   *  step's panel. The project autosaves about half a second after each change and at once when
   *  the tab is hidden or closed (FR-PRJ-02). */
  import { onDestroy } from 'svelte';
  import Stepper, { type StepId } from '../components/Stepper.svelte';
  import VideoCanvas from '../components/VideoCanvas.svelte';
  import type { Library } from '../lib/app/library.svelte';
  import { t } from '../lib/i18n';
  import { frameTime, normaliseClip } from '../lib/project/clip';
  import type { Project } from '../lib/project/schema';
  import { createAutosaver } from '../lib/storage/autosave';
  import { routeHref } from '../lib/ui/route';
  import { openVideo } from '../lib/video/open';
  import type { FrameSource } from '../lib/video/types';
  import ClipStep from '../steps/ClipStep.svelte';

  let { library, id }: { library: Library; id: string } = $props();

  const record = $derived(library.find(id));
  let project = $state<Project | null>(null);
  let source = $state<FrameSource | null>(null);
  let openError = $state('');
  let index = $state(0);
  let playing = $state(false);
  let step = $state<StepId>('clip');
  let saveState = $state<'saved' | 'saving' | 'failed'>('saved');
  let clipStep: ClipStep | undefined = $state();
  let started = false;

  const saver = createAutosaver<Project>((p) => library.saveProject(p), {
    onSaved: () => (saveState = saver.pending ? 'saving' : 'saved'),
    onError: () => (saveState = 'failed'),
  });

  /** Ptsus to use for timing: exact ones once stored, else the open source's (approximate) ones. */
  const ptsUs = $derived(project && project.media.ptsUs.length > 0 ? project.media.ptsUs : (source?.ptsUs ?? []));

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
      const s = await openVideo(file);
      source = s;
      const n = s.ptsUs.length;
      const firstOpen = project.media.ptsUs.length === 0;
      // Store exact frame times the first time (DM-02); approximate ones are never stored as if exact.
      if (firstOpen && !s.approximateTiming) {
        project.media = { ...project.media, ptsUs: [...s.ptsUs], width: s.width, height: s.height, rotation: s.rotation };
      }
      const clip = firstOpen && project.clip.end === 0 ? { ...project.clip, start: 0, end: n - 1 } : project.clip;
      project.clip = normaliseClip(clip, n);
      index = project.clip.start;
      changed();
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
    removeEventListener('pagehide', flush);
    document.removeEventListener('visibilitychange', onVisibility);
    flush();
    saver.dispose();
    source?.close();
  });

  const valueText = $derived(
    project ? `${t('video.frame', { n: index })}, ${t('video.time', { t: frameTime(ptsUs, project.clip, index).toFixed(3) })}` : '',
  );
  const done = $derived({ clip: !!project && project.media.ptsUs.length > 0 });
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
    <VideoCanvas {source} bind:index max={source.ptsUs.length - 1} {valueText} ontoggleplay={() => clipStep?.togglePlay()} />
    {#if step === 'clip'}
      <ClipStep bind:this={clipStep} {ptsUs} bind:clip={() => project!.clip, (c) => { project!.clip = c; changed(); }} bind:index bind:playing />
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
