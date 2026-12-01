<script lang="ts">
  /** The axes over the video (FR-CAL-02 to -04): a draggable origin, a round handle on the x axis
   *  that turns it, +y drawn 90 degrees anticlockwise from +x, and an optional grid spaced in
   *  round world units. Coordinates are upright image pixels. */
  import { angleOf, clampToImage, gridStep, normaliseAngle, pointAt, snapAngle, stepAngle, worldFrame } from '../lib/analysis/calibration';
  import { t } from '../lib/i18n';
  import type { Axes, Calibration, Point } from '../lib/project/schema';
  import Handle from './Handle.svelte';
  import Overlay from './Overlay.svelte';
  import type { LoupeRequest } from './VideoCanvas.svelte';

  let {
    axes,
    cal,
    width,
    height,
    snap,
    zoom = 1,
    onchange,
    onloupe,
    onreveal,
  }: {
    axes: Axes;
    cal?: Calibration;
    width: number;
    height: number;
    snap: boolean;
    zoom?: number;
    onchange: (a: Axes) => void;
    onloupe?: (r: LoupeRequest | null) => void;
    onreveal?: (p: Point) => void;
  } = $props();

  // The turn knob stays where it is dropped along the x axis, so the origin and the knob can sit on
  // two points of a line in the frame (a floor, a ramp) and the axis runs through both. `arm` is
  // its side of the origin and its distance in image pixels; it moves with the origin and turns
  // with the axis. Not saved: a reopened project puts the knob back in its usual place.
  let arm: { side: 1 | -1; d: number } | null = $state(null);
  // The side is fixed for the length of a drag, so +x never flips by 180 degrees under the finger.
  let dragging = $state(false);
  const MIN_ARM = 30; // screen px: closer than this, the knob would cover the origin
  const inside = (p: Point) => p[0] >= 0 && p[0] <= width && p[1] >= 0 && p[1] <= height;
  const far = $derived(Math.hypot(width, height) * 2); // axis lines run past every edge

  function turn(p: Point, side: 1 | -1, k: number) {
    const o = axes.origin;
    const d = Math.hypot(p[0] - o[0], p[1] - o[1]);
    arm = { side, d: Math.max(d, MIN_ARM * k) };
    if (d < MIN_ARM * k) return; // too near the origin to read an angle from
    const a = angleOf(o, p) + (side === 1 ? 0 : 180);
    onchange({ ...axes, angleDeg: snap ? snapAngle(a) : normaliseAngle(a) });
  }
  function turnBy(dx: number, dy: number) {
    const dir = (dx !== 0 ? dx : -dy) > 0 ? 1 : -1; // right or up turns anticlockwise
    const big = Math.abs(dx) + Math.abs(dy) > 1;
    const a = snap ? stepAngle(axes.angleDeg, dir, big ? 15 : 5) : normaliseAngle(axes.angleDeg + dir * (big ? 10 : 1));
    onchange({ ...axes, angleDeg: a });
  }

  /** Where the turn knob goes: where it was left, if that is still in the frame; else on +x if it
   *  fits, else on -x, shortening the arm (down to 30 screen px) before giving up, so touch users
   *  can always reach it. */
  function knobPlace(k: number): { side: 1 | -1; at: Point } {
    const o = axes.origin;
    const th = axes.angleDeg;
    if (arm) {
      const at = pointAt(o, th + (arm.side === 1 ? 0 : 180), Math.max(arm.d, MIN_ARM * k));
      if (dragging || inside(at)) return { side: arm.side, at };
    }
    for (let r = 120; r >= 30; r -= 10) {
      for (const side of [1, -1] as const) {
        const p = pointAt(o, th + (side === 1 ? 0 : 180), r * k);
        if (inside(p)) return { side, at: p };
      }
    }
    return { side: 1, at: clampToImage(pointAt(o, th, 30 * k), width, height) };
  }
  const moveOrigin = (p: Point) => onchange({ ...axes, origin: clampToImage(p, width, height) });

  /** Grid lines: offsets in image pixels from the origin along each axis, enough to cover the frame. */
  function gridLines(scale: number): number[] {
    const w = worldFrame(axes, cal);
    const spacing = gridStep(w.pxPerUnit, scale) * w.pxPerUnit;
    const [ox, oy] = axes.origin;
    const reach = Math.max(...([[0, 0], [width, 0], [0, height], [width, height]] as Point[]).map(([x, y]) => Math.hypot(x - ox, y - oy)));
    const n = Math.min(400, Math.ceil(reach / spacing));
    return Array.from({ length: 2 * n + 1 }, (_, i) => (i - n) * spacing);
  }
</script>

<Overlay {width} {height} {zoom}>
  {#snippet children(scale)}
    {@const k = 1 / scale}
    {@const o = axes.origin}
    {@const th = axes.angleDeg}
    {@const plusX = pointAt(o, th, 80 * k)}
    {@const plusY = pointAt(o, th + 90, 80 * k)}
    {@const place = knobPlace(k)}
    {@const side = place.side}
    {@const knob = place.at}
    {#if axes.grid}
      {@const offs = gridLines(scale)}
      <g transform="translate({o[0]} {o[1]}) rotate({-th})" stroke="#fff" stroke-opacity="0.25" stroke-width={k}>
        {#each offs as d}
          <line x1={d} y1={-far} x2={d} y2={far} />
          <line x1={-far} y1={d} x2={far} y2={d} />
        {/each}
      </g>
    {/if}
    <g transform="translate({o[0]} {o[1]}) rotate({-th})" stroke="var(--axes)" stroke-width={2 * k}>
      <line x1={-far} y1="0" x2={far} y2="0" stroke="var(--video-bg)" stroke-width={4 * k} />
      <line x1="0" y1={-far} x2="0" y2={far} stroke="var(--video-bg)" stroke-width={4 * k} />
      <line x1={-far} y1="0" x2={far} y2="0" />
      <line x1="0" y1={-far} x2="0" y2={far} />
      <path d="M{80 * k} 0l{-10 * k} {-5 * k}v{10 * k}z" fill="var(--axes)" stroke="none" />
      <path d="M0 {-80 * k}l{-5 * k} {10 * k}h{10 * k}z" fill="var(--axes)" stroke="none" />
    </g>
    <text x={plusX[0] + 6 * k} y={plusX[1] + 18 * k} font-size={12 * k} font-weight="700" fill="var(--axes-label)" aria-hidden="true">{t('axes.plusX')}</text>
    <text x={plusY[0] + 8 * k} y={plusY[1] + 4 * k} font-size={12 * k} font-weight="700" fill="var(--axes-label)" aria-hidden="true">{t('axes.plusY')}</text>
    <Handle {onloupe} {onreveal} at={o} {scale} kind="ring" colour="var(--axes)" label={t('axes.origin')} onmove={moveOrigin} onnudge={(dx, dy) => moveOrigin([o[0] + dx, o[1] + dy])} />
    <Handle {onloupe} at={knob} {scale} kind="turn" colour="var(--axes)" label={t('axes.turn', { deg: th.toFixed(1) })} keepOffset={false} onmove={(p) => turn(p, side, k)} onnudge={turnBy} ondrag={(on) => {
      dragging = on;
      if (on) arm = { side, d: Math.hypot(knob[0] - o[0], knob[1] - o[1]) };
    }} />
  {/snippet}
</Overlay>
