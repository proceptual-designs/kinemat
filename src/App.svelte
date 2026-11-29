<script lang="ts">
  import Sheet from './components/Sheet.svelte';
  import DiagOverlay from './components/DiagOverlay.svelte';
  import Toast, { type ToastMessage } from './components/Toast.svelte';
  import { afterPaint, diag, initDiag } from './lib/app/diag.svelte';
  import { Library } from './lib/app/library.svelte';
  import { formatBytes, t } from './lib/i18n';
  import { parseRoute } from './lib/ui/route';
  import Bin from './screens/Bin.svelte';
  import Home from './screens/Home.svelte';
  import NewProject from './screens/NewProject.svelte';
  import About from './screens/About.svelte';
  import Settings from './screens/Settings.svelte';
  import Workspace from './screens/Workspace.svelte';

  const library = new Library();
  initDiag();
  void library.init();
  // NFR-PERF-04: navigation start to a usable Home screen (painted).
  $effect(() => {
    if (library.status === 'ready' && !diag.startMs) afterPaint(0, (ms) => (diag.startMs = ms));
  });

  let route = $state(parseRoute(location.hash));
  $effect(() => {
    const onHash = () => (route = parseRoute(location.hash));
    addEventListener('hashchange', onHash);
    return () => removeEventListener('hashchange', onHash);
  });

  let message = $state<ToastMessage | null>(null);
  let nextId = 0;
  function toast(text: string, undo?: () => void | Promise<void>) {
    message = { id: ++nextId, text, undo };
  }
</script>

{#if library.status === 'error'}
  <main class="fatal" role="alert">
    <h1>{t('app.name')}</h1>
    <p>{library.errorText}</p>
  </main>
{:else if route.name === 'new'}
  <NewProject {library} {toast} />
{:else if route.name === 'about'}
  <About />
{:else if route.name === 'settings'}
  <Settings />
{:else if route.name === 'bin'}
  <Bin {library} {toast} />
{:else if route.name === 'project'}
  <Workspace {library} id={route.id} {toast} dismissToast={() => message?.undo && (message = null)} />
{:else}
  <Home {library} {toast} />
{/if}

<Toast {message} ondismiss={() => (message = null)} />
{#if diag.on}<DiagOverlay />{/if}

<Sheet open={library.storageFull !== null} onclose={() => (library.storageFull = null)} label={t('storage.full.title')} variant="dialog" role="alertdialog">
  <h2 class="title">{t('storage.full.title')}</h2>
  <p class="body">{t('storage.full.body', { name: library.storageFull?.name ?? '' })}</p>
  {#if library.binned.length > 0}
    <a class="btn-2" href="#/bin" onclick={() => (library.storageFull = null)}>
      <span class="grow">{t('storage.full.emptyBin')}</span><span class="note">{formatBytes(library.binBytes)}</span>
    </a>
  {/if}
  <button type="button" class="btn-2 plain" onclick={() => (library.storageFull = null)}>{t('storage.full.notNow')}</button>
</Sheet>

<style>
  .fatal { padding: 24px; max-width: 480px; margin: 0 auto; }
  .title { margin: 0; font-size: 1.125rem; }
  .body { margin: 0; font-size: 0.9375rem; line-height: 1.45; }
  .grow { flex: 1; text-align: left; }
  .note { font-weight: 400; color: var(--muted); }
  .plain { border: 0; color: var(--ink-2); }
</style>
