<script lang="ts" module>
  export interface MarkStrip {
    /** Colour for marked steps, dark enough for the light panel. */
    ink: string;
    marked: number[];
    gaps: number[];
    label: string;
  }
</script>

<script lang="ts">
  /** Frame readout, scrubber and frame buttons for steps after Clip: the clip is shown but not
   *  edited here. In the Track step the scrubber and buttons move by the clip's steps, and a mark
   *  strip shows which steps of the current track are marked and where the gaps are. */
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
    ready,
    stride = 1,
    min = 0,
    max,
    strip,
  }: {
    ptsUs: readonly number[];
    clip: Clip;
    index?: number;
    playing?: boolean;
    speed?: number;
    /** Whether a frame is decoded (see Transport). */
    ready?: (index: number) => boolean;
    stride?: number;
    min?: number;
    max?: number;
    strip?: MarkStrip;
  } = $props();

  const hi = $derived(max ?? ptsUs.length - 1);
  const span = $derived(Math.max(1, hi - min));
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
  <input type="range" {min} max={hi} step={stride} bind:value={index} aria-label={t('video.scrubber')} aria-valuetext={t('video.frame', { n: index })} />
  {#if strip}
    <svg class="strip" viewBox="0 0 {span + 1} 10" preserveAspectRatio="none" role="img" aria-label={strip.label}>
      <rect x="0" y="0" width={span + 1} height="10" fill="var(--surface-2)" />
      {#each strip.marked as f (f)}<rect x={f - min + 0.1} y="1" width={Math.max(0.8, stride * 0.8)} height="8" fill={strip.ink} />{/each}
      {#each strip.gaps as f (f)}<rect x={f - min + 0.1} y="1" width={Math.max(0.8, stride * 0.8)} height="8" fill="none" stroke="var(--danger)" stroke-width="1.2" vector-effect="non-scaling-stroke" />{/each}
      <rect x={index - min} y="0" width={Math.max(0.6, stride)} height="10" fill="var(--brand)" opacity="0.9" />
    </svg>
  {/if}
  <Transport bind:this={transport} {ptsUs} {clip} bind:index bind:playing {speed} {stride} {min} max={hi} {ready} />
</section>

<style>
  .bar { padding: 6px 12px 8px; background: var(--surface); border-bottom: 1px solid var(--line); display: flex; flex-direction: column; }
  .readout { display: flex; justify-content: space-between; font-size: 0.875rem; }
  .muted { color: var(--muted); }
  input { width: 100%; height: var(--tap); margin: 0; accent-color: var(--brand); }
  /* Inset by about half a thumb so the strip lines up with the scrubber's travel. */
  .strip { display: block; width: calc(100% - 16px); height: 10px; margin: -4px 8px 2px; }
</style>
