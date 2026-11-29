<script lang="ts">
  /** Magnifier (FR-TRK-03, UX-01): 4x what is on screen around `at`, in the corner of the video
   *  farthest from the finger or pointer, staying there for the gesture. A crosshair marks the
   *  exact point that will be placed. */
  import { untrack } from 'svelte';
  import type { Point } from '../lib/project/schema';
  import { cornerBox, nextCorner, type Corner } from '../lib/ui/loupePlace';

  const SIZE = 112;
  const MAGNIFICATION = 4;

  let {
    canvas,
    at,
    x,
    y,
    stageWidth,
    stageHeight,
    screenPerImagePx,
    topOnly = false,
    frame = 0,
  }: {
    canvas: HTMLCanvasElement;
    at: Point;
    /** Finger position in stage pixels. */
    x: number;
    y: number;
    stageWidth: number;
    stageHeight: number;
    screenPerImagePx: number;
    /** Keep to the top corners (a mouse: the hint is along the bottom). */
    topOnly?: boolean;
    /** Changes whenever the video canvas is redrawn. */
    frame?: number;
  } = $props();

  let el: HTMLCanvasElement | undefined = $state();

  // A corner of the video, chosen when the gesture starts and kept while the finger moves (it
  // moves only if the finger reaches it), so it never jumps about near an edge.
  let corner = $state<Corner | null>(null);
  $effect(() => {
    const next = nextCorner(untrack(() => corner), x, y, stageWidth, stageHeight, SIZE, 24, topOnly);
    if (next !== untrack(() => corner)) corner = next;
  });
  const place = $derived(cornerBox(corner ?? nextCorner(null, x, y, stageWidth, stageHeight, SIZE, 24, topOnly), stageWidth, stageHeight, SIZE));
  const left = $derived(place.left);
  const top = $derived(place.top);

  $effect(() => {
    const c = el;
    void frame;
    if (!c) return;
    const dpr = Math.min(3, globalThis.devicePixelRatio || 1);
    const px = Math.round(SIZE * dpr);
    if (c.width !== px) c.width = c.height = px;
    const ctx = c.getContext('2d');
    if (!ctx) return;
    const span = SIZE / (MAGNIFICATION * Math.max(1e-6, screenPerImagePx)); // image pixels shown across
    ctx.imageSmoothingEnabled = false; // show real pixels when zoomed right in
    ctx.fillStyle = '#0e1a22';
    ctx.fillRect(0, 0, px, px);
    ctx.drawImage(canvas, at[0] - span / 2, at[1] - span / 2, span, span, 0, 0, px, px);
  });
</script>

<div class="loupe" style:left="{left}px" style:top="{top}px" aria-hidden="true">
  <canvas bind:this={el}></canvas>
  <svg viewBox="0 0 {SIZE} {SIZE}">
    <path d="M{SIZE / 2} {SIZE / 2 - 22}v14M{SIZE / 2} {SIZE / 2 + 8}v14M{SIZE / 2 - 22} {SIZE / 2}h14M{SIZE / 2 + 8} {SIZE / 2}h14" stroke="#000" stroke-width="3" />
    <path d="M{SIZE / 2} {SIZE / 2 - 22}v14M{SIZE / 2} {SIZE / 2 + 8}v14M{SIZE / 2 - 22} {SIZE / 2}h14M{SIZE / 2 + 8} {SIZE / 2}h14" stroke="#fff" stroke-width="1.5" />
    <circle cx={SIZE / 2} cy={SIZE / 2} r="1.5" fill="#fff" stroke="#000" stroke-width="0.75" />
  </svg>
  <span>{MAGNIFICATION}×</span>
</div>

<style>
  .loupe {
    position: absolute; width: 112px; height: 112px; border-radius: 50%; overflow: hidden; pointer-events: none;
    border: 3px solid #fff; box-shadow: 0 2px 10px rgba(0, 0, 0, 0.6); z-index: 3; background: var(--video-bg);
  }
  canvas, svg { position: absolute; inset: 0; width: 100%; height: 100%; }
  span {
    position: absolute; left: 50%; bottom: 6px; transform: translateX(-50%); padding: 0 6px; border-radius: 8px;
    background: rgba(14, 26, 34, 0.85); color: #fff; font-size: 0.6875rem; font-weight: 700;
  }
</style>
