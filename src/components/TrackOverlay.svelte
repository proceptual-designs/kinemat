<script lang="ts">
  /** Track step drawing and marking (FR-TRK-02 to -07, UX-01, UX-07).
   *  - Touch or pen: touch down shows the loupe, drag to adjust, lift to place.
   *  - Mouse: click places; hovering shows the magnifier in the corner.
   *  - Keyboard: a cursor (Tab to it) moves 1 px with the arrow keys (Shift 10); Enter places.
   *  - Placing the autotracker (`circle`): a circle drawn from the object's centre to its edge
   *    places the tracker and sets its size. With a mouse, any drag draws one; with touch or a pen,
   *    hold still for half a second first (a quick slide still fine-tunes a tap in the loupe). A
   *    circle started on the mark keeps the mark as its centre; one shrunk back to nothing is a tap.
   *  - The current step's mark of the selected track drags, or nudges with the arrow keys.
   *  Marks off the clip's steps are drawn greyed and left out of trails and vectors. */
  import { afterPaint, record } from '../lib/app/diag.svelte';
  import { clampToImage } from '../lib/analysis/calibration';
  import { t } from '../lib/i18n';
  import type { Clip, Point, Track } from '../lib/project/schema';
  import { getMark, imageSeries, marksOutsideClip, trackStyle } from '../lib/project/tracks';
  import { markerPath } from '../lib/ui/markers';
  import Handle from './Handle.svelte';
  import { keepCorner, type Corner } from '../lib/ui/trackerCorner';
  import Overlay from './Overlay.svelte';
  import type { LoupeRequest } from './VideoCanvas.svelte';

  /** Vector lengths drawn on the video: velocity x 0.1 s, acceleration x 0.02 s squared. */
  const VEL_S = 0.1;
  const ACC_S2 = 0.02;

  let {
    tracks,
    selected,
    clip,
    ptsUs,
    frame,
    width,
    height,
    zoom,
    hand,
    cursor = $bindable(),
    check = [],
    tracker = null,
    circle = false,
    onresize,
    onplace,
    onmovemark,
    onloupe,
    onreveal,
  }: {
    tracks: Track[];
    selected: string | null;
    clip: Clip;
    ptsUs: readonly number[];
    frame: number;
    width: number;
    height: number;
    zoom: number;
    hand: boolean;
    /** Where the keyboard cursor is, in image pixels. */
    cursor: Point;
    /** The selected track's marks to check after autotracking (FR-TRK-09): drawn with a dashed ring. */
    check?: readonly number[];
    /** The autotracker's box (FR-TRK-09): centred on the mark it starts from, `half` pixels each side. */
    tracker?: { at: Point; half: number } | null;
    /** Placing the autotracker: a drag draws a circle round the object (FR-TRK-09). */
    circle?: boolean;
    /** Resize the tracker's box from its corner handle: the new half side, in image pixels. */
    onresize?: (half: number) => void;
    /** Place a mark; false if nothing was placed. `r`: the radius of a circle drawn round it. */
    onplace: (p: Point, r?: number) => boolean;
    onmovemark: (p: Point) => void;
    onloupe: (r: LoupeRequest | null) => void;
    onreveal?: (p: Point) => void;
  } = $props();

  // The box's corner handle (FR-TRK-09): drag it, or use the arrow keys, to fit the box to the
  // object. It sits at least 32 screen px out from the mark, so it never covers the mark's own
  // handle; a drag changes the size by as much as the finger moves, so a small box never jumps.
  // Its corner is bottom-right unless that is off the video (an object near the right or bottom
  // edge); it is kept for the length of a drag, so the handle never jumps under the finger.
  let resizeFrom: { half: number; h: number; corner: Corner } | null = $state(null);
  const knobH = (half: number, k: number) => Math.max(half + 0.5, 32 * k);
  // The corner in use is kept while it fits (after a drag too), so the handle never jumps away from
  // the finger or reverses the arrow keys; a box placed somewhere else chooses afresh. A plain
  // variable, read and written while drawing: it only remembers, it never causes a redraw.
  let lastCorner: { at: Point; corner: Corner } | null = null;
  function cornerFor(at: Point, h: number, k: number): Corner {
    if (resizeFrom) return resizeFrom.corner;
    const prev = lastCorner && lastCorner.at[0] === at[0] && lastCorner.at[1] === at[1] ? lastCorner.corner : null;
    // 22 screen px: the whole 44 px touch target stays on the video.
    const corner = keepCorner(prev, at, h, width, height, 22 * k);
    lastCorner = { at, corner };
    return corner;
  }

  /** Set for a moment after Enter places a mark, so the mark (or the cursor on the next step)
   *  keeps keyboard focus. */
  let wantFocus = $state(false);
  function enter() {
    wantFocus = true;
    const t0 = performance.now();
    if (onplace(cursor)) afterPaint(t0, (ms) => record('marksMs', ms)); // NFR-PERF-02
    setTimeout(() => (wantFocus = false), 0);
  }

  const sel = $derived(tracks.find((tr) => tr.id === selected) ?? null);
  const selMark = $derived(sel ? getMark(sel, frame) : undefined);
  const inside = (p: Point) => p[0] >= 0 && p[0] <= width && p[1] >= 0 && p[1] <= height;

  const drawn = $derived(
    tracks.map((tr) => {
      const s = imageSeries(tr, clip, ptsUs);
      // Trail: one polyline per run of consecutive marked steps, so a gap is never bridged.
      const runs: Point[][] = [];
      let run: Point[] = [];
      s.frames.forEach((_, i) => {
        if (Number.isNaN(s.x[i]!)) {
          if (run.length) runs.push(run);
          run = [];
        } else run.push([s.x[i]!, s.y[i]!]);
      });
      if (run.length) runs.push(run);
      const i = s.frames.indexOf(frame);
      const at: Point | null = i >= 0 && !Number.isNaN(s.x[i]!) ? [s.x[i]!, s.y[i]!] : null;
      const v: Point | null = i >= 0 && !Number.isNaN(s.vx[i]!) ? [s.vx[i]!, s.vy[i]!] : null;
      const a: Point | null = i >= 0 && !Number.isNaN(s.ax[i]!) ? [s.ax[i]!, s.ay[i]!] : null;
      const outside = marksOutsideClip(tr, clip).map((f) => tr.marks[String(f)]!);
      const points = s.frames.flatMap((f, j) => (Number.isNaN(s.x[j]!) || f === frame ? [] : [[s.x[j]!, s.y[j]!] as Point]));
      return { tr, style: trackStyle(tr), runs, points, outside, at, v, a };
    }),
  );

  function arrow(from: Point, d: Point, k: number): string {
    const to: Point = [from[0] + d[0], from[1] + d[1]];
    const len = Math.hypot(d[0], d[1]);
    if (len < 2 * k) return '';
    const ux = d[0] / len;
    const uy = d[1] / len;
    const h = Math.min(9 * k, len / 2);
    const l: Point = [to[0] - ux * h - uy * h * 0.5, to[1] - uy * h + ux * h * 0.5];
    const r: Point = [to[0] - ux * h + uy * h * 0.5, to[1] - uy * h - ux * h * 0.5];
    return `M${from[0]} ${from[1]}L${to[0]} ${to[1]}M${l[0]} ${l[1]}L${to[0]} ${to[1]}L${r[0]} ${r[1]}`;
  }

  /** Placing surface: one pointer places (with the loupe for touch and pen); a second finger
   *  anywhere cancels, because it is a pinch, and nothing is placed until every finger is up. */
  /** Screen pixels a mouse press must move before it draws a circle rather than clicks, and a touch
   *  or pen before it fine-tunes a tap rather than holds; the smallest circle kept (a ball can be
   *  small on a phone); how long a touch or pen holds still before it draws one; the largest
   *  radius, in image pixels (the Tracker size slider's). */
  const MOUSE_PX = 5;
  const CIRCLE_PX = 10;
  const MIN_RING_PX = 3;
  const HOLD_MS = 500;
  const MAX_R = 80;
  /** The circle being drawn round the object (image pixels), while placing the autotracker. */
  let ring = $state<{ at: Point; r: number } | null>(null);
  function surface(node: SVGRectElement) {
    let active: { id: number; type: string; x: number; y: number; at: Point; centre: Point; hold?: ReturnType<typeof setTimeout> } | null = null;
    let pending: Point | null = null;
    const touches = new Set<number>();
    let pinched = false;
    const onVideo = (e: PointerEvent) => {
      const stage = node.ownerSVGElement?.closest('.stage');
      return !!stage && e.target instanceof Node && stage.contains(e.target);
    };
    const touchDown = (e: PointerEvent) => {
      if (e.pointerType !== 'touch' || !onVideo(e)) return;
      touches.add(e.pointerId);
      if (touches.size > 1) pinched = true;
    };
    const touchUp = (e: PointerEvent) => {
      touches.delete(e.pointerId);
      if (touches.size === 0) setTimeout(() => (pinched = touches.size > 0 && pinched), 0);
    };
    addEventListener('pointerdown', touchDown, true);
    addEventListener('pointerup', touchUp, true);
    addEventListener('pointercancel', touchUp, true);
    const toImage = (e: PointerEvent): Point | null => {
      const ctm = node.ownerSVGElement?.getScreenCTM();
      if (!ctm) return null;
      const p = new DOMPoint(e.clientX, e.clientY).matrixTransform(ctm.inverse());
      return [p.x, p.y];
    };
    /** Screen pixels per image pixel. */
    const zoomNow = () => node.ownerSVGElement?.getScreenCTM()?.a ?? 1;
    const startRing = () => {
      if (active) ring = { at: active.centre, r: 0 };
    };
    const cancel = () => {
      if (active?.hold) clearTimeout(active.hold);
      active = null;
      pending = null;
      ring = null;
      removeEventListener('pointerdown', other, true);
      onloupe(null);
    };
    const other = (e: PointerEvent) => {
      if (active && e.pointerId !== active.id && onVideo(e)) cancel();
    };
    const down = (e: PointerEvent) => {
      if (hand || e.button !== 0) return;
      if (active) return cancel();
      if (pinched) return; // a finger of a pinch, not a tap
      const p = toImage(e);
      if (!p) return;
      e.preventDefault();
      try {
        node.setPointerCapture?.(e.pointerId);
      } catch {
        // the pointer is already gone (or synthetic)
      }
      // A circle started on the mark (where the tracker is) keeps the mark as its centre.
      const onMark = selMark && Math.hypot(selMark[0] - p[0], selMark[1] - p[1]) * zoomNow() < 22;
      active = { id: e.pointerId, type: e.pointerType, x: e.clientX, y: e.clientY, at: p, centre: onMark ? selMark : p };
      if (circle && e.pointerType !== 'mouse') active.hold = setTimeout(startRing, HOLD_MS);
      pending = p;
      addEventListener('pointerdown', other, true);
      if (e.pointerType !== 'mouse') onloupe({ at: p, clientX: e.clientX, clientY: e.clientY, pointerType: e.pointerType });
    };
    const move = (e: PointerEvent) => {
      const p = toImage(e);
      if (!p) return;
      if (active && e.pointerId === active.id) {
        pending = p;
        const moved = Math.hypot(e.clientX - active.x, e.clientY - active.y);
        if (!ring && circle && active.type === 'mouse' && moved > MOUSE_PX) startRing();
        if (ring) ring = { at: ring.at, r: Math.min(MAX_R, Math.hypot(p[0] - ring.at[0], p[1] - ring.at[1])) };
        else if (moved > CIRCLE_PX && active.hold) {
          // Touch or pen moved before the hold: fine-tuning a tap in the loupe, not a circle.
          clearTimeout(active.hold);
          active.hold = undefined;
        }
        if (active.type !== 'mouse') onloupe({ at: p, clientX: e.clientX, clientY: e.clientY, pointerType: e.pointerType });
      } else if (!active && e.pointerType === 'mouse' && !hand && inside(p)) {
        onloupe({ at: p, clientX: e.clientX, clientY: e.clientY, pointerType: 'mouse' }); // corner magnifier
      }
    };
    const up = (e: PointerEvent) => {
      if (!active || e.pointerId !== active.id) return;
      if (pinched) return cancel();
      const p = pending;
      const wasMouse = active.type === 'mouse';
      // A circle shrunk back to nothing is a tap; one centred off the picture places nothing.
      const drawn = ring && ring.r * zoomNow() >= MIN_RING_PX ? ring : null;
      cancel();
      const t0 = performance.now();
      if (drawn) {
        if (inside(drawn.at) && onplace(drawn.at, drawn.r)) afterPaint(t0, (ms) => record('marksMs', ms)); // NFR-PERF-02
      } else if (p && inside(p)) {
        if (onplace(p)) afterPaint(t0, (ms) => record('marksMs', ms));
      }
      if (wasMouse) onloupe({ at: p ?? [0, 0], clientX: e.clientX, clientY: e.clientY, pointerType: 'mouse' });
    };
    const leave = (e: PointerEvent) => {
      if (!active && e.pointerType === 'mouse') onloupe(null);
    };
    node.addEventListener('pointerdown', down);
    node.addEventListener('pointermove', move);
    node.addEventListener('pointerup', up);
    node.addEventListener('pointercancel', cancel);
    node.addEventListener('pointerleave', leave);
    return {
      destroy() {
        cancel();
        removeEventListener('pointerdown', touchDown, true);
        removeEventListener('pointerup', touchUp, true);
        removeEventListener('pointercancel', touchUp, true);
        node.removeEventListener('pointerdown', down);
        node.removeEventListener('pointermove', move);
        node.removeEventListener('pointerup', up);
        node.removeEventListener('pointercancel', cancel);
        node.removeEventListener('pointerleave', leave);
      },
    };
  }
