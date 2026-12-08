<script lang="ts">
  /** Track step panel (FR-TRK-01, -06, -07): the tracks (pick, add), Delete mark, Go to gap, and a
   *  sheet with the track's name, overlays, auto-advance, Fill gaps and Delete track. Marking
   *  itself happens on the video (TrackOverlay). */
  import Sheet from '../components/Sheet.svelte';
  import { t } from '../lib/i18n';
  import type { Clip, Track } from '../lib/project/schema';
  import { MARKER_SHAPES, MAX_TRACKS, TRACK_COLOURS, gapFrames, getMark, markedSteps, trackStyle } from '../lib/project/tracks';
  import { markerPath } from '../lib/ui/markers';


  let {
    tracks,
    selected = $bindable(),
    clip,
    frame,
    autoAdvance = $bindable(true),
    onadd,
    ondeletemark,
    ongoto,
    onrename,
    onrenametrack,
    onlook,
    onoverlay,
    oncentre,
    onfill,
    ondeletetrack,
    autoRunning = false,
    nextCheck,
    checkCount = 0,
    autoAllowed = false,
    mode = $bindable('hand'),
    trackerSize,
    trackerSide,
    trackerClamped = false,
    onsize,
    onstepauto,
    onall,
    onstopauto,
    oncheck,
  }: {
    tracks: Track[];
    selected: string | null;
    clip: Clip;
    frame: number;
    autoAdvance?: boolean;
    onadd: () => void;
    ondeletemark: () => void;
    ongoto: (frame: number) => void;
    onrename: (name: string) => void;
    /** Rename any track (from its chip: double-click, long press or F2). */
    onrenametrack: (id: string, name: string) => void;
    /** The selected track's colour or marker shape. */
    onlook: (look: { colour?: string; shape?: string }) => void;
    onoverlay: (key: keyof Track['overlays'], on: boolean) => void;
    oncentre: (on: boolean) => void;
    onfill: () => void;
    ondeletetrack: () => void;
    /** Autotrack (FR-TRK-09): a run is going. */
    autoRunning?: boolean;
    /** The next of the selected track's marks to check, and how many there are. */
    nextCheck?: number;
    checkCount?: number;
    /** Settings show the autotracker (FR-TRK-09); else every tap marks by hand. */
    autoAllowed?: boolean;
    /** What a tap on the video does: mark by hand, or place the autotracker. */
    mode?: 'hand' | 'auto';
    /** The tracker's size (object radius in image pixels). */
    trackerSize?: number;
    /** Side of the box the tracker matches, in image pixels (as drawn on the video). */
    trackerSide?: number;
    /** The box is drawn smaller than the slider's size: it must fit in the frame near the edge. */
    trackerClamped?: boolean;
    onsize: (r: number) => void;
    onstepauto: () => void;
    onall: () => void;
    onstopauto: () => void;
    oncheck: () => void;
  } = $props();

  const sel = $derived(tracks.find((tr) => tr.id === selected) ?? null);
  const gaps = $derived(sel ? gapFrames(sel, clip) : []);
  /** The next gap after the current frame, else the first. */
  const nextGap = $derived(gaps.find((f) => f > frame) ?? gaps[0]);
  const hasMark = $derived(!!sel && getMark(sel, frame) !== undefined);
  let open = $state(false);
  /** The tracker size help sheet. */
  let sizeHelp = $state(false);
  let name = $state('');
  $effect(() => {
    name = sel?.name ?? '';
  });

  const summary = (tr: Track) => {
    const n = markedSteps(tr, clip).length;
    const g = gapFrames(tr, clip).length;
    return g === 0 ? t('track.count', { n }) : g === 1 ? t('track.countGap', { n }) : t('track.countGaps', { n, g });
  };
  const overlayKeys = ['trail', 'velocity', 'acceleration'] as const;

  // Rename from the chip: a double-click, a long press (touch) or F2 opens a small rename box.
  let renaming = $state<Track | null>(null);
  let renameText = $state('');
  let renameInput: HTMLInputElement | undefined = $state();
  function startRename(tr: Track) {
    selected = tr.id;
    renaming = tr;
    renameText = tr.name;
  }
  function finishRename() {
    const v = renameText.trim();
    if (renaming && v) onrenametrack(renaming.id, v);
    renaming = null;
  }
  $effect(() => {
    if (renaming && renameInput) {
      renameInput.focus();
      renameInput.select();
    }
  });
  const HOLD_MS = 500;
  let hold: { timer: ReturnType<typeof setTimeout>; x: number; y: number; id: number } | null = null;
  let held = false; // a long press opened the rename box: the click that follows only selects
  // The box opens when the finger lifts after the hold, so that lift cannot land on (and close) it.
  let holdTrack: Track | null = null;
  function holdStart(e: PointerEvent, tr: Track) {
    if (e.pointerType === 'mouse') return;
    held = false;
    holdTrack = null;
    const timer = setTimeout(() => {
      hold = null;
      holdTrack = tr;
    }, HOLD_MS);
    hold = { timer, x: e.clientX, y: e.clientY, id: e.pointerId };
  }
  function holdMove(e: PointerEvent) {
    if (hold && e.pointerId === hold.id && Math.hypot(e.clientX - hold.x, e.clientY - hold.y) > 10) holdCancel();
  }
  function holdCancel() {
    if (hold) clearTimeout(hold.timer);
    hold = null;
    holdTrack = null;
  }
  function holdUp() {
    const tr = holdTrack;
    holdCancel();
    if (!tr) return;
    held = true; // the click that may follow only selects
    setTimeout(() => (held = false), 400);
    startRename(tr);
  }
  /** Arrow keys move along a row of swatches, as in any radio group. */
  function swatchKeys(e: KeyboardEvent) {
    const d = { ArrowRight: 1, ArrowDown: 1, ArrowLeft: -1, ArrowUp: -1 }[e.key];
    if (!d) return;
    e.preventDefault();
    const all = [...(e.currentTarget as HTMLElement).parentElement!.querySelectorAll<HTMLElement>('[role="radio"]')];
    const i = all.indexOf(e.currentTarget as HTMLElement);
    const next = all[(i + d + all.length) % all.length]!;
    next.click();
    next.focus();
  }
  const colourName = (name: string) => t(`colour.${name}` as Parameters<typeof t>[0]);
  const modes = ['hand', 'auto'] as const;
  /** Arrow keys move between the two modes, as in any radio group. */
  function modeKeys(e: KeyboardEvent) {
    const d = { ArrowRight: 1, ArrowDown: 1, ArrowLeft: -1, ArrowUp: -1 }[e.key];
    if (!d || autoRunning) return;
    e.preventDefault();
    mode = mode === 'hand' ? 'auto' : 'hand';
    (e.currentTarget as HTMLElement).parentElement!.querySelector<HTMLElement>(`[data-mode="${mode}"]`)?.focus();
  }
