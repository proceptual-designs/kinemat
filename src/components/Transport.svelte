<script lang="ts">
  /** Frame buttons under the video (UX-03): clip start, previous (repeats when held), play or
   *  pause, next (repeats when held), clip end. Shared by every step that shows the video. */
  import { t } from '../lib/i18n';
  import type { Clip } from '../lib/project/schema';
  import { holdRepeat, readyGate } from '../lib/ui/holdRepeat';
  import { MAX_WAIT_MS, playbackFrame } from '../lib/video/playback';

  let {
    ptsUs,
    clip,
    index = $bindable(0),
    playing = $bindable(false),
    speed = 0.5,
    stride = 1,
    min = 0,
    max,
    ready = () => true,
  }: {
    ptsUs: readonly number[];
    clip: Clip;
    index?: number;
    playing?: boolean;
    speed?: number;
    /** Frames per step button press: the clip's step size in the Track step. */
    stride?: number;
    min?: number;
    max?: number;
    /** Whether a frame is decoded and can be shown at once (the video source's `hasFrame`). */
    ready?: (index: number) => boolean;
  } = $props();

  const hi = $derived(max ?? ptsUs.length - 1);
  const step = (by: number) => (index = Math.max(min, Math.min(hi, index + by * stride)));
  // A held button (or key) moves on only once the frame on screen is decoded, so a slow decoder
  // never builds a queue of steps it then has to work through (on a 1 GB phone at 1080p one step
  // took 11.6 s after an 8 s hold). The first press always steps; see readyGate.
  const heldStep = (by: number) => {
    const go = readyGate(() => ready(index));
    return (repeat: boolean) => {
      if (go(repeat)) step(by);
    };
  };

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
    let heldSince = -1;
    const tick = (now: number) => {
      if (mine !== run) return;
      if (index !== shown || speed !== rate) {
        startPts = ptsUs[index]!;
        t0 = now;
        rate = speed;
        heldSince = -1;
      }
      const target = startPts + (now - t0) * 1000 * rate;
      let due = index;
      while (due < clip.end && ptsUs[due + 1]! <= target) due++;
      // Slow decoder: show the newest decoded frame and let the clock wait there (smooth, slower),
      // unless one frame has waited too long, then ask for the due frame directly.
      let f = playbackFrame(index, due, ready);
      if (f === index && due > index) {
        if (heldSince < 0) heldSince = now;
        if (now - heldSince > MAX_WAIT_MS) f = due;
      }
      if (f !== due) {
        startPts = ptsUs[f]!;
        t0 = now;
      }
      if (f !== index) heldSince = -1;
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

<div class="transport">
  <button type="button" class="fb" aria-label={t('video.toStart')} onclick={() => (index = Math.max(min, clip.start))}>
    <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M6 5v14" /><path d="M18 6l-9 6 9 6z" /></svg>
  </button>
  <button type="button" class="fb big" aria-label={t('video.prev')} aria-disabled={index <= min} use:holdRepeat={heldStep(-1)}>
    <svg width="26" height="26" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M15 5l-7 7 7 7" /></svg>
  </button>
  <button type="button" class="fb" aria-label={playing ? t('video.pause') : t('video.play')} onclick={togglePlay}>
    {#if playing}
      <svg width="22" height="22" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><rect x="6" y="5" width="4" height="14" /><rect x="14" y="5" width="4" height="14" /></svg>
    {:else}
      <svg width="22" height="22" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><path d="M8 5l11 7-11 7z" /></svg>
    {/if}
  </button>
  <button type="button" class="fb big" aria-label={t('video.next')} aria-disabled={index >= hi} use:holdRepeat={heldStep(1)}>
    <svg width="26" height="26" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M9 5l7 7-7 7" /></svg>
  </button>
  <button type="button" class="fb" aria-label={t('video.toEnd')} onclick={() => (index = Math.min(hi, clip.end))}>
    <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M18 5v14" /><path d="M6 6l9 6-9 6z" /></svg>
  </button>
</div>

<style>
  .transport { display: flex; justify-content: space-between; align-items: center; margin-top: 4px; }
  .fb {
    width: 48px; height: 48px; display: grid; place-items: center; padding: 0;
    border: 1px solid var(--line-strong); border-radius: var(--radius); background: var(--surface); color: var(--ink);
    touch-action: manipulation; user-select: none; -webkit-user-select: none;
  }
  .fb.big { width: 76px; height: 56px; background: var(--surface-2); }
  /* aria-disabled, not disabled: a disabled button would drop keyboard focus at the first or last frame. */
  .fb[aria-disabled='true'] { opacity: 0.4; }
</style>
