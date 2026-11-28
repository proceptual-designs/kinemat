<script lang="ts">
  /** The calibration stick over the video (FR-CAL-01): a line between two draggable ends, with
   *  its real length shown beside it. Coordinates are upright image pixels. */
  import { clampToImage } from '../lib/analysis/calibration';
  import { t } from '../lib/i18n';
  import type { Calibration, Point } from '../lib/project/schema';
  import Handle from './Handle.svelte';
  import Overlay from './Overlay.svelte';
  import type { LoupeRequest } from './VideoCanvas.svelte';

  let {
    cal,
    width,
    height,
    zoom = 1,
    onchange,
    onloupe,
    onreveal,
  }: {
    cal: Calibration;
    width: number;
    height: number;
    zoom?: number;
    onchange: (c: Calibration) => void;
    onloupe?: (r: LoupeRequest | null) => void;
    onreveal?: (p: Point) => void;
  } = $props();

  const set = (end: 'a' | 'b', p: Point) => onchange({ ...cal, [end]: clampToImage(p, width, height) });
  const nudge = (end: 'a' | 'b', dx: number, dy: number) => set(end, [cal[end][0] + dx, cal[end][1] + dy]);

  // The label sits on the screen-upper side of the stick, a fixed screen distance away.
  const mid = $derived<Point>([(cal.a[0] + cal.b[0]) / 2, (cal.a[1] + cal.b[1]) / 2]);
  const normal = $derived.by<Point>(() => {
    const dx = cal.b[0] - cal.a[0];
    const dy = cal.b[1] - cal.a[1];
    const len = Math.hypot(dx, dy) || 1;
    const n: Point = [dy / len, -dx / len];
    return n[1] > 0 ? [-n[0], -n[1]] : n;
  });
</script>

<Overlay {width} {height} {zoom}>
  {#snippet children(scale)}
    {@const k = 1 / scale}
    {@const lx = mid[0] + normal[0] * 22 * k}
    {@const ly = mid[1] + normal[1] * 22 * k}
    {@const text = t('scale.label', { value: cal.length.value, unit: cal.length.unit })}
    <line x1={cal.a[0]} y1={cal.a[1]} x2={cal.b[0]} y2={cal.b[1]} stroke="var(--video-bg)" stroke-width={5 * k} />
    <line x1={cal.a[0]} y1={cal.a[1]} x2={cal.b[0]} y2={cal.b[1]} stroke="var(--stick)" stroke-width={2.5 * k} />
    <rect x={lx - (text.length * 3.6 + 10) * k} y={ly - 10 * k} width={(text.length * 7.2 + 20) * k} height={20 * k} rx={10 * k} fill="var(--video-bg)" stroke="var(--stick)" stroke-width={1.5 * k} />
    <text x={lx} y={ly + 4 * k} text-anchor="middle" font-size={12 * k} font-weight="700" fill="#fff" aria-hidden="true">{text}</text>
    <Handle {onloupe} {onreveal} at={cal.a} {scale} colour="var(--stick)" label={t('scale.endA')} onmove={(p) => set('a', p)} onnudge={(dx, dy) => nudge('a', dx, dy)} />
    <Handle {onloupe} {onreveal} at={cal.b} {scale} colour="var(--stick)" label={t('scale.endB')} onmove={(p) => set('b', p)} onnudge={(dx, dy) => nudge('b', dx, dy)} />
  {/snippet}
</Overlay>
