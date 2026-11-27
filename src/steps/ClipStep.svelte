<script lang="ts">
  /** Clip step (FR-CLP-01 to -05): scrubber with start and end handles, frame stepping that
   *  repeats when held, playback at 0.1x to 1x, and a sheet for exact settings. */
  import Sheet from '../components/Sheet.svelte';
  import { t } from '../lib/i18n';
  import { changeClip, clipFrames, frameTime, recordedFps } from '../lib/project/clip';
  import type { Clip } from '../lib/project/schema';
  import { holdRepeat } from '../lib/ui/holdRepeat';

  let {
    ptsUs,
    clip = $bindable(),
    index = $bindable(0),
    playing = $bindable(false),
  }: { ptsUs: readonly number[]; clip: Clip; index?: number; playing?: boolean } = $props();

  const last = $derived(ptsUs.length - 1);
  const videoFps = $derived(Math.round(recordedFps(ptsUs) * 100) / 100);
  const fps = $derived(clip.fps ?? videoFps);
  const steps = $derived(clipFrames(clip).length);
  const lastStepFrame = $derived(clip.start + (clipFrames(clip).length - 1) * clip.step);
  const lengthS = $derived(frameTime(ptsUs, clip, lastStepFrame) - frameTime(ptsUs, clip, clip.start));
  const ends = $derived([
    { which: 'start' as const, value: clip.start },
    { which: 'end' as const, value: clip.end },
  ]);
  const pos = (v: number) => `calc(22px + (100% - 44px) * ${last > 0 ? v / last : 0})`;

  let sheetOpen = $state(false);
  let speed = $state(0.5);
  let fpsText = $state('');
  $effect(() => {
    fpsText = clip.fps === null ? '' : String(clip.fps);
  });

  function setClip(patch: Partial<Clip>) {
    const next = changeClip(clip, patch, ptsUs.length); // keeps t = 0 on its frame
    // A change that changes nothing must not save (and mark the project as edited).
    if (JSON.stringify(next) !== JSON.stringify(clip)) clip = next;
  }
  const setStart = (v: number) => setClip({ start: Math.min(v, clip.end - 2) });
  const setEnd = (v: number) => setClip({ end: Math.max(v, clip.start + 2) });
  const step = (by: number) => (index = Math.max(0, Math.min(last, index + by)));

  function commitFps() {
    const v = Number.parseFloat(fpsText.replace(',', '.'));
    setClip({ fps: fpsText.trim() === '' || !Number.isFinite(v) || v <= 0 ? null : Math.min(100_000, v) });
  }

  // Playback: show the frame due at (elapsed real time x speed); frames the decoder cannot keep up
  // with are skipped. Each run has its own token, so a quick pause and play never leaves two loops
  // running. If the student moves the playhead or changes the speed mid-play, timing restarts from
  // there instead of jumping.
  let raf = 0;
  let run = 0;
  function stopPlaying() {
    run++;
    cancelAnimationFrame(raf);
    playing = false;
  }
  export function togglePlay() {
    if (playing) {
      stopPlaying();
      return;
    }
    stopPlaying();
    if (index < clip.start || index >= clip.end) index = clip.start;
    playing = true;
    const mine = run;
    let startPts = ptsUs[index]!;
    let t0 = performance.now();
    let shown = index;
    let rate = speed;
    const tick = (now: number) => {
      if (mine !== run) return;
      if (index !== shown || speed !== rate) {
        startPts = ptsUs[index]!;
        t0 = now;
        rate = speed;
      }
      const target = startPts + (now - t0) * 1000 * rate;
      let f = index;
      while (f < clip.end && ptsUs[f + 1]! <= target) f++;
      index = shown = f;
      if (f >= clip.end) {
        stopPlaying();
        return;
      }
      raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick);
  }
  // Leaving the step stops playback, so coming back never shows Pause on a still video.
  $effect(() => () => stopPlaying());
</script>

