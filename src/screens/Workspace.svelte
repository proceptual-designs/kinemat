<script lang="ts">
  /** Workspace: the video now opens and steps frame by frame (build step 2). The six steps'
   *  panels arrive in build steps 3 to 6. */
  import { onDestroy } from 'svelte';
  import FrameViewer from '../components/FrameViewer.svelte';
  import type { Library } from '../lib/app/library.svelte';
  import { t, type StringKey } from '../lib/i18n';
  import { routeHref } from '../lib/ui/route';
  import { openVideo } from '../lib/video/open';
  import type { FrameSource } from '../lib/video/types';

  let { library, id }: { library: Library; id: string } = $props();

  const steps: StringKey[] = ['step.clip', 'step.scale', 'step.axes', 'step.track', 'step.analyse', 'step.export'];
  let current = $state(0);
  const record = $derived(library.find(id));

  let source = $state<FrameSource | null>(null);
  let openError = $state('');
  let index = $state(0);
  let started = false;

  $effect(() => {
    if (library.status === 'ready' && !record) location.hash = routeHref({ name: 'home' });
  });

  $effect(() => {
    if (started || library.status !== 'ready' || !record) return;
    started = true;
    void openFor(record.project.id);
  });

  async function openFor(projectId: string) {
    const rec = library.find(projectId);
    if (!rec) return;
    try {
      const file = await library.mediaFile(rec.project.media.sha256);
      const s = await openVideo(file);
      source = s;
      // Store exact frame times the first time (DM-02); approximate ones are never stored as if exact.
      if (!s.approximateTiming && rec.project.media.ptsUs.length === 0) {
        const p = $state.snapshot(rec.project);
        await library.saveProject({
          ...p,
          media: { ...p.media, ptsUs: [...s.ptsUs], width: s.width, height: s.height, rotation: s.rotation },
          clip: { ...p.clip, start: 0, end: s.ptsUs.length - 1 },
        });
      }
    } catch (err) {
      openError = err instanceof Error ? err.message : String(err);
    }
  }

  onDestroy(() => source?.close());
</script>

<div class="app">
  <header>
    <a class="icon-btn" href={routeHref({ name: 'home' })} aria-label={t('app.backToProjects')}>
      <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M15 5l-7 7 7 7" /></svg>
    </a>
    <h1>{record?.project.name ?? ''}</h1>
  </header>

  <nav aria-label={t('step.steps')}>
    {#each steps as step, i}
      <button type="button" class:active={i === current} aria-current={i === current ? 'step' : undefined} onclick={() => (current = i)}>
        {i + 1}. {t(step)}
      </button>
    {/each}
  </nav>

  <main>
    {#if source}
      <FrameViewer {source} bind:index />
    {:else if openError}
      <p class="problem" role="alert">{openError}</p>
    {:else}
      <p class="opening" role="status">{t('video.opening')}</p>
    {/if}
    <p class="later">{t('workspace.placeholder')}</p>
  </main>
</div>

<style>
  .app { display: grid; grid-template-rows: auto auto 1fr; min-height: 100dvh; }
  header { display: flex; align-items: center; gap: 4px; height: 56px; padding: 0 4px; background: var(--brand); color: var(--on-brand); }
  h1 { margin: 0; font-size: 17px; font-weight: 600; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
  nav { display: flex; gap: 0.5rem; overflow-x: auto; padding: 0.5rem 1rem; background: var(--surface); border-bottom: 1px solid var(--line); }
  nav button { border: 1px solid var(--line); border-radius: 999px; padding: 0 1rem; background: var(--surface); color: var(--ink); white-space: nowrap; }
  nav button.active { background: var(--brand); color: var(--on-brand); border-color: var(--brand); }
  main { display: flex; flex-direction: column; }
  .opening { margin: 0; padding: 48px 16px; text-align: center; background: var(--video-bg); color: #cfd8de; }
  .problem { margin: 16px; padding: 12px; border: 2px solid var(--danger); border-radius: var(--radius); background: var(--surface); font-size: 15px; line-height: 1.45; }
  .later { margin: 16px; color: var(--muted); font-size: 14px; }
</style>
