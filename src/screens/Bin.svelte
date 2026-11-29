<script lang="ts">
  import Sheet from '../components/Sheet.svelte';
  import type { Library } from '../lib/app/library.svelte';
  import { formatBytes, relativeTime, t } from '../lib/i18n';
  import { daysLeft } from '../lib/storage/rules';
  import { routeHref } from '../lib/ui/route';

  let { library, toast }: { library: Library; toast: (text: string) => void } = $props();

  const now = Date.now();
  let confirming = $state(false);

  async function restore(id: string, name: string) {
    await library.restore(id);
    toast(t('toast.restored', { name }));
  }
</script>

<div class="screen">
  <header class="bar">
    <a class="icon-btn" href={routeHref({ name: 'home' })} aria-label={t('app.backToProjects')}>
      <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M15 5l-7 7 7 7" /></svg>
    </a>
    <h1>{t('bin.title')}</h1>
  </header>

  <main>
    <p class="explain">{t('bin.explain')}</p>

    {#if library.binned.length > 0}
      <ul>
        {#each library.binned as r (r.project.id)}
          <li>
            <div class="name">{r.project.name}</div>
            <div class="meta">
              {t('bin.daysLeft', { when: relativeTime(Date.parse(r.deletedAt!), now), days: daysLeft(r, now) })} · {formatBytes(r.project.media.bytes)}
            </div>
            <div class="row">
              <button type="button" class="btn-2 grow" aria-label={t('bin.restoreLabel', { name: r.project.name })} onclick={() => restore(r.project.id, r.project.name)}>{t('bin.restore')}</button>
              <button type="button" class="btn-2 grow danger" aria-label={t('bin.deleteNowLabel', { name: r.project.name })} onclick={() => library.deleteForGood([r.project.id])}>{t('bin.deleteNow')}</button>
            </div>
          </li>
        {/each}
      </ul>
    {:else}
      <div class="empty">
        <h2>{t('bin.empty.title')}</h2>
        <p>{t('bin.empty.body')}</p>
      </div>
    {/if}
  </main>

  {#if library.binned.length > 0}
    <div class="actions">
      <button type="button" class="btn-danger full" onclick={() => (confirming = true)}>{t('bin.emptyAll')}</button>
    </div>
  {/if}
</div>

<Sheet open={confirming} onclose={() => (confirming = false)} label={t('bin.emptyAll')} variant="dialog" role="alertdialog">
  <h2 class="title">
    {library.binned.length === 1 ? t('bin.confirm.titleOne') : t('bin.confirm.title', { count: library.binned.length })}
  </h2>
  <p class="body">{t('bin.confirm.body')} ({formatBytes(library.binBytes)})</p>
  <div class="row">
    <button type="button" class="btn-2 grow" onclick={() => (confirming = false)}>{t('menu.cancel')}</button>
    <button
      type="button"
      class="btn-danger solid grow"
      onclick={async () => {
        confirming = false;
        await library.emptyBin();
      }}>{t('bin.confirm.delete')}</button
    >
  </div>
</Sheet>

<style>
  .screen { min-height: 100dvh; display: flex; flex-direction: column; }
  .bar {
    height: 56px; display: flex; align-items: center; gap: 4px; padding: 0 4px;
    background: var(--bar); color: var(--on-bar);
  }
  h1 { margin: 0; font-size: 1.125rem; font-weight: 600; }
  main { flex: 1; padding: 12px 16px 16px; display: flex; flex-direction: column; gap: 12px; }
  .explain { margin: 0; font-size: 0.875rem; line-height: 1.45; color: var(--ink-2); }
  ul { margin: 0; padding: 0; list-style: none; display: flex; flex-direction: column; gap: 8px; }
  li { display: flex; flex-direction: column; gap: 6px; padding: 10px; border-radius: var(--radius); background: var(--surface); border: 1px solid var(--line); }
  .name { font-size: 1rem; font-weight: 600; }
  .meta { font-size: 0.8125rem; color: var(--muted); }
  .row { display: flex; gap: 8px; }
  .grow { flex: 1; }
  .danger { color: var(--danger-ink); border-color: var(--danger-line); }
  .empty { text-align: center; padding: 32px 12px; border-radius: 16px; border: 1px dashed var(--line-strong); background: var(--surface); }
  .empty h2 { margin: 0 0 6px; font-size: 1.0625rem; }
  .empty p { margin: 0; font-size: 0.875rem; color: var(--muted); }
  .actions { padding: 12px 16px calc(16px + env(safe-area-inset-bottom)); border-top: 1px solid var(--line); }
  .full { width: 100%; }
  .title { margin: 0; font-size: 1.125rem; }
  .body { margin: 0; font-size: 0.9375rem; line-height: 1.45; }
</style>