<section class="controls" aria-label={t('clip.settings')}>
  <div class="readout">
    <span class="grow">
      <span><b>{t('video.frame', { n: index })}</b> <span class="muted">{t('video.of', { last })}</span></span>
      <span>{t('video.time', { t: frameTime(ptsUs, clip, index).toFixed(3) })}</span>
    </span>
    <button type="button" class="chip" aria-haspopup="dialog" aria-label={t('clip.chipLabel', { start: clip.start, end: clip.end, fps })} onclick={() => (sheetOpen = true)}>
      <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M4 5v14M20 5v14M4 12h16" /></svg>
      {t('clip.chip', { start: clip.start, end: clip.end, fps })}
    </button>
  </div>

  <div class="scrub">
    <svg class="scbg" viewBox="0 0 {Math.max(1, last)} 88" preserveAspectRatio="none" aria-hidden="true">
      <rect x={clip.start} y="4" width={clip.end - clip.start} height="82" fill="var(--brand)" fill-opacity="0.09" />
      <rect x="0" y="20" width={Math.max(1, last)} height="4" fill="var(--line)" />
      <rect x={clip.start} y="19" width={clip.end - clip.start} height="6" fill="var(--brand)" />
    </svg>
    <input class="ph" type="range" min="0" max={last} bind:value={index} aria-label={t('video.scrubber')} aria-valuetext={t('video.frame', { n: index })} />
    <!-- After clamping, put the thumb back where the clip really is (Svelte will not, if nothing changed). -->
    <input class="ch" type="range" min="0" max={last} value={clip.start} aria-label={t('clip.startHandle')} oninput={(e) => { setStart(+e.currentTarget.value); e.currentTarget.value = String(clip.start); }} />
    <input class="ch" type="range" min="0" max={last} value={clip.end} aria-label={t('clip.endHandle')} oninput={(e) => { setEnd(+e.currentTarget.value); e.currentTarget.value = String(clip.end); }} />
  </div>
  <div class="labels" aria-hidden="true">
    <span style:left={pos(clip.start)}>{t('clip.start')}</span>
    <span style:left={pos(clip.end)}>{t('clip.end')}</span>
  </div>

  <div class="transport">
    <button type="button" class="fb" aria-label={t('video.toStart')} onclick={() => (index = clip.start)}>
      <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M6 5v14" /><path d="M18 6l-9 6 9 6z" /></svg>
    </button>
    <button type="button" class="fb big" aria-label={t('video.prev')} aria-disabled={index <= 0} use:holdRepeat={() => step(-1)}>
      <svg width="26" height="26" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M15 5l-7 7 7 7" /></svg>
    </button>
    <button type="button" class="fb" aria-label={playing ? t('video.pause') : t('video.play')} onclick={togglePlay}>
      {#if playing}
        <svg width="22" height="22" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><rect x="6" y="5" width="4" height="14" /><rect x="14" y="5" width="4" height="14" /></svg>
      {:else}
        <svg width="22" height="22" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><path d="M8 5l11 7-11 7z" /></svg>
      {/if}
    </button>
    <button type="button" class="fb big" aria-label={t('video.next')} aria-disabled={index >= last} use:holdRepeat={() => step(1)}>
      <svg width="26" height="26" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M9 5l7 7-7 7" /></svg>
    </button>
    <button type="button" class="fb" aria-label={t('video.toEnd')} onclick={() => (index = clip.end)}>
      <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M18 5v14" /><path d="M6 6l9 6-9 6z" /></svg>
    </button>
  </div>
</section>

<p class="summary">
  {t('clip.summary', {
    n: steps,
    s: lengthS.toFixed(3),
    every: clip.step === 1 ? t('clip.everyFrame') : t('clip.everyN', { n: clip.step }),
    fps,
  })}{clip.fps !== null ? t('clip.byYou') : ''}
</p>

<Sheet open={sheetOpen} onclose={() => (sheetOpen = false)} label={t('clip.settings')}>
  <div class="sheet-head">
    <h2>{t('clip.settings')}</h2>
    <span class="muted small">{t('clip.nowOn', { n: index })}</span>
  </div>

  {#each ends as row (row.which)}
    <div role="group" aria-labelledby={`l-${row.which}`} class="field">
      <span id={`l-${row.which}`} class="lab">{t(row.which === 'start' ? 'clip.start' : 'clip.end')}</span>
      <div class="row">
        <div class="nudge">
          <button type="button" aria-label={t(row.which === 'start' ? 'clip.startEarlier' : 'clip.endEarlier')} onclick={() => (row.which === 'start' ? setStart(clip.start - 1) : setEnd(clip.end - 1))}>−</button>
          <input
            inputmode="numeric"
            aria-label={t(row.which === 'start' ? 'clip.startFrame' : 'clip.endFrame')}
            value={row.value}
            onchange={(e) => {
              const v = Number.parseInt(e.currentTarget.value, 10);
              if (Number.isFinite(v)) (row.which === 'start' ? setStart : setEnd)(v);
              e.currentTarget.value = String(row.which === 'start' ? clip.start : clip.end);
            }}
          />
          <button type="button" aria-label={t(row.which === 'start' ? 'clip.startLater' : 'clip.endLater')} onclick={() => (row.which === 'start' ? setStart(clip.start + 1) : setEnd(clip.end + 1))}>+</button>
        </div>
        <button type="button" class="use" onclick={() => (row.which === 'start' ? setStart(index) : setEnd(index))}>{t('clip.use', { n: index })}</button>
      </div>
    </div>
  {/each}
  <div class="muted small">{t('clip.length', { n: steps, s: lengthS.toFixed(3) })}</div>

  <div class="row between">
    <span class="lab">{t('clip.stepSize')} <span class="muted small">({clip.step === 1 ? t('clip.everyFrame') : t('clip.everyN', { n: clip.step })})</span></span>
    <div class="nudge">
      <button type="button" aria-label={t('clip.stepLess')} onclick={() => setClip({ step: clip.step - 1 })}>−</button>
      <output aria-live="polite">{clip.step}</output>
      <button type="button" aria-label={t('clip.stepMore')} onclick={() => setClip({ step: clip.step + 1 })}>+</button>
    </div>
  </div>

  <div class="field">
    <label class="lab" for="clip-fps">{t('clip.realFps')}</label>
    <input id="clip-fps" class="text" inputmode="decimal" placeholder={t('clip.fromVideo', { fps: videoFps })} bind:value={fpsText} onchange={commitFps} />
    <span class="muted small">{clip.fps === null ? t('clip.fpsHelp') : t('clip.fpsSet', { fps: clip.fps })}</span>
  </div>

  <div class="row between">
    <span class="lab">{t('clip.t0')} <span class="muted small">{t('clip.t0Now', { n: clip.start + clip.t0Step * clip.step })}</span></span>
    <button type="button" class="use" onclick={() => setClip({ t0Step: Math.max(0, Math.round((index - clip.start) / clip.step)) })}>{t('clip.use', { n: index })}</button>
  </div>

  <div class="row between" role="group" aria-labelledby="l-speed">
    <span class="lab" id="l-speed">{t('clip.speed')}</span>
    <div class="seg">
      {#each [0.1, 0.25, 0.5, 1] as s}
        <button type="button" aria-pressed={speed === s} onclick={() => (speed = s)}>{s}×</button>
      {/each}
    </div>
  </div>

  <button type="button" class="btn" onclick={() => (sheetOpen = false)}>{t('clip.done')}</button>
</Sheet>

<style>
  .controls { padding: 8px 12px 10px; background: var(--surface); border-bottom: 1px solid var(--line); display: flex; flex-direction: column; gap: 2px; }
  .readout { display: flex; align-items: center; gap: 8px; font-size: 14px; }
  .grow { flex: 1; display: flex; flex-direction: column; gap: 1px; }
  .muted { color: var(--muted); }
  .small { font-size: 13px; }
  .chip {
    min-height: var(--tap);
    display: flex; align-items: center; gap: 6px; padding: 0 12px; border-radius: 22px;
    border: 1px solid var(--line-strong); background: var(--surface); color: var(--brand); font-size: 14px; font-weight: 600; white-space: nowrap;
  }

  /* Thumbs have 44 px hit areas (hard rule 2), drawn smaller inside them. */
  .scrub { position: relative; height: 88px; }
  .scbg { position: absolute; left: 22px; top: 0; width: calc(100% - 44px); height: 88px; }
  .scrub input {
    position: absolute; left: 0; width: 100%; margin: 0; padding: 0; background: transparent;
    pointer-events: none; -webkit-appearance: none; appearance: none;
  }
  .scrub input::-webkit-slider-runnable-track { background: transparent; height: 100%; }
  .scrub input::-moz-range-track { background: transparent; }
  .scrub input:focus-visible { outline: none; }
  .ph { top: 0; height: 44px; }
  .ch { top: 44px; height: 44px; }
  .ph::-webkit-slider-thumb {
    pointer-events: auto; -webkit-appearance: none; appearance: none; width: 44px; height: 44px; margin-top: 0;
    border: 0; border-radius: 50%; box-sizing: border-box;
    background: radial-gradient(circle, var(--surface) 0 9px, var(--brand) 9.5px 13px, transparent 13.5px);
  }
  .ph::-moz-range-thumb {
    pointer-events: auto; width: 44px; height: 44px; border: 0; border-radius: 50%;
    background: radial-gradient(circle, var(--surface) 0 9px, var(--brand) 9.5px 13px, transparent 13.5px);
  }
  .ch::-webkit-slider-thumb {
    pointer-events: auto; -webkit-appearance: none; appearance: none; width: 44px; height: 44px; margin-top: 0;
    border: 0; box-sizing: border-box; cursor: ew-resize;
    background: linear-gradient(var(--brand), var(--brand)) center / 24px 38px no-repeat;
  }
  .ch::-moz-range-thumb {
    pointer-events: auto; width: 44px; height: 44px; border: 0; cursor: ew-resize;
    background: linear-gradient(var(--brand), var(--brand)) center / 24px 38px no-repeat;
  }
  .ph:focus-visible::-webkit-slider-thumb, .ch:focus-visible::-webkit-slider-thumb { outline: 3px solid var(--accent); outline-offset: 2px; }
  .ph:focus-visible::-moz-range-thumb, .ch:focus-visible::-moz-range-thumb { outline: 3px solid var(--accent); outline-offset: 2px; }

  .labels { position: relative; height: 16px; font-size: 12px; font-weight: 600; color: var(--brand); }
  .labels span { position: absolute; transform: translateX(-50%); }

  .transport { display: flex; justify-content: space-between; align-items: center; margin-top: 4px; }
  .fb {
    width: 48px; height: 48px; display: grid; place-items: center; padding: 0;
    border: 1px solid var(--line-strong); border-radius: var(--radius); background: var(--surface); color: var(--ink);
    touch-action: manipulation; user-select: none; -webkit-user-select: none;
  }
  .fb.big { width: 76px; height: 56px; background: var(--surface-2); }
  /* aria-disabled, not disabled: a disabled button would drop keyboard focus at the first or last frame. */
  .fb[aria-disabled='true'] { opacity: 0.4; }

  .summary { margin: 0; padding: 12px 16px; font-size: 14px; color: var(--ink-2); }

  .sheet-head { display: flex; align-items: baseline; justify-content: space-between; }
  h2 { margin: 0; font-size: 18px; }
  .field { display: flex; flex-direction: column; gap: 6px; }
  .lab { font-size: 13px; font-weight: 600; color: var(--ink-2); }
  .row { display: flex; align-items: center; gap: 8px; }
  .between { justify-content: space-between; }
  .nudge { display: flex; }
  .nudge button, .nudge input, .nudge output {
    width: 44px; height: 44px; display: grid; place-items: center; border: 1px solid var(--line-strong);
    background: var(--surface); color: var(--brand); font-size: 20px; font-weight: 600; padding: 0;
  }
  .nudge button:first-child { border-radius: 10px 0 0 10px; }
  .nudge button:last-child { border-radius: 0 10px 10px 0; }
  .nudge input, .nudge output { width: 64px; border-left: 0; border-right: 0; text-align: center; font-size: 17px; color: var(--ink); }
  .use {
    flex: 1; min-height: 44px; padding: 0 10px; border-radius: 10px; border: 1px solid var(--line-strong);
    background: var(--info-bg); color: var(--brand); font-size: 14px; font-weight: 600; white-space: nowrap;
  }
  .between .use { flex: none; }
  .text { height: 44px; border: 1px solid var(--line-strong); border-radius: 10px; padding: 0 10px; font-size: 16px; background: var(--surface); color: var(--ink); }
  .seg { display: flex; }
  .seg button { min-width: 44px; height: 44px; border: 1px solid var(--line-strong); background: var(--surface); color: var(--ink); margin-left: -1px; font-size: 14px; }
  .seg button:first-child { border-radius: 10px 0 0 10px; margin-left: 0; }
  .seg button:last-child { border-radius: 0 10px 10px 0; }
  .seg button[aria-pressed='true'] { background: var(--brand); border-color: var(--brand); color: var(--on-brand); font-weight: 600; }
</style>