</script>

<section class="panel" aria-label={t('track.panel')}>
  <!-- Mark by hand | Autotrack (FR-TRK-09): what a tap on the video does, never in doubt. -->
  {#if autoAllowed}
    <div class="seg" role="radiogroup" aria-label={t('auto.mode')}>
      {#each modes as m (m)}
        <!-- aria-disabled during a run (not disabled), so focus stays put when a run starts. -->
        <button type="button" role="radio" data-mode={m} aria-checked={mode === m} tabindex={mode === m ? 0 : -1} aria-disabled={autoRunning} onclick={() => !autoRunning && (mode = m)} onkeydown={modeKeys}>
          {#if m === 'hand'}
            <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><circle cx="12" cy="12" r="3" /><path d="M12 3v4M12 17v4M3 12h4M17 12h4" /></svg>
          {:else}
            <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><rect x="5" y="5" width="14" height="14" rx="1" stroke-dasharray="3 2" /><circle cx="12" cy="12" r="2.5" /></svg>
          {/if}
          {t(m === 'hand' ? 'auto.modeHand' : 'auto.modeAuto')}
        </button>
      {/each}
    </div>
  {/if}
  <div class="row" role="group" aria-label={t('track.tracks')}>
    <div class="chips">
      {#each tracks as tr (tr.id)}
        {@const st = trackStyle(tr)}
        <button
          type="button"
          class="trk"
          aria-pressed={tr.id === selected}
          aria-label={`${tr.name}, ${summary(tr)}`}
          aria-describedby="trk-rename-how"
          onclick={() => {
            if (!held) selected = tr.id;
          }}
          ondblclick={() => startRename(tr)}
          onkeydown={(e) => e.key === 'F2' && (e.preventDefault(), startRename(tr))}
          onpointerdown={(e) => holdStart(e, tr)}
          onpointermove={holdMove}
          onpointerup={holdUp}
          onpointercancel={holdCancel}
          oncontextmenu={(e) => (hold || held) && e.preventDefault()}
        >
          <svg width="18" height="18" viewBox="-9 -9 18 18" aria-hidden="true"><path d={markerPath(st.shape, 6)} fill="none" stroke={st.ink} stroke-width="2.6" /></svg>
          <span class="name">{tr.name}</span><span class="count" aria-hidden="true">{summary(tr)}</span>
        </button>
      {/each}
    </div>
    <span id="trk-rename-how" class="vh">{t('track.renameHow')}</span>
    <button type="button" class="trk icon" aria-label={t('track.add')} aria-disabled={tracks.length >= MAX_TRACKS} onclick={() => tracks.length < MAX_TRACKS && onadd()}>
      <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" aria-hidden="true"><path d="M12 5v14M5 12h14" /></svg>
    </button>
    <button type="button" class="trk icon" aria-label={t('track.options')} aria-haspopup="dialog" aria-disabled={!sel} onclick={() => sel && (open = true)}>
      <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M4 7h9M17 7h3M4 17h3M11 17h9" /><circle cx="15" cy="7" r="2" /><circle cx="9" cy="17" r="2" /></svg>
    </button>
  </div>

  <div class="row">
    <button type="button" class="act" aria-disabled={!hasMark} onclick={() => hasMark && ondeletemark()}>
      <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M4 7h16M10 11v6M14 11v6M6 7l1 13h10l1-13M9 7V4h6v3" /></svg>
      {t('track.deleteMark')}
    </button>
    {#if nextGap !== undefined}
      <button type="button" class="act gap" onclick={() => ongoto(nextGap)}>{t('track.goToGap', { n: nextGap })}</button>
    {/if}
  </div>

  <!-- Autotrack mode: Step | All, and the tracker's size (FR-TRK-09). Stop shows while a run is
       going; Check, in both modes, while there are marks to check. -->
  {#if autoRunning}
    <div class="row">
      <button type="button" class="act stop" aria-label={t('auto.stopLabel')} onclick={onstopauto}>
        <svg width="16" height="16" viewBox="0 0 24 24" aria-hidden="true"><rect x="6" y="6" width="12" height="12" rx="2" fill="currentColor" /></svg>
        {t('auto.stop')}
      </button>
    </div>
  {:else if autoAllowed && mode === 'auto'}
    <div class="row" role="group" aria-label={t('auto.group')}>
      <button type="button" class="act" aria-label={sel ? t('auto.stepLabel', { name: sel.name }) : t('auto.step')} onclick={onstepauto}>
        <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M5 12h11M12 7l5 5-5 5M20 5v14" /></svg>
        {t('auto.step')}
      </button>
      <button type="button" class="act" aria-label={sel ? t('auto.allLabel', { name: sel.name }) : t('auto.all')} onclick={onall}>
        <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M3 12h18M7 8l-4 4 4 4M17 8l4 4-4 4" /></svg>
        {t('auto.all')}
      </button>
    </div>
    {#if trackerSize !== undefined}
      <div class="size">
        <label for="trk-size">{t('auto.size')}</label>
        <input id="trk-size" type="range" min="3" max="80" step="1" value={trackerSize} aria-valuetext={trackerSide ? t(trackerClamped ? 'auto.sizeEdge' : 'auto.sizeValue', { n: trackerSide }) : undefined} oninput={(e) => onsize(Number(e.currentTarget.value))} />
        <span class="sv">{trackerSide ? t(trackerClamped ? 'auto.sizeEdge' : 'auto.sizeValue', { n: trackerSide }) : ''}</span>
        <button type="button" class="help" aria-label={t('auto.sizeHelpLabel')} onclick={() => (sizeHelp = true)}>
          <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><circle cx="12" cy="12" r="9" /><path d="M9.5 9.5a2.5 2.5 0 1 1 3.5 2.3c-.6.3-1 .8-1 1.5V14" /><path d="M12 17h.01" /></svg>
        </button>
      </div>
    {/if}
  {/if}
  {#if nextCheck !== undefined && !autoRunning}
    <div class="row">
      <button type="button" class="act check" aria-label={t('auto.checkLabel', { n: nextCheck, c: checkCount })} onclick={oncheck}>{t('auto.check', { n: nextCheck })}</button>
    </div>
  {/if}
  <!-- Announced once at the start (not every frame); the end comes as a notice. -->
  <p class="vh" role="status">{autoRunning ? t('auto.running') : ''}</p>
</section>

<Sheet open={sizeHelp} onclose={() => (sizeHelp = false)} label={t('auto.sizeHelpTitle')}>
  <h2>{t('auto.sizeHelpTitle')}</h2>
  <ul class="tips">
    <li>{t('auto.sizeHelpFit')}</li>
    <li>{t('auto.sizeHelpPoint')}</li>
    <li>{t('auto.sizeHelpTurning')}</li>
    <li>{t('auto.sizeHelpCheck')}</li>
  </ul>
  <button type="button" class="btn" onclick={() => (sizeHelp = false)}>{t('clip.done')}</button>
</Sheet>

<Sheet {open} onclose={() => (open = false)} label={t('track.optionsTitle')} focusHeading>
  {#if sel}
    <h2>{t('track.optionsTitle')}</h2>
    <div class="field">
      <label class="lab" for="trk-name">{t('track.name')}</label>
      <input
        id="trk-name"
        class="text"
        maxlength="40"
        autocomplete="off"
        enterkeyhint="done"
        bind:value={name}
        onchange={() => name.trim() && name.trim() !== sel.name && onrename(name.trim())}
        onkeydown={(e) => {
          // Enter is Done: keep the name and close.
          if (e.key !== 'Enter' || e.isComposing) return;
          e.preventDefault();
          if (name.trim() && name.trim() !== sel.name) onrename(name.trim());
          open = false;
        }}
      />
    </div>
    <div class="field">
      <span class="lab" id="trk-colour">{t('track.colour')}</span>
      <div class="swatches" role="radiogroup" aria-labelledby="trk-colour">
        {#each TRACK_COLOURS as c (c.colour)}
          {@const on = c.colour.toLowerCase() === sel.colour.toLowerCase()}
          <button type="button" role="radio" class="sw" aria-checked={on} aria-label={colourName(c.name)} title={colourName(c.name)} onclick={() => !on && onlook({ colour: c.colour, shape: trackStyle(sel).shape })} tabindex={on ? 0 : -1} onkeydown={swatchKeys}>
            <span class="dot" style:background={c.colour}></span>
          </button>
        {/each}
      </div>
    </div>
    <div class="field">
      <span class="lab" id="trk-shape">{t('track.marker')}</span>
      <div class="swatches" role="radiogroup" aria-labelledby="trk-shape">
        {#each MARKER_SHAPES as shape (shape)}
          {@const on = trackStyle(sel).shape === shape}
          <button type="button" role="radio" class="sw" aria-checked={on} aria-label={t(`shape.${shape}` as Parameters<typeof t>[0])} onclick={() => !on && onlook({ shape })} tabindex={on ? 0 : -1} onkeydown={swatchKeys}>
            <svg width="22" height="22" viewBox="-11 -11 22 22" aria-hidden="true"><path d={markerPath(shape, 7)} fill="none" stroke={trackStyle(sel).ink} stroke-width="2.4" /></svg>
          </button>
        {/each}
      </div>
    </div>
    <div class="field">
      <span class="lab" id="trk-ov">{t('track.showFor', { name: sel.name })}</span>
      <div class="toggles" role="group" aria-labelledby="trk-ov">
        {#each overlayKeys as key}
          <button type="button" class="tog" aria-pressed={sel.overlays[key]} onclick={() => onoverlay(key, !sel.overlays[key])}>{t(`track.${key}`)}</button>
        {/each}
      </div>
    </div>
    {#if autoAllowed}
      <label class="chk"><input type="checkbox" checked={sel.centre === true} aria-describedby="trk-centre-note" onchange={(e) => oncentre(e.currentTarget.checked)} />{t('track.centre')}</label>
      <p class="note" id="trk-centre-note">{t('track.centreNote')}</p>
    {/if}
    <label class="chk"><input type="checkbox" bind:checked={autoAdvance} />{t('track.autoAdvance')}</label>
    {#if gaps.length}
      <button type="button" class="act" onclick={onfill}>{gaps.length === 1 ? t('track.fillOne') : t('track.fill', { n: gaps.length })}</button>
    {/if}
    <button type="button" class="act danger" onclick={() => { open = false; ondeletetrack(); }}>{t('track.deleteTrack', { name: sel.name })}</button>
    <button type="button" class="btn" onclick={() => (open = false)}>{t('clip.done')}</button>
  {/if}
</Sheet>

<Sheet open={renaming !== null} onclose={() => (renaming = null)} label={t('track.renameTitle')}>
  <form
    class="rename"
    onsubmit={(e) => {
      e.preventDefault();
      finishRename();
    }}
  >
    <label class="lab" for="trk-rename">{t('track.renameTitle')}</label>
    <input id="trk-rename" class="text" maxlength="40" autocomplete="off" enterkeyhint="done" bind:value={renameText} bind:this={renameInput} />
    <div class="row">
      <button type="button" class="act" onclick={() => (renaming = null)}>{t('menu.cancel')}</button>
      <button type="submit" class="btn grow">{t('clip.done')}</button>
    </div>
  </form>
</Sheet>

<style>
  .panel { padding: 10px 16px 12px; display: flex; flex-direction: column; gap: 8px; }
  .row { display: flex; gap: 6px; min-width: 0; }
  /* The two modes: one rounded bar, the chosen one filled, its name in words (not colour alone). */
  .seg { display: flex; border: 1px solid var(--line-strong); border-radius: 10px; overflow: hidden; }
  .seg button {
    flex: 1; min-height: var(--tap); display: inline-flex; align-items: center; justify-content: center; gap: 6px;
    border: 0; background: var(--surface); color: var(--ink); font: inherit; font-weight: 600;
  }
  .seg button + button { border-left: 1px solid var(--line-strong); }
  .seg button[aria-checked='true'] { background: var(--brand); color: var(--on-brand); }
  .seg button[aria-disabled='true'] { opacity: 0.6; }
  .chips { flex: 1; min-width: 0; display: flex; gap: 6px; overflow-x: auto; scrollbar-width: thin; }
  .trk {
    flex: none; display: flex; align-items: center; gap: 8px; min-height: var(--tap); padding: 0 10px; border-radius: 10px;
    border: 1px solid var(--line); background: var(--surface); color: var(--ink); font-size: 0.9375rem; text-align: left;
  }
  .trk[aria-pressed='true'] { border: 2px solid var(--brand); background: var(--info-bg); }
  .trk:not(.icon) { -webkit-touch-callout: none; user-select: none; -webkit-user-select: none; }
  .swatches { display: flex; flex-wrap: wrap; gap: 6px; }
  .sw { width: var(--tap); height: var(--tap); display: grid; place-items: center; padding: 0; border-radius: 10px; border: 1px solid var(--line-strong); background: var(--surface); }
  .sw[aria-checked='true'] { border: 3px solid var(--brand); }
  .dot { width: 24px; height: 24px; border-radius: 50%; border: 1px solid rgba(0, 0, 0, 0.35); }
  .rename { display: flex; flex-direction: column; gap: 10px; }
  .grow { flex: 1; }
  .trk.icon { width: var(--tap); padding: 0; justify-content: center; color: var(--brand); }
  .trk[aria-disabled='true'] { opacity: 0.45; }
  .name { font-weight: 600; max-width: 9em; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
  .count { font-size: 0.8125rem; color: var(--muted); white-space: nowrap; }
  .act {
    flex: 1; display: flex; align-items: center; justify-content: center; gap: 6px; min-height: var(--tap); padding: 0 10px;
    border-radius: 10px; border: 1px solid var(--line-strong); background: var(--surface); color: var(--brand); font-size: 0.875rem; font-weight: 600;
  }
  .act[aria-disabled='true'] { opacity: 0.45; }
  .act.gap, .act.danger { color: var(--danger-ink); border-color: var(--danger-line); }
  .act.stop { background: var(--brand); border-color: var(--brand); color: var(--on-brand); }
  .act.check { border-style: dashed; border-width: 2px; }
  /* Wraps on the narrowest phones or with large text, so the slider drops to a line of its own
     rather than pushing the page sideways. */
  .size { display: flex; flex-wrap: wrap; align-items: center; gap: 4px 10px; min-height: var(--tap); font-size: 0.875rem; color: var(--ink-2); }
  .size label { font-weight: 600; white-space: nowrap; }
  .size input { flex: 1 1 8rem; min-width: 0; height: var(--tap); margin: 0; accent-color: var(--brand); }
  .help { flex: none; width: var(--tap); height: var(--tap); padding: 0; border: 0; border-radius: 50%; background: transparent; color: var(--brand); display: grid; place-items: center; cursor: pointer; }
  .tips { margin: 0; padding-left: 1.2em; display: flex; flex-direction: column; gap: 8px; font-size: 0.9375rem; line-height: 1.45; }
  .sv { font-variant-numeric: tabular-nums; white-space: nowrap; min-width: 4.5em; text-align: right; }
  .vh { position: absolute; width: 1px; height: 1px; overflow: hidden; clip: rect(0 0 0 0); white-space: nowrap; }
  h2 { margin: 0; font-size: 1.125rem; }
  .field { display: flex; flex-direction: column; gap: 6px; }
  .lab { font-size: 0.8125rem; font-weight: 600; color: var(--ink-2); }
  .text { height: var(--tap); border: 1px solid var(--line-strong); border-radius: 10px; padding: 0 10px; font-size: 1rem; background: var(--surface); color: var(--ink); }
  .toggles { display: flex; gap: 6px; flex-wrap: wrap; }
  .tog { min-height: var(--tap); padding: 0 14px; border-radius: 22px; border: 1px solid var(--line-strong); background: var(--surface); color: var(--ink); font-size: 0.875rem; }
  .tog[aria-pressed='true'] { background: var(--brand); border-color: var(--brand); color: var(--on-brand); font-weight: 600; }
  .chk { display: flex; align-items: center; gap: 10px; min-height: var(--tap); font-size: 0.9375rem; }
  .chk input { width: 24px; height: 24px; margin: 0; accent-color: var(--brand); flex: none; }
  .note { margin: -6px 0 0 34px; font-size: 0.8125rem; color: var(--muted); }
</style>
