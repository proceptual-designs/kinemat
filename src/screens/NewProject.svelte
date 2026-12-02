<script lang="ts">
  /** New project (S2): choose a video, name the project and create it; or open a project file, or
   *  start from a sample (FR-PRJ-06), which open at once. On a computer a video or project file can
   *  also be dropped anywhere on the screen. */
  import { tick } from 'svelte';
  import AppMenu from '../components/AppMenu.svelte';
  import Sheet from '../components/Sheet.svelte';
  import { classifyDrop } from '../lib/app/dropped';
  import type { Library } from '../lib/app/library.svelte';
  import { SampleError, SAMPLES, type Sample } from '../lib/app/samples';
  import { t } from '../lib/i18n';
  import { cleanProjectName, MAX_PROJECT_NAME, nameFromFile } from '../lib/project/schema';
  import { routeHref } from '../lib/ui/route';
  import { VideoUnplayableError } from '../lib/video/probe';

  let {
    library,
    toast,
  }: { library: Library; toast: (text: string, undo?: () => void | Promise<void>) => void } = $props();

  let busy = $state<{ name: string; fraction: number } | null>(null);
  /** The name the student typed for the new project; blank: named after the video or sample. */
  let projectName = $state('');
  /** The video chosen (or dropped) but not yet made into a project: its name shows in the name
   *  box as the placeholder until Create project. */
  let chosen = $state<File | null>(null);
  let createButton = $state<HTMLButtonElement>();
  let videoInput = $state<HTMLInputElement>();
  let problem = $state('');
  const ready = $derived(library.status === 'ready' && busy === null);
  const canStore = $derived(ready && library.mediaProblem === '');

  async function run(name: string, work: (progress: (f: number) => void) => Promise<string | null>) {
    problem = '';
    busy = { name, fraction: 0 };
    try {
      const id = await work((f) => busy && (busy.fraction = f));
      if (id) location.hash = routeHref({ name: 'project', id });
    } catch (err) {
      if (!library.storageFull) problem = err instanceof VideoUnplayableError ? t('new.cannotPlay') : err instanceof Error ? err.message : String(err);
    } finally {
      busy = null;
    }
  }

  function chooseVideo(e: Event) {
    const input = e.currentTarget as HTMLInputElement;
    const file = input.files?.[0];
    input.value = '';
    if (file) pickVideo(file);
  }

  /** A video is held until Create project, so the student sees the name it will get. Focus goes to
   *  Create (no phone keyboard pops up), whose label names the file for screen readers. */
  function pickVideo(file: File) {
    problem = '';
    chosen = file;
    void tick().then(() => createButton?.focus());
  }

  function create() {
    const file = chosen;
    if (!file || !canStore) return;
    void run(cleanProjectName(projectName) || nameFromFile(file.name), (p) => library.createFromFile(file, p, projectName)).then(async () => {
      // Made (the screen has moved on) or failed (the message says why): choose again, with focus
      // on Choose a video rather than lost with the Create button.
      chosen = null;
      await tick();
      videoInput?.focus();
    });
  }

  function nameKey(e: KeyboardEvent & { currentTarget: HTMLInputElement }) {
    if (e.key !== 'Enter' || e.isComposing) return;
    if (chosen) create();
    else e.currentTarget.blur();
  }

  function chooseProjectFile(e: Event) {
    const input = e.currentTarget as HTMLInputElement;
    const file = input.files?.[0];
    input.value = '';
    if (file) openProjectFile(file);
  }

  function openProjectFile(file: File) {
    void run(file.name, async (p) => {
      const r = await library.importFile(file, p);
      if (!r.ok) {
        problem = r.message;
        return null;
      }
      if (r.needsVideo && !library.mediaProblem) toast(t('import.needsVideo'));
      return r.id;
    });
  }

  // Drag and drop (computers). Files dropped anywhere on the screen are taken, so a near miss
  // never makes the browser leave Kinemat to play the video.
  let dragging = $state(false);
  /** Only computers with a mouse or trackpad are told they can drop a file. */
  const finePointer = matchMedia('(pointer: fine)').matches;

  // Every drag from outside the page is taken, whatever it says it carries: a real drag of a video
  // from Explorer or Chrome's downloads can list a link or other types rather than "Files", and
  // one not taken is opened by the browser in a new tab. What arrived is sorted out on drop.
  // Drags that start on the page itself (an image, selected text) are left alone.
  let fromPage = false;
  // Enter and leave fire for every element crossed, so count them: the highlight holds steady
  // until the drag really leaves the window (some browsers give no relatedTarget on leave).
  let depth = 0;
  /** Text dragged onto the name box is the browser's to drop there, not a file for Kinemat. Only
   *  plain text counts: a drag from Chrome's downloads carries a link, and is taken as a file. */
  function textIntoField(e: DragEvent): boolean {
    const types = e.dataTransfer?.types ?? [];
    return e.target instanceof HTMLInputElement && e.target.id === 'new-name' && types.includes('text/plain') && !types.includes('Files') && !types.includes('text/uri-list');
  }
  function dragEnter(e: DragEvent) {
    if (textIntoField(e)) return;
    // A drag carrying files came from outside, whatever an earlier drag left behind (dragend
    // is not fired if the dragged element was removed mid-drag).
    if (e.dataTransfer?.types.includes('Files')) fromPage = false;
    if (fromPage) return;
    depth++;
    dragging = ready;
  }
  function dragOver(e: DragEvent) {
    if (fromPage) return;
    if (textIntoField(e)) {
      dragging = false;
      return;
    }
    e.preventDefault();
    if (e.dataTransfer) e.dataTransfer.dropEffect = ready ? 'copy' : 'none';
    dragging = ready;
  }
  function dragLeave(e: DragEvent) {
    if (fromPage || textIntoField(e)) return;
    depth = Math.max(0, depth - 1);
    if (depth === 0) dragging = false;
  }
  function drop(e: DragEvent) {
    const own = fromPage;
    fromPage = false; // no drag outlives its drop
    if (own) return;
    if (textIntoField(e)) {
      depth = 0;
      dragging = false;
      return;
    }
    e.preventDefault();
    depth = 0;
    dragging = false;
    if (!ready) {
      if (busy) problem = t('new.dropBusy');
      return;
    }
    const files = e.dataTransfer?.files;
    if (!files || files.length === 0) {
      problem = t('new.dropNoFile');
      return;
    }
    const d = classifyDrop(files);
    if (d.kind === 'project') openProjectFile(d.file);
    else if (d.kind === 'video') {
      if (canStore) pickVideo(d.file);
      else problem = t('new.dropNoStorage');
    }
    else if (d.kind === 'none') problem = t('new.dropNotVideo');
  }

  function openSample(s: Sample) {
    const name = t(s.title);
    // A name typed for a chosen video belongs to that video: the sample keeps its own.
    const typed = chosen ? '' : projectName;
    chosen = null;
    void run(cleanProjectName(typed) || name, async (p) => {
      try {
        return await library.createFromSample(s.id, name, p, typed);
      } catch (err) {
        if (err instanceof SampleError) throw new Error(t(`sample.${err.reason}`));
        throw err;
      }
    });
  }
