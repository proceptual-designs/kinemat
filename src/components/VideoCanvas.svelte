<script lang="ts" module>
  import type { Point } from '../lib/project/schema';

  /** Ask the video to show the loupe for a point being placed or dragged. */
  export interface LoupeRequest {
    at: Point;
    clientX: number;
    clientY: number;
    pointerType: string;
  }
</script>

<script lang="ts">
  /** The video frame, upright, with the timing badge. Arrow keys step, Home and End jump, Space
   *  plays (UX-07); + and - zoom, 0 resets. The frame shown always matches `index` (FR-CLP-07).
   *  Zoom and pan (FR-CLP-06, UX-02): pinch with two fingers, wheel, or the Hand toggle for
   *  one-finger pan; the view is kept by the workspace, so it persists across steps. */
  import Hint from './Hint.svelte';
  import { untrack, type Snippet } from 'svelte';
  import { t } from '../lib/i18n';
  import { afterPaint, diag, record } from '../lib/app/diag.svelte';
  import { NO_ZOOM, clampView, keepInView, panBy, zoomAbout, type View } from '../lib/ui/view';
  import { uprightSize } from '../lib/video/codecs';
  import { drawUpright } from '../lib/video/draw';
  import { nominalFps } from '../lib/video/frameTable';
  import type { FrameSource } from '../lib/video/types';
  import Loupe from './Loupe.svelte';

  let {
    source,
    index = $bindable(0),
    min = 0,
    max,
    step = 1,
    valueText,
    ontoggleplay,
    overlay,
    hint,
    mode,
    onhintdismiss,
    view = $bindable(NO_ZOOM),
    hand = $bindable(false),
    loupe = null,
    canvas = $bindable(),
    playing = false,
  }: {
    source: FrameSource;
    index?: number;
    min?: number;
    max: number;
    /** Frames per arrow key press (the clip's step size in the Track step). */
    step?: number;
    valueText: string;
    ontoggleplay?: () => void;
    /** Drawn over the frame, zoomed with it. It sits beside (not inside) the focusable video, so
     *  its handles are not nested inside the slider. */
    overlay?: Snippet;
    /** A short instruction just under the video (Scale, Axes, Track). */
    hint?: string;
    /** A label on the video saying what a tap does there (the Track step's Autotrack mode). */
    mode?: string;
    /** Put the hint away (swipe or ×); absent: it cannot be. */
    onhintdismiss?: () => void;
    view?: View;
    hand?: boolean;
    loupe?: LoupeRequest | null;
    canvas?: HTMLCanvasElement;
    /** While playing, redraws are playback, not steps, and are not timed. */
    playing?: boolean;
  } = $props();

  let stage: HTMLDivElement | undefined = $state();
  let problem = $state('');
  let stageW = $state(360);
  let stageH = $state(240);
  const up = $derived(uprightSize(source.width, source.height, source.rotation));
  const fps = $derived(Math.round(nominalFps(source.ptsUs) * 100) / 100);
  /** Screen pixels per image pixel, including zoom (for the loupe). */
  const screenPerImagePx = $derived(Math.min(stageW / up.width, stageH / up.height) * view.zoom);
  let token = 0;
  // AT-12 step timing: from the earliest step not yet shown (a held button replaces requests) to
  // the frame painted. The first draw after mounting is not a step.
  let stepSince = 0;
  let mounted = false;
  /** Bumped after each frame is drawn, so the loupe redraws from the new pixels. */
  let drawn = $state(0);

  $effect(() => {
    const i = index;
    const c = canvas;
    if (!c) return;
    const mine = ++token;
    // Read without tracking: playing and pausing must not redraw or count as a step.
    untrack(() => {
      if (mounted && !playing && !stepSince) stepSince = performance.now();
    });
    source
      .getFrame(i, true)
      .then((bitmap) => {
        if (mine !== token) return;
        problem = '';
        draw(c, bitmap);
        // AT-12: the first frame after opening a project, then each step (request to painted).
        if (diag.openedAt) {
          const t0 = diag.openedAt;
          diag.openedAt = 0;
          afterPaint(t0, (ms) => (diag.firstFrameMs = ms));
        } else if (stepSince) {
          const t0 = stepSince;
          afterPaint(t0, (ms) => record('stepsMs', ms));
        }
        stepSince = 0;
        mounted = true;
      })
      .catch((err: unknown) => {
        if (mine !== token) return;
        stepSince = 0; // a failed frame is not a slow step
        problem = t('video.frameFailed', { detail: err instanceof Error ? err.message : String(err) });
      });
  });

  function draw(c: HTMLCanvasElement, bitmap: ImageBitmap) {
    drawUpright(c, bitmap, source);
    drawn++;
  }

  const zoomBy = (f: number, px = stageW / 2, py = stageH / 2) => (view = zoomAbout(view, f, px, py, stageW, stageH));

  /** Keep an image point in view while zoomed (keyboard work on handles and the cursor). */
  export function reveal(p: Point) {
    if (view.zoom <= 1) return;
    const s = Math.min(stageW / up.width, stageH / up.height);
    const x = (stageW - up.width * s) / 2 + p[0] * s;
    const y = (stageH - up.height * s) / 2 + p[1] * s;
    view = keepInView(view, x, y, stageW, stageH);
  }

  const PAN: Record<string, [number, number]> = { ArrowLeft: [40, 0], ArrowRight: [-40, 0], ArrowUp: [0, 40], ArrowDown: [0, -40] };

  function onKey(e: KeyboardEvent) {
    // Shift+arrows pan the zoomed video (keyboard path for UX-02).
    if (e.shiftKey && PAN[e.key] && view.zoom > 1) {
      const [dx, dy] = PAN[e.key]!;
      view = panBy(view, dx, dy, stageW, stageH);
      e.preventDefault();
      return;
    }
    if (e.key === 'ArrowRight') index = Math.min(max, index + step);
    else if (e.key === 'ArrowLeft') index = Math.max(min, index - step);
    else if (e.key === 'Home') index = min;
    else if (e.key === 'End') index = max;
    else if (e.key === ' ' && ontoggleplay) ontoggleplay();
    else if (e.key === '+' || e.key === '=') zoomBy(1.5);
    else if (e.key === '-') zoomBy(1 / 1.5);
    else if (e.key === '0') view = NO_ZOOM;
    else return;
    e.preventDefault();
  }

  // Stage size, for zoom limits and the loupe.
  $effect(() => {
    const el = stage;
    if (!el) return;
    const ro = new ResizeObserver(() => {
      stageW = el.clientWidth;
      stageH = el.clientHeight;
      view = clampView(view, stageW, stageH);
    });
    ro.observe(el);
    return () => ro.disconnect();
  });

  // Gestures, in the capture phase so a pinch that starts on a handle still zooms.
  $effect(() => {
    const el = stage;
    if (!el) return;
    const touches = new Map<number, { x: number; y: number }>();
    let pinch: { d: number; mx: number; my: number; v: View } | null = null;
    let drag: { id: number; x: number; y: number } | null = null;
    const local = (e: PointerEvent) => {
      const r = el.getBoundingClientRect();
      return { x: e.clientX - r.left, y: e.clientY - r.top };
    };
    const startPinch = () => {
      const [a, b] = [...touches.values()];
      pinch = { d: Math.hypot(b!.x - a!.x, b!.y - a!.y) || 1, mx: (a!.x + b!.x) / 2, my: (a!.y + b!.y) / 2, v: view };
    };
    const down = (e: PointerEvent) => {
      const p = local(e);
      if (e.pointerType === 'touch') {
        touches.set(e.pointerId, p);
        if (touches.size === 2) {
          drag = null;
          startPinch();
        }
      }
      if (hand && touches.size < 2 && (e.pointerType !== 'mouse' || e.button === 0)) {
        drag = { id: e.pointerId, ...p };
        e.preventDefault();
      }
    };
    const move = (e: PointerEvent) => {
      const p = local(e);
      if (touches.has(e.pointerId)) touches.set(e.pointerId, p);
      if (pinch && touches.size >= 2) {
        const [a, b] = [...touches.values()];
        const d = Math.hypot(b!.x - a!.x, b!.y - a!.y) || 1;
        const mx = (a!.x + b!.x) / 2;
        const my = (a!.y + b!.y) / 2;
        const z = zoomAbout(pinch.v, d / pinch.d, pinch.mx, pinch.my, stageW, stageH);
        view = panBy(z, mx - pinch.mx, my - pinch.my, stageW, stageH);
      } else if (drag && drag.id === e.pointerId) {
        if (e.pointerType === 'mouse' && e.buttons === 0) {
          drag = null; // released outside the video
          return;
        }
        view = panBy(view, p.x - drag.x, p.y - drag.y, stageW, stageH);
        drag = { id: drag.id, ...p };
      }
    };
    const up = (e: PointerEvent) => {
      touches.delete(e.pointerId);
      if (touches.size < 2) pinch = null;
      if (drag?.id === e.pointerId) drag = null;
    };
    const wheel = (e: WheelEvent) => {
      e.preventDefault();
      const r = el.getBoundingClientRect();
      zoomBy(Math.exp(-e.deltaY * (e.deltaMode === 1 ? 0.05 : 0.002)), e.clientX - r.left, e.clientY - r.top);
    };
    el.addEventListener('pointerdown', down, true);
    el.addEventListener('pointermove', move, true);
    el.addEventListener('pointerup', up, true);
    el.addEventListener('pointercancel', up, true);
    el.addEventListener('wheel', wheel, { passive: false });
    return () => {
      el.removeEventListener('pointerdown', down, true);
      el.removeEventListener('pointermove', move, true);
      el.removeEventListener('pointerup', up, true);
      el.removeEventListener('pointercancel', up, true);
      el.removeEventListener('wheel', wheel);
    };
  });

  const loupeAt = $derived.by(() => {
    if (!loupe || !stage || !canvas) return null;
    const r = stage.getBoundingClientRect();
    return { x: loupe.clientX - r.left, y: loupe.clientY - r.top };
  });
