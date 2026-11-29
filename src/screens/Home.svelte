<script lang="ts">
  import ProjectCard from '../components/ProjectCard.svelte';
  import Sheet from '../components/Sheet.svelte';
  import StorageMeter from '../components/StorageMeter.svelte';
  import type { Library } from '../lib/app/library.svelte';
  import AppIcon from '../components/AppIcon.svelte';
  import UpdateItems from '../components/UpdateItems.svelte';
  import { install } from '../lib/app/install.svelte';
  import { HELP_URL } from '../lib/app/links';
  import { APP_VERSION, applyUpdate, pwa } from '../lib/app/pwa.svelte';
  import { t } from '../lib/i18n';
  import type { ProjectRecord } from '../lib/storage/rules';
  import { routeHref } from '../lib/ui/route';

  let {
    library,
    toast,
  }: { library: Library; toast: (text: string, undo?: () => void | Promise<void>) => void } = $props();

  let now = $state(Date.now());
  let menuFor = $state<ProjectRecord | null>(null);
  let renaming = $state<ProjectRecord | null>(null);
  let renameValue = $state('');
  let busy = $state<{ name: string; fraction: number } | null>(null);
  let problem = $state('');

  const isIos =
    /iPad|iPhone|iPod/.test(navigator.userAgent) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
  let showIosHint = $state(isIos && !install.installed && localStorage.getItem('kinemat.iosHintDismissed') !== '1');
  let appMenu = $state(false);
  let chipMenu = $state(false);
  // The buttons the menus came from: on tablets and computers each menu drops down from its button.
  let appMenuButton: HTMLElement | undefined = $state();
  let chipButton: HTMLElement | undefined = $state();
  let menuButton: HTMLElement | null = $state(null);
  /** Open a menu with a fresh start: no update-check message left from last time. */
  function openMenu(which: 'app' | 'chip') {
    if (!pwa.checking) pwa.checked = null;
    if (which === 'app') appMenu = true;
    else chipMenu = true;
  }

  async function chooseProjectFile(e: Event) {
    const input = e.currentTarget as HTMLInputElement;
    const file = input.files?.[0];
    input.value = '';
    if (!file) return;
    problem = '';
    busy = { name: file.name, fraction: 0 };
    try {
      const r = await library.importFile(file, (f) => busy && (busy.fraction = f));
      if (!r.ok) {
        problem = r.message;
        return;
      }
      // Without video storage the workspace explains that; otherwise say the video is needed.
      if (r.needsVideo && !library.mediaProblem) toast(t('import.needsVideo'));
      location.hash = routeHref({ name: 'project', id: r.id });
    } catch (err) {
      if (!library.storageFull) problem = err instanceof Error ? err.message : String(err);
    } finally {
      busy = null;
      now = Date.now();
    }
  }

  /** Run a library action; a failure shows a message instead of failing silently. */
  async function attempt(fn: () => Promise<void>) {
    problem = '';
    try {
      await fn();
    } catch (err) {
      if (!library.storageFull) problem = t('error.generic', { detail: err instanceof Error ? err.message : String(err) });
    }
  }

  function del(r: ProjectRecord) {
    menuFor = null;
    return attempt(async () => {
      await library.moveToBin(r.project.id);
      toast(t('toast.deleted', { name: r.project.name }), () => attempt(() => library.restore(r.project.id)));
    });
  }

  function dup(r: ProjectRecord) {
    menuFor = null;
    return attempt(async () => {
      const name = await library.duplicate(r.project.id);
      if (name) toast(t('toast.duplicated', { name }));
    });
  }

  function startRename(r: ProjectRecord) {
    menuFor = null;
    renameValue = r.project.name;
    renaming = r;
  }

  async function saveRename(e: SubmitEvent) {
    e.preventDefault();
    const r = renaming;
    renaming = null;
    if (r) await attempt(() => library.rename(r.project.id, renameValue));
  }

</script>

