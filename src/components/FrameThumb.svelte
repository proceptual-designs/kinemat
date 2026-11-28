<script lang="ts">
  /** A small picture of the current frame (Analyse: the graph is the main view, the video a
   *  thumbnail that opens the full video). */
  import { drawUpright } from '../lib/video/draw';
  import type { FrameSource } from '../lib/video/types';

  let { source, index, label, onopen }: { source: FrameSource; index: number; label: string; onopen: () => void } = $props();

  let canvas: HTMLCanvasElement | undefined = $state();
  let token = 0;
  $effect(() => {
    const i = index;
    const c = canvas;
    if (!c) return;
    const mine = ++token;
    source
      .getFrame(i)
      .then((bitmap) => {
        if (mine === token) drawUpright(c, bitmap, source, Math.min(1, 240 / Math.max(source.width, source.height)));
      })
      .catch(() => undefined); // the frame number and values still show; nothing else to do here
  });
</script>

<button type="button" class="thumb" aria-label={label} onclick={onopen}>
  <canvas bind:this={canvas} aria-hidden="true"></canvas>
  <span class="open" aria-hidden="true">
    <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.6" stroke-linecap="round" stroke-linejoin="round"><path d="M14 4h6v6M10 20H4v-6M20 4l-7 7M4 20l7-7" /></svg>
  </span>
</button>

<style>
  .thumb { position: relative; flex: none; width: 80px; height: 45px; padding: 0; border: 0; border-radius: 8px; overflow: hidden; background: var(--video-bg); }
  canvas { display: block; width: 100%; height: 100%; object-fit: contain; }
  .open { position: absolute; right: 3px; bottom: 3px; width: 20px; height: 20px; border-radius: 5px; background: rgba(0, 0, 0, 0.6); color: #fff; display: grid; place-items: center; }
</style>