</script>

<!-- No context menu over the video: a long press there is for lining up a mark. -->
<div class="stage" class:hand class:hinted={!!hint && !problem} bind:this={stage} oncontextmenu={(e) => e.preventDefault()} role="presentation">
  <div class="view" style:transform="translate({view.tx}px, {view.ty}px) scale({view.zoom})">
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
    {@render overlay?.()}
  </div>
  <div class="badges">
    <span class="badge" class:approx={source.approximateTiming} title={source.approximateTiming ? t('video.approxExplain') : undefined}>
      {source.approximateTiming ? t('video.approx') : t('video.exact', { fps })}
    </span>
    {#if mode}<span class="badge mode">{mode}</span>{/if}
  </div>
  <div class="tools">
    {#if view.zoom > 1.001}
      <button type="button" class="tool zoom" aria-label={t('video.zoomReset', { z: view.zoom.toFixed(1) })} onclick={() => (view = NO_ZOOM)}>{view.zoom.toFixed(1)}×</button>
    {/if}
    <button type="button" class="tool" aria-pressed={hand} aria-label={t('video.hand')} onclick={() => (hand = !hand)}>
      <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M8 13V5.5a1.5 1.5 0 0 1 3 0V12M11 11.5v-8a1.5 1.5 0 0 1 3 0V12M14 6.5a1.5 1.5 0 0 1 3 0V12M17 8.5a1.5 1.5 0 0 1 3 0V15a6 6 0 0 1-6 6h-1.5a6 6 0 0 1-4.6-2.2L4.6 15.2a1.5 1.5 0 0 1 2.3-1.9L8 14.5" /></svg>
    </button>
  </div>
  {#if loupe && loupeAt && canvas}
    <Loupe {canvas} at={loupe.at} x={loupeAt.x} y={loupeAt.y} stageWidth={stageW} stageHeight={stageH} {screenPerImagePx} frame={drawn} topOnly={loupe.pointerType === 'mouse'} />
  {/if}
  {#if problem}<p class="problem" role="alert">{problem}</p>{/if}
</div>
<!-- The hint sits under the video, not over it, so it never hides a handle or the object. -->
{#if hint && !problem}<Hint text={hint} ondismiss={onhintdismiss} />{/if}

<style>
  /* touch-action: none so pinch and drag work the video, not the page. Where a short phone makes the
     workspace scroll, the page scrolls from below the video. */
  .stage {
    position: relative; background: var(--video-bg); overflow: hidden; touch-action: none;
    user-select: none; -webkit-user-select: none; -webkit-touch-callout: none;
  }
  .view { position: absolute; inset: 0; transform-origin: 0 0; }
  .frame { position: absolute; inset: 0; }
  .frame:focus-visible { outline-offset: -3px; }
  canvas { display: block; width: 100%; height: 100%; object-fit: contain; }
  .stage.hand { cursor: grab; }
  /* In Hand mode every touch pans: nothing on the video takes it. */
  .stage.hand :global(.view svg *) { pointer-events: none !important; }
  /* Top left, beside the timing badge, so the mode covers no more of the picture than it does. */
  .badges { position: absolute; top: 8px; left: 8px; display: flex; flex-wrap: wrap; gap: 6px; pointer-events: none; }
  .badge {
    padding: 3px 10px; border-radius: 12px; pointer-events: auto;
    background: rgba(0, 0, 0, 0.6); color: #e8eef2; font-size: 0.75rem;
  }
  .badge.approx { background: #fff3dc; color: #7a4500; font-weight: 700; }
  .badge.mode { background: var(--brand); color: var(--on-brand); font-weight: 700; pointer-events: none; }
  .tools { position: absolute; top: 0; right: 0; display: flex; }
  .tool {
    min-width: var(--tap); height: var(--tap); padding: 0 8px; display: grid; place-items: center; border: 0; border-radius: 0;
    background: rgba(0, 0, 0, 0.45); color: #fff; font-size: 0.8125rem; font-weight: 700;
  }
  .tool:last-child { border-bottom-left-radius: 0; }
  .tool:first-child { border-bottom-left-radius: 10px; }
  .tool[aria-pressed='true'] { background: #fff; color: var(--video-bg); }
  .problem {
    position: absolute; left: 8px; right: 8px; bottom: 8px; margin: 0; padding: 8px 12px;
    border-radius: var(--radius); background: var(--surface); color: var(--ink); border: 2px solid var(--danger); font-size: 0.875rem;
  }
  /* Phones: the video is the same size and in the same place on every step, so it never moves when
     changing steps, and its size depends only on the screen's width, never on the hint or controls
     below it (nor jumps when a row of controls comes or goes). Tall enough for a 16:9 picture (phone
     video, the samples) to fill the width, up to 240 px, and at least 208 px, which is what every
     step needs to fit a 360 x 670 screen; where a wider phone is short of height, the page scrolls
     instead. */
  .stage { height: max(208px, min(240px, 56.25vw)); }
  /* Wider screens: a bigger video, but always leaving room for the step controls below it
     (header, stepper and Clip controls take about 400 px). Here the height limits the video, so
     taking the hint's height from it is what keeps the controls on screen. */
  @media (min-width: 600px) {
    .stage { height: clamp(240px, calc(100dvh - 400px), 56vw); }
    .stage.hinted { height: clamp(208px, calc(100dvh - 432px), 56vw); }
  }
</style>
