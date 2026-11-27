<script lang="ts">
  /** Placeholder workspace: the six steps arrive in build steps 2 to 6. */
  import type { Library } from '../lib/app/library.svelte';
  import { t, type StringKey } from '../lib/i18n';
  import { routeHref } from '../lib/ui/route';

  let { library, id }: { library: Library; id: string } = $props();

  const steps: StringKey[] = ['step.clip', 'step.scale', 'step.axes', 'step.track', 'step.analyse', 'step.export'];
  let current = $state(0);
  const record = $derived(library.find(id));

  $effect(() => {
    if (library.status === 'ready' && !record) location.hash = routeHref({ name: 'home' });
  });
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
    <section class="video" aria-label="Video">
      <p>{t('workspace.placeholder')}</p>
    </section>
  </main>
</div>

<style>
  .app { display: grid; grid-template-rows: auto auto 1fr; min-height: 100dvh; }
  header { display: flex; align-items: center; gap: 4px; height: 56px; padding: 0 4px; background: var(--brand); color: var(--on-brand); }
  h1 { margin: 0; font-size: 17px; font-weight: 600; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
  nav { display: flex; gap: 0.5rem; overflow-x: auto; padding: 0.5rem 1rem; background: var(--surface); border-bottom: 1px solid var(--line); }
  nav button { border: 1px solid var(--line); border-radius: 999px; padding: 0 1rem; background: var(--surface); color: var(--ink); white-space: nowrap; }
  nav button.active { background: var(--brand); color: var(--on-brand); border-color: var(--brand); }
  .video { display: grid; place-items: center; height: 100%; min-height: 40vh; padding: 16px; text-align: center; background: var(--video-bg); color: #cfd8de; }
</style>
