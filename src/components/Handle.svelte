<script lang="ts">
  /** A draggable point inside an SVG overlay whose user units are image pixels. It keeps a 44
   *  screen-pixel hit area whatever the video's display size (hard rule 2), keeps the grab offset
   *  so it never jumps under the finger, and moves by keyboard too (NFR-A11Y-03): arrow keys
   *  nudge 1 image pixel, with Shift 10. While a finger or pen drags it, the loupe shows what is
   *  under it (FR-TRK-03). */
  import { t } from '../lib/i18n';
  import type { LoupeRequest } from './VideoCanvas.svelte';
  import type { Point } from '../lib/project/schema';

  let {
    at,
    label,
    scale,
    colour,
    kind = 'cross',
    onmove,
    onnudge,
    ondrag,
    keepOffset = true,
    onloupe,
    onenter,
    ghost = false,
    keysOnly = false,
    onreveal,
    autofocus = false,
    mirror = false,
  }: {
    at: Point;
    label: string;
    /** Screen pixels per image pixel. */
    scale: number;
    colour: string;
    kind?: 'cross' | 'turn' | 'ring' | 'resize';
    onmove: (p: Point) => void;
    /** Arrow-key nudge in image pixels (dy positive down the screen). */
    onnudge: (dx: number, dy: number) => void;
    /** Called with true when a drag starts and false when it ends. */
    ondrag?: (active: boolean) => void;
    /** Keep the grab offset (points). A turning knob uses the finger's own position instead,
     *  because a fixed offset would not turn with it. */
    keepOffset?: boolean;
    onloupe?: (r: LoupeRequest | null) => void;
    /** Enter or Space on the handle. */
    onenter?: () => void;
    /** A keyboard-only cursor: invisible until focused and never in the way of a tap. */
    ghost?: boolean;
    /** Drawn and moved by keyboard, but a press goes through it to the video (a tap or drag there). */
    keysOnly?: boolean;
    /** After a keyboard move: the point to keep in view when zoomed. */
    onreveal?: (p: Point) => void;
    /** Take focus when it appears (after Enter placed a mark, the new mark gets focus). */
    autofocus?: boolean;
    /** A resize handle on the other diagonal (top-right or bottom-left): its arrow is mirrored. */
    mirror?: boolean;
  } = $props();

  let node: SVGGElement | undefined = $state();
  $effect(() => {
    if (autofocus) node?.focus({ preventScroll: true });
  });
  $effect(() => () => removeEventListener('pointerdown', other, true));

  const k = $derived(1 / (scale > 0 ? scale : 1)); // image pixels per screen pixel
  let focused = $state(false);
  let offset: Point | null = null;
  let start: Point | null = null;
  let dragId = -1;

  /** A second finger means a pinch: put the handle back and stop dragging. */
  function other(e: PointerEvent) {
    if (!offset || e.pointerId === dragId) return;
    const back = start;
    up();
    if (back) onmove(back);
  }

  function toImage(node: SVGGraphicsElement, e: PointerEvent): Point | null {
    const ctm = node.ownerSVGElement?.getScreenCTM();
    if (!ctm) return null;
    const p = new DOMPoint(e.clientX, e.clientY).matrixTransform(ctm.inverse());
    return [p.x, p.y];
  }

  function down(e: PointerEvent & { currentTarget: SVGGElement }) {
    if (e.button !== 0) return;
    const p = toImage(e.currentTarget, e);
    if (!p) return;
    e.preventDefault();
    e.stopPropagation();
    try {
      e.currentTarget.setPointerCapture?.(e.pointerId);
    } catch {
      // the pointer is already gone (or synthetic); the drag still works without capture
    }
    e.currentTarget.focus({ preventScroll: true });
    offset = keepOffset ? [at[0] - p[0], at[1] - p[1]] : [0, 0];
    start = [at[0], at[1]];
    dragId = e.pointerId;
    addEventListener('pointerdown', other, true);
    ondrag?.(true);
  }
  function move(e: PointerEvent & { currentTarget: SVGGElement }) {
    if (!offset) return;
    const p = toImage(e.currentTarget, e);
    if (!p) return;
    const next: Point = [p[0] + offset[0], p[1] + offset[1]];
    onmove(next);
    if (e.pointerType !== 'mouse') onloupe?.({ at: next, clientX: e.clientX, clientY: e.clientY, pointerType: e.pointerType });
  }
  const up = () => {
    if (!offset) return;
    offset = null;
    start = null;
    removeEventListener('pointerdown', other, true);
    onloupe?.(null);
    ondrag?.(false);
  };

  function key(e: KeyboardEvent) {
    const d = e.shiftKey ? 10 : 1;
    const by: Record<string, [number, number]> = { ArrowLeft: [-d, 0], ArrowRight: [d, 0], ArrowUp: [0, -d], ArrowDown: [0, d] };
    if ((e.key === 'Enter' || e.key === ' ') && onenter) {
      e.preventDefault();
      e.stopPropagation();
      onenter();
      return;
    }
    const v = by[e.key];
    if (!v) return;
    e.preventDefault();
    e.stopPropagation(); // the video's own arrow keys step frames
    onnudge(v[0], v[1]);
    onreveal?.([at[0] + v[0], at[1] + v[1]]);
  }
