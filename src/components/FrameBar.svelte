<script lang="ts">
  /** Frame readout, scrubber and frame buttons for steps after Clip (Scale, Axes): the clip is
   *  shown but not edited here. */
  import { t } from '../lib/i18n';
  import { frameTime } from '../lib/project/clip';
  import type { Clip } from '../lib/project/schema';
  import Transport from './Transport.svelte';

  let {
    ptsUs,
    clip,
    index = $bindable(0),
    playing = $bindable(false),
    speed = 0.5,
  }: { ptsUs: readonly number[]; clip: Clip; index?: number; playing?: boolean; speed?: number } = $props();

  const last = $derived(ptsUs.length - 1);
  let transport: Transport | undefined = $state();
  export function togglePlay() {
    transport?.togglePlay();
  }
</script>

<section class="bar" aria-label={t('video.controls')}>
  <div class="readout">
    <span><b>{t('video.frame', { n: index })}</b> <span class="muted">{t('video.clipRange', { start: clip.start, end: clip.end })}</span></span>
    <span>{t('video.time', { t: frameTime(ptsUs, clip, index).toFixed(3) })}</span>
  </div>
  <input type="range" min="0" max={last} bind:value={index} aria-label={t('video.scrubber')} aria-valuetext={t('video.frame', { n: index })} />
  <Transport bind:this={transport} {ptsUs} {clip} bind:index bind:playing {speed} />
</section>

<style>
  .bar { padding: 6px 12px 8px; background: var(--surface); border-bottom: 1px solid var(--line); display: flex; flex-direction: column; }
  .readout { display: flex; justify-content: space-between; font-size: 14px; }
  .muted { color: var(--muted); }
  input { width: 100%; height: var(--tap); margin: 0; accent-color: var(--brand); }
</style>
