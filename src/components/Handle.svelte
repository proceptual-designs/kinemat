<script lang="ts">
  /** A draggable point inside an SVG overlay whose user units are image pixels. It keeps a 44
   *  screen-pixel hit area whatever the video's display size (hard rule 2), keeps the grab offset
   *  so it never jumps under the finger, and moves by keyboard too (NFR-A11Y-03): arrow keys
   *  nudge 1 image pixel, with Shift 10. */
  import { t } from '../lib/i18n';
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
  }: {
    at: Point;
    label: string;
    /** Screen pixels per image pixel. */
    scale: number;
    colour: string;
    kind?: 'cross' | 'turn' | 'ring';
    onmove: (p: Point) => void;
    /** Arrow-key nudge in image pixels (dy positive down the screen). */
    onnudge: (dx: number, dy: number) => void;
    /** Called with true when a drag starts and false when it ends. */
    ondrag?: (active: boolean) => void;
    /** Keep the grab offset (points). A turning knob uses the finger's own position instead,
     *  because a fixed offset would not turn with it. */
    keepOffset?: boolean;
  } = $props();

  const k = $derived(1 / (scale > 0 ? scale : 1)); // image pixels per screen pixel
  let focused = $state(false);
  let offset: Point | null = null;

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
    e.currentTarget.setPointerCapture?.(e.pointerId);
    e.currentTarget.focus({ preventScroll: true });
    offset = keepOffset ? [at[0] - p[0], at[1] - p[1]] : [0, 0];
    ondrag?.(true);
  }
  function move(e: PointerEvent & { currentTarget: SVGGElement }) {
    if (!offset) return;
    const p = toImage(e.currentTarget, e);
    if (p) onmove([p[0] + offset[0], p[1] + offset[1]]);
  }
  const up = () => {
    if (!offset) return;
    offset = null;
    ondrag?.(false);
  };

  function key(e: KeyboardEvent) {
    const d = e.shiftKey ? 10 : 1;
    const by: Record<string, [number, number]> = { ArrowLeft: [-d, 0], ArrowRight: [d, 0], ArrowUp: [0, -d], ArrowDown: [0, d] };
    const v = by[e.key];
    if (!v) return;
    e.preventDefault();
    e.stopPropagation(); // the video's own arrow keys step frames
    onnudge(v[0], v[1]);
  }
</script>

<g
  class="handle"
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
  {#if kind === 'turn'}
    <circle r={11 * k} fill={colour} stroke="#fff" stroke-width={2 * k} />
    <path d="M{-4 * k} {-4 * k}a{6 * k} {6 * k} 0 1 1 0 {8 * k}" fill="none" stroke="#fff" stroke-width={1.6 * k} />
  {:else}
    <circle r={13 * k} fill={colour} fill-opacity="0.25" stroke="#fff" stroke-width={2 * k} />
    {#if kind === 'cross'}<path d="M0 {-8 * k}v{16 * k}M{-8 * k} 0h{16 * k}" stroke="#fff" stroke-width={1.5 * k} />{/if}
  {/if}
</g>

<style>
  .handle { cursor: grab; touch-action: none; pointer-events: all; outline: none; }
  .handle:active { cursor: grabbing; }
</style>