</script>

<g
  bind:this={node}
  class="handle"
  class:ghost
  class:keysOnly
  class:resize={kind === 'resize'}
  class:mirror
  class:focused
  role="button"
  tabindex="0"
  aria-label={label}
  aria-roledescription={t('handle.drag')}
  transform="translate({at[0]} {at[1]})"
  onpointerdown={down}
  onpointermove={move}
  onpointerup={up}
  onpointercancel={up}
  onlostpointercapture={up}
  onkeydown={key}
  onfocus={() => (focused = true)}
  onblur={() => (focused = false)}
>
  <circle r={22 * k} fill="transparent" />
  {#if focused}<circle r={18 * k} fill="none" stroke="var(--accent)" stroke-width={3 * k} />{/if}
  {#if kind === 'resize'}
    <rect x={-9 * k} y={-9 * k} width={18 * k} height={18 * k} rx={3 * k} fill={colour} stroke="#fff" stroke-width={2 * k} />
    <path d="M{-4 * k} {-4 * k}L{4 * k} {4 * k}M{4 * k} {-0.5 * k}v{4.5 * k}h{-4.5 * k}M{-4 * k} {0.5 * k}v{-4.5 * k}h{4.5 * k}" fill="none" stroke="#fff" stroke-width={1.6 * k} transform={mirror ? 'scale(-1 1)' : undefined} />
  {:else if kind === 'turn'}
    <circle r={11 * k} fill={colour} stroke="#fff" stroke-width={2 * k} />
    <path d="M{-4 * k} {-4 * k}a{6 * k} {6 * k} 0 1 1 0 {8 * k}" fill="none" stroke="#fff" stroke-width={1.6 * k} />
  {:else}
    <circle r={13 * k} fill={colour} fill-opacity="0.25" stroke="#fff" stroke-width={2 * k} />
    {#if kind === 'cross'}<path d="M0 {-8 * k}v{16 * k}M{-8 * k} 0h{16 * k}" stroke="#fff" stroke-width={1.5 * k} />{/if}
  {/if}
</g>

<style>
  .handle { cursor: grab; touch-action: none; pointer-events: all; outline: none; }
  .handle.ghost { pointer-events: none; opacity: 0; }
  .handle.keysOnly { pointer-events: none; }
  .handle.ghost.focused { opacity: 1; }
  .handle:active { cursor: grabbing; }
  .handle.resize, .handle.resize:active { cursor: nwse-resize; }
  .handle.resize.mirror, .handle.resize.mirror:active { cursor: nesw-resize; }
</style>