</script>

<svelte:window ondragstart={() => (fromPage = true)} ondragend={() => (fromPage = false)} ondragenter={dragEnter} ondragover={dragOver} ondragleave={dragLeave} ondrop={drop} />

<div class="page">
  <header class="topbar">
    <div class="topbar-start">
      <a class="icon-btn" href={routeHref({ name: 'home' })} aria-label={t('app.backToProjects')}>
        <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M15 5l-7 7 7 7" /></svg>
      </a>
      <h1>{t('new.title')}</h1>
    </div>
    <AppMenu />
    <div class="topbar-end"></div>
  </header>

  <main>
    {#if library.mediaProblem}<p class="problem" role="alert">{library.mediaProblem}</p>{/if}
    {#if problem}<p class="problem" role="alert">{problem}</p>{/if}

    <div class="field">
      <label class="lab" for="new-name">{t('new.name')}</label>
      <input id="new-name" class="text" type="text" maxlength={MAX_PROJECT_NAME} autocomplete="off" placeholder={chosen ? nameFromFile(chosen.name) : t('new.namePlaceholder')} enterkeyhint={chosen ? 'go' : 'done'} bind:value={projectName} onkeydown={nameKey} />
    </div>

    <label class="choose" class:disabled={!canStore} class:dragging>
      <span class="big" aria-hidden="true">
        <svg width="28" height="28" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><rect x="3" y="5" width="18" height="14" rx="2" /><path d="M7 5v14M17 5v14M3 9h4M3 15h4M17 9h4M17 15h4" /></svg>
      </span>
      {#if chosen}
        <span class="ct chosen">{chosen.name}</span>
        <span class="cs">{t('new.change')}</span>
      {:else}
        <span class="ct">{t('new.choose')}</span>
        {#if finePointer}<span class="cs">{t('new.dropHere')}</span>{/if}
        <span class="cs">{t('new.chooseHelp')}</span>
      {/if}
      <input class="visually-hidden" type="file" accept="video/*,.mov,.mp4,.webm" bind:this={videoInput} disabled={!canStore} onchange={chooseVideo} />
    </label>
    {#if chosen}
      <button type="button" class="create" bind:this={createButton} disabled={!canStore} aria-label={t('new.createLabel', { file: chosen.name })} onclick={create}>{t('new.create')}</button>
    {/if}
    <p class="tip">{t('new.tip')}</p>

    <label class="row" class:disabled={!ready}>
      <span class="ico blue" aria-hidden="true"><svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M3 7a2 2 0 0 1 2-2h4l2 2h8a2 2 0 0 1 2 2v8a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2z" /></svg></span>
      <span class="rt"><span class="rtt">{t('import.open')}</span><span class="rts">{t('new.openFileHelp')}</span></span>
      <input class="visually-hidden" type="file" accept=".kinemat,application/zip,application/vnd.kinemat+zip" disabled={!ready} onchange={chooseProjectFile} />
    </label>

    <section aria-labelledby="h-samp" class="samples">
      <h2 id="h-samp">{t('new.samples')}</h2>
      {#each SAMPLES as s (s.id)}
        <button type="button" class="row" disabled={!canStore} onclick={() => openSample(s)}>
          <span class="ico {s.tint}" aria-hidden="true"><svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d={s.icon} /></svg></span>
          <span class="rt"><span class="rtt">{t(s.title)}</span></span>
        </button>
      {/each}
      <p class="note">{t('sample.note')}</p>
    </section>
  </main>
</div>

<Sheet open={busy !== null} onclose={() => undefined} label={t('new.reading')} variant="dialog">
  <h2 class="sheet-title">{t('new.reading')}</h2>
  <div class="file">{busy?.name}</div>
  <div class="progress" role="progressbar" aria-label={t('new.reading')} aria-valuemin="0" aria-valuemax="100" aria-valuenow={Math.round((busy?.fraction ?? 0) * 100)}>
    <div style:width={`${Math.round((busy?.fraction ?? 0) * 100)}%`}></div>
  </div>
  <p class="small">{t('new.storedLocally')}</p>
</Sheet>

<style>
  .page { display: flex; flex-direction: column; min-height: 100dvh; max-width: 760px; margin: 0 auto; background: var(--page); }
  main { flex: 1; padding: 16px; display: flex; flex-direction: column; gap: 14px; }
  .problem { margin: 0; padding: 12px; border: 2px solid var(--danger); border-radius: var(--radius); background: var(--surface); font-size: 0.9375rem; line-height: 1.45; }
  .choose {
    display: flex; flex-direction: column; align-items: center; justify-content: center; gap: 10px; min-height: 170px; padding: 16px;
    border-radius: 16px; border: 2px dashed var(--line-strong); background: var(--surface); color: var(--ink); cursor: pointer; text-align: center;
  }
  .choose:focus-within { outline: 3px solid var(--accent); outline-offset: 2px; }
  /* A file is being dragged over the window: a solid border and tint, not colour alone. */
  .choose.dragging { border-style: solid; border-color: var(--brand); background: var(--info-bg); }
  .big { width: 56px; height: 56px; border-radius: 16px; background: var(--brand); color: var(--on-brand); display: grid; place-items: center; }
  .ct { font-size: 1.125rem; font-weight: 600; }
  .cs { font-size: 0.875rem; color: var(--muted); line-height: 1.4; }
  .field { display: flex; flex-direction: column; gap: 6px; }
  .lab { font-weight: 600; font-size: 0.9375rem; }
  .text { min-height: var(--tap); padding: 8px 12px; border: 1px solid var(--line-strong); border-radius: 10px; background: var(--surface); color: var(--ink); font: inherit; font-size: 1rem; }
  .chosen { overflow-wrap: anywhere; }
  .create {
    min-height: 56px; padding: 0 20px; border: none; border-radius: 12px; background: var(--brand); color: var(--on-brand);
    font: inherit; font-size: 1.0625rem; font-weight: 600; cursor: pointer;
  }
  .create:disabled { opacity: 0.55; cursor: default; }
  .tip { margin: 0; font-size: 0.875rem; line-height: 1.45; color: var(--muted); }
  .row {
    display: flex; align-items: center; gap: 12px; width: 100%; min-height: 56px; padding: 6px 10px; border-radius: 12px;
    border: 1px solid var(--line); background: var(--surface); color: var(--ink); text-align: left; cursor: pointer; font-size: 0.9375rem;
  }
  .row:focus-within { outline: 3px solid var(--accent); outline-offset: 2px; }
  .row:disabled, .disabled { opacity: 0.55; pointer-events: none; }
  .ico { width: 40px; height: 40px; border-radius: 10px; display: grid; place-items: center; flex: none; }
  .ico.blue { background: var(--info-bg); color: var(--brand); }
  .ico.orange { background: var(--tint-orange-bg); color: var(--tint-orange-ink); }
  .ico.green { background: var(--tint-green-bg); color: var(--tint-green-ink); }
  .ico.purple { background: var(--tint-purple-bg); color: var(--tint-purple-ink); }
  .rt { flex: 1; display: flex; flex-direction: column; }
  .rtt { font-weight: 600; }
  .rts { font-size: 0.8125rem; color: var(--muted); }
  .samples { display: flex; flex-direction: column; gap: 8px; }
  h2 { margin: 6px 0 0; font-size: 0.9375rem; font-weight: 600; color: var(--muted); }
  .note { margin: 0; font-size: 0.8125rem; color: var(--muted); line-height: 1.4; }
  .sheet-title { margin: 0; font-size: 1.125rem; }
  .file { font-size: 0.875rem; color: var(--muted); overflow-wrap: anywhere; }
  .progress { height: 10px; border-radius: 5px; background: var(--surface-2); overflow: hidden; }
  .progress div { height: 10px; background: var(--brand); border-radius: 5px; }
  .small { margin: 0; font-size: 0.8125rem; color: var(--muted); }
</style>
