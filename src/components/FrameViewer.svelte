<script lang="ts">
  /** Shows one decoded frame, upright, with frame stepping (FR-CLP-01) and the timing source
   *  (rule 7: honest measurement). The full Clip step (scrubber, hold to repeat) is build step 3. */
  import { t } from '../lib/i18n';
  import { uprightSize } from '../lib/video/codecs';
  import { nominalFps } from '../lib/video/frameTable';
  import type { FrameSource } from '../lib/video/types';

  let { source, index = $bindable(0) }: { source: FrameSource; index?: number } = $props();

  let canvas: HTMLCanvasElement | undefined = $state();
  let problem = $state('');
  const last = $derived(source.ptsUs.length - 1);
  const up = $derived(uprightSize(source.width, source.height, source.rotation));
  const fps = $derived(Math.round(nominalFps(source.ptsUs) * 100) / 100);
  const seconds = $derived(((source.ptsUs[index] ?? 0) / 1e6).toFixed(3));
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

  function step(by: number) {
    index = Math.max(0, Math.min(last, index + by));
  }

  function onKey(e: KeyboardEvent) {
    if (e.key === 'ArrowRight') step(1);
    else if (e.key === 'ArrowLeft') step(-1);
    else if (e.key === 'Home') index = 0;
    else if (e.key === 'End') index = last;
    else return;
    e.preventDefault();
  }
</script>

<section class="viewer">
  <div
    class="stage"
    tabindex="0"
    role="slider"
    aria-label={t('video.region')}
    aria-valuemin={0}
    aria-valuemax={last}
    aria-valuenow={index}
    aria-valuetext={`${t('video.frame', { n: index })}, ${t('video.time', { t: seconds })}`}
    onkeydown={onKey}
  >
    <canvas bind:this={canvas} width={up.width} height={up.height} aria-hidden="true"></canvas>
    <span class="badge" class:approx={source.approximateTiming} title={source.approximateTiming ? t('video.approxExplain') : undefined}>
      {source.approximateTiming ? t('video.approx') : t('video.exact', { fps })}
    </span>
  </div>
  {#if problem}<p class="problem" role="alert">{problem}</p>{/if}
  <div class="controls">
    <button type="button" class="step" aria-label={t('video.prev')} disabled={index <= 0} onclick={() => step(-1)}>
      <svg width="26" height="26" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M15 5l-7 7 7 7" /></svg>
    </button>
    <div class="readout" aria-live="polite">
      <span><b>{t('video.frame', { n: index })}</b> <span class="muted">{t('video.of', { last })}</span></span>
      <span>{t('video.time', { t: seconds })}</span>
    </div>
    <button type="button" class="step" aria-label={t('video.next')} disabled={index >= last} onclick={() => step(1)}>
      <svg width="26" height="26" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M9 5l7 7-7 7" /></svg>
    </button>
  </div>
</section>

<style>
  .viewer { display: flex; flex-direction: column; background: var(--surface); }
  .stage { position: relative; background: var(--video-bg); display: grid; place-items: center; }
  canvas { display: block; width: 100%; height: auto; max-height: 60dvh; object-fit: contain; }
  .badge {
    position: absolute; top: 8px; left: 8px; padding: 3px 10px; border-radius: 12px;
    background: rgba(0, 0, 0, 0.6); color: #e8eef2; font-size: 12px;
  }
  .badge.approx { background: #fff3dc; color: #7a4500; font-weight: 700; }
  .controls { display: flex; align-items: center; gap: 8px; padding: 8px; border-bottom: 1px solid var(--line); }
  .step {
    width: 76px; height: 56px; display: grid; place-items: center; flex: none;
    border: 1px solid var(--line-strong); border-radius: var(--radius); background: var(--surface-2); color: var(--ink);
  }
  .step:disabled { opacity: 0.4; }
  .readout { flex: 1; display: flex; flex-direction: column; align-items: center; font-size: 14px; }
  .muted { color: var(--muted); }
  .problem { margin: 8px; padding: 8px 12px; border: 2px solid var(--danger); border-radius: var(--radius); font-size: 14px; }
</style>