<div class="screen">
  <header class="bar">
    <!-- The page heading is the app's name; the visible button is the Kinemat menu. -->
    <h1 class="visually-hidden">{t('app.name')}</h1>
    <button bind:this={appMenuButton} type="button" class="appmenu" aria-label={t('menu.app')} aria-haspopup="dialog" onclick={() => openMenu('app')}>
      <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" aria-hidden="true"><path d="M4 7h16M4 12h16M4 17h16" /></svg>
      <span>{t('app.name')}</span>
    </button>
    <span class="logo"><AppIcon size={30} /></span>
    <!-- One chip: it opens Offline and updates, or becomes Update now when a version is waiting,
         so an open menu stays attached to it when an update turns up. -->
    <button
      bind:this={chipButton}
      type="button"
      class="badge"
      class:pending={!pwa.offlineReady && !pwa.updateReady}
      class:update={pwa.updateReady}
      aria-label={pwa.updateReady ? t('chip.updateLabel') : undefined}
      aria-haspopup={pwa.updateReady ? undefined : 'dialog'}
      onclick={() => (pwa.updateReady ? applyUpdate() : openMenu('chip'))}
    >
      {#if pwa.updateReady}
        <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M20 12a8 8 0 1 1-2.3-5.7M20 4v5h-5" /></svg>
        {t('chip.update')}
      {:else}
        {#if pwa.offlineReady}
          <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M5 12l5 5 9-10" /></svg>
          {#if install.installed}<span class="short">{t('app.installed')}</span><span class="long">{t('app.installedOffline')}</span>{:else}{t('app.readyOffline')}{/if}
        {:else}
          <span class="short">{t('app.gettingReadyShort')}</span><span class="long">{t('app.gettingReady')}</span>{#if pwa.progress !== null}<span class="pct">&nbsp;{pwa.progress}%</span>{/if}
        {/if}
        <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M6 9l6 6 6-6" /></svg>
      {/if}
    </button>
  </header>

  <main>
    {#if showIosHint}
      <aside class="hint">
        <span>{t('home.iosHint')}</span>
        <button
          type="button"
          class="icon-btn"
          aria-label={t('home.dismissTip')}
          onclick={() => {
            showIosHint = false;
            localStorage.setItem('kinemat.iosHintDismissed', '1');
          }}
        >
          <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" aria-hidden="true"><path d="M6 6l12 12M18 6L6 18" /></svg>
        </button>
      </aside>
    {/if}

    {#if library.mediaProblem}
      <p class="problem" role="alert">{library.mediaProblem}</p>
    {/if}
    {#if problem}
      <p class="problem" role="alert">{problem}</p>
    {/if}

    {#if library.active.length > 0}
      <section aria-labelledby="h-proj" class="list">
        <h2 id="h-proj">{t('home.yourProjects')}</h2>
        {#each library.active as record (record.project.id)}
          <ProjectCard
            {record}
            {now}
            onmenu={(r, b) => {
              menuButton = b;
              menuFor = r;
            }}
          />
        {/each}
      </section>
    {:else if library.status === 'ready'}
      <section class="empty" aria-labelledby="h-empty">
        <h2 id="h-empty">{t('home.empty.title')}</h2>
        <p>{t('home.empty.body')}</p>
      </section>
    {/if}

    {#if library.binned.length > 0}
      <a class="bin-row" href={routeHref({ name: 'bin' })}>
        <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M4 7h16M10 11v6M14 11v6M6 7l1 13h10l1-13M9 7V4h6v3" /></svg>
        <span class="grow">{t('home.recentlyDeleted')}</span>
        <span class="count">{library.binned.length}</span>
      </a>
    {/if}

    <StorageMeter info={library.storage} />

    <p class="version">{t('update.version', { v: APP_VERSION })}</p>
  </main>

  <div class="actions">
    <a class="btn" href={routeHref({ name: 'new' })}>
      <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" aria-hidden="true"><path d="M12 5v14M5 12h14" /></svg>
      {t('home.newProject')}
    </a>
    <label class="btn-2" class:disabled={busy !== null || library.status !== 'ready'}>
      {t('import.open')}
      <input class="visually-hidden" type="file" accept=".kinemat,application/zip,application/vnd.kinemat+zip" disabled={busy !== null || library.status !== 'ready'} onchange={chooseProjectFile} />
    </label>
  </div>
</div>

<Sheet open={busy !== null} onclose={() => undefined} label={t('new.reading')} variant="dialog">
  <h2 class="sheet-title">{t('new.reading')}</h2>
  <div class="file">{busy?.name}</div>
  <div class="progress" role="progressbar" aria-label={t('new.reading')} aria-valuemin="0" aria-valuemax="100" aria-valuenow={Math.round((busy?.fraction ?? 0) * 100)}>
    <div style:width={`${Math.round((busy?.fraction ?? 0) * 100)}%`}></div>
  </div>
  <p class="small">{t('new.storedLocally')}</p>
</Sheet>

<Sheet open={menuFor !== null} onclose={() => (menuFor = null)} label={menuFor?.project.name ?? ''} anchor={menuButton}>
  {#if menuFor}
    {@const r = menuFor}
    <h2 class="sheet-title">{r.project.name}</h2>
    <a class="mi" href={routeHref({ name: 'project', id: r.project.id })} onclick={() => (menuFor = null)}>{t('menu.open')}</a>
    <button type="button" class="mi" onclick={() => startRename(r)}>{t('menu.rename')}</button>
    <button type="button" class="mi" onclick={() => dup(r)}><span class="grow">{t('menu.duplicate')}</span><span class="note">{t('menu.duplicateNote')}</span></button>
    <button type="button" class="mi danger" onclick={() => del(r)}><span class="grow">{t('menu.delete')}</span><span class="note">{t('menu.deleteNote')}</span></button>
    <button type="button" class="btn-2" data-sheet-close onclick={() => (menuFor = null)}>{t('menu.cancel')}</button>
  {/if}
</Sheet>

<Sheet open={renaming !== null} onclose={() => (renaming = null)} label={t('rename.title')}>
  <form onsubmit={saveRename} class="rename">
    <h2 class="sheet-title">{t('rename.title')}</h2>
    <label for="rename-input" class="small strong">{t('rename.label')}</label>
    <!-- svelte-ignore a11y_autofocus -->
    <input id="rename-input" bind:value={renameValue} maxlength="200" autofocus required />
    <div class="row">
      <button type="button" class="btn-2 grow" onclick={() => (renaming = null)}>{t('menu.cancel')}</button>
      <button type="submit" class="btn grow">{t('rename.save')}</button>
    </div>
  </form>
</Sheet>

<Sheet open={appMenu} onclose={() => (appMenu = false)} label={t('menu.app')} anchor={appMenuButton}>
  <h2 class="sheet-title menu-title"><AppIcon size={28} /> {t('app.name')}</h2>
  <a class="mi" href={routeHref({ name: 'settings' })} onclick={() => (appMenu = false)}>
    <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M4 7h10M18 7h2M4 17h4M12 17h8" /><circle cx="16" cy="7" r="2" /><circle cx="10" cy="17" r="2" /></svg>
    <span class="grow">{t('menu.settings')}</span>
  </a>
  <a class="mi" href={routeHref({ name: 'about' })} onclick={() => (appMenu = false)}>
    <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><circle cx="12" cy="12" r="9" /><path d="M12 11v6M12 7.5v.01" /></svg>
    <span class="grow">{t('menu.about')}</span>
  </a>
  <a class="mi" href={HELP_URL} target="_blank" rel="noopener noreferrer" onclick={() => (appMenu = false)}>
    <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M4 5h6a2 2 0 0 1 2 2v13a2 2 0 0 0-2-2H4zM20 5h-6a2 2 0 0 0-2 2v13a2 2 0 0 1 2-2h6z" /></svg>
    <span class="grow">{t('menu.help')}</span>
  </a>
  <UpdateItems onclose={() => (appMenu = false)} />
  <button type="button" class="btn-2" data-sheet-close onclick={() => (appMenu = false)}>{t('menu.close')}</button>
</Sheet>

<Sheet open={chipMenu} onclose={() => (chipMenu = false)} label={t('chip.menu')} anchor={chipButton}>
  <h2 class="sheet-title">{t('chip.title')}</h2>
  <p class="small">{pwa.offlineReady ? t('chip.ready') : t('chip.notYet')}</p>
  <UpdateItems onclose={() => (chipMenu = false)} />
  <button type="button" class="btn-2" data-sheet-close onclick={() => (chipMenu = false)}>{t('menu.close')}</button>
</Sheet>

<style>
  .screen { min-height: 100dvh; display: flex; flex-direction: column; }
  /* Menu on the left, the icon in the centre, the offline chip on the right. If the chip's label
     is long on a narrow phone, the icon gives way a little rather than overlapping. */
  .bar {
    position: sticky; top: 0; z-index: 1;
    height: 56px; display: grid; grid-template-columns: 1fr auto 1fr; align-items: center; gap: 8px; padding: 0 16px;
    background: var(--bar); color: var(--on-bar);
  }
  .appmenu { justify-self: start; }
  .logo { display: flex; }
  /* The narrowest phones (320 px: 288 px inside the bar) have no room for the centre icon. A container query, so it depends on the
     bar's own width. */
  .bar { container-type: inline-size; }
  @container (max-width: 315px) { .logo { display: none; } }
  .long { display: none; }
  @media (min-width: 600px) {
    .short { display: none; }
    .long { display: inline; }
  }
  .bar > .badge { grid-column: 3; justify-self: end; }
  /* The title button never shrinks; with the short chip labels, both fit a 320 px phone. */
  .appmenu { white-space: nowrap; }
  .appmenu {
    display: flex; align-items: center; gap: 10px; min-height: var(--tap); margin-left: -8px; padding: 0 8px;
    border: 0; border-radius: 10px; background: transparent; color: inherit; font: inherit; font-size: 1.1875rem; font-weight: 700; cursor: pointer;
  }
  .appmenu:hover { background: rgba(255, 255, 255, 0.1); }
  .badge {
    display: flex; align-items: center; gap: 6px; min-height: 32px; padding: 0 10px;
    border: 0; border-radius: 16px; background: rgba(255, 255, 255, 0.14); color: inherit; font: inherit; font-size: 0.8125rem; cursor: pointer;
    white-space: nowrap;
  }
  /* Touch target: the chip is 32 px tall but its tappable area reaches 44 px. */
  .badge { position: relative; }
  .badge::after { content: ''; position: absolute; inset: -6px 0; }
  .badge.update { background: var(--on-bar); color: var(--bar); font-weight: 700; }
  .version { margin: 8px 0 0; font-size: 0.8125rem; color: var(--muted); font-variant-numeric: tabular-nums; }
  .menu-title { display: flex; align-items: center; gap: 10px; }
  .grow { flex: 1; }
  .badge.pending { opacity: 0.85; }
  .pct { font-variant-numeric: tabular-nums; }
  main { flex: 1; padding: 12px 16px 16px; display: flex; flex-direction: column; gap: 14px; }
  .hint {
    display: flex; gap: 6px; align-items: flex-start; padding: 8px 4px 8px 12px; border-radius: var(--radius);
    background: var(--info-bg); border: 1px solid var(--info-line); font-size: 0.875rem; line-height: 1.4;
  }
  .hint span { flex: 1; padding-top: 4px; }
  .problem {
    margin: 0; padding: 12px; border-radius: var(--radius); border: 2px solid var(--danger);
    background: var(--surface); font-size: 0.9375rem; line-height: 1.45;
  }
  h2 { margin: 0; font-size: 0.9375rem; font-weight: 600; color: var(--muted); }
  .list { display: flex; flex-direction: column; gap: 8px; }
  .empty {
    display: flex; flex-direction: column; align-items: center; text-align: center; gap: 8px;
    padding: 28px 12px; border-radius: 16px; background: var(--surface); border: 1px dashed var(--line-strong);
  }
  .empty h2 { font-size: 1.125rem; color: var(--ink); }
  .empty p { margin: 0; font-size: 0.9375rem; color: var(--muted); }
  .bin-row {
    display: flex; align-items: center; gap: 12px; min-height: var(--tap); padding: 0 8px;
    border-radius: var(--radius); color: var(--ink-2); text-decoration: none; font-size: 0.9375rem;
  }
  .count { color: var(--muted); font-size: 0.875rem; }
  .grow { flex: 1; }
  .actions {
    position: sticky; bottom: 0; padding: 12px 16px calc(14px + env(safe-area-inset-bottom));
    background: var(--page); border-top: 1px solid var(--line);
  }
  .actions .btn { cursor: pointer; }
  .actions .btn:focus-within { outline: 3px solid var(--accent); outline-offset: 2px; }
  .disabled { opacity: 0.6; pointer-events: none; }
  .sheet-title { margin: 0; font-size: 1.125rem; color: var(--ink); }
  .file { font-size: 0.875rem; color: var(--muted); overflow-wrap: anywhere; }
  .progress { height: 10px; border-radius: 5px; background: var(--surface-2); overflow: hidden; }
  .progress div { height: 10px; background: var(--brand); border-radius: 5px; }
  .small { margin: 0; font-size: 0.8125rem; color: var(--muted); }
  .strong { font-weight: 600; color: var(--ink-2); }
  .mi {
    display: flex; align-items: center; gap: 14px; width: 100%; min-height: 52px; padding: 0 4px;
    border: 0; background: transparent; font-size: 1rem; color: var(--ink); text-align: left; text-decoration: none;
  }
  .mi .note { font-size: 0.8125rem; color: var(--muted); }
  .mi.danger { color: var(--danger-ink); }
  .rename { display: flex; flex-direction: column; gap: 10px; }
  .rename input {
    height: 48px; border: 2px solid var(--brand); border-radius: 10px; padding: 0 12px;
    font-size: 1rem; color: var(--ink); background: var(--surface);
  }
  .row { display: flex; gap: 8px; }
  .row .btn { min-height: var(--tap); }
</style>