</script>

<Overlay {width} {height} {zoom}>
  {#snippet children(scale)}
    {@const k = 1 / scale}
    <rect class="surface" x="0" y="0" {width} {height} fill="transparent" use:surface />
    {#each drawn as d (d.tr.id)}
      {@const faded = d.tr.id !== selected}
      <g opacity={faded ? 0.75 : 1} aria-hidden="true">
        {#each d.outside as p}
          <path d={markerPath(d.style.shape, 4 * k)} transform="translate({p[0]} {p[1]})" fill="none" stroke="#9aa7b0" stroke-width={1.5 * k} opacity="0.7" />
        {/each}
        {#if d.tr.overlays.trail}
          {#each d.runs as run}
            {#if run.length > 1}<polyline points={run.map((p) => p.join(',')).join(' ')} fill="none" stroke={d.style.colour} stroke-width={1.5 * k} stroke-opacity="0.8" />{/if}
          {/each}
          {#each d.points as p}
            <path d={markerPath(d.style.shape, 4 * k)} transform="translate({p[0]} {p[1]})" fill="none" stroke="var(--video-bg)" stroke-width={3.5 * k} />
            <path d={markerPath(d.style.shape, 4 * k)} transform="translate({p[0]} {p[1]})" fill="none" stroke={d.style.colour} stroke-width={2 * k} />
          {/each}
        {/if}
        {#if d.at}
          <path d={markerPath(d.style.shape, 7 * k)} transform="translate({d.at[0]} {d.at[1]})" fill="none" stroke="var(--video-bg)" stroke-width={4.5 * k} />
          <path d={markerPath(d.style.shape, 7 * k)} transform="translate({d.at[0]} {d.at[1]})" fill="none" stroke={d.style.colour} stroke-width={2.5 * k} />
          {#if d.tr.overlays.velocity && d.v}
            {@const p = arrow(d.at, [d.v[0] * VEL_S, d.v[1] * VEL_S], k)}
            <path d={p} fill="none" stroke="var(--video-bg)" stroke-width={4.5 * k} stroke-linecap="round" />
            <path d={p} fill="none" stroke={d.style.colour} stroke-width={2.5 * k} stroke-linecap="round" />
          {/if}
          {#if d.tr.overlays.acceleration && d.a}
            {@const p = arrow(d.at, [d.a[0] * ACC_S2, d.a[1] * ACC_S2], k)}
            <path d={p} fill="none" stroke="var(--video-bg)" stroke-width={4.5 * k} stroke-linecap="round" />
            <path d={p} fill="none" stroke={d.style.colour} stroke-width={2 * k} stroke-dasharray="{5 * k} {3 * k}" />
          {/if}
        {/if}
      </g>
    {/each}
    {#if sel}
      <!-- With the trail on, every mark to check is ringed; otherwise only this frame's. -->
      {#each check.filter((f) => sel.overlays.trail || f === frame) as f (f)}
        {@const p = getMark(sel, f)}
        {#if p}
          <circle cx={p[0]} cy={p[1]} r={12 * k} fill="none" stroke="var(--video-bg)" stroke-width={4 * k} aria-hidden="true" />
          <circle cx={p[0]} cy={p[1]} r={12 * k} fill="none" stroke="var(--check)" stroke-width={2 * k} stroke-dasharray="{4 * k} {3 * k}" aria-hidden="true" />
        {/if}
      {/each}
    {/if}
    {#if ring}
      <!-- Seen while drawing; its size reaches a screen reader as the Tracker size slider's value. -->
      <circle cx={ring.at[0]} cy={ring.at[1]} r={Math.max(ring.r, 4 * k)} fill="none" stroke="var(--video-bg)" stroke-width={4 * k} aria-hidden="true" />
      <circle class="ring" cx={ring.at[0]} cy={ring.at[1]} r={Math.max(ring.r, 4 * k)} fill="none" stroke={sel ? trackStyle(sel).colour : 'var(--brand)'} stroke-width={2 * k} stroke-dasharray="{6 * k} {4 * k}" aria-hidden="true" />
    {/if}
    {#if tracker}
      {@const s = 2 * tracker.half + 1}
      <rect x={tracker.at[0] - tracker.half - 0.5} y={tracker.at[1] - tracker.half - 0.5} width={s} height={s} fill="none" stroke="var(--video-bg)" stroke-width={4 * k} aria-hidden="true" />
      <rect x={tracker.at[0] - tracker.half - 0.5} y={tracker.at[1] - tracker.half - 0.5} width={s} height={s} fill="none" stroke={sel ? trackStyle(sel).colour : 'var(--brand)'} stroke-width={2 * k} stroke-dasharray="{6 * k} {4 * k}" aria-hidden="true" />
      {#if onresize}
        {@const tr = tracker}
        {@const h = knobH(tr.half, k)}
        {@const c = tr.half + 0.5}
        {@const [sx, sy] = cornerFor(tr.at, h, k)}
        {#if h > c}
          <line x1={tr.at[0] + sx * c} y1={tr.at[1] + sy * c} x2={tr.at[0] + sx * h} y2={tr.at[1] + sy * h} stroke={sel ? trackStyle(sel).colour : 'var(--brand)'} stroke-width={2 * k} aria-hidden="true" />
        {/if}
        <Handle
          at={[tr.at[0] + sx * h, tr.at[1] + sy * h]}
          {scale}
          kind="resize"
          mirror={sx !== sy}
          colour={sel ? trackStyle(sel).colour : 'var(--brand)'}
          label={t('auto.resize', { n: s })}
          ondrag={(on) => (resizeFrom = on ? { half: tr.half, h, corner: [sx, sy] } : null)}
          onmove={(p) => {
            // How far out the finger is, measured away from the box on the handle's corner.
            const d = Math.max(sx * (p[0] - tr.at[0]), sy * (p[1] - tr.at[1]));
            onresize(resizeFrom ? resizeFrom.half + (d - resizeFrom.h) : d);
          }}
          onnudge={(dx, dy) => onresize(tr.half + sx * dx + sy * dy)}
        />
      {/if}
    {/if}
    {#if sel && selMark}
      <Handle
        at={selMark}
        {scale}
        kind="ring"
        colour={trackStyle(sel).colour}
        label={t('track.markHandle', { name: sel.name, n: frame })}
        keysOnly={circle}
        onmove={(p) => onmovemark(clampToImage(p, width, height))}
        onnudge={(dx, dy) => onmovemark(clampToImage([selMark[0] + dx, selMark[1] + dy], width, height))}
        {onloupe}
        {onreveal}
        autofocus={wantFocus}
      />
    {:else if !hand}
      <Handle
        ghost
        at={cursor}
        {scale}
        colour="#ffffff"
        label={t('track.cursor')}
        onmove={() => {}}
        onnudge={(dx, dy) => (cursor = clampToImage([cursor[0] + dx, cursor[1] + dy], width, height))}
        onenter={enter}
        {onreveal}
        autofocus={wantFocus}
      />
    {/if}
  {/snippet}
</Overlay>

<style>
  .surface { pointer-events: all; cursor: crosshair; touch-action: none; }
</style>
