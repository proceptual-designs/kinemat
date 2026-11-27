<script lang="ts">
  /** The video frame, upright, with the timing badge. Arrow keys step one frame, Home and End
   *  jump, Space plays (UX-07). The frame shown always matches `index` (FR-CLP-07). */
  import type { Snippet } from 'svelte';
  import { t } from '../lib/i18n';
  import { uprightSize } from '../lib/video/codecs';
  import { nominalFps } from '../lib/video/frameTable';
  import type { FrameSource } from '../lib/video/types';

  let {
    source,
    index = $bindable(0),
    min = 0,
    max,
    valueText,
    ontoggleplay,
    overlay,
    hint,
  }: {
    source: FrameSource;
    index?: number;
    min?: number;
    max: number;
    valueText: string;
    ontoggleplay?: () => void;
    /** Drawn over the frame; it sits beside (not inside) the focusable video, so its handles are
     *  not nested inside the slider. */
    overlay?: Snippet;
    /** A short instruction over the bottom of the video (Scale, Axes, Track). */
    hint?: string;
  } = $props();

  let canvas: HTMLCanvasElement | undefined = $state();
  let problem = $state('');
  const up = $derived(uprightSize(source.width, source.height, source.rotation));
  const fps = $derived(Math.round(nominalFps(source.ptsUs) * 100) / 100);
  let token = 0;

  $effect(() => {
    const i = index;
    const c = canvas;
    if (!c) return;
    const mine = ++token;
    source
      .getFrame(i)
      .then((bitmap) => {
        if (mine !== token) return;
        problem = '';
        draw(c, bitmap);
      })
      .catch((err: unknown) => {
        if (mine === token) problem = t('video.frameFailed', { detail: err instanceof Error ? err.message : String(err) });
      });
  });

  function draw(c: HTMLCanvasElement, bitmap: ImageBitmap) {
    if (c.width !== up.width || c.height !== up.height) {
      c.width = up.width;
      c.height = up.height;
    }
    const ctx = c.getContext('2d');
    if (!ctx) return;
    ctx.save();
    if (source.rotation === 90) {
      ctx.translate(up.width, 0);
      ctx.rotate(Math.PI / 2);
    } else if (source.rotation === 180) {
      ctx.translate(up.width, up.height);
      ctx.rotate(Math.PI);
    } else if (source.rotation === 270) {
      ctx.translate(0, up.height);
      ctx.rotate(-Math.PI / 2);
    }
    ctx.drawImage(bitmap, 0, 0, source.width, source.height);
    ctx.restore();
  }

  function onKey(e: KeyboardEvent) {
    if (e.key === 'ArrowRight') index = Math.min(max, index + 1);
    else if (e.key === 'ArrowLeft') index = Math.max(min, index - 1);
    else if (e.key === 'Home') index = min;
    else if (e.key === 'End') index = max;
    else if (e.key === ' ' && ontoggleplay) ontoggleplay();
    else return;
    e.preventDefault();
  }
</script>

<div class="stage">
  <div
    class="frame"
    tabindex="0"
    role="slider"
    aria-label={t('video.region')}
    aria-valuemin={min}
    aria-valuemax={max}
    aria-valuenow={index}
    aria-valuetext={valueText}
    onkeydown={onKey}
  >
    <canvas bind:this={canvas} width={up.width} height={up.height} aria-hidden="true"></canvas>
  </div>
  <span class="badge" class:approx={source.approximateTiming} title={source.approximateTiming ? t('video.approxExplain') : undefined}>
    {source.approximateTiming ? t('video.approx') : t('video.exact', { fps })}
  </span>
  {@render overlay?.()}
  {#if hint && !problem}<p class="hint">{hint}</p>{/if}
  {#if problem}<p class="problem" role="alert">{problem}</p>{/if}
</div>

<style>
  .stage { position: relative; height: 240px; background: var(--video-bg); overflow: hidden; }
  .frame { position: absolute; inset: 0; }
  .frame:focus-visible { outline-offset: -3px; }
  canvas { display: block; width: 100%; height: 100%; object-fit: contain; }
  .hint {
    position: absolute; left: 50%; bottom: 8px; transform: translateX(-50%); max-width: calc(100% - 24px); margin: 0;
    padding: 5px 12px; border-radius: 14px; background: rgba(0, 0, 0, 0.65); color: #fff;
    font-size: 13px; line-height: 1.3; text-align: center; pointer-events: none; width: max-content;
  }
  .badge {
    position: absolute; top: 8px; left: 8px; padding: 3px 10px; border-radius: 12px;
    background: rgba(0, 0, 0, 0.6); color: #e8eef2; font-size: 12px;
  }
  .badge.approx { background: #fff3dc; color: #7a4500; font-weight: 700; }
  .problem {
    position: absolute; left: 8px; right: 8px; bottom: 8px; margin: 0; padding: 8px 12px;
    border-radius: var(--radius); background: var(--surface); color: var(--ink); border: 2px solid var(--danger); font-size: 14px;
  }
  /* Wider screens: a bigger video, but always leaving room for the step controls below it
     (header, stepper and Clip controls take about 400 px). */
  @media (min-width: 600px) {
    .stage { height: clamp(240px, calc(100dvh - 400px), 56vw); }
  }
</style>
